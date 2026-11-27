import { ApiError } from '../../utils/api-error';
import { deleteBannerImage, uploadBannerImage } from '../../utils/image-storage';
import * as repository from './banner.repository';
import { MAX_ACTIVE_BANNERS, type CreateBannerInput, type UpdateBannerInput } from './banner.schema';

const bannerNotFound = () => new ApiError(404, 'BANNER_NOT_FOUND', 'Không tìm thấy banner');
const limitReached = () =>
    new ApiError(422, 'BANNER_ACTIVE_LIMIT', `Chỉ được bật tối đa ${MAX_ACTIVE_BANNERS} banner cùng lúc`);

export function listPublicBanners() {
    return repository.findActiveBanners();
}

export function listAdminBanners() {
    return repository.findAllBanners();
}

export async function createBanner(input: CreateBannerInput, file: Buffer) {
    const stored = await uploadBannerImage(file);

    try {
        const result = await repository.insertBanner(
            { title: input.title, subtitle: input.subtitle ?? null, isActive: input.isActive },
            stored,
        );

        if (result.status === 'OK') return result.banner;

        await deleteBannerImage(stored.publicId).catch(() => undefined);
        throw limitReached();
    } catch (error) {
        if (!(error instanceof ApiError)) {
            await deleteBannerImage(stored.publicId).catch(() => undefined);
        }
        throw error;
    }
}

export async function updateBanner(id: string, input: UpdateBannerInput) {
    const result = await repository.updateBanner(id, input);

    if (result.status === 'NOT_FOUND') throw bannerNotFound();
    if (result.status === 'LIMIT_REACHED') throw limitReached();
    return result.banner;
}

export async function replaceBannerImage(id: string, file: Buffer) {
    if (!(await repository.findBannerById(id))) throw bannerNotFound();

    const stored = await uploadBannerImage(file);

    try {
        const result = await repository.replaceBannerImage(id, stored);

        if (result.status !== 'OK') {
            await deleteBannerImage(stored.publicId).catch(() => undefined);
            throw bannerNotFound();
        }

        // Ảnh cũ chỉ còn là rác trên Cloudinary; lỗi dọn dẹp không được làm hỏng thao tác đã thành công.
        await deleteBannerImage(result.banner.previousPublicId).catch(() => undefined);
        return result.banner.banner;
    } catch (error) {
        if (!(error instanceof ApiError)) {
            await deleteBannerImage(stored.publicId).catch(() => undefined);
        }
        throw error;
    }
}

export async function deleteBanner(id: string): Promise<void> {
    const banner = await repository.findBannerById(id);
    if (!banner) throw bannerNotFound();

    // Xóa trên Cloudinary trước; nếu lỗi thì ném 502 và giữ nguyên dòng DB.
    await deleteBannerImage(banner.imagePublicId);

    if (!(await repository.deleteBannerRow(id))) throw bannerNotFound();
}

export async function reorderBanners(bannerIds: string[]) {
    const result = await repository.reorderBanners(bannerIds);

    if (result === 'BANNER_SET_MISMATCH') {
        throw new ApiError(422, 'BANNER_SET_MISMATCH', 'Danh sách banner không khớp với banner hiện có');
    }

    return repository.findAllBanners();
}
