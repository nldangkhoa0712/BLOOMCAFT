import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Đặt mua bó hoa thiết kế bằng AI với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let aiModule: Awaited<typeof import('../../src/modules/designs/designs.ai')>;

    const marker = randomUUID();
    const color = `testcolor-${marker.slice(0, 8)}`;
    const password = 'Valid@Test123';
    const emails = {
        owner: `test.dorder.${marker}@bloomcraft.local`,
        other: `test.dorder2.${marker}@bloomcraft.local`,
        admin: `test.dadmin.${marker}@bloomcraft.local`,
    };
    const tokens = { owner: '', other: '', admin: '' };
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
    const proposal = (title: string, items: ReturnType<typeof item>[]) => ({ title, explanation: `TEST ${title}`, items });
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

    async function balance(ingredientId: string) {
        const [row] = await dbModule.db
            .select({ onHand: schema.inventoryBalancesInInventory.onHandQty, reserved: schema.inventoryBalancesInInventory.reservedQty })
            .from(schema.inventoryBalancesInInventory)
            .where(eq(schema.inventoryBalancesInInventory.ingredientId, ingredientId));
        return { onHand: Number(row!.onHand), reserved: Number(row!.reserved) };
    }

    async function setStock(ingredientId: string, onHand: string) {
        await dbModule.db
            .update(schema.inventoryBalancesInInventory)
            .set({ onHandQty: onHand })
            .where(eq(schema.inventoryBalancesInInventory.ingredientId, ingredientId));
    }

    /** Tạo thiết kế với các phương án cho trước và chốt phương án đầu tiên. */
    async function createSelectedDesign(items: ReturnType<typeof item>[], select = true) {
        proposals = [proposal('Bó thử', items)];
        const created = await request(app)
            .post('/api/v1/designs')
            .set(auth(tokens.owner))
            .send({ prompt: 'TEST bó hoa tặng mẹ tông nhẹ nhàng', budget: 900000, colors: [color] });
        expect(created.status).toBe(201);
        const designId = created.body.data.id as string;
        const versionId = created.body.data.versions[0].id as string;
        if (select) {
            const selected = await request(app).post(`/api/v1/designs/${designId}/versions/${versionId}/select`).set(auth(tokens.owner));
            expect(selected.status).toBe(200);
        }
        return { designId, versionId };
    }

    /** Admin làm thay florist để đưa mọi hành trình của đơn tới `READY`. */
    async function makeJourneysReady(orderNumber: string) {
        const list = await request(app).get('/api/v1/admin/journeys').query({ search: orderNumber }).set(auth(tokens.admin));
        expect(list.status).toBe(200);
        for (const journey of list.body.data as Array<{ id: string }>) {
            const base = `/api/v1/admin/journeys/${journey.id}`;
            for (const [code, action] of [['PREPARING', 'start'], ['PREPARING', 'complete'], ['ARRANGING', 'start'], ['ARRANGING', 'complete']] as const) {
                if (code === 'ARRANGING' && action === 'complete') {
                    // Hoàn thành bước cắm hoa đòi có ảnh thành phẩm; ghi thẳng DB vì test không gọi Cloudinary.
                    const [arranging] = await dbModule.db
                        .select({ id: schema.journeyStepsInFulfillment.id })
                        .from(schema.journeyStepsInFulfillment)
                        .where(and(eq(schema.journeyStepsInFulfillment.journeyId, journey.id), eq(schema.journeyStepsInFulfillment.stepCode, 'ARRANGING')));
                    const [adminUser] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, emails.admin));
                    await dbModule.db.insert(schema.journeyPhotosInFulfillment).values({
                        stepId: arranging!.id,
                        cloudinaryPublicId: `TEST/${marker}/${journey.id}`,
                        secureUrl: 'https://example.com/arranged.jpg',
                        isPublic: false,
                        uploadedBy: adminUser!.id,
                    });
                }
                expect((await request(app).post(`${base}/steps/${code}/${action}`).set(auth(tokens.admin)).send({})).status).toBe(200);
            }
            expect((await request(app).post(`${base}/qc`).set(auth(tokens.admin)).send({ result: 'APPROVED' })).status).toBe(200);
            expect((await request(app).post(`${base}/steps/READY/complete`).set(auth(tokens.admin)).send({})).status).toBe(200);
        }
    }

    const orderBody = (designId: string, versionId: string) => ({
        designId,
        versionId,
        address,
        saveAddress: false,
        deliveryDate: deliveryDate(),
    });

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
                { code: `TEST-OF-${marker}`.slice(0, 50), name: `TEST Hoa ${marker}`, ingredientType: 'FLOWER', color, unit: 'cành', unitCost: '10000.00' },
                { code: `TEST-OW-${marker}`.slice(0, 50), name: `TEST Giấy ${marker}`, ingredientType: 'WRAPPING', color, unit: 'tờ', unitCost: '5000.00' },
            ])
            .returning({ id: schema.ingredientsInInventory.id });
        flowerId = flower!.id;
        wrapId = wrap!.id;
        await dbModule.db.insert(schema.inventoryBalancesInInventory).values([
            { ingredientId: flowerId, onHandQty: '100.000', reservedQty: '0.000' },
            { ingredientId: wrapId, onHandQty: '50.000', reservedQty: '0.000' },
        ]);

        await Promise.all(Object.values(emails).map(register));
        // Cấp role ADMIN cho tài khoản quản trị TEST rồi đăng nhập lại để token mang role mới.
        const [adminUser] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, emails.admin));
        const [adminRole] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN'));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: adminUser!.id, roleId: adminRole!.id });

        tokens.owner = await login(emails.owner);
        tokens.other = await login(emails.other);
        tokens.admin = await login(emails.admin);
    });

    /** Dọn toàn bộ dữ liệu TEST của bài này: nguyên liệu TEST còn hoạt động sẽ lọt vào gợi ý của khách thật. */
    afterAll(async () => {
        if (!dbModule) return;
        aiModule?.setAiProviderForTests(undefined);
        const { db } = dbModule;
        const users = await db
            .select({ id: schema.usersInIdentity.id })
            .from(schema.usersInIdentity)
            .where(inArray(schema.usersInIdentity.email, Object.values(emails)));
        const userIds = users.map((user) => user.id);

        if (userIds.length) {
            const orders = await db.select({ id: schema.ordersInCommerce.id }).from(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.userId, userIds));
            const orderIds = orders.map((order) => order.id);
            if (orderIds.length) {
                // Xác nhận đơn tạo hành trình hoa: xoá trước khi xoá dòng đơn.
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
            await db.delete(schema.userRolesInIdentity).where(and(inArray(schema.userRolesInIdentity.userId, userIds), eq(schema.userRolesInIdentity.roleId, (await db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN')))[0]!.id)));
        }
        if (flowerId && wrapId) {
            await db.delete(schema.inventoryTransactionsInInventory).where(inArray(schema.inventoryTransactionsInInventory.ingredientId, [flowerId, wrapId]));
            await db.delete(schema.inventoryBalancesInInventory).where(inArray(schema.inventoryBalancesInInventory.ingredientId, [flowerId, wrapId]));
            await db.delete(schema.ingredientsInInventory).where(inArray(schema.ingredientsInInventory.id, [flowerId, wrapId]));
        }
        await dbModule.pool.end();
    });

    it('báo giá, đặt mua giữ chỗ nguyên liệu, chặn đặt trùng, huỷ thì trả tồn, đặt lại và xuất kho khi giao', async () => {
        const { designId, versionId } = await createSelectedDesign([item(flowerId, 10), item(wrapId, 2.5)]);

        const quote = await request(app).get('/api/v1/orders/design-quote').query({ designId, versionId }).set(auth(tokens.owner));
        expect(quote.status).toBe(200);
        // (10 x 10.000 + 2,5 x 5.000 + công 50.000) x 1,3 = 211.250 -> 212.000; ship 30.000 vì dưới 500.000
        expect(quote.body.data).toMatchObject({ price: '212000.00', shippingFee: '30000.00', totalAmount: '242000.00', hasIssues: false });
        expect(quote.body.data.ingredients).toHaveLength(2);

        const created = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(designId, versionId));
        expect(created.status).toBe(201);
        const order = created.body.data;
        expect(order).toMatchObject({ status: 'PENDING', subtotal: '212000.00', totalAmount: '242000.00' });
        expect(order.items).toHaveLength(1);
        expect(order.items[0]).toMatchObject({ itemType: 'CUSTOM', productId: null, designId, quantity: 1 });
        expect(order.items[0].ingredients).toHaveLength(2);

        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 10 });
        expect(await balance(wrapId)).toEqual({ onHand: 50, reserved: 2.5 });

        const duplicate = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(designId, versionId));
        expect(duplicate.status).toBe(409);
        expect(duplicate.body.error.code).toBe('DESIGN_ALREADY_ORDERED');
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 10 });

        const detail = await request(app).get(`/api/v1/designs/${designId}`).set(auth(tokens.owner));
        expect(detail.body.data.versions[0].order).toMatchObject({ id: order.id, orderNumber: order.orderNumber });

        const cancelled = await request(app).post(`/api/v1/orders/${order.id}/cancel`).set(auth(tokens.owner)).send({});
        expect(cancelled.status).toBe(200);
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 0 });
        expect(await balance(wrapId)).toEqual({ onHand: 50, reserved: 0 });

        // Đã huỷ thì đặt lại được
        const again = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(designId, versionId));
        expect(again.status).toBe(201);
        const orderId = again.body.data.id as string;
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 10 });

        for (const status of ['CONFIRMED', 'PROCESSING'] as const) {
            const changed = await request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth(tokens.admin)).send({ status });
            expect(changed.status).toBe(200);
        }
        // Xác nhận đơn tạo hành trình hoa; phải làm xong (sẵn sàng) mới được chuyển sang đang giao.
        const early = await request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth(tokens.admin)).send({ status: 'SHIPPING' });
        expect(early.status).toBe(409);
        expect(early.body.error.code).toBe('JOURNEYS_NOT_READY');
        await makeJourneysReady(again.body.data.orderNumber as string);
        const shipped = await request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth(tokens.admin)).send({ status: 'SHIPPING' });
        expect(shipped.status).toBe(200);
        // Xuất kho khi giao: trừ tồn thực tế và bỏ giữ chỗ
        expect(await balance(flowerId)).toEqual({ onHand: 90, reserved: 0 });
        expect(await balance(wrapId)).toEqual({ onHand: 47.5, reserved: 0 });

        const adminDetail = await request(app).get(`/api/v1/admin/orders/${orderId}`).set(auth(tokens.admin));
        expect(adminDetail.status).toBe(200);
        expect(adminDetail.body.data.items[0]).toMatchObject({ itemType: 'CUSTOM' });
        expect(adminDetail.body.data.items[0].ingredients).toHaveLength(2);

        const transactions = await dbModule.db
            .select({ ingredientId: schema.inventoryTransactionsInInventory.ingredientId, delta: schema.inventoryTransactionsInInventory.quantityDelta, type: schema.inventoryTransactionsInInventory.transactionType })
            .from(schema.inventoryTransactionsInInventory)
            .where(eq(schema.inventoryTransactionsInInventory.referenceId, orderId));
        expect(transactions).toHaveLength(2);
        expect(transactions.every((row) => row.type === 'OUT')).toBe(true);
        expect(transactions.map((row) => Number(row.delta)).sort((a, b) => a - b)).toEqual([-10, -2.5]);
    }, 180_000);

    it('từ chối khi nguyên liệu không còn đủ lúc đặt, và chưa chốt phương án hoặc thiết kế của người khác thì không đặt được', async () => {
        const { designId, versionId } = await createSelectedDesign([item(flowerId, 20)]);

        await setStock(flowerId, '5.000');
        try {
            const quote = await request(app).get('/api/v1/orders/design-quote').query({ designId, versionId }).set(auth(tokens.owner));
            expect(quote.body.data).toMatchObject({ hasIssues: true });
            expect(quote.body.data.issues[0]).toMatchObject({ ingredientId: flowerId, status: 'INSUFFICIENT' });

            const blocked = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(designId, versionId));
            expect(blocked.status).toBe(409);
            expect(blocked.body.error.code).toBe('INSUFFICIENT_INGREDIENTS');
            expect(await balance(flowerId)).toMatchObject({ reserved: 0 });
        } finally {
            await setStock(flowerId, '100.000');
        }

        const notSelected = await createSelectedDesign([item(flowerId, 3)], false);
        const unchosen = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(notSelected.designId, notSelected.versionId));
        expect(unchosen.status).toBe(409);
        expect(unchosen.body.error.code).toBe('VERSION_NOT_SELECTED');

        const foreign = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.other)).send(orderBody(designId, versionId));
        expect(foreign.status).toBe(404);
        expect(foreign.body.error.code).toBe('DESIGN_NOT_FOUND');
    }, 180_000);
});
