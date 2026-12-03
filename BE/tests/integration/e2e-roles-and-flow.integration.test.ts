import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/utils/image-storage', async (importOriginal) => {
    const original = await importOriginal<typeof import('../../src/utils/image-storage')>();
    let counter = 0;
    return {
        ...original,
        uploadJourneyPhoto: async () => {
            counter += 1;
            const publicId = `TEST/e2e/${Date.now()}-${counter}`;
            return { publicId, secureUrl: `https://example.com/${publicId}.jpg` };
        },
        deleteJourneyPhoto: async () => undefined,
    };
});

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;
const LONG = 600_000;

runIntegration('Phân quyền theo vai trò và luồng mua → florist → QC → giao hàng (COD) với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let deliveryDate: string;

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const names = ['customer', 'other', 'admin', 'florist'] as const;
    type Name = (typeof names)[number];
    const emails = Object.fromEntries(names.map((name) => [name, `test.e2e${name}.${marker}@bloomcraft.local`])) as Record<Name, string>;
    const tokens = {} as Record<Name, string>;
    const userIds = {} as Record<Name, string>;
    const productIds: string[] = [];
    const address = { recipientName: 'TEST Người nhận', recipientPhone: '0901234567', province: 'TP. Hồ Chí Minh', addressLine: '1 Test' };

    const auth = (name: Name) => ({ Authorization: `Bearer ${tokens[name]}` });
    const get = (name: Name | null, path: string) => {
        const call = request(app).get(path);
        return name ? call.set(auth(name)) : call;
    };

    async function register(name: Name) {
        const response = await request(app).post('/api/v1/identity/register').send({ email: emails[name], password, fullName: `TEST ${name}` });
        expect(response.status).toBe(201);
        const [row] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, emails[name]));
        userIds[name] = row!.id;
    }

    async function login(name: Name) {
        const response = await request(app).post('/api/v1/identity/login').send({ email: emails[name], password });
        expect(response.status).toBe(200);
        tokens[name] = response.body.data.accessToken as string;
    }

    async function grant(name: Name, code: 'ADMIN' | 'FLORIST') {
        const [role] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, code));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: userIds[name], roleId: role!.id });
    }

    async function newProduct(onHand: number): Promise<string> {
        const [product] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({ sku: `TEST-E-${randomUUID()}`, name: `TEST E2E ${marker.slice(0, 6)}`, slug: `test-e2e-${randomUUID()}`, description: 'TEST', sellingPrice: '120000.00', status: 'ACTIVE' })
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

    async function fillCart(name: Name, productId: string, quantity: number) {
        await request(app).delete('/api/v1/cart').set(auth(name));
        return request(app).post('/api/v1/cart/items').set(auth(name)).send({ productId, quantity });
    }

    const placeOrder = (name: Name, overrides: Record<string, unknown> = {}) =>
        request(app).post('/api/v1/orders').set(auth(name)).send({ address, deliveryDate, paymentMethod: 'COD', ...overrides });

    const adminStatus = (orderId: string, status: string, reason?: string) =>
        request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth('admin')).send({ status, ...(reason ? { reason } : {}) });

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
        deliveryDate = rules.deliveryDateRange(new Date()).min;

        await Promise.all(names.map(register));
        await grant('admin', 'ADMIN');
        await grant('florist', 'FLORIST');
        await Promise.all(names.map(login));
    }, LONG);

    /** Dọn dữ liệu TEST, kể cả tài khoản, theo thứ tự khoá ngoại. */
    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        const ids = Object.values(userIds).filter(Boolean);
        const customers = [userIds.customer, userIds.other].filter(Boolean);
        const orders = customers.length ? await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.userId, customers)) : [];
        const orderIds = orders.map((order) => order.id);

        if (orderIds.length) {
            const journeys = await db.select({ id: schema.flowerJourneysInFulfillment.id }).from(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.orderId, orderIds));
            const journeyIds = journeys.map((journey) => journey.id);
            if (journeyIds.length) {
                const steps = await db.select({ id: schema.journeyStepsInFulfillment.id }).from(schema.journeyStepsInFulfillment).where(inArray(schema.journeyStepsInFulfillment.journeyId, journeyIds));
                const stepIds = steps.map((step) => step.id);
                if (stepIds.length) {
                    await db.delete(schema.journeyPhotosInFulfillment).where(inArray(schema.journeyPhotosInFulfillment.stepId, stepIds));
                    await db.delete(schema.qualityChecksInFulfillment).where(inArray(schema.qualityChecksInFulfillment.stepId, stepIds));
                }
                await db.delete(schema.floristAssignmentsInFulfillment).where(inArray(schema.floristAssignmentsInFulfillment.journeyId, journeyIds));
                await db.delete(schema.journeyStepsInFulfillment).where(inArray(schema.journeyStepsInFulfillment.journeyId, journeyIds));
                await db.delete(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.id, journeyIds));
            }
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
            await db.delete(schema.inventoryTransactionsInInventory).where(inArray(schema.inventoryTransactionsInInventory.productId, productIds));
            await db.delete(schema.finishedGoodsInventoryInInventory).where(inArray(schema.finishedGoodsInventoryInInventory.productId, productIds));
            await db.delete(schema.productsInCatalog).where(inArray(schema.productsInCatalog.id, productIds));
        }
        if (ids.length) {
            await db.delete(schema.refreshTokensInIdentity).where(inArray(schema.refreshTokensInIdentity.userId, ids));
            await db.delete(schema.userRolesInIdentity).where(inArray(schema.userRolesInIdentity.userId, ids));
            await db.delete(schema.usersInIdentity).where(inArray(schema.usersInIdentity.id, ids));
        }
        await dbModule.pool.end();
    }, LONG);

    it('chưa đăng nhập: mọi route cần đăng nhập đều trả 401', async () => {
        for (const path of ['/api/v1/cart', '/api/v1/orders', '/api/v1/admin/orders', '/api/v1/admin/journeys', '/api/v1/florist/journeys', '/api/v1/admin/users']) {
            const response = await get(null, path);
            expect(response.status, path).toBe(401);
        }
    });

    it('ma trận phân quyền: khách, florist và admin chỉ vào đúng khu vực của mình', async () => {
        const adminOnly = [
            '/api/v1/admin/orders',
            '/api/v1/admin/journeys',
            '/api/v1/admin/users',
            '/api/v1/admin/recipes',
            '/api/v1/admin/inventory/products',
            '/api/v1/admin/inventory/ingredients',
        ];
        for (const path of adminOnly) {
            expect((await get('customer', path)).status, `khách ${path}`).toBe(403);
            expect((await get('florist', path)).status, `florist ${path}`).toBe(403);
            expect((await get('admin', path)).status, `admin ${path}`).toBe(200);
        }

        // Khu vực florist: khách và admin (không có vai trò FLORIST) bị chặn.
        expect((await get('florist', '/api/v1/florist/journeys')).status).toBe(200);
        expect((await get('customer', '/api/v1/florist/journeys')).status).toBe(403);
        expect((await get('admin', '/api/v1/florist/journeys')).status).toBe(403);

        // Khu vực khách: mọi tài khoản đăng nhập đều có giỏ và đơn của riêng mình.
        for (const name of names) {
            expect((await get(name, '/api/v1/cart')).status, `giỏ ${name}`).toBe(200);
            expect((await get(name, '/api/v1/orders')).status, `đơn ${name}`).toBe(200);
        }
    });

    it('xác thực đầu vào: ngày giao quá khứ, giỏ trống, địa chỉ thiếu đều bị từ chối', async () => {
        const product = await newProduct(5);
        expect((await fillCart('customer', product, 1)).status).toBeLessThan(300);

        const past = await placeOrder('customer', { deliveryDate: '2020-01-01' });
        expect(past.status).toBeGreaterThanOrEqual(400);
        expect(past.status).toBeLessThan(500);

        const noAddress = await request(app).post('/api/v1/orders').set(auth('customer')).send({ deliveryDate, paymentMethod: 'COD' });
        expect(noAddress.status).toBe(422);

        await request(app).delete('/api/v1/cart').set(auth('customer'));
        const empty = await placeOrder('customer');
        expect(empty.status).toBeGreaterThanOrEqual(400);
        expect(empty.status).toBeLessThan(500);

        expect((await request(app).post('/api/v1/cart/items').set(auth('customer')).send({ productId: product, quantity: 0 })).status).toBe(422);
    });

    it('luồng đầy đủ COD: mua → admin xác nhận → florist làm → QC → giao hàng → hoàn tất, khách thấy hành trình', async () => {
        const product = await newProduct(3);
        expect((await fillCart('customer', product, 1)).status).toBeLessThan(300);
        const placed = await placeOrder('customer');
        expect(placed.status).toBe(201);
        const orderId = placed.body.data.id as string;
        const orderNumber = placed.body.data.orderNumber as string;
        expect(await stockOf(product)).toMatchObject({ onHand: 3, reserved: 1 });

        // Khách khác không xem được đơn của người này.
        expect((await get('other', `/api/v1/orders/${orderId}`)).status).toBe(404);

        // Admin xác nhận: tạo hành trình, phân công florist.
        expect((await adminStatus(orderId, 'CONFIRMED')).status).toBe(200);
        const list = await get('admin', `/api/v1/admin/journeys?search=${orderNumber}`);
        const journeyId = list.body.data[0].id as string;
        expect((await request(app).post(`/api/v1/admin/journeys/${journeyId}/assign`).set(auth('admin')).send({ floristId: userIds.florist })).status).toBe(200);

        // Florist làm theo thứ tự; làm sai thứ tự bị chặn.
        const florist = (path: string) => request(app).post(`/api/v1/florist/journeys/${journeyId}${path}`).set(auth('florist')).send({});
        expect((await florist('/steps/ARRANGING/start')).status).toBe(409);
        expect((await florist('/steps/PREPARING/start')).status).toBe(200);
        expect((await florist('/steps/PREPARING/complete')).status).toBe(200);
        expect((await florist('/steps/ARRANGING/start')).status).toBe(200);
        expect((await florist('/steps/ARRANGING/complete')).body.error.code).toBe('PHOTO_REQUIRED');
        const photo = await request(app)
            .post(`/api/v1/florist/journeys/${journeyId}/steps/ARRANGING/photos`)
            .set(auth('florist'))
            .field('isPublic', 'true')
            .attach('image', Buffer.from('x'), { filename: 'a.png', contentType: 'image/png' });
        expect(photo.status).toBe(201);
        expect((await florist('/steps/ARRANGING/complete')).status).toBe(200);

        // Florist không được duyệt QC; admin duyệt.
        expect((await request(app).post(`/api/v1/admin/journeys/${journeyId}/qc`).set(auth('florist')).send({ result: 'APPROVED' })).status).toBe(403);
        expect((await request(app).post(`/api/v1/admin/journeys/${journeyId}/qc`).set(auth('admin')).send({ result: 'APPROVED' })).status).toBe(200);
        expect((await florist('/steps/READY/complete')).status).toBe(200);

        // Giao hàng xuất kho thành phẩm một lần, rồi hoàn tất đơn COD.
        expect((await adminStatus(orderId, 'SHIPPING')).status).toBe(200);
        expect(await stockOf(product)).toMatchObject({ onHand: 2, reserved: 0 });
        expect((await adminStatus(orderId, 'COMPLETED')).status).toBe(200);
        expect(await stockOf(product)).toMatchObject({ onHand: 2, reserved: 0 });

        // Không đi lùi trạng thái sau khi hoàn tất.
        expect((await adminStatus(orderId, 'PROCESSING')).status).toBeGreaterThanOrEqual(400);
        const cancelDone = await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(auth('customer')).send({});
        expect(cancelDone.status).toBeGreaterThanOrEqual(400);

        // Khách thấy hành trình và ảnh công khai.
        const tracking = await get('customer', `/api/v1/orders/${orderId}`);
        expect(tracking.status).toBe(200);
        expect(tracking.body.data.status).toBe('COMPLETED');
        expect(tracking.body.data.journeys).toHaveLength(1);
        expect(JSON.stringify(tracking.body.data.journeys)).toContain('https://example.com/TEST/e2e/');
    }, LONG);

    it('thiếu tồn: đặt quá số còn bị 409 và không giữ chỗ; huỷ đơn trả tồn', async () => {
        const product = await newProduct(2);
        expect((await fillCart('customer', product, 2)).status).toBeLessThan(300);
        const first = await placeOrder('customer');
        expect(first.status).toBe(201);
        expect(await stockOf(product)).toMatchObject({ onHand: 2, reserved: 2 });

        // Khách khác không còn hàng để mua: hết hàng thì bị chặn ngay từ giỏ (422) hoặc lúc đặt (409).
        const blockedCart = await fillCart('other', product, 1);
        const second = blockedCart.status < 300 ? await placeOrder('other') : blockedCart;
        expect([409, 422]).toContain(second.status);
        expect(await stockOf(product)).toMatchObject({ onHand: 2, reserved: 2 });

        // Khách huỷ: tồn trả lại, người khác mua được.
        const cancelled = await request(app).post(`/api/v1/orders/${first.body.data.id}/cancel`).set(auth('customer')).send({ reason: 'TEST đổi ý' });
        expect(cancelled.status).toBe(200);
        expect(await stockOf(product)).toMatchObject({ onHand: 2, reserved: 0 });
        expect((await fillCart('other', product, 1)).status).toBeLessThan(300);
        expect((await placeOrder('other')).status).toBe(201);
        expect(await stockOf(product)).toMatchObject({ onHand: 2, reserved: 1 });
    }, LONG);

    it('thanh toán COD: đơn mới ở trạng thái chưa thanh toán và không cần tạo link VNPay', async () => {
        const product = await newProduct(1);
        expect((await fillCart('customer', product, 1)).status).toBeLessThan(300);
        const placed = await placeOrder('customer');
        expect(placed.status).toBe(201);
        expect(placed.body.data.paymentMethod).toBe('COD');
        expect(placed.body.data.paymentStatus).toBe('UNPAID');

        const pay = await request(app).post(`/api/v1/orders/${placed.body.data.id}/pay`).set(auth('customer')).send({});
        expect(pay.status).toBeGreaterThanOrEqual(400);
        expect(pay.status).toBeLessThan(500);

        const [row] = await dbModule.db
            .select({ status: schema.ordersInCommerce.status })
            .from(schema.ordersInCommerce)
            .where(and(eq(schema.ordersInCommerce.id, placed.body.data.id as string)));
        expect(row!.status).toBe('PENDING');
    });
});
