import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Sửa vai trò người dùng với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const emails = { admin: `test.radmin.${marker}@bloomcraft.local`, target: `test.rtarget.${marker}@bloomcraft.local` };
    const ids = { admin: '', target: '', product: '' };
    let adminToken = '';

    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
    const putRoles = (roles: string[]) => request(app).put(`/api/v1/admin/users/${ids.target}/roles`).set(auth(adminToken)).send({ roles });

    async function register(email: string) {
        const response = await request(app).post('/api/v1/identity/register').send({ email, password, fullName: `TEST ${marker.slice(0, 6)}` });
        expect(response.status).toBe(201);
    }

    async function userId(email: string) {
        const [row] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, email));
        return row!.id;
    }

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        const [appModule, loadedDb, loadedSchema] = await Promise.all([
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
        ]);
        app = appModule.default;
        dbModule = loadedDb;
        schema = loadedSchema;

        await Promise.all(Object.values(emails).map(register));
        ids.admin = await userId(emails.admin);
        ids.target = await userId(emails.target);
        const [adminRole] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN'));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: ids.admin, roleId: adminRole!.id });

        const login = await request(app).post('/api/v1/identity/login').send({ email: emails.admin, password });
        adminToken = login.body.data.accessToken as string;
    });

    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        const users = [ids.admin, ids.target].filter(Boolean);

        if (ids.target) {
            const orders = await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(eq(schema.ordersInCommerce.userId, ids.target));
            const orderIds = orders.map((order) => order.id);
            if (orderIds.length) {
                const journeys = await db.select({ id: schema.flowerJourneysInFulfillment.id }).from(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.orderId, orderIds));
                const journeyIds = journeys.map((journey) => journey.id);
                if (journeyIds.length) {
                    await db.delete(schema.floristAssignmentsInFulfillment).where(inArray(schema.floristAssignmentsInFulfillment.journeyId, journeyIds));
                    await db.delete(schema.journeyStepsInFulfillment).where(inArray(schema.journeyStepsInFulfillment.journeyId, journeyIds));
                    await db.delete(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.id, journeyIds));
                }
                await db.delete(schema.orderItemsInCommerce).where(inArray(schema.orderItemsInCommerce.orderId, orderIds));
                await db.delete(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.id, orderIds));
            }
        }
        if (ids.product) await db.delete(schema.productsInCatalog).where(eq(schema.productsInCatalog.id, ids.product));
        if (users.length) await db.delete(schema.userRolesInIdentity).where(inArray(schema.userRolesInIdentity.userId, users));
        await dbModule.pool.end();
    });

    it('cấp và gỡ vai trò, bảo vệ quản trị viên và thu hồi phiên khi gỡ', async () => {
        const granted = await putRoles(['FLORIST']);
        expect(granted.status).toBe(200);
        expect(granted.body.data.roles.sort()).toEqual(['CUSTOMER', 'FLORIST']);

        const florists = await request(app).get('/api/v1/admin/journeys/florists').set(auth(adminToken));
        expect(florists.body.data.map((row: { id: string }) => row.id)).toContain(ids.target);

        // Thêm ADMIN, rồi người đó đăng nhập (token có ADMIN) và thử tự gỡ quyền của mình
        expect((await putRoles(['FLORIST', 'ADMIN'])).status).toBe(200);
        const login = await request(app).post('/api/v1/identity/login').send({ email: emails.target, password });
        const targetToken = login.body.data.accessToken as string;
        const targetCookie = login.headers['set-cookie']?.[0] as string;
        const self = await request(app).put(`/api/v1/admin/users/${ids.target}/roles`).set(auth(targetToken)).send({ roles: [] });
        expect(self.status).toBe(422);
        expect(self.body.error.code).toBe('CANNOT_REMOVE_OWN_ADMIN');

        // Admin khác gỡ ADMIN: thành công và refresh token của người bị gỡ bị thu hồi
        expect((await putRoles(['FLORIST'])).status).toBe(200);
        expect((await request(app).post('/api/v1/identity/refresh').set('Cookie', targetCookie)).status).toBe(401);

        // Gửi lại đúng tập hiện có: không đổi gì
        const same = await putRoles(['FLORIST']);
        expect(same.status).toBe(200);
        expect(same.body.data.roles.sort()).toEqual(['CUSTOMER', 'FLORIST']);

        expect((await request(app).put(`/api/v1/admin/users/${ids.target}/roles`).set(auth(adminToken)).send({ roles: ['CUSTOMER'] })).status).toBe(422);
        expect((await request(app).put(`/api/v1/admin/users/${randomUUID()}/roles`).set(auth(adminToken)).send({ roles: [] })).status).toBe(404);
    }, 300_000);

    it('không gỡ florist đang phụ trách bó hoa chưa xong, gỡ được sau khi bỏ phân công', async () => {
        const [product] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({ sku: `TEST-R-${marker}`, name: `TEST Role Product ${marker}`, slug: `test-role-${marker}`, description: 'TEST', sellingPrice: '1000.00', status: 'ACTIVE' })
            .returning({ id: schema.productsInCatalog.id });
        ids.product = product!.id;
        const [order] = await dbModule.db
            .insert(schema.ordersInCommerce)
            .values({
                orderNumber: `BC-R${randomUUID().slice(0, 6).toUpperCase()}`,
                userId: ids.target,
                recipientName: 'TEST',
                recipientPhone: '0901234567',
                shippingAddress: { addressLine: '1', province: 'HCM', recipientName: 'T', recipientPhone: '0901234567', ward: null },
                deliveryDate: '2030-01-01',
                subtotal: '1000.00',
                shippingFee: '0.00',
                discountAmount: '0.00',
                totalAmount: '1000.00',
                status: 'CONFIRMED',
            })
            .returning({ id: schema.ordersInCommerce.id });
        const [orderItem] = await dbModule.db
            .insert(schema.orderItemsInCommerce)
            .values({ orderId: order!.id, itemType: 'STANDARD', productId: ids.product, productNameSnapshot: 'TEST', recipeSnapshot: {}, quantity: 1, unitPrice: '1000.00', lineTotal: '1000.00' })
            .returning({ id: schema.orderItemsInCommerce.id });
        const [journey] = await dbModule.db
            .insert(schema.flowerJourneysInFulfillment)
            .values({ orderId: order!.id, orderItemId: orderItem!.id, unitNumber: 1, status: 'IN_PROGRESS' })
            .returning({ id: schema.flowerJourneysInFulfillment.id });
        await dbModule.db.insert(schema.floristAssignmentsInFulfillment).values({ journeyId: journey!.id, floristId: ids.target, assignedBy: ids.admin });

        const blocked = await putRoles([]);
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('FLORIST_HAS_ACTIVE_JOURNEYS');

        const unassign = await request(app).post(`/api/v1/admin/journeys/${journey!.id}/unassign`).set(auth(adminToken));
        expect(unassign.status).toBe(200);
        const removed = await putRoles([]);
        expect(removed.status).toBe(200);
        expect(removed.body.data.roles).toEqual(['CUSTOMER']);
    }, 300_000);
});
