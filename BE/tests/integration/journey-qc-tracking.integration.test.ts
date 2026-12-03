import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(() => ({ deleted: [] as string[], counter: 0 }));

// Không gọi Cloudinary thật: upload trả URL giả, xoá chỉ ghi lại public_id đã bị xoá.
vi.mock('../../src/utils/image-storage', async (importOriginal) => {
    const original = await importOriginal<typeof import('../../src/utils/image-storage')>();
    return {
        ...original,
        uploadJourneyPhoto: async () => {
            stored.counter += 1;
            const publicId = `TEST/week7/${Date.now()}-${stored.counter}`;
            return { publicId, secureUrl: `https://example.com/${publicId}.jpg` };
        },
        deleteJourneyPhoto: async (publicId: string) => {
            stored.deleted.push(publicId);
        },
    };
});

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Hành trình hoa: tiêu thụ lúc sản xuất, ảnh, QC, rework và khách theo dõi với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let aiModule: Awaited<typeof import('../../src/modules/designs/designs.ai')>;

    const marker = randomUUID();
    const color = `testcolor-${marker.slice(0, 8)}`;
    const password = 'Valid@Test123';
    const emails = {
        owner: `test.w7own.${marker}@bloomcraft.local`,
        admin: `test.w7adm.${marker}@bloomcraft.local`,
        florist: `test.w7fl1.${marker}@bloomcraft.local`,
        florist2: `test.w7fl2.${marker}@bloomcraft.local`,
    };
    const tokens = { owner: '', admin: '', florist: '', florist2: '' };
    const ids = { florist: '', florist2: '', admin: '' };
    let flowerId = '';
    let wrapId = '';
    let proposals: unknown[] = [];

    const fakeProvider = {
        modelName: 'fake-model',
        async completeJson({ system }: { system: string }) {
            if (system.includes('phân tích yêu cầu')) {
                return JSON.stringify({ colors: [color], style: null, occasion: null, recipient: null, budgetVnd: null, keywords: [] });
            }
            return JSON.stringify({ proposals });
        },
    };

    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
    const item = (ingredientId: string, quantity: number) => ({ ingredientId, quantity });
    const deliveryDate = () => new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const address = { recipientName: 'TEST Người nhận', recipientPhone: '0901234567', province: 'TP. Hồ Chí Minh', addressLine: '1 Test' };

    async function register(email: string): Promise<void> {
        const response = await request(app).post('/api/v1/identity/register').send({ email, password, fullName: `TEST ${marker}` });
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

    async function balance(ingredientId: string) {
        const [row] = await dbModule.db
            .select({ onHand: schema.inventoryBalancesInInventory.onHandQty, reserved: schema.inventoryBalancesInInventory.reservedQty })
            .from(schema.inventoryBalancesInInventory)
            .where(eq(schema.inventoryBalancesInInventory.ingredientId, ingredientId));
        return { onHand: Number(row!.onHand), reserved: Number(row!.reserved) };
    }

    async function ledgerOf(orderId: string) {
        return dbModule.db
            .select({ type: schema.inventoryTransactionsInInventory.transactionType, delta: schema.inventoryTransactionsInInventory.quantityDelta })
            .from(schema.inventoryTransactionsInInventory)
            .where(eq(schema.inventoryTransactionsInInventory.referenceId, orderId));
    }

    async function reservationStatuses(orderId: string) {
        const rows = await dbModule.db
            .select({ status: schema.inventoryReservationsInInventory.status })
            .from(schema.inventoryReservationsInInventory)
            .where(eq(schema.inventoryReservationsInInventory.orderId, orderId));
        return rows.map((row) => row.status).sort();
    }

    /** Khách đặt đơn custom (hoa 10 + giấy 2,5), admin xác nhận, phân công florist. */
    async function placeConfirmedAssignedOrder() {
        proposals = [{ title: 'Bó thử', explanation: 'TEST Bó thử', items: [item(flowerId, 10), item(wrapId, 2.5)] }];
        const created = await request(app).post('/api/v1/designs').set(auth(tokens.owner)).send({ prompt: 'TEST bó hoa tặng mẹ tông nhẹ nhàng', budget: 900000, colors: [color] });
        expect(created.status).toBe(201);
        const designId = created.body.data.id as string;
        const versionId = created.body.data.versions[0].id as string;
        expect((await request(app).post(`/api/v1/designs/${designId}/versions/${versionId}/select`).set(auth(tokens.owner))).status).toBe(200);

        const order = await request(app)
            .post('/api/v1/orders/from-design')
            .set(auth(tokens.owner))
            .send({ designId, versionId, address, saveAddress: false, deliveryDate: deliveryDate() });
        expect(order.status).toBe(201);
        const orderId = order.body.data.id as string;
        const orderNumber = order.body.data.orderNumber as string;

        expect((await setStatus(orderId, 'CONFIRMED')).status).toBe(200);
        const list = await request(app).get('/api/v1/admin/journeys').query({ search: orderNumber }).set(auth(tokens.admin));
        const journeyId = list.body.data[0].id as string;
        expect((await request(app).post(`/api/v1/admin/journeys/${journeyId}/assign`).set(auth(tokens.admin)).send({ floristId: ids.florist })).status).toBe(200);
        return { orderId, orderNumber, journeyId };
    }

    const setStatus = (orderId: string, status: string) =>
        request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth(tokens.admin)).send({ status, ...(status === 'CANCELLED' ? { reason: 'TEST huỷ đơn' } : {}) });

    const florist = (token: string, journeyId: string) => `/api/v1/florist/journeys/${journeyId}`;
    const step = (token: string, journeyId: string, code: string, action: 'start' | 'complete') =>
        request(app).post(`${florist(token, journeyId)}/steps/${code}/${action}`).set(auth(token)).send({});
    const upload = (token: string, journeyId: string, code: string, isPublic: boolean) =>
        request(app)
            .post(`${florist(token, journeyId)}/steps/${code}/photos`)
            .set(auth(token))
            .field('isPublic', String(isPublic))
            .attach('image', Buffer.from('x'), { filename: 'a.png', contentType: 'image/png' });
    const qc = (journeyId: string, body: Record<string, unknown>) =>
        request(app).post(`/api/v1/admin/journeys/${journeyId}/qc`).set(auth(tokens.admin)).send(body);

    const photosOf = (detail: { body: { data: { steps: Array<{ code: string; photos: Array<{ id: string; secureUrl: string; isPublic: boolean }> }> } } }, code: string) =>
        detail.body.data.steps.find((entry) => entry.code === code)!.photos;

    async function adminOrder(orderId: string) {
        const response = await request(app).get(`/api/v1/admin/orders/${orderId}`).set(auth(tokens.admin));
        expect(response.status).toBe(200);
        return response.body.data as { status: string; history: Array<{ toStatus: string; reason: string | null }> };
    }

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        const [appModule, loadedDb, loadedSchema, loadedAi] = await Promise.all([
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
            import('../../src/modules/designs/designs.ai'),
        ]);
        app = appModule.default;
        dbModule = loadedDb;
        schema = loadedSchema;
        aiModule = loadedAi;
        aiModule.setAiProviderForTests(fakeProvider);

        const [flower, wrap] = await dbModule.db
            .insert(schema.ingredientsInInventory)
            .values([
                { code: `TEST-W7F-${marker}`.slice(0, 50), name: `TEST Hoa ${marker}`, ingredientType: 'FLOWER', color, unit: 'cành', unitCost: '10000.00' },
                { code: `TEST-W7W-${marker}`.slice(0, 50), name: `TEST Giấy ${marker}`, ingredientType: 'WRAPPING', color, unit: 'tờ', unitCost: '5000.00' },
            ])
            .returning({ id: schema.ingredientsInInventory.id });
        flowerId = flower!.id;
        wrapId = wrap!.id;
        await dbModule.db.insert(schema.inventoryBalancesInInventory).values([
            { ingredientId: flowerId, onHandQty: '100.000', reservedQty: '0.000' },
            { ingredientId: wrapId, onHandQty: '50.000', reservedQty: '0.000' },
        ]);

        await Promise.all(Object.values(emails).map(register));
        ids.admin = await userId(emails.admin);
        ids.florist = await userId(emails.florist);
        ids.florist2 = await userId(emails.florist2);
        await grantRole(ids.admin, 'ADMIN');
        await grantRole(ids.florist, 'FLORIST');
        await grantRole(ids.florist2, 'FLORIST');
        tokens.owner = await login(emails.owner);
        tokens.admin = await login(emails.admin);
        tokens.florist = await login(emails.florist);
        tokens.florist2 = await login(emails.florist2);
    });

    /** Dọn toàn bộ dữ liệu TEST của bài này theo thứ tự khoá ngoại. */
    afterAll(async () => {
        if (!dbModule) return;
        aiModule?.setAiProviderForTests(undefined);
        const { db } = dbModule;
        const users = await db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(inArray(schema.usersInIdentity.email, Object.values(emails)));
        const userIds = users.map((user) => user.id);

        if (userIds.length) {
            const orders = await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.userId, userIds));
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

            const designs = await db.select({ id: schema.bouquetDesignsInAiDesigner.id }).from(schema.bouquetDesignsInAiDesigner).where(inArray(schema.bouquetDesignsInAiDesigner.userId, userIds));
            const designIds = designs.map((design) => design.id);
            if (designIds.length) {
                const versions = await db.select({ recipeId: schema.bouquetDesignVersionsInAiDesigner.recipeId }).from(schema.bouquetDesignVersionsInAiDesigner).where(inArray(schema.bouquetDesignVersionsInAiDesigner.designId, designIds));
                const recipeIds = versions.map((version) => version.recipeId).filter((id): id is string => id !== null);
                await db.delete(schema.aiGenerationLogsInAiDesigner).where(inArray(schema.aiGenerationLogsInAiDesigner.designId, designIds));
                await db.delete(schema.bouquetDesignVersionsInAiDesigner).where(inArray(schema.bouquetDesignVersionsInAiDesigner.designId, designIds));
                if (recipeIds.length) {
                    await db.delete(schema.bouquetRecipeItemsInInventory).where(inArray(schema.bouquetRecipeItemsInInventory.recipeId, recipeIds));
                    await db.delete(schema.bouquetRecipesInInventory).where(inArray(schema.bouquetRecipesInInventory.id, recipeIds));
                }
                await db.delete(schema.bouquetDesignsInAiDesigner).where(inArray(schema.bouquetDesignsInAiDesigner.id, designIds));
            }

            const roles = await db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(inArray(schema.rolesInIdentity.code, ['ADMIN', 'FLORIST']));
            await db.delete(schema.userRolesInIdentity).where(and(inArray(schema.userRolesInIdentity.userId, userIds), inArray(schema.userRolesInIdentity.roleId, roles.map((role) => role.id))));
        }
        if (flowerId && wrapId) {
            await db.delete(schema.inventoryTransactionsInInventory).where(inArray(schema.inventoryTransactionsInInventory.ingredientId, [flowerId, wrapId]));
            await db.delete(schema.inventoryBalancesInInventory).where(inArray(schema.inventoryBalancesInInventory.ingredientId, [flowerId, wrapId]));
            await db.delete(schema.ingredientsInInventory).where(inArray(schema.ingredientsInInventory.id, [flowerId, wrapId]));
        }
        await dbModule.pool.end();
    });

    it('sản xuất tiêu thụ nguyên liệu đúng một lần, đơn tự sang PROCESSING, ảnh thành phẩm bắt buộc, QC từ chối rồi làm lại, khách chỉ thấy ảnh công khai', async () => {
        const { orderId, journeyId } = await placeConfirmedAssignedOrder();
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 10 });
        expect((await adminOrder(orderId)).status).toBe('CONFIRMED');

        // Bước đầu tiên bắt đầu thì đơn sang PROCESSING và ghi lịch sử.
        expect((await step(tokens.florist, journeyId, 'PREPARING', 'start')).status).toBe(200);
        const started = await adminOrder(orderId);
        expect(started.status).toBe('PROCESSING');
        expect(started.history.some((entry) => entry.toStatus === 'PROCESSING' && entry.reason === 'Bắt đầu làm hoa (bó 1)')).toBe(true);
        // Chưa hoàn thành PREPARING thì chưa tiêu thụ gì.
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 10 });

        // Hoàn thành PREPARING: xuất kho nguyên liệu ngay lúc sản xuất.
        expect((await step(tokens.florist, journeyId, 'PREPARING', 'complete')).status).toBe(200);
        expect(await balance(flowerId)).toEqual({ onHand: 90, reserved: 0 });
        expect(await balance(wrapId)).toEqual({ onHand: 47.5, reserved: 0 });
        expect(await reservationStatuses(orderId)).toEqual(['CONSUMED', 'CONSUMED']);
        const ledger = await ledgerOf(orderId);
        expect(ledger.map((row) => row.type)).toEqual(['OUT', 'OUT']);
        expect(ledger.map((row) => Number(row.delta)).sort((a, b) => a - b)).toEqual([-10, -2.5]);

        // Hoàn thành lại bị từ chối, tồn và sổ kho không đổi.
        const again = await step(tokens.florist, journeyId, 'PREPARING', 'complete');
        expect(again.status).toBe(409);
        expect(again.body.error.code).toBe('INVALID_STEP_TRANSITION');
        expect(await balance(flowerId)).toEqual({ onHand: 90, reserved: 0 });
        expect(await ledgerOf(orderId)).toHaveLength(2);

        // ARRANGING: chưa có ảnh thành phẩm thì không hoàn thành được.
        expect((await step(tokens.florist, journeyId, 'ARRANGING', 'start')).status).toBe(200);
        const noPhoto = await step(tokens.florist, journeyId, 'ARRANGING', 'complete');
        expect(noPhoto.status).toBe(409);
        expect(noPhoto.body.error.code).toBe('PHOTO_REQUIRED');

        // Ảnh tải qua API (Cloudinary được giả lập): một ảnh công khai và một ảnh nội bộ.
        const publicUpload = await upload(tokens.florist, journeyId, 'ARRANGING', true);
        expect(publicUpload.status).toBe(201);
        const privateUpload = await upload(tokens.florist, journeyId, 'ARRANGING', false);
        expect(privateUpload.status).toBe(201);
        const photos = photosOf(privateUpload, 'ARRANGING');
        const publicPhoto = photos.find((photo) => photo.isPublic)!;
        const privatePhoto = photos.find((photo) => !photo.isPublic)!;

        // Đổi cờ công khai: florist khác không đụng được ảnh này.
        const hidden = await request(app).patch(`${florist(tokens.florist, journeyId)}/photos/${publicPhoto.id}`).set(auth(tokens.florist)).send({ isPublic: false });
        expect(hidden.status).toBe(200);
        expect(photosOf(hidden, 'ARRANGING').find((photo) => photo.id === publicPhoto.id)!.isPublic).toBe(false);
        expect((await request(app).patch(`${florist(tokens.florist2, journeyId)}/photos/${publicPhoto.id}`).set(auth(tokens.florist2)).send({ isPublic: true })).status).toBe(404);
        expect((await request(app).delete(`${florist(tokens.florist2, journeyId)}/photos/${publicPhoto.id}`).set(auth(tokens.florist2))).status).toBe(404);
        const shown = await request(app).patch(`${florist(tokens.florist, journeyId)}/photos/${publicPhoto.id}`).set(auth(tokens.florist)).send({ isPublic: true });
        expect(shown.status).toBe(200);

        // Hoàn thành ARRANGING, chưa QC duyệt thì không READY được (cả florist lẫn admin).
        const arranged = await step(tokens.florist, journeyId, 'ARRANGING', 'complete');
        expect(arranged.status).toBe(200);
        expect(arranged.body.data.status).toBe('QC_PENDING');
        const earlyReady = await step(tokens.florist, journeyId, 'READY', 'complete');
        expect(earlyReady.status).toBe(409);
        expect((await request(app).post(`/api/v1/admin/journeys/${journeyId}/steps/READY/complete`).set(auth(tokens.admin)).send({})).status).toBe(409);

        // QC từ chối bắt buộc lý do (cả chuỗi chỉ có khoảng trắng); có lý do thì bước cắm hoa phải làm lại.
        expect((await qc(journeyId, { result: 'REJECTED' })).status).toBe(422);
        expect((await qc(journeyId, { result: 'REJECTED', remarks: '   ' })).status).toBe(422);
        const rejected = await qc(journeyId, { result: 'REJECTED', remarks: 'Hoa lệch màu' });
        expect(rejected.status).toBe(200);
        expect(rejected.body.data.steps.find((entry: { code: string }) => entry.code === 'ARRANGING').status).toBe('REWORK_REQUIRED');
        expect((await adminOrder(orderId)).history.some((entry) => entry.reason?.includes('không đạt') && entry.reason.includes('Hoa lệch màu'))).toBe(true);

        // Khách theo dõi: không lộ "cần làm lại", lý do QC hay ảnh nội bộ.
        const customerView = await request(app).get(`/api/v1/orders/${orderId}`).set(auth(tokens.owner));
        expect(customerView.status).toBe(200);
        const customerJson = JSON.stringify(customerView.body.data.journeys);
        expect(customerView.body.data.journeys[0].steps.find((entry: { code: string }) => entry.code === 'ARRANGING').status).toBe('IN_PROGRESS');
        expect(customerJson).not.toContain('REWORK_REQUIRED');
        expect(customerJson).not.toContain('Hoa lệch màu');
        expect(customerJson).toContain(publicPhoto.secureUrl);
        expect(customerJson).not.toContain(privatePhoto.secureUrl);

        // Làm lại: xoá hết ảnh cũ thì phải có ảnh mới mới hoàn thành được; ảnh bị xoá cũng bị xoá trên Cloudinary.
        for (const photo of [publicPhoto, privatePhoto]) {
            const removed = await request(app).delete(`${florist(tokens.florist, journeyId)}/photos/${photo.id}`).set(auth(tokens.florist));
            expect(removed.status).toBe(200);
        }
        expect(stored.deleted.length).toBeGreaterThanOrEqual(2);
        expect((await step(tokens.florist, journeyId, 'ARRANGING', 'start')).status).toBe(200);
        expect((await step(tokens.florist, journeyId, 'ARRANGING', 'complete')).body.error.code).toBe('PHOTO_REQUIRED');
        const reUpload = await upload(tokens.florist, journeyId, 'ARRANGING', true);
        expect(reUpload.status).toBe(201);
        const finalPhoto = photosOf(reUpload, 'ARRANGING')[0]!;
        expect((await step(tokens.florist, journeyId, 'ARRANGING', 'complete')).status).toBe(200);

        // QC duyệt; sau đó florist không xoá được ảnh thành phẩm, admin xoá được ảnh ở bước khác.
        expect((await qc(journeyId, { result: 'APPROVED' })).status).toBe(200);
        expect((await request(app).delete(`${florist(tokens.florist, journeyId)}/photos/${finalPhoto.id}`).set(auth(tokens.florist))).status).toBe(403);

        // Giới hạn số ảnh mỗi bước.
        for (let index = 0; index < 10; index += 1) {
            expect((await upload(tokens.florist, journeyId, 'READY', false)).status).toBe(201);
        }
        const overLimit = await upload(tokens.florist, journeyId, 'READY', false);
        expect(overLimit.status).toBe(409);
        expect(overLimit.body.error.code).toBe('PHOTO_LIMIT_REACHED');

        const ready = await step(tokens.florist, journeyId, 'READY', 'complete');
        expect(ready.status).toBe(200);
        expect(ready.body.data.status).toBe('READY');
        const history = (await adminOrder(orderId)).history.map((entry) => entry.reason ?? '');
        expect(history).toContain('Bó 1: kiểm tra chất lượng đạt');
        expect(history).toContain('Bó 1 đã sẵn sàng giao');

        // Giao hàng: SHIPPING không xuất kho lần hai (nguyên liệu đã xuất lúc sản xuất) và không bị chặn nhầm.
        const shipped = await setStatus(orderId, 'SHIPPING');
        expect(shipped.status).toBe(200);
        expect(await balance(flowerId)).toEqual({ onHand: 90, reserved: 0 });
        expect(await balance(wrapId)).toEqual({ onHand: 47.5, reserved: 0 });
        expect(await ledgerOf(orderId)).toHaveLength(2);
        expect(await reservationStatuses(orderId)).toEqual(['CONSUMED', 'CONSUMED']);

        // Bàn giao xong thì không đổi ảnh được nữa.
        const handover = await request(app).post(`/api/v1/admin/journeys/${journeyId}/steps/HANDOVER/complete`).set(auth(tokens.admin)).send({});
        expect(handover.status).toBe(200);
        expect(handover.body.data.status).toBe('COMPLETED');
        const closed = await request(app).patch(`${florist(tokens.florist, journeyId)}/photos/${finalPhoto.id}`).set(auth(tokens.florist)).send({ isPublic: false });
        expect(closed.status).toBe(409);
        expect(closed.body.error.code).toBe('JOURNEY_CLOSED');
    }, 600_000);

    it('tồn lệch lúc sản xuất thì chặn hoàn thành PREPARING và không ghi gì; huỷ đơn sau khi tiêu thụ không trả nguyên liệu; CHECK DB lý do QC', async () => {
        const { orderId, journeyId } = await placeConfirmedAssignedOrder();
        expect((await step(tokens.florist, journeyId, 'PREPARING', 'start')).status).toBe(200);

        // Tồn thực tế thấp hơn số cần: không thể xuất kho.
        await dbModule.db.update(schema.inventoryBalancesInInventory).set({ onHandQty: '5.000', reservedQty: '5.000' }).where(eq(schema.inventoryBalancesInInventory.ingredientId, flowerId));
        try {
            const blocked = await step(tokens.florist, journeyId, 'PREPARING', 'complete');
            expect(blocked.status).toBe(409);
            expect(blocked.body.error.code).toBe('INVENTORY_MISMATCH');
            expect(blocked.body.error.details.ingredientId).toBe(flowerId);
            // Không ghi gì: bước vẫn đang làm, reservation còn ACTIVE, sổ kho trống, tồn không đổi.
            const detail = await request(app).get(`${florist(tokens.florist, journeyId)}`).set(auth(tokens.florist));
            expect(detail.body.data.steps.find((entry: { code: string }) => entry.code === 'PREPARING').status).toBe('IN_PROGRESS');
            expect(await reservationStatuses(orderId)).toEqual(['ACTIVE', 'ACTIVE']);
            expect(await ledgerOf(orderId)).toHaveLength(0);
            expect(await balance(flowerId)).toEqual({ onHand: 5, reserved: 5 });
        } finally {
            await dbModule.db.update(schema.inventoryBalancesInInventory).set({ onHandQty: '100.000', reservedQty: '10.000' }).where(eq(schema.inventoryBalancesInInventory.ingredientId, flowerId));
        }

        // Tồn đã đủ thì hoàn thành được.
        expect((await step(tokens.florist, journeyId, 'PREPARING', 'complete')).status).toBe(200);
        expect(await balance(flowerId)).toEqual({ onHand: 90, reserved: 0 });

        // Huỷ đơn sau khi đã tiêu thụ: nguyên liệu không tự hồi về tồn (hoa đã cắm), reservation vẫn CONSUMED.
        expect((await setStatus(orderId, 'CANCELLED')).status).toBe(200);
        expect(await balance(flowerId)).toEqual({ onHand: 90, reserved: 0 });
        expect(await balance(wrapId)).toEqual({ onHand: 45, reserved: 0 });
        expect(await reservationStatuses(orderId)).toEqual(['CONSUMED', 'CONSUMED']);

        // Ràng buộc DB: từ chối QC bắt buộc có lý do không rỗng, dù bỏ qua tầng API.
        const [qcStep] = await dbModule.db
            .select({ id: schema.journeyStepsInFulfillment.id })
            .from(schema.journeyStepsInFulfillment)
            .where(and(eq(schema.journeyStepsInFulfillment.journeyId, journeyId), eq(schema.journeyStepsInFulfillment.stepCode, 'QC')));
        for (const remarks of [null, '   ']) {
            await expect(
                dbModule.db.insert(schema.qualityChecksInFulfillment).values({ stepId: qcStep!.id, reviewerId: ids.admin, result: 'REJECTED', remarks, attemptNumber: 99 }),
            ).rejects.toThrow();
        }
    }, 600_000);
});
