/**
 * Seed dữ liệu demo (chạy tay: `pnpm db:seed`). Chạy lại nhiều lần không nhân đôi dữ liệu.
 * Mọi dữ liệu demo dùng email `@demo.bloomcraft.local` và mã `DEMO-…` để tách khỏi dữ liệu test (`TEST…`).
 * Mật khẩu demo lấy từ `DEMO_PASSWORD` (mặc định bên dưới); đổi nếu cần.
 */
import { eq, inArray, sql } from 'drizzle-orm';
import { db, pool } from '../src/configs/db';
import {
    categoriesInCatalog,
    finishedGoodsInventoryInInventory,
    ingredientsInInventory,
    inventoryBalancesInInventory,
    productCategoriesInCatalog,
    productImagesInCatalog,
    productsInCatalog,
    rolesInIdentity,
    userRolesInIdentity,
    usersInIdentity,
} from '../src/db/drizzle/schema';
import { hashPassword } from '../src/utils/hash-password';

const DEMO_PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo@12345Bloom';
const DOMAIN = 'demo.bloomcraft.local';

const users = [
    { email: `customer@${DOMAIN}`, fullName: 'Khách Demo', roles: ['CUSTOMER'] },
    { email: `admin@${DOMAIN}`, fullName: 'Quản trị Demo', roles: ['ADMIN', 'CUSTOMER'] },
    { email: `florist1@${DOMAIN}`, fullName: 'Florist Demo Một', roles: ['FLORIST', 'CUSTOMER'] },
    { email: `florist2@${DOMAIN}`, fullName: 'Florist Demo Hai', roles: ['FLORIST', 'CUSTOMER'] },
];

const roleNames: Record<string, string> = { ADMIN: 'Quản trị viên', CUSTOMER: 'Khách hàng', FLORIST: 'Florist' };

const categories = [
    { name: 'Hoa tặng mẹ', slug: 'demo-hoa-tang-me', description: 'Bó hoa nhẹ nhàng dành tặng mẹ' },
    { name: 'Hoa sinh nhật', slug: 'demo-hoa-sinh-nhat', description: 'Sắc màu tươi vui cho ngày sinh nhật' },
    { name: 'Hoa chúc mừng', slug: 'demo-hoa-chuc-mung', description: 'Khai trương, tốt nghiệp, thăng chức' },
];

const products = [
    { sku: 'DEMO-P01', name: 'Bó hồng pastel', price: '450000', stock: 12, category: 0, color: 'F9D5DC' },
    { sku: 'DEMO-P02', name: 'Bó tulip mùa xuân', price: '520000', stock: 8, category: 0, color: 'F4C7AB' },
    { sku: 'DEMO-P03', name: 'Bó cẩm tú cầu xanh', price: '680000', stock: 6, category: 1, color: 'B7D3E8' },
    { sku: 'DEMO-P04', name: 'Bó hướng dương rạng rỡ', price: '390000', stock: 15, category: 1, color: 'F6E2A3' },
    { sku: 'DEMO-P05', name: 'Giỏ hoa chúc mừng', price: '850000', stock: 4, category: 2, color: 'D9E8C4' },
    { sku: 'DEMO-P06', name: 'Bó baby trắng', price: '290000', stock: 20, category: 2, color: 'EEE8E2' },
];

const ingredients = [
    { code: 'DEMO-F-ROSE-PINK', name: 'Hồng phấn', type: 'FLOWER', color: 'hồng', unit: 'cành', cost: '15000', qty: 200 },
    { code: 'DEMO-F-ROSE-WHITE', name: 'Hồng trắng', type: 'FLOWER', color: 'trắng', unit: 'cành', cost: '14000', qty: 150 },
    { code: 'DEMO-F-TULIP', name: 'Tulip vàng', type: 'FLOWER', color: 'vàng', unit: 'cành', cost: '22000', qty: 120 },
    { code: 'DEMO-F-HYDRANGEA', name: 'Cẩm tú cầu xanh', type: 'FLOWER', color: 'xanh', unit: 'cành', cost: '35000', qty: 60 },
    { code: 'DEMO-F-SUNFLOWER', name: 'Hướng dương', type: 'FLOWER', color: 'vàng', unit: 'cành', cost: '18000', qty: 100 },
    { code: 'DEMO-W-KRAFT', name: 'Giấy gói kraft', type: 'WRAPPING', color: 'nâu', unit: 'tờ', cost: '5000', qty: 100 },
    { code: 'DEMO-W-PASTEL', name: 'Giấy gói pastel', type: 'WRAPPING', color: 'hồng', unit: 'tờ', cost: '6000', qty: 100 },
    { code: 'DEMO-A-RIBBON', name: 'Ruy băng lụa', type: 'ACCESSORY', color: 'trắng', unit: 'cuộn', cost: '12000', qty: 80 },
] as const;

