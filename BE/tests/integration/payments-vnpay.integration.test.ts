import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

const LONG = 120_000;
/** Khoá giả chỉ dùng trong test, không liên quan khoá VNPay thật trong `.env`. */
const SECRET = 'integration-test-secret-not-real';
const TMN = 'TESTTMN1';

runIntegration('Thanh toán VNPay: tạo link, xác nhận, IPN, thanh toán lại và thanh toán muộn với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let vnpay: typeof import('../../src/modules/payments/payments.vnpay');
    let paymentsService: typeof import('../../src/modules/payments/payments.service');
    let deliveryDateRange: Awaited<typeof import('../../src/modules/orders/orders.rules')>['deliveryDateRange'];

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const names = ['c1', 'c2'] as const;
    type Name = (typeof names)[number];
    const emails = Object.fromEntries(names.map((name) => [name, `test.pay${name}.${marker}@bloomcraft.local`])) as Record<Name, string>;
    const tokens = {} as Record<Name, string>;
    const userIds = {} as Record<Name, string>;
    const productIds: string[] = [];
    const address = { recipientName: 'TEST Người nhận', recipientPhone: '0901234567', province: 'TP. Hồ Chí Minh', addressLine: '1 Test' };
    const auth = (name: Name) => ({ Authorization: `Bearer ${tokens[name]}` });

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
            .values({ sku: `TEST-P-${randomUUID()}`, name: `TEST Pay ${marker.slice(0, 6)}`, slug: `test-pay-${randomUUID()}`, description: 'TEST', sellingPrice: '600000.00', status: 'ACTIVE' })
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
            .select({ status: schema.ordersInCommerce.status, paymentStatus: schema.ordersInCommerce.paymentStatus, paymentMethod: schema.ordersInCommerce.paymentMethod })
            .from(schema.ordersInCommerce)
            .where(eq(schema.ordersInCommerce.id, orderId));
        return row!;
    };

    const txnsOf = (orderId: string) =>
        dbModule.db
            .select({ attempt: schema.paymentTransactionsInCommerce.attempt, status: schema.paymentTransactionsInCommerce.status, txnRef: schema.paymentTransactionsInCommerce.txnRef })
            .from(schema.paymentTransactionsInCommerce)
            .where(eq(schema.paymentTransactionsInCommerce.orderId, orderId))
            .orderBy(schema.paymentTransactionsInCommerce.attempt);

    /** Đặt một đơn VNPay (1 sản phẩm, giá 600.000đ nên miễn phí giao). */
    async function placeVnpayOrder(name: Name, productId: string) {
        await request(app).delete('/api/v1/cart').set(auth(name));
        expect((await request(app).post('/api/v1/cart/items').set(auth(name)).send({ productId, quantity: 1 })).status).toBeLessThan(300);
        const response = await request(app)
            .post('/api/v1/orders')
            .set(auth(name))
            .send({ address, deliveryDate: deliveryDateRange(new Date()).min, paymentMethod: 'VNPAY' });
        expect(response.status).toBe(201);
        return {
            orderId: response.body.data.id as string,
            totalAmount: response.body.data.totalAmount as string,
            payment: response.body.data.payment as { txnRef: string; paymentUrl: string; expiresAt: string } | null,
        };
    }

    /** Dữ liệu VNPay trả về đã ký bằng khoá giả của test. */
    function gatewayParams(txnRef: string, totalAmount: string, responseCode: string, transactionStatus: string, amountOverride?: number) {
        const params: Record<string, string> = {
            vnp_TmnCode: TMN,
            vnp_TxnRef: txnRef,
            vnp_Amount: String(amountOverride ?? Math.round(Number(totalAmount) * 100)),
            vnp_ResponseCode: responseCode,
            vnp_TransactionStatus: transactionStatus,
            vnp_TransactionNo: '14000001',
            vnp_BankCode: 'NCB',
            vnp_PayDate: '20260101101010',
        };
        return { ...params, vnp_SecureHash: vnpay.signParams(params, SECRET) };
    }

    const queryOk = (totalAmount: string) => async () => ({
        responseCode: '00',
        transactionStatus: '00',
        transactionNo: '14000001',
        bankCode: 'NCB',
        amount: Math.round(Number(totalAmount) * 100),
        payDate: '20260101101010',
        raw: { vnp_ResponseCode: '00' },
    });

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
        await Promise.all(names.map(login));
    }, LONG);

    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        const customers = Object.values(userIds).filter(Boolean);
        const orders = customers.length ? await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.userId, customers)) : [];
        const orderIds = orders.map((order) => order.id);

        if (orderIds.length) {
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
        await dbModule.pool.end();
    }, LONG);

    it('đặt đơn VNPay: đơn chờ thanh toán, giữ tồn, có lượt PENDING và link đã ký', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, payment } = await placeVnpayOrder('c1', product);

        expect(await orderRow(orderId)).toEqual({ status: 'PENDING', paymentStatus: 'UNPAID', paymentMethod: 'VNPAY' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 1 });
        expect(await txnsOf(orderId)).toMatchObject([{ attempt: 1, status: 'PENDING' }]);

        expect(payment).not.toBeNull();
        const url = new URL(payment!.paymentUrl);
        const params = Object.fromEntries(url.searchParams.entries());
        expect(params['vnp_Amount']).toBe(String(Math.round(Number(totalAmount) * 100)));
        expect(params['vnp_TxnRef']).toBe(payment!.txnRef);
        expect(vnpay.verifyParams(params, SECRET)).toBe(true);
    }, LONG);

    it('thanh toán lại: lượt cũ thành SUPERSEDED, chỉ còn đúng một lượt PENDING', async () => {
        const product = await newProduct(5);
        const { orderId, payment } = await placeVnpayOrder('c1', product);

        const retry = await request(app).post(`/api/v1/orders/${orderId}/pay`).set(auth('c1'));
        expect(retry.status).toBe(200);
        expect(retry.body.data.txnRef).not.toBe(payment!.txnRef);

        const txns = await txnsOf(orderId);
        expect(txns.map((txn) => [txn.attempt, txn.status])).toEqual([[1, 'SUPERSEDED'], [2, 'PENDING']]);
    }, LONG);

    it('người khác không thanh toán lại được đơn của khách này', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeVnpayOrder('c1', product);
        const response = await request(app).post(`/api/v1/orders/${orderId}/pay`).set(auth('c2'));
        expect(response.status).toBe(404);
    }, LONG);

    it('Return thành công + VNPay xác nhận: đơn thành PAID, gọi lại không đổi gì thêm', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, payment } = await placeVnpayOrder('c1', product);
        const userId = userIds.c1;
        const params = gatewayParams(payment!.txnRef, totalAmount, '00', '00');

        const first = await paymentsService.confirmReturn(userId, params, queryOk(totalAmount));
        expect(first).toMatchObject({ orderId, outcome: 'PAID' });
        expect(await orderRow(orderId)).toEqual({ status: 'PENDING', paymentStatus: 'PAID', paymentMethod: 'VNPAY' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 1 });

        // Tải lại trang kết quả: không hỏi lại VNPay (giả lập VNPay không trả lời) mà vẫn báo đã thanh toán.
        const second = await paymentsService.confirmReturn(userId, params, async () => null);
        expect(second.outcome).toBe('PAID');
        expect(await txnsOf(orderId)).toMatchObject([{ status: 'SUCCESS' }]);
        const notes = await dbModule.db
            .select({ id: schema.orderStatusHistoriesInCommerce.id })
            .from(schema.orderStatusHistoriesInCommerce)
            .where(and(eq(schema.orderStatusHistoriesInCommerce.orderId, orderId), eq(schema.orderStatusHistoriesInCommerce.reason, 'Khách thanh toán VNPay thành công')));
        expect(notes).toHaveLength(1);
    }, LONG);

    it('Return báo thành công nhưng không hỏi được VNPay: đơn giữ nguyên chưa thanh toán', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, payment } = await placeVnpayOrder('c1', product);

        const result = await paymentsService.confirmReturn(userIds.c1, gatewayParams(payment!.txnRef, totalAmount, '00', '00'), async () => null);
        expect(result.outcome).toBe('PENDING_CONFIRMATION');
        expect(await orderRow(orderId)).toMatchObject({ status: 'PENDING', paymentStatus: 'UNPAID' });
        expect(await txnsOf(orderId)).toMatchObject([{ status: 'PENDING' }]);
    }, LONG);

    it('Return thất bại: đơn tự huỷ và trả lại tồn đã giữ', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, payment } = await placeVnpayOrder('c1', product);
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 1 });

        const result = await paymentsService.confirmReturn(userIds.c1, gatewayParams(payment!.txnRef, totalAmount, '24', '02'));
        expect(result.outcome).toBe('FAILED');
        expect(await orderRow(orderId)).toMatchObject({ status: 'CANCELLED', paymentStatus: 'UNPAID' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 0 });
        expect(await txnsOf(orderId)).toMatchObject([{ status: 'FAILED' }]);
    }, LONG);

    it('từ chối dữ liệu sai chữ ký, sai số tiền hoặc của người khác', async () => {
        const product = await newProduct(5);
        const { totalAmount, payment } = await placeVnpayOrder('c1', product);
        const good = gatewayParams(payment!.txnRef, totalAmount, '00', '00');

        await expect(paymentsService.confirmReturn(userIds.c1, { ...good, vnp_Amount: '1' }, queryOk(totalAmount))).rejects.toMatchObject({ code: 'INVALID_PAYMENT_SIGNATURE' });
        await expect(paymentsService.confirmReturn(userIds.c2, good, queryOk(totalAmount))).rejects.toMatchObject({ code: 'PAYMENT_NOT_FOUND' });
        await expect(
            paymentsService.confirmReturn(userIds.c1, gatewayParams(payment!.txnRef, totalAmount, '00', '00', 100), queryOk(totalAmount)),
        ).rejects.toMatchObject({ code: 'PAYMENT_AMOUNT_MISMATCH' });
    }, LONG);

    it('IPN: sai chữ ký trả 97, sai số tiền trả 04, thành công trả 00, gọi lại trả 02', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, payment } = await placeVnpayOrder('c1', product);
        const good = gatewayParams(payment!.txnRef, totalAmount, '00', '00');
        const ipn = (params: Record<string, string>) => request(app).get('/api/v1/payments/vnpay/ipn').query(params);

        expect((await ipn({ ...good, vnp_Amount: '5' })).body).toEqual({ RspCode: '97', Message: 'Invalid signature' });
        expect((await ipn(gatewayParams(payment!.txnRef, totalAmount, '00', '00', 100))).body.RspCode).toBe('04');
        expect((await ipn(gatewayParams('KHONG-TON-TAI-1', totalAmount, '00', '00'))).body.RspCode).toBe('01');

        expect((await ipn(good)).body.RspCode).toBe('00');
        expect(await orderRow(orderId)).toMatchObject({ paymentStatus: 'PAID' });
        expect((await ipn(good)).body.RspCode).toBe('02');
    }, LONG);

    it('thanh toán đến muộn sau khi khách đã huỷ: đơn vẫn CANCELLED, ghi nhận PAID để hoàn tiền', async () => {
        const product = await newProduct(5);
        const { orderId, totalAmount, payment } = await placeVnpayOrder('c1', product);
        const cancel = await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(auth('c1')).send({});
        expect(cancel.status).toBe(200);
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 0 });

        const result = await paymentsService.confirmReturn(userIds.c1, gatewayParams(payment!.txnRef, totalAmount, '00', '00'), queryOk(totalAmount));
        expect(result.outcome).toBe('LATE_PAYMENT');
        expect(await orderRow(orderId)).toMatchObject({ status: 'CANCELLED', paymentStatus: 'PAID' });
        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 0 });
    }, LONG);

    it('không thanh toán lại được đơn đã huỷ hoặc đơn COD', async () => {
        const product = await newProduct(5);
        const { orderId } = await placeVnpayOrder('c1', product);
        await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(auth('c1')).send({});
        expect((await request(app).post(`/api/v1/orders/${orderId}/pay`).set(auth('c1'))).status).toBe(422);

        await request(app).delete('/api/v1/cart').set(auth('c1'));
        await request(app).post('/api/v1/cart/items').set(auth('c1')).send({ productId: product, quantity: 1 });
        const cod = await request(app).post('/api/v1/orders').set(auth('c1')).send({ address, deliveryDate: deliveryDateRange(new Date()).min, paymentMethod: 'COD' });
        expect(cod.status).toBe(201);
        expect(cod.body.data.payment).toBeNull();
        expect((await request(app).post(`/api/v1/orders/${cod.body.data.id}/pay`).set(auth('c1'))).status).toBe(422);
    }, LONG);
});
