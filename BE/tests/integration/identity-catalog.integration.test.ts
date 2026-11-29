import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Identity và Catalog API với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;

    const marker = randomUUID();
    const testEmail = `test.${marker}@bloomcraft.local`;
    const categorySlug = `test-category-${marker}`;
    const productSlug = `test-product-${marker}`;

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        const [appModule, loadedDbModule, loadedSchema] = await Promise.all([
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
        ]);
        app = appModule.default;
        dbModule = loadedDbModule;
        schema = loadedSchema;

        const roles = await dbModule.db
            .select({ code: schema.rolesInIdentity.code })
            .from(schema.rolesInIdentity)
            .where(inArray(schema.rolesInIdentity.code, ['CUSTOMER', 'ADMIN', 'FLORIST']));
        expect(new Set(roles.map((role) => role.code))).toEqual(new Set(['CUSTOMER', 'ADMIN', 'FLORIST']));

        const [category] = await dbModule.db
            .insert(schema.categoriesInCatalog)
            .values({
                name: `TEST Category ${marker}`,
                slug: categorySlug,
                description: `TEST integration category ${marker}`,
                isActive: true,
            })
            .returning({ id: schema.categoriesInCatalog.id });
        const [product] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({
                sku: `TEST-${marker}`,
                name: `TEST Product ${marker}`,
                slug: productSlug,
                description: `TEST integration product ${marker}`,
                sellingPrice: '350000.00',
                status: 'ACTIVE',
            })
            .returning({ id: schema.productsInCatalog.id });

        if (!category || !product) throw new Error('Không thể tạo dữ liệu TEST cho integration test');

        await dbModule.db.insert(schema.productCategoriesInCatalog).values({
            categoryId: category.id,
            productId: product.id,
        });
        await dbModule.db.insert(schema.productImagesInCatalog).values({
            productId: product.id,
            cloudinaryPublicId: `TEST/${marker}`,
            secureUrl: `https://example.com/test-${marker}.jpg`,
            altText: `TEST Product ${marker}`,
            isPrimary: true,
        });
    });

    /** Dọn sản phẩm, ảnh và danh mục TEST: nếu để lại, chúng hiện ra trang bán hàng thật vì có trạng thái ACTIVE. */
    afterAll(async () => {
        if (dbModule) {
            const { db } = dbModule;
            const products = await db
                .select({ id: schema.productsInCatalog.id })
                .from(schema.productsInCatalog)
                .where(inArray(schema.productsInCatalog.sku, [`TEST-${marker}`, `TEST-PAGE-${marker}`]));
            const productIds = products.map((product) => product.id);

            if (productIds.length) {
                await db.delete(schema.productImagesInCatalog).where(inArray(schema.productImagesInCatalog.productId, productIds));
                await db.delete(schema.productCategoriesInCatalog).where(inArray(schema.productCategoriesInCatalog.productId, productIds));
                await db.delete(schema.productsInCatalog).where(inArray(schema.productsInCatalog.id, productIds));
            }
            await db.delete(schema.categoriesInCatalog).where(eq(schema.categoriesInCatalog.slug, categorySlug));
        }
        await dbModule?.pool.end();
    });

    it('đăng ký, đăng nhập, lấy profile, refresh rotation và logout', async () => {
        const password = 'Valid@Test123';
        const registration = await request(app).post('/api/v1/identity/register').send({
            email: testEmail.toUpperCase(),
            password,
            fullName: `TEST User ${marker}`,
        });
        expect(registration.status).toBe(201);
        expect(registration.body).toEqual({ success: true });

        const login = await request(app).post('/api/v1/identity/login').send({ email: testEmail, password });
        expect(login.status).toBe(200);
        expect(login.body.data.profile.roles).toContain('CUSTOMER');
        const accessToken = login.body.data.accessToken as string;
        const originalCookie = login.headers['set-cookie']?.[0] as string;
        expect(originalCookie).toContain('HttpOnly');

        const profile = await request(app)
            .get('/api/v1/identity/profile')
            .set('Authorization', `Bearer ${accessToken}`);
        expect(profile.status).toBe(200);
        expect(profile.body.data.email).toBe(testEmail);

        const refreshed = await request(app).post('/api/v1/identity/refresh').set('Cookie', originalCookie);
        expect(refreshed.status).toBe(200);
        const rotatedCookie = refreshed.headers['set-cookie']?.[0] as string;

        const replay = await request(app).post('/api/v1/identity/refresh').set('Cookie', originalCookie);
        expect(replay.status).toBe(401);

        const logout = await request(app).post('/api/v1/identity/logout').set('Cookie', rotatedCookie);
        expect(logout.status).toBe(200);
    });

    it('từ chối email trùng và đăng nhập sai mật khẩu', async () => {
        const email = `test.duplicate.${marker}@bloomcraft.local`;
        const password = 'Valid@Test123';
        const payload = { email, password, fullName: `TEST Duplicate ${marker}` };

        const first = await request(app).post('/api/v1/identity/register').send(payload);
        expect(first.status).toBe(201);

        const duplicate = await request(app)
            .post('/api/v1/identity/register')
            .send({ ...payload, email: email.toUpperCase() });
        expect(duplicate.status).toBe(409);
        expect(duplicate.body.error.code).toBe('EMAIL_ALREADY_EXISTS');

        const wrongPassword = await request(app)
            .post('/api/v1/identity/login')
            .send({ email, password: 'Sai@Mat1khau' });
        expect(wrongPassword.status).toBe(401);
        expect(wrongPassword.body.error.code).toBe('INVALID_CREDENTIALS');
        expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    });

    it('phân trang trả đúng trang, metadata và trang vượt phạm vi', async () => {
        const [extraProduct] = await dbModule.db
            .insert(schema.productsInCatalog)
            .values({
                sku: `TEST-PAGE-${marker}`,
                name: `TEST Product Page ${marker}`,
                slug: `${productSlug}-page`,
                description: `TEST pagination product ${marker}`,
                sellingPrice: '450000.00',
                status: 'ACTIVE',
            })
            .returning({ id: schema.productsInCatalog.id });
        const [category] = await dbModule.db
            .select({ id: schema.categoriesInCatalog.id })
            .from(schema.categoriesInCatalog)
            .where(eq(schema.categoriesInCatalog.slug, categorySlug));
        if (!extraProduct || !category) throw new Error('Không thể tạo dữ liệu TEST phân trang');
        await dbModule.db.insert(schema.productCategoriesInCatalog).values({
            categoryId: category.id,
            productId: extraProduct.id,
        });

        const query = { category: categorySlug, limit: 1, sort: 'price_asc' };
        const firstPage = await request(app).get('/api/v1/catalog/products').query({ ...query, page: 1 });
        expect(firstPage.status).toBe(200);
        expect(firstPage.body.data).toHaveLength(1);
        expect(firstPage.body.data[0].price).toBe('350000.00');
        expect(firstPage.body.meta).toMatchObject({
            page: 1,
            limit: 1,
            totalItems: 2,
            totalPages: 2,
            hasNextPage: true,
            hasPreviousPage: false,
        });

        const secondPage = await request(app).get('/api/v1/catalog/products').query({ ...query, page: 2 });
        expect(secondPage.body.data[0].price).toBe('450000.00');
        expect(secondPage.body.meta).toMatchObject({ hasNextPage: false, hasPreviousPage: true });

        const outOfRange = await request(app).get('/api/v1/catalog/products').query({ ...query, page: 3 });
        expect(outOfRange.status).toBe(200);
        expect(outOfRange.body.data).toEqual([]);
    });

    it('lọc danh sách và lấy chi tiết sản phẩm public', async () => {
        const list = await request(app).get('/api/v1/catalog/products').query({
            // Tìm theo tên đầy đủ: test phân trang thêm sản phẩm thứ hai cùng `marker` trong cùng danh mục.
            search: `TEST Product ${marker}`,
            category: categorySlug,
            sort: 'price_asc',
        });
        expect(list.status).toBe(200);
        expect(list.body.data).toHaveLength(1);
        expect(list.body.data[0]).toMatchObject({ slug: productSlug, price: '350000.00' });
        expect(list.body.meta.totalItems).toBe(1);

        const detail = await request(app).get(`/api/v1/catalog/products/${productSlug}`);
        expect(detail.status).toBe(200);
        expect(detail.body.data.images).toHaveLength(1);
        expect(detail.body.data.categories[0].slug).toBe(categorySlug);

        const [storedProduct] = await dbModule.db
            .select({ name: schema.productsInCatalog.name })
            .from(schema.productsInCatalog)
            .where(eq(schema.productsInCatalog.slug, productSlug));
        expect(storedProduct?.name).toContain('TEST');
    });
});
