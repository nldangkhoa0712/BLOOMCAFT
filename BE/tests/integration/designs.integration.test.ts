import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('AI Designer API với PostgreSQL thật và AI giả', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let aiModule: Awaited<typeof import('../../src/modules/designs/designs.ai')>;

    const marker = randomUUID();
    // Màu riêng để nguyên liệu TEST luôn lọt vào danh sách ứng viên dù kho thật có nhiều nguyên liệu khác.
    const color = `testcolor-${marker.slice(0, 8)}`;
    const password = 'Valid@Test123';
    const emails = [`test.designer.${marker}@bloomcraft.local`, `test.designer2.${marker}@bloomcraft.local`];
    let flowerId = '';
    let wrapId = '';
    let tokenOwner = '';
    let tokenOther = '';

    /** AI giả: bước PARSE trả yêu cầu cố định, bước OPTIMIZE trả danh sách phương án do test đặt. */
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

    const item = (ingredientId: string, quantity: number) => ({ ingredientId, quantity });
    const proposal = (title: string, items: ReturnType<typeof item>[]) => ({ title, explanation: `TEST ${title}`, items });
    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

    async function registerAndLogin(email: string): Promise<string> {
        const registration = await request(app)
            .post('/api/v1/identity/register')
            .send({ email, password, fullName: `TEST Designer ${marker}` });
        expect(registration.status).toBe(201);
        const login = await request(app).post('/api/v1/identity/login').send({ email, password });
        expect(login.status).toBe(200);
        return login.body.data.accessToken as string;
    }

    async function setStock(ingredientId: string, onHand: string) {
        await dbModule.db
            .update(schema.inventoryBalancesInInventory)
            .set({ onHandQty: onHand })
            .where(eq(schema.inventoryBalancesInInventory.ingredientId, ingredientId));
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
                { code: `TEST-F-${marker}`.slice(0, 50), name: `TEST Hoa ${marker}`, ingredientType: 'FLOWER', color, unit: 'cành', unitCost: '10000.00' },
                { code: `TEST-W-${marker}`.slice(0, 50), name: `TEST Giấy ${marker}`, ingredientType: 'WRAPPING', color, unit: 'tờ', unitCost: '5000.00' },
            ])
            .returning({ id: schema.ingredientsInInventory.id });
        flowerId = flower!.id;
        wrapId = wrap!.id;
        await dbModule.db.insert(schema.inventoryBalancesInInventory).values([
            { ingredientId: flowerId, onHandQty: '100.000', reservedQty: '0.000' },
            { ingredientId: wrapId, onHandQty: '50.000', reservedQty: '0.000' },
        ]);

        tokenOwner = await registerAndLogin(emails[0]!);
        tokenOther = await registerAndLogin(emails[1]!);
    });

    /** Dọn dữ liệu TEST của chính bài này: nguyên liệu TEST còn hoạt động sẽ lọt vào gợi ý của khách thật. */
    afterAll(async () => {
        if (!dbModule) return;
        aiModule?.setAiProviderForTests(undefined);
        const { db } = dbModule;
        const users = await db
            .select({ id: schema.usersInIdentity.id })
            .from(schema.usersInIdentity)
            .where(inArray(schema.usersInIdentity.email, emails));
        const designs = users.length
            ? await db
                  .select({ id: schema.bouquetDesignsInAiDesigner.id })
                  .from(schema.bouquetDesignsInAiDesigner)
                  .where(inArray(schema.bouquetDesignsInAiDesigner.userId, users.map((user) => user.id)))
            : [];
        const designIds = designs.map((design) => design.id);

        if (designIds.length) {
            const versions = await db
                .select({ recipeId: schema.bouquetDesignVersionsInAiDesigner.recipeId })
                .from(schema.bouquetDesignVersionsInAiDesigner)
                .where(inArray(schema.bouquetDesignVersionsInAiDesigner.designId, designIds));
            const recipeIds = versions.map((version) => version.recipeId).filter((id): id is string => id !== null);

            await db.delete(schema.aiGenerationLogsInAiDesigner).where(inArray(schema.aiGenerationLogsInAiDesigner.designId, designIds));
            await db.delete(schema.bouquetDesignVersionsInAiDesigner).where(inArray(schema.bouquetDesignVersionsInAiDesigner.designId, designIds));
            if (recipeIds.length) {
                await db.delete(schema.bouquetRecipeItemsInInventory).where(inArray(schema.bouquetRecipeItemsInInventory.recipeId, recipeIds));
                await db.delete(schema.bouquetRecipesInInventory).where(inArray(schema.bouquetRecipesInInventory.id, recipeIds));
            }
            await db.delete(schema.bouquetDesignsInAiDesigner).where(inArray(schema.bouquetDesignsInAiDesigner.id, designIds));
        }
        if (flowerId && wrapId) {
            await db.delete(schema.inventoryBalancesInInventory).where(inArray(schema.inventoryBalancesInInventory.ingredientId, [flowerId, wrapId]));
            await db.delete(schema.ingredientsInInventory).where(inArray(schema.ingredientsInInventory.id, [flowerId, wrapId]));
        }
        await dbModule.pool.end();
    });

    const createBody = { prompt: 'TEST bó hoa tặng mẹ tông nhẹ nhàng', budget: 500000, colors: [color] };

    it('lưu thiết kế, phiên bản, công thức AI_CUSTOM và nhật ký; loại nguyên liệu ngoài master data', async () => {
        proposals = [
            proposal('Hợp lệ', [item(flowerId, 10), item(wrapId, 2.5)]),
            proposal('Nguyên liệu lạ', [item(randomUUID(), 3)]),
            proposal('Vượt ngân sách', [item(flowerId, 90)]),
        ];

        const created = await request(app).post('/api/v1/designs').set(auth(tokenOwner)).send(createBody);

        expect(created.status).toBe(201);
        const design = created.body.data;
        expect(design.status).toBe('GENERATED');
        expect(design.userId).toBeUndefined();
        expect(design.versions).toHaveLength(1);
        const version = design.versions[0];
        // (10 x 10.000 + 2,5 x 5.000 + công 50.000) x 1,3 = 211.250 -> làm tròn lên 212.000
        expect(version).toMatchObject({ versionNumber: 1, status: 'PROPOSED', estimatedPrice: '212000.00', canSelect: true });
        expect(version.items.map((line: { quantity: string }) => line.quantity).sort()).toEqual(['10.000', '2.500']);

        const [recipe] = await dbModule.db
            .select({
                recipeSource: schema.bouquetRecipesInInventory.recipeSource,
                recipeCode: schema.bouquetRecipesInInventory.recipeCode,
                sellingPrice: schema.bouquetRecipesInInventory.sellingPrice,
            })
            .from(schema.bouquetRecipesInInventory)
            .innerJoin(
                schema.bouquetDesignVersionsInAiDesigner,
                eq(schema.bouquetDesignVersionsInAiDesigner.recipeId, schema.bouquetRecipesInInventory.id),
            )
            .where(eq(schema.bouquetDesignVersionsInAiDesigner.id, version.id));
        expect(recipe!.recipeSource).toBe('AI_CUSTOM');
        expect(recipe!.recipeCode).toMatch(/^AI-\d{6}-[A-Z2-9]{6}$/);
        expect(recipe!.sellingPrice).toBe('212000.00');

        const logs = await dbModule.db
            .select({ operation: schema.aiGenerationLogsInAiDesigner.operation, status: schema.aiGenerationLogsInAiDesigner.status })
            .from(schema.aiGenerationLogsInAiDesigner)
            .where(eq(schema.aiGenerationLogsInAiDesigner.designId, design.id));
        expect(logs.map((log) => `${log.operation}:${log.status}`).sort()).toEqual(['OPTIMIZE:SUCCESS', 'PARSE:SUCCESS']);
    });

    it('chặn ngân sách quá thấp và không tạo thiết kế', async () => {
        const response = await request(app)
            .post('/api/v1/designs')
            .set(auth(tokenOwner))
            .send({ ...createBody, budget: 40000 });

        expect(response.status).toBe(422);
        expect(response.body.error.code).toBe('BUDGET_TOO_LOW');
    });

    it('tạo lại ra phiên bản mới khác phiên bản cũ, chọn phiên bản thì chốt thiết kế', async () => {
        proposals = [proposal('Cũ', [item(flowerId, 10), item(wrapId, 2.5)])];
        const created = await request(app).post('/api/v1/designs').set(auth(tokenOwner)).send(createBody);
        const designId = created.body.data.id as string;
        const firstVersionId = created.body.data.versions[0].id as string;

        // Phương án trùng hệt bị loại; phương án mới được thêm với số phiên bản tiếp theo
        proposals = [proposal('Trùng', [item(wrapId, 2.5), item(flowerId, 10)]), proposal('Mới', [item(flowerId, 12)])];
        const regenerated = await request(app).post(`/api/v1/designs/${designId}/regenerate`).set(auth(tokenOwner));
        expect(regenerated.status).toBe(200);
        expect(regenerated.body.data.versions.map((v: { versionNumber: number }) => v.versionNumber)).toEqual([1, 2]);

        const selected = await request(app)
            .post(`/api/v1/designs/${designId}/versions/${firstVersionId}/select`)
            .set(auth(tokenOwner));
        expect(selected.status).toBe(200);
        expect(selected.body.data.status).toBe('CONFIRMED');
        expect(selected.body.data.versions.map((v: { status: string }) => v.status)).toEqual(['SELECTED', 'REJECTED']);

        const again = await request(app).post(`/api/v1/designs/${designId}/regenerate`).set(auth(tokenOwner));
        expect(again.status).toBe(409);
        expect(again.body.error.code).toBe('DESIGN_CONFIRMED');
    });

    it('từ chối chọn phiên bản khi tồn kho đã không đủ, và người khác không thấy thiết kế', async () => {
        proposals = [proposal('Cần 20 hoa', [item(flowerId, 20)])];
        const created = await request(app).post('/api/v1/designs').set(auth(tokenOwner)).send(createBody);
        const designId = created.body.data.id as string;
        const versionId = created.body.data.versions[0].id as string;

        await setStock(flowerId, '5.000');
        try {
            const blocked = await request(app).post(`/api/v1/designs/${designId}/versions/${versionId}/select`).set(auth(tokenOwner));
            expect(blocked.status).toBe(409);
            expect(blocked.body.error.code).toBe('INSUFFICIENT_STOCK');

            const detail = await request(app).get(`/api/v1/designs/${designId}`).set(auth(tokenOwner));
            expect(detail.body.data.status).toBe('GENERATED');
            expect(detail.body.data.versions[0]).toMatchObject({ stockWarning: true, canSelect: false });
        } finally {
            await setStock(flowerId, '100.000');
        }

        const foreign = await request(app).get(`/api/v1/designs/${designId}`).set(auth(tokenOther));
        expect(foreign.status).toBe(404);

        const history = await request(app).get('/api/v1/designs').set(auth(tokenOther));
        expect(history.status).toBe(200);
        expect(history.body.data).toEqual([]);
    });
});
