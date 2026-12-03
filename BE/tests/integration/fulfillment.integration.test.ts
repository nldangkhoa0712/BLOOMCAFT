import { randomUUID } from 'node:crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Phân công florist, hành trình hoa và QC với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const emails = {
        customer: `test.fcust.${marker}@bloomcraft.local`,
        admin: `test.fadmin.${marker}@bloomcraft.local`,
        florist: `test.fflor.${marker}@bloomcraft.local`,
        florist2: `test.fflor2.${marker}@bloomcraft.local`,
    };
    const tokens = { customer: '', admin: '', florist: '', florist2: '' };
    const ids = { customer: '', florist: '', florist2: '', product: '' };

    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
    const admin = () => auth(tokens.admin);

    async function register(email: string) {
        const response = await request(app).post('/api/v1/identity/register').send({ email, password, fullName: `TEST ${email.split('.')[1]} ${marker.slice(0, 6)}` });
        expect(response.status).toBe(201);
    }

    async function login(email: string): Promise<string> {
        const response = await request(app).post('/api/v1/identity/login').send({ email, password });
        expect(response.status).toBe(200);
        return response.body.data.accessToken as string;
    }

    async function userId(email: string): Promise<string> {
        const [row] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, email));
        return row!.id;
    }

    async function grantRole(user: string, code: 'ADMIN' | 'FLORIST') {
        const [role] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, code));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: user, roleId: role!.id });
    }

    /** Đơn TEST có một dòng số lượng `quantity` (mỗi đơn vị một hành trình), ghi thẳng vào DB. */
    async function createOrder(quantity: number): Promise<{ id: string; orderNumber: string }> {
        const orderNumber = `BC-T${randomUUID().slice(0, 6).toUpperCase()}`;
        const total = (350000 * quantity).toFixed(2);
        const [order] = await dbModule.db
            .insert(schema.ordersInCommerce)
            .values({
                orderNumber,
                userId: ids.customer,
                recipientName: 'TEST Người nhận',
                recipientPhone: '0901234567',
                shippingAddress: { addressLine: '1 Test', province: 'TP. Hồ Chí Minh', recipientName: 'TEST', recipientPhone: '0901234567', ward: null },
                deliveryDate: '2030-01-01',
                subtotal: total,
                shippingFee: '0.00',
                discountAmount: '0.00',
                totalAmount: total,
                status: 'PENDING',
            })
            .returning({ id: schema.ordersInCommerce.id });
        const [orderItem] = await dbModule.db
            .insert(schema.orderItemsInCommerce)
            .values({
                orderId: order!.id,
                itemType: 'STANDARD',
                productId: ids.product,
                productNameSnapshot: `TEST Product ${marker}`,
                recipeSnapshot: { sku: 'x' },
                quantity,
                unitPrice: '350000.00',
                lineTotal: total,
            })
            .returning({ id: schema.orderItemsInCommerce.id });
        // Đơn thật luôn giữ chỗ lúc đặt; xác nhận và xuất kho đều đòi reservation ACTIVE còn nguyên.
        await dbModule.db
            .update(schema.finishedGoodsInventoryInInventory)
            .set({ reservedQty: sql` + ${quantity}` })
            .where(eq(schema.finishedGoodsInventoryInInventory.productId, ids.product));
        await dbModule.db.insert(schema.inventoryReservationsInInventory).values({
            orderId: order!.id,
            orderItemId: orderItem!.id,
            productId: ids.product,
            quantity: String(quantity),
            status: 'ACTIVE',
        });
        return { id: order!.id, orderNumber };
    }

    const setStatus = (orderId: string, status: string, reason?: string) =>
        request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(admin()).send({ status, ...(reason ? { reason } : {}) });

    const step = (base: string, journeyId: string, token: string, code: string, action: 'start' | 'complete') =>
        request(app).post(`${base}/${journeyId}/steps/${code}/${action}`).set(auth(token)).send({});

    /** Ảnh ghi thẳng DB (test không gọi Cloudinary): hoàn thành ARRANGING đòi có ít nhất một ảnh thành phẩm. */
    async function addPhotoRow(journeyId: string, code: string, uploadedBy: string, isPublic = false) {
        const [stepRow] = await dbModule.db
            .select({ id: schema.journeyStepsInFulfillment.id })
            .from(schema.journeyStepsInFulfillment)
            .where(and(eq(schema.journeyStepsInFulfillment.journeyId, journeyId), eq(schema.journeyStepsInFulfillment.stepCode, code)));
        await dbModule.db.insert(schema.journeyPhotosInFulfillment).values({
            stepId: stepRow!.id,
            cloudinaryPublicId: `TEST/${marker}/${randomUUID()}`,
            secureUrl: 'https://example.com/arranged.jpg',
            caption: null,
            isPublic,
            uploadedBy,
        });
    }

    async function journeysOf(orderNumber: string) {
        const response = await request(app).get('/api/v1/admin/journeys').query({ search: orderNumber, limit: 50 }).set(admin());
        expect(response.status).toBe(200);
        return response.body.data as Array<{ id: string; status: string; floristName: string | null; currentStep: string | null; unitNumber: number }>;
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
        ids.customer = await userId(emails.customer);
        ids.florist = await userId(emails.florist);
        ids.florist2 = await userId(emails.florist2);
        await grantRole(await userId(emails.admin), 'ADMIN');
        await grantRole(ids.florist, 'FLORIST');
        await grantRole(ids.florist2, 'FLORIST');

        tokens.customer = await login(emails.customer);
        tokens.admin = await login(emails.admin);
        tokens.florist = await login(emails.florist);
        tokens.florist2 = await login(emails.florist2);

        const [product] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({ sku: `TEST-F-${marker}`, name: `TEST Product ${marker}`, slug: `test-fulfillment-${marker}`, description: 'TEST', sellingPrice: '350000.00', status: 'ACTIVE' })
            .returning({ id: schema.productsInCatalog.id });
        ids.product = product!.id;
        await dbModule.db.insert(schema.finishedGoodsInventoryInInventory).values({ productId: ids.product, onHandQty: 100, reservedQty: 0 });
    });

    /** Dọn toàn bộ dữ liệu TEST của bài này theo thứ tự khoá ngoại. */
    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        const orders = ids.customer
            ? await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(eq(schema.ordersInCommerce.userId, ids.customer))
            : [];
        const orderIds = orders.map((order) => order.id);

        if (orderIds.length) {
            const journeys = await db.select({ id: schema.flowerJourneysInFulfillment.id }).from(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.orderId, orderIds));
            const journeyIds = journeys.map((journey) => journey.id);
            if (journeyIds.length) {
                const stepRows = await db.select({ id: schema.journeyStepsInFulfillment.id }).from(schema.journeyStepsInFulfillment).where(inArray(schema.journeyStepsInFulfillment.journeyId, journeyIds));
                const stepIds = stepRows.map((row) => row.id);
                if (stepIds.length) {
                    await db.delete(schema.journeyPhotosInFulfillment).where(inArray(schema.journeyPhotosInFulfillment.stepId, stepIds));
                    await db.delete(schema.qualityChecksInFulfillment).where(inArray(schema.qualityChecksInFulfillment.stepId, stepIds));
                }
                await db.delete(schema.floristAssignmentsInFulfillment).where(inArray(schema.floristAssignmentsInFulfillment.journeyId, journeyIds));
                await db.delete(schema.journeyStepsInFulfillment).where(inArray(schema.journeyStepsInFulfillment.journeyId, journeyIds));
                await db.delete(schema.flowerJourneysInFulfillment).where(inArray(schema.flowerJourneysInFulfillment.id, journeyIds));
            }
            await db.delete(schema.inventoryReservationsInInventory).where(inArray(schema.inventoryReservationsInInventory.orderId, orderIds));
            await db.delete(schema.inventoryTransactionsInInventory).where(inArray(schema.inventoryTransactionsInInventory.referenceId, orderIds));
            await db.delete(schema.orderStatusHistoriesInCommerce).where(inArray(schema.orderStatusHistoriesInCommerce.orderId, orderIds));
            await db.delete(schema.orderItemsInCommerce).where(inArray(schema.orderItemsInCommerce.orderId, orderIds));
            await db.delete(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.id, orderIds));
        }
        if (ids.product) {
            await db.delete(schema.inventoryTransactionsInInventory).where(eq(schema.inventoryTransactionsInInventory.productId, ids.product));
            await db.delete(schema.finishedGoodsInventoryInInventory).where(eq(schema.finishedGoodsInventoryInInventory.productId, ids.product));
        }
        if (ids.product) await db.delete(schema.productsInCatalog).where(eq(schema.productsInCatalog.id, ids.product));
        const testUsers = await db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(inArray(schema.usersInIdentity.email, Object.values(emails)));
        if (testUsers.length) {
            const [adminRole] = await db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN'));
            const [floristRole] = await db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'FLORIST'));
            await db.delete(schema.userRolesInIdentity).where(inArray(schema.userRolesInIdentity.userId, testUsers.map((user) => user.id)));
            void adminRole;
            void floristRole;
        }
        await dbModule.pool.end();
    });

    it('xác nhận đơn tạo hành trình, florist làm đủ các bước, QC từ chối rồi duyệt, khách thấy ảnh công khai, đơn chỉ giao khi đã sẵn sàng', async () => {
        const order = await createOrder(2);

        expect((await journeysOf(order.orderNumber))).toHaveLength(0);
        expect((await setStatus(order.id, 'CONFIRMED')).status).toBe(200);
        const [first, second] = await journeysOf(order.orderNumber);
        expect(first).toMatchObject({ status: 'NOT_STARTED', floristName: null, currentStep: 'PREPARING' });
        expect(second).toBeDefined();

        // Chưa sẵn sàng thì không chuyển được sang đang giao
        expect((await setStatus(order.id, 'PROCESSING')).status).toBe(200);
        const blocked = await setStatus(order.id, 'SHIPPING');
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('JOURNEYS_NOT_READY');

        // Phân công: chỉ florist hợp lệ
        const invalid = await request(app).post(`/api/v1/admin/journeys/${first!.id}/assign`).set(admin()).send({ floristId: ids.customer });
        expect(invalid.status).toBe(422);
        expect(invalid.body.error.code).toBe('FLORIST_INVALID');
        const assigned = await request(app).post(`/api/v1/admin/journeys/${first!.id}/assign`).set(admin()).send({ floristId: ids.florist, note: 'Làm trước' });
        expect(assigned.status).toBe(200);
        expect(assigned.body.data.floristId).toBe(ids.florist);

        const florists = await request(app).get('/api/v1/admin/journeys/florists').set(admin());
        expect(florists.body.data.find((row: { id: string }) => row.id === ids.florist)).toMatchObject({ activeJourneys: 1 });

        // Florist chỉ thấy việc của mình
        const mine = await request(app).get('/api/v1/florist/journeys').set(auth(tokens.florist));
        expect(mine.body.data.map((row: { id: string }) => row.id)).toEqual([first!.id]);
        const other = await request(app).get('/api/v1/florist/journeys').set(auth(tokens.florist2));
        expect(other.body.data).toEqual([]);
        expect((await request(app).get(`/api/v1/florist/journeys/${first!.id}`).set(auth(tokens.florist2))).status).toBe(404);
        expect((await request(app).get('/api/v1/florist/journeys').set(auth(tokens.customer))).status).toBe(403);

        const base = '/api/v1/florist/journeys';
        expect((await step(base, first!.id, tokens.florist, 'PREPARING', 'complete')).status).toBe(409);
        expect((await step(base, first!.id, tokens.florist2, 'PREPARING', 'start')).status).toBe(404);
        expect((await step(base, first!.id, tokens.florist, 'PREPARING', 'start')).status).toBe(200);
        expect((await step(base, first!.id, tokens.florist, 'PREPARING', 'complete')).status).toBe(200);
        expect((await step(base, first!.id, tokens.florist, 'ARRANGING', 'start')).status).toBe(200);
        // Chưa có ảnh thành phẩm thì chưa hoàn thành được bước cắm hoa, và bước vẫn đang làm.
        const noPhoto = await step(base, first!.id, tokens.florist, 'ARRANGING', 'complete');
        expect(noPhoto.status).toBe(409);
        expect(noPhoto.body.error.code).toBe('PHOTO_REQUIRED');
        await addPhotoRow(first!.id, 'ARRANGING', ids.florist);
        const arranged = await step(base, first!.id, tokens.florist, 'ARRANGING', 'complete');
        expect(arranged.status).toBe(200);
        expect(arranged.body.data.status).toBe('QC_PENDING');

        // Florist không được bàn giao; QC chỉ admin (route không tồn tại cho florist)
        expect((await step(base, first!.id, tokens.florist, 'HANDOVER', 'complete')).status).toBe(403);
        expect((await request(app).post(`${base}/${first!.id}/qc`).set(auth(tokens.florist)).send({ result: 'APPROVED' })).status).toBe(404);

        // Ảnh: ghi thẳng DB (không gọi Cloudinary trong test), một công khai và một nội bộ
        const detailBefore = await request(app).get(`/api/v1/admin/journeys/${first!.id}`).set(admin());
        const prepStepId = detailBefore.body.data.steps.find((s: { code: string }) => s.code === 'PREPARING').id as string;
        await dbModule.db.insert(schema.journeyPhotosInFulfillment).values([
            { stepId: prepStepId, cloudinaryPublicId: `TEST/${marker}/public`, secureUrl: 'https://example.com/public.jpg', caption: 'Công khai', isPublic: true, uploadedBy: ids.florist },
            { stepId: prepStepId, cloudinaryPublicId: `TEST/${marker}/private`, secureUrl: 'https://example.com/private.jpg', caption: 'Nội bộ', isPublic: false, uploadedBy: ids.florist },
        ]);

        // QC: từ chối bắt buộc ghi chú
        const noRemarks = await request(app).post(`/api/v1/admin/journeys/${first!.id}/qc`).set(admin()).send({ result: 'REJECTED' });
        expect(noRemarks.status).toBe(422);
        const rejected = await request(app).post(`/api/v1/admin/journeys/${first!.id}/qc`).set(admin()).send({ result: 'REJECTED', remarks: 'Hoa lệch màu' });
        expect(rejected.status).toBe(200);
        expect(rejected.body.data.status).toBe('IN_PROGRESS');
        expect(rejected.body.data.steps.find((s: { code: string }) => s.code === 'ARRANGING').status).toBe('REWORK_REQUIRED');

        expect((await step(base, first!.id, tokens.florist, 'ARRANGING', 'start')).status).toBe(200);
        expect((await step(base, first!.id, tokens.florist, 'ARRANGING', 'complete')).status).toBe(200);
        const approved = await request(app).post(`/api/v1/admin/journeys/${first!.id}/qc`).set(admin()).send({ result: 'APPROVED' });
        expect(approved.status).toBe(200);
        expect(approved.body.data.qualityChecks.map((check: { attemptNumber: number; result: string }) => `${check.attemptNumber}:${check.result}`)).toEqual(['2:APPROVED', '1:REJECTED']);

        const ready = await step(base, first!.id, tokens.florist, 'READY', 'complete');
        expect(ready.status).toBe(200);
        expect(ready.body.data.status).toBe('READY');

        // Khách chỉ thấy ảnh công khai, không lộ tên florist
        const customerOrder = await request(app).get(`/api/v1/orders/${order.id}`).set(auth(tokens.customer));
        expect(customerOrder.status).toBe(200);
        expect(customerOrder.body.data.journeys).toHaveLength(2);
        const customerSteps = customerOrder.body.data.journeys.find((journey: { id: string }) => journey.id === first!.id).steps;
        const photos = customerSteps.find((s: { code: string }) => s.code === 'PREPARING').photos;
        expect(photos).toEqual([{ secureUrl: 'https://example.com/public.jpg', caption: 'Công khai' }]);
        expect(JSON.stringify(customerOrder.body.data.journeys)).not.toContain('florist');

        // Bó thứ hai do admin làm thay, rồi đơn mới được giao
        const adminBase = '/api/v1/admin/journeys';
        for (const [code, action] of [['PREPARING', 'start'], ['PREPARING', 'complete'], ['ARRANGING', 'start'], ['ARRANGING', 'complete']] as const) {
            if (code === 'ARRANGING' && action === 'complete') await addPhotoRow(second!.id, 'ARRANGING', ids.florist);
            expect((await step(adminBase, second!.id, tokens.admin, code, action)).status).toBe(200);
        }
        expect((await request(app).post(`${adminBase}/${second!.id}/qc`).set(admin()).send({ result: 'APPROVED' })).status).toBe(200);
        expect((await step(adminBase, second!.id, tokens.admin, 'READY', 'complete')).status).toBe(200);

        expect((await setStatus(order.id, 'SHIPPING')).status).toBe(200);

        // Bàn giao
        const handover = await step(adminBase, first!.id, tokens.admin, 'HANDOVER', 'complete');
        expect(handover.body.data.status).toBe('COMPLETED');
    }, 300_000);

    it('đổi và bỏ phân công, huỷ đơn thì hành trình bị huỷ và bỏ phân công', async () => {
        const order = await createOrder(1);
        expect((await setStatus(order.id, 'CONFIRMED')).status).toBe(200);
        const [journey] = await journeysOf(order.orderNumber);

        await request(app).post(`/api/v1/admin/journeys/${journey!.id}/assign`).set(admin()).send({ floristId: ids.florist });
        const reassigned = await request(app).post(`/api/v1/admin/journeys/${journey!.id}/assign`).set(admin()).send({ floristId: ids.florist2 });
        expect(reassigned.body.data.floristId).toBe(ids.florist2);

        const unassigned = await request(app).post(`/api/v1/admin/journeys/${journey!.id}/unassign`).set(admin());
        expect(unassigned.body.data.floristId).toBeNull();
        await request(app).post(`/api/v1/admin/journeys/${journey!.id}/assign`).set(admin()).send({ floristId: ids.florist });

        const cancelled = await setStatus(order.id, 'CANCELLED', 'Khách đổi ý');
        expect(cancelled.status).toBe(200);

        const [after] = await journeysOf(order.orderNumber);
        expect(after).toMatchObject({ status: 'CANCELLED', floristName: null });
        const blocked = await step('/api/v1/admin/journeys', journey!.id, tokens.admin, 'PREPARING', 'start');
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('INVALID_STEP_TRANSITION');
        const stillAssigned = await request(app).post(`/api/v1/admin/journeys/${journey!.id}/assign`).set(admin()).send({ floristId: ids.florist });
        expect(stillAssigned.status).toBe(409);
    }, 300_000);
});
