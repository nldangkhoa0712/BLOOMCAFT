import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

const LONG = 120_000;
const SECRET = 'integration-test-secret-not-real';
const TMN = 'TESTTMN1';

runIntegration('Thanh toán VNPay: hết hạn 15 phút, hỏi VNPay trước khi huỷ, hoàn tiền và chặn xác nhận với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let vnpay: typeof import('../../src/modules/payments/payments.vnpay');
    let paymentsService: typeof import('../../src/modules/payments/payments.service');
    let deliveryDateRange: Awaited<typeof import('../../src/modules/orders/orders.rules')>['deliveryDateRange'];

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const names = ['c1', 'admin'] as const;
    type Name = (typeof names)[number];
    const emails = Object.fromEntries(names.map((name) => [name, `test.exp${name}.${marker}@bloomcraft.local`])) as Record<Name, string>;
    const tokens = {} as Record<Name, string>;
    const userIds = {} as Record<Name, string>;
    const productIds: string[] = [];
    const address = { recipientName: 'TEST Người nhận', recipientPhone: '0901234567', province: 'TP. Hồ Chí Minh', addressLine: '1 Test' };
    const auth = (name: Name) => ({ Authorization: `Bearer ${tokens[name]}` });
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

    async function register(name: Name) {
        const response = await request(app).post('/api/v1/identity/register').send({ email: emails[name], password, fullName: `TEST ${name} ${marker.slice(0, 6)}` });
        expect(response.status).toBe(201);
        const [row] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, emails[name]));
        userIds[name] = row!.id;
    }

    async function login(name: Name) {
        const response = await request(app).post('/api/v1/identity/login').send({ email: emails[name], password });
        expect(response.status).toBe(200);
        tokens[name] = response.body.data.accessToken as string;
    }

    async function newProduct(onHand: number): Promise<string> {
        const [product] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({ sku: `TEST-X-${randomUUID()}`, name: `TEST Exp ${marker.slice(0, 6)}`, slug: `test-exp-${randomUUID()}`, description: 'TEST', sellingPrice: '600000.00', status: 'ACTIVE' })
            .returning({ id: schema.productsInCatalog.id });
        productIds.push(product!.id);
        await dbModule.db.insert(schema.finishedGoodsInventoryInInventory).values({ productId: product!.id, onHandQty: onHand, reservedQty: 0 });
        return product!.id;
    }

    const stockOf = async (productId: string) => {
        const [row] = await dbModule.db
            .select({ onHand: schema.finishedGoodsInventoryInInventory.onHandQty, reserved: schema.finishedGoodsInventoryInInventory.reservedQty })
            .from(schema.finishedGoodsInventoryInInventory)
            .where(eq(schema.finishedGoodsInventoryInInventory.productId, productId));
        return row!;
    };

    const orderRow = async (orderId: string) => {
        const [row] = await dbModule.db
            .select({ status: schema.ordersInCommerce.status, paymentStatus: schema.ordersInCommerce.paymentStatus })
            .from(schema.ordersInCommerce)
            .where(eq(schema.ordersInCommerce.id, orderId));
        return row!;
    };

    const txnsOf = (orderId: string) =>
        dbModule.db
            .select({ attempt: schema.paymentTransactionsInCommerce.attempt, status: schema.paymentTransactionsInCommerce.status })
            .from(schema.paymentTransactionsInCommerce)
            .where(eq(schema.paymentTransactionsInCommerce.orderId, orderId))
            .orderBy(schema.paymentTransactionsInCommerce.attempt);

    async function placeOrder(productId: string, paymentMethod: 'VNPAY' | 'COD') {
        await request(app).delete('/api/v1/cart').set(auth('c1'));
        expect((await request(app).post('/api/v1/cart/items').set(auth('c1')).send({ productId, quantity: 1 })).status).toBeLessThan(300);
        const response = await request(app)
            .post('/api/v1/orders')
            .set(auth('c1'))
            .send({ address, deliveryDate: deliveryDateRange(new Date()).min, paymentMethod });
        expect(response.status).toBe(201);
        return {
            orderId: response.body.data.id as string,
            totalAmount: response.body.data.totalAmount as string,
            txnRef: (response.body.data.payment?.txnRef ?? null) as string | null,
        };
    }

    /** Lùi thời điểm tạo đơn để đơn quá hạn mà không phải chờ 15 phút thật. */
    const backdate = (orderId: string, minutes: number) =>
        dbModule.db.update(schema.ordersInCommerce).set({ createdAt: minutesAgo(minutes).toISOString() }).where(eq(schema.ordersInCommerce.id, orderId));

    const queryNotPaid = async () => ({ responseCode: '91', transactionStatus: undefined, transactionNo: undefined, bankCode: undefined, amount: undefined, payDate: undefined, raw: {} });
    const queryPaid = (totalAmount: string) => async () => ({
        responseCode: '00',
        transactionStatus: '00',
        transactionNo: '14000009',
        bankCode: 'NCB',
        amount: Math.round(Number(totalAmount) * 100),
        payDate: '20260101101010',
        raw: { vnp_ResponseCode: '00' },
    });
    const queryDown = async () => null;

    function gatewayParams(txnRef: string, totalAmount: string) {
        const params: Record<string, string> = {
            vnp_TmnCode: TMN,
            vnp_TxnRef: txnRef,
            vnp_Amount: String(Math.round(Number(totalAmount) * 100)),
            vnp_ResponseCode: '00',
            vnp_TransactionStatus: '00',
            vnp_TransactionNo: '14000001',
            vnp_BankCode: 'NCB',
            vnp_PayDate: '20260101101010',
        };
        return { ...params, vnp_SecureHash: vnpay.signParams(params, SECRET) };
    }

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        process.env.VNPAY_TMN_CODE = TMN;
        process.env.VNPAY_HASH_SECRET = SECRET;
        process.env.VNPAY_URL = 'https://sandbox.example.test/paymentv2/vpcpay.html';
        delete process.env.VNPAY_API_URL;
        delete process.env.VNPAY_RETURN_URL;

        const [envModule, appModule, loadedDb, loadedSchema, rules, loadedVnpay, loadedService] = await Promise.all([
            import('../../src/configs/env'),
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
            import('../../src/modules/orders/orders.rules'),
            import('../../src/modules/payments/payments.vnpay'),
            import('../../src/modules/payments/payments.service'),
        ]);
        envModule.resetEnvCacheForTests();
        app = appModule.default;
        dbModule = loadedDb;
        schema = loadedSchema;
        deliveryDateRange = rules.deliveryDateRange;
        vnpay = loadedVnpay;
        paymentsService = loadedService;

        await Promise.all(names.map(register));
        const [adminRole] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN'));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: userIds.admin, roleId: adminRole!.id });
        await Promise.all(names.map(login));
    }, LONG);

    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        const customers = [userIds.c1].filter(Boolean);
        const orders = customers.length ? await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.userId, customers)) : [];
        const orderIds = orders.map((order) => order.id);

        if (orderIds.length) {
            const journeys = await db.select({ id: schema.flowerJourneysInFulfillment.id }).from(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.orderId, orderIds));
            if (journeys.length) {
                const journeyIds = journeys.map((journey) => journey.id);
                await db.delete(schema.journeyStepsInFulfillment).where(inArray(schema.journeyStepsInFulfillment.journeyId, journeyIds));
                await db.delete(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.id, journeyIds));
            }
            await db.delete(schema.paymentTransactionsInCommerce).where(inArray(schema.paymentTransactionsInCommerce.orderId, orderIds));
            await db.delete(schema.orderStatusHistoriesInCommerce).where(inArray(schema.orderStatusHistoriesInCommerce.orderId, orderIds));
            await db.delete(schema.inventoryReservationsInInventory).where(inArray(schema.inventoryReservationsInInventory.orderId, orderIds));
            await db.delete(schema.orderItemsInCommerce).where(inArray(schema.orderItemsInCommerce.orderId, orderIds));
            await db.delete(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.id, orderIds));
        }
        if (customers.length) {
            const carts = await db.select({ id: schema.cartsInCommerce.id }).from(schema.cartsInCommerce).where(inArray(schema.cartsInCommerce.userId, customers));
            if (carts.length) {
                await db.delete(schema.cartItemsInCommerce).where(inArray(schema.cartItemsInCommerce.cartId, carts.map((cart) => cart.id)));
                await db.delete(schema.cartsInCommerce).where(inArray(schema.cartsInCommerce.id, carts.map((cart) => cart.id)));
            }
        }
        if (productIds.length) {
            await db.delete(schema.finishedGoodsInventoryInInventory).where(inArray(schema.finishedGoodsInventoryInInventory.productId, productIds));
            await db.delete(schema.productsInCatalog).where(inArray(schema.productsInCatalog.id, productIds));
        }
        if (userIds.admin) await db.delete(schema.userRolesInIdentity).where(eq(schema.userRolesInIdentity.userId, userIds.admin));
        await dbModule.pool.end();
    }, LONG);

    it('quá hạn mà VNPay báo chưa trả: đơn tự huỷ, trả tồn, lượt thành EXPIRED', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'VNPAY');
        await backdate(orderId, 16);

        await paymentsService.expireIfOverdue(orderId, new Date(), queryNotPaid);

        expect(await orderRow(orderId)).toEqual({ status: 'CANCELLED', paymentStatus: 'UNPAID' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 0 });
        expect(await txnsOf(orderId)).toMatchObject([{ status: 'EXPIRED' }]);
    }, LONG);

    it('chưa tới 15 phút thì không đụng tới đơn', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'VNPAY');
        await backdate(orderId, 10);

        expect(await paymentsService.expireIfOverdue(orderId, new Date(), queryNotPaid)).toBeNull();
        expect(await orderRow(orderId)).toEqual({ status: 'PENDING', paymentStatus: 'UNPAID' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 1 });
    }, LONG);

    it('quá hạn nhưng VNPay cho biết khách đã trả: ghi PAID, không huỷ', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount } = await placeOrder(product, 'VNPAY');
        await backdate(orderId, 20);

        expect(await paymentsService.expireIfOverdue(orderId, new Date(), queryPaid(totalAmount))).toBe('PAID');
        expect(await orderRow(orderId)).toEqual({ status: 'PENDING', paymentStatus: 'PAID' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 1 });
    }, LONG);

    it('không hỏi được VNPay: giữ đơn trong thời gian ân hạn, qua ân hạn thì huỷ', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'VNPAY');

        await backdate(orderId, 30);
        expect(await paymentsService.expireIfOverdue(orderId, new Date(), queryDown)).toBe('SKIPPED');
        expect(await orderRow(orderId)).toMatchObject({ status: 'PENDING' });

        await backdate(orderId, 70);
        expect(await paymentsService.expireIfOverdue(orderId, new Date(), queryDown)).toBe('EXPIRED');
        expect(await orderRow(orderId)).toMatchObject({ status: 'CANCELLED' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 0 });
    }, LONG);

    it('lượt quét chỉ huỷ đơn VNPay quá hạn, không đụng đơn COD hay đơn còn hạn', async () => {
        const product = await newProduct(10);
        const overdue = await placeOrder(product, 'VNPAY');
        const fresh = await placeOrder(product, 'VNPAY');
        const cod = await placeOrder(product, 'COD');
        await backdate(overdue.orderId, 16);
        await backdate(cod.orderId, 120);

        const summary = await paymentsService.sweepOverduePayments(new Date(), queryNotPaid);

        expect(summary.expired).toBeGreaterThanOrEqual(1);
        expect(await orderRow(overdue.orderId)).toMatchObject({ status: 'CANCELLED' });
        expect(await orderRow(fresh.orderId)).toMatchObject({ status: 'PENDING' });
        expect(await orderRow(cod.orderId)).toMatchObject({ status: 'PENDING' });
    }, LONG);

    it('khách mở chi tiết đơn quá hạn thì đơn được huỷ ngay (kiểm tra tức thì)', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'VNPAY');
        await backdate(orderId, 120);

        // Không hỏi được VNPay thật (khoá giả) nhưng đã quá ân hạn nên vẫn huỷ.
        const response = await request(app).get(`/api/v1/orders/${orderId}`).set(auth('c1'));
        expect(response.status).toBe(200);
        expect(response.body.data).toMatchObject({ status: 'CANCELLED', canPay: false, needsRefund: false });
    }, LONG);

    it('chi tiết đơn báo còn thanh toán được kèm hạn thanh toán', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'VNPAY');
        const response = await request(app).get(`/api/v1/orders/${orderId}`).set(auth('c1'));
        expect(response.body.data.canPay).toBe(true);
        expect(typeof response.body.data.paymentExpiresAt).toBe('string');
    }, LONG);

    it('thanh toán muộn: cờ cần hoàn tiền hiện ở khách và admin, admin xác nhận hoàn tiền một lần', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, txnRef } = await placeOrder(product, 'VNPAY');
        await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(auth('c1')).send({});
        const late = await paymentsService.confirmReturn(userIds.c1, gatewayParams(txnRef!, totalAmount), async () => ({
            responseCode: '00', transactionStatus: '00', transactionNo: '1', bankCode: 'NCB', amount: Math.round(Number(totalAmount) * 100), payDate: undefined, raw: {},
        }));
        expect(late.outcome).toBe('LATE_PAYMENT');

        const customerView = await request(app).get(`/api/v1/orders/${orderId}`).set(auth('c1'));
        expect(customerView.body.data).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAID', needsRefund: true });
        const adminView = await request(app).get(`/api/v1/admin/orders/${orderId}`).set(auth('admin'));
        expect(adminView.body.data.needsRefund).toBe(true);

        const refund = await request(app).post(`/api/v1/admin/orders/${orderId}/refund`).set(auth('admin')).send({ reason: 'Hoàn qua chuyển khoản' });
        expect(refund.status).toBe(200);
        expect(refund.body.data).toMatchObject({ paymentStatus: 'REFUNDED', needsRefund: false });

        const again = await request(app).post(`/api/v1/admin/orders/${orderId}/refund`).set(auth('admin')).send({});
        expect(again.status).toBe(422);
        expect(again.body.error.code).toBe('ORDER_NOT_REFUNDABLE');
    }, LONG);

    it('chỉ hoàn tiền được đơn đã huỷ mà đã trả; người không phải admin bị chặn', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'VNPAY');
        const notRefundable = await request(app).post(`/api/v1/admin/orders/${orderId}/refund`).set(auth('admin')).send({});
        expect(notRefundable.status).toBe(422);
        expect((await request(app).post(`/api/v1/admin/orders/${orderId}/refund`).set(auth('c1')).send({})).status).toBe(403);
    }, LONG);

    it('admin không xác nhận được đơn VNPay chưa trả; trả xong thì xác nhận được', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, txnRef } = await placeOrder(product, 'VNPAY');
        const confirm = () => request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth('admin')).send({ status: 'CONFIRMED' });

        const blocked = await confirm();
        expect(blocked.status).toBe(422);
        expect(blocked.body.error.code).toBe('PAYMENT_REQUIRED');
        expect(await orderRow(orderId)).toMatchObject({ status: 'PENDING' });

        await paymentsService.confirmReturn(userIds.c1, gatewayParams(txnRef!, totalAmount), queryPaid(totalAmount));
        const allowed = await confirm();
        expect(allowed.status).toBe(200);
        expect(allowed.body.data.status).toBe('CONFIRMED');
    }, LONG);

    it('đơn COD vẫn xác nhận bình thường dù chưa thanh toán', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeOrder(product, 'COD');
        const response = await request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth('admin')).send({ status: 'CONFIRMED' });
        expect(response.status).toBe(200);
    }, LONG);
});