const placeholder = (color: string, text: string) =>
    `https://placehold.co/600x600/${color}/5B3A45?text=${encodeURIComponent(text)}`;

async function seedRolesAndUsers(): Promise<void> {
    for (const [code, name] of Object.entries(roleNames)) {
        await db.insert(rolesInIdentity).values({ code, name }).onConflictDoNothing();
    }
    const roles = await db.select({ id: rolesInIdentity.id, code: rolesInIdentity.code }).from(rolesInIdentity);
    const roleId = new Map(roles.map((role) => [role.code, role.id]));
    const passwordHash = await hashPassword(DEMO_PASSWORD);

    for (const user of users) {
        const [existing] = await db
            .select({ id: usersInIdentity.id })
            .from(usersInIdentity)
            .where(sql`lower(${usersInIdentity.email}) = ${user.email}`);
        const userId =
            existing?.id ??
            (
                await db
                    .insert(usersInIdentity)
                    .values({ email: user.email, fullName: user.fullName, passwordHash, emailVerifiedAt: new Date().toISOString() })
                    .returning({ id: usersInIdentity.id })
            )[0]!.id;
        for (const code of user.roles) {
            await db.insert(userRolesInIdentity).values({ userId, roleId: roleId.get(code)! }).onConflictDoNothing();
        }
    }
}

async function seedCatalog(): Promise<void> {
    for (const category of categories) {
        await db.insert(categoriesInCatalog).values(category).onConflictDoNothing();
    }
    const savedCategories = await db
        .select({ id: categoriesInCatalog.id, slug: categoriesInCatalog.slug })
        .from(categoriesInCatalog)
        .where(inArray(categoriesInCatalog.slug, categories.map((category) => category.slug)));
    const categoryId = new Map(savedCategories.map((category) => [category.slug, category.id]));

    for (const product of products) {
        const slug = product.sku.toLowerCase();
        await db
            .insert(productsInCatalog)
            .values({ sku: product.sku, name: product.name, slug, description: `${product.name} do BloomCraft cắm tay.`, sellingPrice: product.price, status: 'ACTIVE' })
            .onConflictDoNothing();
        const [saved] = await db.select({ id: productsInCatalog.id }).from(productsInCatalog).where(eq(productsInCatalog.sku, product.sku));
        const productId = saved!.id;

        await db.insert(productCategoriesInCatalog).values({ productId, categoryId: categoryId.get(categories[product.category]!.slug)! }).onConflictDoNothing();
        await db
            .insert(productImagesInCatalog)
            .values({ productId, cloudinaryPublicId: `DEMO/${slug}`, secureUrl: placeholder(product.color, product.name), altText: product.name, isPrimary: true })
            .onConflictDoNothing();
        // Tồn chỉ đặt lúc tạo mới; chạy lại không đè số liệu đã thay đổi do đơn hàng.
        await db.insert(finishedGoodsInventoryInInventory).values({ productId, onHandQty: product.stock }).onConflictDoNothing();
    }
}

async function seedIngredients(): Promise<void> {
    for (const item of ingredients) {
        await db
            .insert(ingredientsInInventory)
            .values({ code: item.code, name: item.name, ingredientType: item.type, color: item.color, unit: item.unit, unitCost: item.cost })
            .onConflictDoNothing();
        const [saved] = await db.select({ id: ingredientsInInventory.id }).from(ingredientsInInventory).where(eq(ingredientsInInventory.code, item.code));
        await db.insert(inventoryBalancesInInventory).values({ ingredientId: saved!.id, onHandQty: String(item.qty) }).onConflictDoNothing();
    }
}

async function main(): Promise<void> {
    await seedRolesAndUsers();
    await seedCatalog();
    await seedIngredients();
    console.log(`Đã seed dữ liệu demo. Tài khoản: ${users.map((user) => user.email).join(', ')}`);
    console.log('Mật khẩu lấy từ DEMO_PASSWORD (xem scripts/seed-demo.ts).');
}

main()
    .catch((error) => {
        console.error('Seed thất bại:', error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(() => void pool.end());
