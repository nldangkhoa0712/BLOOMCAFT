import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import { db } from '../../configs/db';
import { bannersInCatalog } from '../../db/drizzle/schema';
import type { StoredImage } from '../../utils/image-storage';
import { MAX_ACTIVE_BANNERS, type UpdateBannerInput } from './banner.schema';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const now = (): string => new Date().toISOString();

const adminColumns = {
    id: bannersInCatalog.id,
    title: bannersInCatalog.title,
    subtitle: bannersInCatalog.subtitle,
    imageUrl: bannersInCatalog.imageUrl,
    sortOrder: bannersInCatalog.sortOrder,
    isActive: bannersInCatalog.isActive,
    createdAt: bannersInCatalog.createdAt,
    updatedAt: bannersInCatalog.updatedAt,
};

const publicColumns = {
    id: bannersInCatalog.id,
    title: bannersInCatalog.title,
    subtitle: bannersInCatalog.subtitle,
    imageUrl: bannersInCatalog.imageUrl,
};

const ordering = [asc(bannersInCatalog.sortOrder), asc(bannersInCatalog.createdAt), asc(bannersInCatalog.id)] as const;

/** Khóa tư vấn theo giao dịch để các thao tác đếm/thêm banner không chạy song song. */
async function lockBanners(tx: Tx): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('catalog.banners'))`);
}

async function countActive(tx: Tx, excludeId?: string): Promise<number> {
    const conditions = [eq(bannersInCatalog.isActive, true)];
    if (excludeId) conditions.push(ne(bannersInCatalog.id, excludeId));

    const [row] = await tx
        .select({ total: count() })
        .from(bannersInCatalog)
        .where(and(...conditions));
    return row?.total ?? 0;
}

export async function findActiveBanners() {
    return db
        .select(publicColumns)
        .from(bannersInCatalog)
        .where(eq(bannersInCatalog.isActive, true))
        .orderBy(...ordering)
        .limit(MAX_ACTIVE_BANNERS);
}

export async function findAllBanners() {
    return db.select(adminColumns).from(bannersInCatalog).orderBy(...ordering);
}

export async function findBannerById(id: string) {
    const [banner] = await db
        .select({ ...adminColumns, imagePublicId: bannersInCatalog.imagePublicId })
        .from(bannersInCatalog)
        .where(eq(bannersInCatalog.id, id))
        .limit(1);
    return banner ?? null;
}

export type BannerWriteResult<T> = { status: 'OK'; banner: T } | { status: 'NOT_FOUND' } | { status: 'LIMIT_REACHED' };

type AdminBanner = Awaited<ReturnType<typeof findAllBanners>>[number];

export async function insertBanner(
    values: { title: string; subtitle: string | null; isActive: boolean },
    stored: StoredImage,
): Promise<BannerWriteResult<AdminBanner>> {
    return db.transaction(async (tx): Promise<BannerWriteResult<AdminBanner>> => {
        await lockBanners(tx);

        if (values.isActive && (await countActive(tx)) >= MAX_ACTIVE_BANNERS) {
            return { status: 'LIMIT_REACHED' };
        }

        const [stats] = await tx
            .select({ maxSort: sql<number>`coalesce(max(${bannersInCatalog.sortOrder}), -1)`.mapWith(Number) })
            .from(bannersInCatalog);

        const [banner] = await tx
            .insert(bannersInCatalog)
            .values({
                title: values.title,
                subtitle: values.subtitle,
                isActive: values.isActive,
                imageUrl: stored.secureUrl,
                imagePublicId: stored.publicId,
                sortOrder: (stats?.maxSort ?? -1) + 1,
            })
            .returning(adminColumns);

        return { status: 'OK', banner: banner! };
    });
}

export async function updateBanner(
    id: string,
    changes: UpdateBannerInput,
): Promise<BannerWriteResult<AdminBanner>> {
    return db.transaction(async (tx): Promise<BannerWriteResult<AdminBanner>> => {
        await lockBanners(tx);

        const [existing] = await tx
            .select({ id: bannersInCatalog.id, isActive: bannersInCatalog.isActive })
            .from(bannersInCatalog)
            .where(eq(bannersInCatalog.id, id))
            .limit(1);
        if (!existing) return { status: 'NOT_FOUND' };

        if (changes.isActive === true && !existing.isActive && (await countActive(tx, id)) >= MAX_ACTIVE_BANNERS) {
            return { status: 'LIMIT_REACHED' };
        }

        const [banner] = await tx
            .update(bannersInCatalog)
            .set({ ...changes, updatedAt: now() })
            .where(eq(bannersInCatalog.id, id))
            .returning(adminColumns);

        return { status: 'OK', banner: banner! };
    });
}

/** Thay ảnh của banner; trả về public id cũ để service dọn trên Cloudinary. */
export async function replaceBannerImage(
    id: string,
    stored: StoredImage,
): Promise<BannerWriteResult<{ banner: AdminBanner; previousPublicId: string }>> {
    return db.transaction(async (tx) => {
        const [existing] = await tx
            .select({ imagePublicId: bannersInCatalog.imagePublicId })
            .from(bannersInCatalog)
            .where(eq(bannersInCatalog.id, id))
            .for('update')
            .limit(1);
        if (!existing) return { status: 'NOT_FOUND' } as const;

        const [banner] = await tx
            .update(bannersInCatalog)
            .set({ imageUrl: stored.secureUrl, imagePublicId: stored.publicId, updatedAt: now() })
            .where(eq(bannersInCatalog.id, id))
            .returning(adminColumns);

        return {
            status: 'OK',
            banner: { banner: banner!, previousPublicId: existing.imagePublicId },
        } as const;
    });
}

export async function deleteBannerRow(id: string): Promise<boolean> {
    const deleted = await db
        .delete(bannersInCatalog)
        .where(eq(bannersInCatalog.id, id))
        .returning({ id: bannersInCatalog.id });
    return deleted.length > 0;
}

export type ReorderResult = 'OK' | 'BANNER_SET_MISMATCH';

export async function reorderBanners(bannerIds: string[]): Promise<ReorderResult> {
    return db.transaction(async (tx): Promise<ReorderResult> => {
        await lockBanners(tx);

        const existing = await tx.select({ id: bannersInCatalog.id }).from(bannersInCatalog);
        const existingIds = new Set(existing.map((row) => row.id));

        if (existingIds.size !== bannerIds.length || bannerIds.some((id) => !existingIds.has(id))) {
            return 'BANNER_SET_MISMATCH';
        }

        for (const [index, id] of bannerIds.entries()) {
            await tx.update(bannersInCatalog).set({ sortOrder: index }).where(eq(bannersInCatalog.id, id));
        }

        return 'OK';
    });
}
