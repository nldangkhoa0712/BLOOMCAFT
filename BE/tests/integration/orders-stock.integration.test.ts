import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

/** Mỗi test gọi nhiều API tới Neon nên cần dư thời gian hơn mặc định 30 giây. */
const LONG = 120_000;

runIntegration('Chống bán lố: giữ chỗ, huỷ, xuất kho và tranh chấp đồng thời với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let deliveryDateRange: Awaited<typeof import('../../src/modules/orders/orders.rules')>['deliveryDateRange'];

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const names = ['c1', 'c2', 'c3', 'admin'] as const;
    type Name = (typeof names)[number];
    const emails = Object.fromEntries(names.map((name) => [name, `test.s${name}.${marker}@bloomcraft.local`])) as Record<Name, string>;
    const tokens = {} as Record<Name, string>;
    const userIds = {} as Record<Name, string>;
    const productIds: string[] = [];

    const auth = (name: Name) => ({ Authorization: `Bearer ${tokens[name]}` });
    const address = { recipientName: 'TEST Người nhận', recipientPhone: '0901234567', province: 'TP. Hồ Chí Minh', addressLine: '1 Test' };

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

    /** Sản phẩm TEST còn bán, có `onHand` thành phẩm trong kho và chưa giữ chỗ. */
    async function newProduct(onHand: number): Promise<string> {
        const [product] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({ sku: `TEST-S-${randomUUID()}`, name: `TEST Stock ${marker.slice(0, 6)}`, slug: `test-stock-${randomUUID()}`, description: 'TEST', sellingPrice: '100000.00', status: 'ACTIVE' })
            .returning({ id: schema.productsInCatalog.id });
        productIds.push(product!.id);
        await dbModule.db.insert(schema.finishedGoodsInventoryInInventory).values({ productId: product!.id, onHandQty: onHand, reservedQty: 0 });
        return product!.id;
    }

    async function stockOf(productId: string) {
        const [row] = await dbModule.db
            .select({ onHand: schema.finishedGoodsInventoryInInventory.onHandQty, reserved: schema.finishedGoodsInventoryInInventory.reservedQty })
            .from(schema.finishedGoodsInventoryInInventory)
            .where(eq(schema.finishedGoodsInventoryInInventory.productId, productId));
        return row!;
    }

    async function reservationsOf(productId: string, status?: string) {
        const rows = await dbModule.db
            .select({ status: schema.inventoryReservationsInInventory.status, quantity: schema.inventoryReservationsInInventory.quantity, orderId: schema.inventoryReservationsInInventory.orderId })
            .from(schema.inventoryReservationsInInventory)
            .where(status ? and(eq(schema.inventoryReservationsInInventory.productId, productId), eq(schema.inventoryReservationsInInventory.status, status)) : eq(schema.inventoryReservationsInInventory.productId, productId));
        return rows;
    }

    /** Làm trống giỏ rồi bỏ đúng `quantity` sản phẩm vào, để giỏ cũ của test trước không lẫn vào. */
    async function fillCart(name: Name, productId: string, quantity: number) {
        await request(app).delete('/api/v1/cart').set(auth(name));
        return request(app).post('/api/v1/cart/items').set(auth(name)).send({ productId, quantity });
    }

    const placeOrder = (name: Name) =>
        request(app).post('/api/v1/orders').set(auth(name)).send({ address, deliveryDate: deliveryDateRange(new Date()).min, paymentMethod: 'COD' });

    const customerCancel = (name: Name, orderId: string) => request(app).post(`/api/v1/orders/${orderId}/cancel`).set(auth(name)).send({});

    const adminStatus = (orderId: string, status: string, reason?: string) =>
        request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth('admin')).send({ status, ...(reason ? { reason } : {}) });

    /** Đặt một đơn thành công và trả id đơn. */
    async function orderSuccessfully(name: Name, productId: string, quantity: number): Promise<string> {
        expect((await fillCart(name, productId, quantity)).status).toBeLessThan(300);
        const response = await placeOrder(name);
        expect(response.status).toBe(201);
        return response.body.data.id as string;
    }

    /** Đưa đơn thẳng sang PROCESSING bằng DB, bỏ qua bước xác nhận nên không có hành trình hoa (như đơn trước khi có tính năng này). */
    async function forceProcessing(orderId: string) {
        await dbModule.db.update(schema.ordersInCommerce).set({ status: 'PROCESSING' }).where(eq(schema.ordersInCommerce.id, orderId));
    }

    const statusesOf = (responses: Array<{ status: number }>) => responses.map((response) => response.status).sort((a, b) => a - b);

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        const [appModule, loadedDb, loadedSchema, rules] = await Promise.all([
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
            import('../../src/modules/orders/orders.rules'),
        ]);
        app = appModule.default;
        dbModule = loadedDb;
        schema = loadedSchema;
        deliveryDateRange = rules.deliveryDateRange;

        await Promise.all(names.map(register));
        const [adminRole] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN'));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: userIds.admin, roleId: adminRole!.id });
        await Promise.all(names.map(login));
    }, LONG);

    /** Dọn dữ liệu TEST theo thứ tự khoá ngoại. */
    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        const customers = [userIds.c1, userIds.c2, userIds.c3].filter(Boolean);
        const orders = customers.length ? await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.userId, customers)) : [];
        const orderIds = orders.map((order) => order.id);

        if (orderIds.length) {
            await db.delete(schema.orderStatusHistoriesInCommerce).where(inArray(schema.orderStatusHistoriesInCommerce.orderId, orderIds));
            await db.delete(schema.inventoryReservationsInInventory).where(inArray(schema.inventoryReservationsInInventory.orderId, orderIds));
            await db.delete(schema.inventoryTransactionsInInventory).where(inArray(schema.inventoryTransactionsInInventory.referenceId, orderIds));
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

    it('đặt hàng giữ chỗ đúng số lượng và ghi reservation ACTIVE', async () => {
        const product = await newProduct(5);

        const orderId = await orderSuccessfully('c1', product, 2);

        expect(await stockOf(product)).toEqual({ onHand: 5, reserved: 2 });
        const reservations = await reservationsOf(product);
        expect(reservations).toHaveLength(1);
        expect(reservations[0]).toMatchObject({ status: 'ACTIVE', orderId });
        expect(Number(reservations[0]!.quantity)).toBe(2);
    }, LONG);

    it('ba khách cùng tranh món cuối: đúng một người đặt được, hai người còn lại bị 409', async () => {
        const product = await newProduct(1);
        for (const name of ['c1', 'c2', 'c3'] as const) expect((await fillCart(name, product, 1)).status).toBeLessThan(300);

        const responses = await Promise.all([placeOrder('c1'), placeOrder('c2'), placeOrder('c3')]);

        expect(statusesOf(responses)).toEqual([201, 409, 409]);
        for (const loser of responses.filter((response) => response.status === 409)) {
            expect(loser.body.error.code).toBe('INSUFFICIENT_STOCK');
        }
        expect(await stockOf(product)).toEqual({ onHand: 1, reserved: 1 });
        expect(await reservationsOf(product, 'ACTIVE')).toHaveLength(1);
    }, LONG);

    it('hai đơn cùng đòi vượt tồn: chỉ một đơn qua, tổng giữ chỗ không vượt tồn', async () => {
        const product = await newProduct(3);
        expect((await fillCart('c1', product, 2)).status).toBeLessThan(300);
        expect((await fillCart('c2', product, 2)).status).toBeLessThan(300);

        const responses = await Promise.all([placeOrder('c1'), placeOrder('c2')]);

        expect(statusesOf(responses)).toEqual([201, 409]);
        expect(await stockOf(product)).toEqual({ onHand: 3, reserved: 2 });
    }, LONG);

    it('hết hàng thì không bỏ thêm vào giỏ được; khách huỷ đơn thì tồn trả lại và người khác mua được', async () => {
        const product = await newProduct(1);
        const orderId = await orderSuccessfully('c1', product, 1);

        const blocked = await fillCart('c2', product, 1);
        expect(blocked.status).toBe(422);
        expect(blocked.body.error.code).toBe('OUT_OF_STOCK');

        expect((await customerCancel('c1', orderId)).status).toBe(200);
        expect(await stockOf(product)).toEqual({ onHand: 1, reserved: 0 });
        expect(await reservationsOf(product, 'RELEASED')).toHaveLength(1);

        const retry = await orderSuccessfully('c2', product, 1);
        expect(retry).not.toBe(orderId);
        expect(await stockOf(product)).toEqual({ onHand: 1, reserved: 1 });
    }, LONG);

    it('hai lần huỷ đồng thời của cùng một đơn chỉ trả tồn một lần', async () => {
        const product = await newProduct(2);
        const target = await orderSuccessfully('c1', product, 1);
        await orderSuccessfully('c2', product, 1);
        expect(await stockOf(product)).toEqual({ onHand: 2, reserved: 2 });

        const responses = await Promise.all([customerCancel('c1', target), customerCancel('c1', target)]);

        expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
        expect(responses.filter((response) => response.status >= 400)).toHaveLength(1);
        // Đơn của khách còn lại vẫn giữ chỗ: nếu trả hai lần thì reserved sẽ là 0.
        expect(await stockOf(product)).toEqual({ onHand: 2, reserved: 1 });
    }, LONG);

    it('khách huỷ và admin huỷ cùng lúc một đơn: chỉ một bên thắng, tồn trả đúng một lần', async () => {
        const product = await newProduct(2);
        const target = await orderSuccessfully('c1', product, 1);
        await orderSuccessfully('c2', product, 1);

        const responses = await Promise.all([customerCancel('c1', target), adminStatus(target, 'CANCELLED', 'Hết hoa')]);

        expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
        expect(await stockOf(product)).toEqual({ onHand: 2, reserved: 1 });
        expect(await reservationsOf(product, 'RELEASED')).toHaveLength(1);
    }, LONG);

    it('giao hàng xuất kho: giảm tồn thực và giữ chỗ, ghi sổ OUT, rồi không huỷ được nữa', async () => {
        const product = await newProduct(3);
        const orderId = await orderSuccessfully('c1', product, 2);
        await forceProcessing(orderId);

        const shipped = await adminStatus(orderId, 'SHIPPING');

        expect(shipped.status).toBe(200);
        expect(await stockOf(product)).toEqual({ onHand: 1, reserved: 0 });
        expect(await reservationsOf(product, 'CONSUMED')).toHaveLength(1);
        const ledger = await dbModule.db
            .select({ type: schema.inventoryTransactionsInInventory.transactionType, delta: schema.inventoryTransactionsInInventory.quantityDelta })
            .from(schema.inventoryTransactionsInInventory)
            .where(and(eq(schema.inventoryTransactionsInInventory.referenceId, orderId), eq(schema.inventoryTransactionsInInventory.productId, product)));
        expect(ledger).toHaveLength(1);
        expect(ledger[0]!.type).toBe('OUT');
        expect(Number(ledger[0]!.delta)).toBe(-2);

        // Đã xuất kho thì cả admin lẫn khách đều không huỷ được, tồn không đổi.
        const adminCancel = await adminStatus(orderId, 'CANCELLED', 'Thử huỷ sau khi giao');
        expect(adminCancel.status).toBe(422);
        expect(adminCancel.body.error.code).toBe('INVALID_STATUS_TRANSITION');
        expect((await customerCancel('c1', orderId)).status).toBeGreaterThanOrEqual(400);
        expect(await stockOf(product)).toEqual({ onHand: 1, reserved: 0 });
    }, LONG);

    it('hai admin cùng bấm giao một đơn: chỉ xuất kho một lần', async () => {
        const product = await newProduct(2);
        const orderId = await orderSuccessfully('c1', product, 1);
        await forceProcessing(orderId);

        const responses = await Promise.all([adminStatus(orderId, 'SHIPPING'), adminStatus(orderId, 'SHIPPING')]);

        expect(statusesOf(responses)).toEqual([200, 422]);
        expect(responses.find((response) => response.status === 422)!.body.error.code).toBe('INVALID_STATUS_TRANSITION');
        expect(await stockOf(product)).toEqual({ onHand: 1, reserved: 0 });
        const ledger = await dbModule.db
            .select({ id: schema.inventoryTransactionsInInventory.id })
            .from(schema.inventoryTransactionsInInventory)
            .where(and(eq(schema.inventoryTransactionsInInventory.referenceId, orderId), eq(schema.inventoryTransactionsInInventory.productId, product)));
        expect(ledger).toHaveLength(1);
    }, LONG);

    it('tồn lệch với đơn thì từ chối xuất kho và không ghi gì', async () => {
        const product = await newProduct(2);
        const orderId = await orderSuccessfully('c1', product, 2);
        await forceProcessing(orderId);
        // Giả lập dữ liệu tồn bị sửa lệch bên ngoài: giữ chỗ chỉ còn 1 trong khi đơn cần 2.
        await dbModule.db.update(schema.finishedGoodsInventoryInInventory).set({ reservedQty: 1 }).where(eq(schema.finishedGoodsInventoryInInventory.productId, product));

        const response = await adminStatus(orderId, 'SHIPPING');

        expect(response.status).toBe(409);
        expect(response.body.error.code).toBe('INVENTORY_MISMATCH');
        expect(await stockOf(product)).toEqual({ onHand: 2, reserved: 1 });
        expect(await reservationsOf(product, 'ACTIVE')).toHaveLength(1);
        const [order] = await dbModule.db.select({ status: schema.ordersInCommerce.status }).from(schema.ordersInCommerce).where(eq(schema.ordersInCommerce.id, orderId));
        expect(order!.status).toBe('PROCESSING');
    }, LONG);
});
