import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Đơn custom từ thiết kế AI: snapshot, giữ chỗ, phân công florist và phân quyền với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let aiModule: Awaited<typeof import('../../src/modules/designs/designs.ai')>;

    const marker = randomUUID();
    const color = `testcolor-${marker.slice(0, 8)}`;
    const password = 'Valid@Test123';
    const emails = {
        owner: `test.w6own.${marker}@bloomcraft.local`,
        admin: `test.w6adm.${marker}@bloomcraft.local`,
        florist: `test.w6fl1.${marker}@bloomcraft.local`,
        florist2: `test.w6fl2.${marker}@bloomcraft.local`,
    };
    const tokens = { owner: '', admin: '', florist: '', florist2: '' };
    const ids = { florist: '', florist2: '' };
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
    const orderBody = (designId: string, versionId: string) => ({ designId, versionId, address, saveAddress: false, deliveryDate: deliveryDate() });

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

    /** Tạo thiết kế với các phương án cho trước và chốt phương án đầu tiên. */
    async function createSelectedDesign(titles: Array<[string, ReturnType<typeof item>[]]>) {
        proposals = titles.map(([title, items]) => proposal(title, items));
        const created = await request(app)
            .post('/api/v1/designs')
            .set(auth(tokens.owner))
            .send({ prompt: 'TEST bó hoa tặng mẹ tông nhẹ nhàng', budget: 900000, colors: [color] });
        expect(created.status).toBe(201);
        const designId = created.body.data.id as string;
        const versionIds = (created.body.data.versions as Array<{ id: string }>).map((version) => version.id);
        const selected = await request(app).post(`/api/v1/designs/${designId}/versions/${versionIds[0]}/select`).set(auth(tokens.owner));
        expect(selected.status).toBe(200);
        return { designId, versionId: versionIds[0]!, versionIds };
    }

    /** Khách đặt đơn custom từ phiên bản đã chọn; trả id đơn. */
    async function placeCustomOrder(items: ReturnType<typeof item>[] = [item(flowerId, 10), item(wrapId, 2.5)]) {
        const design = await createSelectedDesign([['Bó thử', items]]);
        const created = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(design.designId, design.versionId));
        expect(created.status).toBe(201);
        return { ...design, orderId: created.body.data.id as string, orderNumber: created.body.data.orderNumber as string };
    }

    const setStatus = (orderId: string, status: string) =>
        request(app).patch(`/api/v1/admin/orders/${orderId}/status`).set(auth(tokens.admin)).send({ status, ...(status === 'CANCELLED' ? { reason: 'TEST huỷ đơn' } : {}) });

    async function journeyOf(orderNumber: string): Promise<string> {
        const list = await request(app).get('/api/v1/admin/journeys').query({ search: orderNumber }).set(auth(tokens.admin));
        expect(list.status).toBe(200);
        expect(list.body.data).toHaveLength(1);
        return list.body.data[0].id as string;
    }

    const assign = (journeyId: string, floristId: string) =>
        request(app).post(`/api/v1/admin/journeys/${journeyId}/assign`).set(auth(tokens.admin)).send({ floristId });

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
                { code: `TEST-W6F-${marker}`.slice(0, 50), name: `TEST Hoa ${marker}`, ingredientType: 'FLOWER', color, unit: 'cành', unitCost: '10000.00' },
                { code: `TEST-W6W-${marker}`.slice(0, 50), name: `TEST Giấy ${marker}`, ingredientType: 'WRAPPING', color, unit: 'tờ', unitCost: '5000.00' },
            ])
            .returning({ id: schema.ingredientsInInventory.id });
        flowerId = flower!.id;
        wrapId = wrap!.id;
        await dbModule.db.insert(schema.inventoryBalancesInInventory).values([
            { ingredientId: flowerId, onHandQty: '100.000', reservedQty: '0.000' },
            { ingredientId: wrapId, onHandQty: '50.000', reservedQty: '0.000' },
        ]);

        await Promise.all(Object.values(emails).map(register));
        ids.florist = await userId(emails.florist);
        ids.florist2 = await userId(emails.florist2);
        await grantRole(await userId(emails.admin), 'ADMIN');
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

    it('T1: không tạo đơn từ phiên bản không hợp lệ (đã bị loại, nguyên liệu ngừng dùng) và chỉ một đơn thắng khi đặt đồng thời', async () => {
        // Chọn phương án đầu thì phương án còn lại bị REJECTED, đặt phương án đó phải bị từ chối.
        const twoVersions = await createSelectedDesign([['Bó A', [item(flowerId, 3)]], ['Bó B', [item(flowerId, 4)]]]);
        expect(twoVersions.versionIds).toHaveLength(2);
        const rejected = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(twoVersions.designId, twoVersions.versionIds[1]!));
        expect(rejected.status).toBe(409);
        expect(rejected.body.error.code).toBe('VERSION_NOT_SELECTED');

        // Nguyên liệu đã ngừng dùng thì phiên bản không đặt được và không giữ chỗ.
        const design = await createSelectedDesign([['Bó thử', [item(flowerId, 5)]]]);
        await dbModule.db.update(schema.ingredientsInInventory).set({ isActive: false }).where(eq(schema.ingredientsInInventory.id, flowerId));
        try {
            const blocked = await request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(design.designId, design.versionId));
            expect(blocked.status).toBe(409);
            expect(blocked.body.error.code).toBe('INSUFFICIENT_INGREDIENTS');
            expect(blocked.body.error.details?.issues?.[0] ?? blocked.body.error.details?.[0]).toMatchObject({ ingredientId: flowerId, status: 'UNAVAILABLE' });
        } finally {
            await dbModule.db.update(schema.ingredientsInInventory).set({ isActive: true }).where(eq(schema.ingredientsInInventory.id, flowerId));
        }
        expect(await balance(flowerId)).toMatchObject({ reserved: 0 });

        // Hai thiết kế cùng cần 60/100 cành, đặt đồng thời: đúng một đơn thành công, tồn không bị giữ lố.
        const first = await createSelectedDesign([['Bó 1', [item(flowerId, 60)]]]);
        const second = await createSelectedDesign([['Bó 2', [item(flowerId, 60)]]]);
        const results = await Promise.all([
            request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(first.designId, first.versionId)),
            request(app).post('/api/v1/orders/from-design').set(auth(tokens.owner)).send(orderBody(second.designId, second.versionId)),
        ]);
        expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
        expect(results.find((result) => result.status === 409)!.body.error.code).toBe('INSUFFICIENT_INGREDIENTS');
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 60 });

        const winner = results.find((result) => result.status === 201)!;
        expect((await request(app).post(`/api/v1/orders/${winner.body.data.id as string}/cancel`).set(auth(tokens.owner)).send({})).status).toBe(200);
        expect(await balance(flowerId)).toEqual({ onHand: 100, reserved: 0 });
    }, 300_000);

    it('T2 + F2: bản chụp công thức không đổi khi công thức, nguyên liệu hay thiết kế bị sửa sau khi đặt; chi tiết đơn có ảnh và lời giải thích', async () => {
        const placed = await placeCustomOrder();
        const read = async () => {
            const response = await request(app).get(`/api/v1/orders/${placed.orderId}`).set(auth(tokens.owner));
            expect(response.status).toBe(200);
            return response.body.data.items[0] as { ingredients: Array<{ name: string; quantity: string; unit: string }>; design: Record<string, string | null>; unitPrice: string; image: { secureUrl: string } | null };
        };
        const before = await read();
        expect(before.ingredients).toHaveLength(2);
        expect(before.design).toMatchObject({ explanation: 'TEST Bó thử', sellingPrice: '212000.00' });
        expect(before.image).toBeNull();

        const [row] = await dbModule.db.select({ snapshot: schema.orderItemsInCommerce.recipeSnapshot }).from(schema.orderItemsInCommerce).where(eq(schema.orderItemsInCommerce.orderId, placed.orderId));
        const snapshotBefore = JSON.stringify(row!.snapshot);

        // Sửa mọi thứ phía sau: nguyên liệu (tên, đơn vị, giá), định lượng và tên công thức, giải thích và giá của phương án.
        const [version] = await dbModule.db.select({ recipeId: schema.bouquetDesignVersionsInAiDesigner.recipeId }).from(schema.bouquetDesignVersionsInAiDesigner).where(eq(schema.bouquetDesignVersionsInAiDesigner.id, placed.versionId));
        const [originalFlower] = await dbModule.db.select({ name: schema.ingredientsInInventory.name, unit: schema.ingredientsInInventory.unit, unitCost: schema.ingredientsInInventory.unitCost }).from(schema.ingredientsInInventory).where(eq(schema.ingredientsInInventory.id, flowerId));
        await dbModule.db.update(schema.ingredientsInInventory).set({ name: `ĐÃ ĐỔI TÊN ${marker}`, unit: 'bó', unitCost: '99999.00' }).where(eq(schema.ingredientsInInventory.id, flowerId));
        await dbModule.db.update(schema.bouquetRecipeItemsInInventory).set({ quantity: '1.000' }).where(eq(schema.bouquetRecipeItemsInInventory.recipeId, version!.recipeId!));
        await dbModule.db.update(schema.bouquetRecipesInInventory).set({ name: 'ĐÃ ĐỔI CÔNG THỨC' }).where(eq(schema.bouquetRecipesInInventory.id, version!.recipeId!));
        await dbModule.db
            .update(schema.bouquetDesignVersionsInAiDesigner)
            .set({ explanation: 'ĐÃ ĐỔI GIẢI THÍCH', estimatedPrice: '1.00', previewUrl: 'https://example.com/preview.jpg' })
            .where(eq(schema.bouquetDesignVersionsInAiDesigner.id, placed.versionId));

        // Trả nguyên liệu về như cũ để các bài sau vẫn tạo được thiết kế trong ngân sách.
        await dbModule.db.update(schema.ingredientsInInventory).set(originalFlower!).where(eq(schema.ingredientsInInventory.id, flowerId));

        const after = await read();
        expect(after.ingredients).toEqual(before.ingredients);
        expect(after.design).toEqual(before.design);
        expect(after.unitPrice).toBe(before.unitPrice);
        // Ảnh preview lấy từ phương án đã chọn (không phải một phần của bản chụp công thức).
        expect(after.image).toMatchObject({ secureUrl: 'https://example.com/preview.jpg' });

        const [rowAfter] = await dbModule.db.select({ snapshot: schema.orderItemsInCommerce.recipeSnapshot }).from(schema.orderItemsInCommerce).where(eq(schema.orderItemsInCommerce.orderId, placed.orderId));
        expect(JSON.stringify(rowAfter!.snapshot)).toBe(snapshotBefore);

        const adminDetail = await request(app).get(`/api/v1/admin/orders/${placed.orderId}`).set(auth(tokens.admin));
        expect(adminDetail.body.data.items[0].ingredients).toEqual(before.ingredients);

        expect((await request(app).post(`/api/v1/orders/${placed.orderId}/cancel`).set(auth(tokens.owner)).send({})).status).toBe(200);
    }, 300_000);

    it('B3: xác nhận đơn kiểm tra lại giữ chỗ, thiếu thì chặn và không tạo hành trình', async () => {
        const placed = await placeCustomOrder();
        // Giả lập mất giữ chỗ của một nguyên liệu.
        await dbModule.db
            .update(schema.inventoryReservationsInInventory)
            .set({ status: 'RELEASED' })
            .where(and(eq(schema.inventoryReservationsInInventory.orderId, placed.orderId), eq(schema.inventoryReservationsInInventory.ingredientId, wrapId)));

        const blocked = await setStatus(placed.orderId, 'CONFIRMED');
        expect(blocked.status).toBe(409);
        expect(blocked.body.error.code).toBe('RESERVATION_MISSING');
        expect(blocked.body.error.details.shortfalls).toEqual([expect.objectContaining({ key: `i:${wrapId}`, active: 0 })]);

        const detail = await request(app).get(`/api/v1/admin/orders/${placed.orderId}`).set(auth(tokens.admin));
        expect(detail.body.data.status).toBe('PENDING');
        const journeys = await dbModule.db.select({ id: schema.flowerJourneysInFulfillment.id }).from(schema.flowerJourneysInFulfillment).where(eq(schema.flowerJourneysInFulfillment.orderId, placed.orderId));
        expect(journeys).toHaveLength(0);

        // Khôi phục giữ chỗ thì xác nhận được.
        await dbModule.db
            .update(schema.inventoryReservationsInInventory)
            .set({ status: 'ACTIVE' })
            .where(and(eq(schema.inventoryReservationsInInventory.orderId, placed.orderId), eq(schema.inventoryReservationsInInventory.ingredientId, wrapId)));
        expect((await setStatus(placed.orderId, 'CONFIRMED')).status).toBe(200);
        expect(await journeyOf(placed.orderNumber)).toBeTruthy();

        expect((await setStatus(placed.orderId, 'CANCELLED')).status).toBe(200);
    }, 300_000);

    it('B6 + T3 + T4 + B5: florist xem công thức, chỉ một florist đang phụ trách, không đụng việc người khác, lịch sử phân công đầy đủ', async () => {
        const placed = await placeCustomOrder();
        expect((await setStatus(placed.orderId, 'CONFIRMED')).status).toBe(200);
        const journeyId = await journeyOf(placed.orderNumber);

        expect((await assign(journeyId, ids.florist)).status).toBe(200);

        // B6: florist được giao xem công thức, nguyên liệu và hướng dẫn từ bản chụp.
        const mine = await request(app).get(`/api/v1/florist/journeys/${journeyId}`).set(auth(tokens.florist));
        expect(mine.status).toBe(200);
        expect(mine.body.data.recipe).toMatchObject({ instructions: 'TEST Bó thử' });
        expect(mine.body.data.recipe.ingredients).toHaveLength(2);
        expect(mine.body.data.recipe.ingredients[0]).toMatchObject({ unit: expect.any(String), quantity: expect.any(String) });

        // Bảng của florist chia theo nhóm; admin lọc được theo loại bó hoa.
        const listIds = async (token: string, query: Record<string, string>, scope: 'florist' | 'admin' = 'florist') => {
            const response = await request(app).get(`/api/v1/${scope}/journeys`).query(query).set(auth(token));
            expect(response.status).toBe(200);
            return (response.body.data as Array<{ id: string; itemType: string }>).map((row) => `${row.id}:${row.itemType}`);
        };
        expect(await listIds(tokens.florist, { group: 'NEW' })).toEqual([`${journeyId}:CUSTOM`]);
        expect(await listIds(tokens.florist, { group: 'DOING' })).toEqual([]);
        expect(await listIds(tokens.florist, { group: 'DONE' })).toEqual([]);
        expect(await listIds(tokens.admin, { search: placed.orderNumber, itemType: 'CUSTOM' }, 'admin')).toEqual([`${journeyId}:CUSTOM`]);
        expect(await listIds(tokens.admin, { search: placed.orderNumber, itemType: 'STANDARD' }, 'admin')).toEqual([]);
        expect((await request(app).get('/api/v1/florist/journeys').query({ group: 'NOPE' }).set(auth(tokens.florist))).status).toBe(422);

        // T4: florist khác không xem, không bắt đầu/hoàn thành bước, không tải ảnh lên việc không phải của mình.
        const base = `/api/v1/florist/journeys/${journeyId}`;
        expect((await request(app).get(base).set(auth(tokens.florist2))).status).toBe(404);
        expect((await request(app).post(`${base}/steps/PREPARING/start`).set(auth(tokens.florist2)).send({})).status).toBe(404);
        expect((await request(app).post(`${base}/steps/PREPARING/complete`).set(auth(tokens.florist2)).send({})).status).toBe(404);
        const upload = await request(app)
            .post(`${base}/steps/PREPARING/photos`)
            .set(auth(tokens.florist2))
            .attach('image', Buffer.from('x'), { filename: 'a.png', contentType: 'image/png' });
        expect(upload.status).toBe(404);

        // Dữ liệu không bị đổi sau những lần thử trên.
        const stepsAfter = await dbModule.db
            .select({ code: schema.journeyStepsInFulfillment.stepCode, status: schema.journeyStepsInFulfillment.status })
            .from(schema.journeyStepsInFulfillment)
            .where(eq(schema.journeyStepsInFulfillment.journeyId, journeyId));
        expect(stepsAfter.every((step) => step.status === 'PENDING')).toBe(true);
        const photosAfter = await dbModule.db.select({ id: schema.journeyPhotosInFulfillment.id }).from(schema.journeyPhotosInFulfillment).innerJoin(schema.journeyStepsInFulfillment, eq(schema.journeyStepsInFulfillment.id, schema.journeyPhotosInFulfillment.stepId)).where(eq(schema.journeyStepsInFulfillment.journeyId, journeyId));
        expect(photosAfter).toHaveLength(0);

        // T3: ràng buộc DB chặn hai phân công đang hiệu lực cho một hành trình.
        await expect(
            dbModule.db.insert(schema.floristAssignmentsInFulfillment).values({ journeyId, floristId: ids.florist2, assignedBy: ids.florist2 }),
        ).rejects.toThrow();

        // Đổi người: bản ghi cũ được đóng, bản ghi mới mở; florist cũ mất quyền.
        expect((await assign(journeyId, ids.florist2)).status).toBe(200);
        expect((await request(app).post(`${base}/steps/PREPARING/start`).set(auth(tokens.florist)).send({})).status).toBe(404);
        expect((await request(app).post(`${base}/steps/PREPARING/start`).set(auth(tokens.florist2)).send({})).status).toBe(200);

        // Hai lần phân công đồng thời cho hai florist: vẫn chỉ còn đúng một bản ghi đang hiệu lực.
        const concurrent = await Promise.all([assign(journeyId, ids.florist), assign(journeyId, ids.florist2)]);
        expect(concurrent.every((response) => response.status === 200)).toBe(true);
        const rows = await dbModule.db
            .select({ floristId: schema.floristAssignmentsInFulfillment.floristId, unassignedAt: schema.floristAssignmentsInFulfillment.unassignedAt })
            .from(schema.floristAssignmentsInFulfillment)
            .where(eq(schema.floristAssignmentsInFulfillment.journeyId, journeyId))
            .orderBy(asc(schema.floristAssignmentsInFulfillment.assignedAt));
        expect(rows.filter((row) => row.unassignedAt === null)).toHaveLength(1);
        expect(rows.slice(0, -1).every((row) => row.unassignedAt !== null)).toBe(true);

        // B5: API lịch sử chỉ cho admin và trả đủ các lần phân công theo thời gian.
        const history = await request(app).get(`/api/v1/admin/journeys/${journeyId}/assignments`).set(auth(tokens.admin));
        expect(history.status).toBe(200);
        expect(history.body.data).toHaveLength(rows.length);
        expect(history.body.data[0]).toMatchObject({ floristId: ids.florist, unassignedAt: expect.any(String) });
        expect(history.body.data.filter((entry: { unassignedAt: string | null }) => entry.unassignedAt === null)).toHaveLength(1);
        expect((await request(app).get(`/api/v1/admin/journeys/${journeyId}/assignments`).set(auth(tokens.florist))).status).toBe(403);
        expect((await request(app).get(`/api/v1/admin/journeys/${randomUUID()}/assignments`).set(auth(tokens.admin))).status).toBe(404);

        // Huỷ đơn thì hành trình đóng: không phân công và không bỏ phân công được nữa.
        expect((await setStatus(placed.orderId, 'CANCELLED')).status).toBe(200);
        const unassign = await request(app).post(`/api/v1/admin/journeys/${journeyId}/unassign`).set(auth(tokens.admin));
        expect(unassign.status).toBe(409);
        expect(unassign.body.error.code).toBe('JOURNEY_CLOSED');
        expect((await assign(journeyId, ids.florist)).status).toBe(409);
    }, 300_000);
});
