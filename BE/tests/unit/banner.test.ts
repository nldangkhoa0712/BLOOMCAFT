import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/utils/api-error';

const repository = vi.hoisted(() => ({
    findActiveBanners: vi.fn(),
    findAllBanners: vi.fn(),
    findBannerById: vi.fn(),
    insertBanner: vi.fn(),
    updateBanner: vi.fn(),
    replaceBannerImage: vi.fn(),
    deleteBannerRow: vi.fn(),
    reorderBanners: vi.fn(),
}));

const storage = vi.hoisted(() => ({
    uploadBannerImage: vi.fn(),
    deleteBannerImage: vi.fn(),
}));

vi.mock('../../src/modules/banner/banner.repository', () => repository);
vi.mock('../../src/utils/image-storage', () => storage);

const service = await import('../../src/modules/banner/banner.service');
const { createBannerBodySchema, reorderBannersSchema, updateBannerSchema } = await import(
    '../../src/modules/banner/banner.schema'
);

const bannerId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1e001';
const stored = { publicId: 'bloomcraft/banners/new', secureUrl: 'https://example.com/new.jpg' };
const input = { title: 'Mùa hoa mới', subtitle: null, isActive: true };

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

beforeEach(() => {
    vi.clearAllMocks();
    storage.deleteBannerImage.mockResolvedValue(undefined);
});

describe('createBanner', () => {
    it('trả banner đã tạo khi upload và ghi DB thành công', async () => {
        storage.uploadBannerImage.mockResolvedValue(stored);
        repository.insertBanner.mockResolvedValue({ status: 'OK', banner: { id: bannerId } });

        await expect(service.createBanner(input, Buffer.from('x'))).resolves.toEqual({ id: bannerId });
        expect(storage.deleteBannerImage).not.toHaveBeenCalled();
    });

    it('trả 422 và dọn ảnh trên Cloudinary khi đã đủ 5 banner đang bật', async () => {
        storage.uploadBannerImage.mockResolvedValue(stored);
        repository.insertBanner.mockResolvedValue({ status: 'LIMIT_REACHED' });

        const error = await rejection(service.createBanner(input, Buffer.from('x')));

        expect(error.statusCode).toBe(422);
        expect(error.code).toBe('BANNER_ACTIVE_LIMIT');
        expect(storage.deleteBannerImage).toHaveBeenCalledWith(stored.publicId);
    });

    it('dọn ảnh trên Cloudinary khi ghi DB lỗi bất ngờ', async () => {
        storage.uploadBannerImage.mockResolvedValue(stored);
        repository.insertBanner.mockRejectedValue(new Error('db down'));

        await expect(service.createBanner(input, Buffer.from('x'))).rejects.toThrow('db down');
        expect(storage.deleteBannerImage).toHaveBeenCalledWith(stored.publicId);
    });
});

describe('updateBanner', () => {
    it('trả 404 khi banner không tồn tại', async () => {
        repository.updateBanner.mockResolvedValue({ status: 'NOT_FOUND' });

        const error = await rejection(service.updateBanner(bannerId, { title: 'Mới' }));

        expect(error.statusCode).toBe(404);
    });

    it('trả 422 khi bật thêm banner vượt giới hạn', async () => {
        repository.updateBanner.mockResolvedValue({ status: 'LIMIT_REACHED' });

        const error = await rejection(service.updateBanner(bannerId, { isActive: true }));

        expect(error.code).toBe('BANNER_ACTIVE_LIMIT');
    });
});

describe('replaceBannerImage', () => {
    it('trả 404 và không upload khi banner không tồn tại', async () => {
        repository.findBannerById.mockResolvedValue(null);

        const error = await rejection(service.replaceBannerImage(bannerId, Buffer.from('x')));

        expect(error.statusCode).toBe(404);
        expect(storage.uploadBannerImage).not.toHaveBeenCalled();
    });

    it('xóa ảnh cũ sau khi thay ảnh thành công, và bỏ qua lỗi dọn ảnh cũ', async () => {
        repository.findBannerById.mockResolvedValue({ id: bannerId });
        storage.uploadBannerImage.mockResolvedValue(stored);
        repository.replaceBannerImage.mockResolvedValue({
            status: 'OK',
            banner: { banner: { id: bannerId }, previousPublicId: 'bloomcraft/banners/old' },
        });
        storage.deleteBannerImage.mockRejectedValue(new Error('cloudinary down'));

        await expect(service.replaceBannerImage(bannerId, Buffer.from('x'))).resolves.toEqual({ id: bannerId });
        expect(storage.deleteBannerImage).toHaveBeenCalledWith('bloomcraft/banners/old');
    });
});

describe('deleteBanner', () => {
    it('giữ nguyên dòng DB khi xóa ảnh trên Cloudinary lỗi', async () => {
        repository.findBannerById.mockResolvedValue({ id: bannerId, imagePublicId: 'bloomcraft/banners/old' });
        storage.deleteBannerImage.mockRejectedValue(new ApiError(502, 'IMAGE_DELETE_FAILED', 'lỗi'));

        const error = await rejection(service.deleteBanner(bannerId));

        expect(error.statusCode).toBe(502);
        expect(repository.deleteBannerRow).not.toHaveBeenCalled();
    });

    it('xóa ảnh rồi xóa dòng DB', async () => {
        repository.findBannerById.mockResolvedValue({ id: bannerId, imagePublicId: 'bloomcraft/banners/old' });
        repository.deleteBannerRow.mockResolvedValue(true);

        await service.deleteBanner(bannerId);

        expect(storage.deleteBannerImage).toHaveBeenCalledWith('bloomcraft/banners/old');
        expect(repository.deleteBannerRow).toHaveBeenCalledWith(bannerId);
    });
});

describe('reorderBanners', () => {
    it('trả 422 khi danh sách không khớp banner hiện có', async () => {
        repository.reorderBanners.mockResolvedValue('BANNER_SET_MISMATCH');

        const error = await rejection(service.reorderBanners([bannerId]));

        expect(error.code).toBe('BANNER_SET_MISMATCH');
    });
});

describe('schema', () => {
    it('createBannerBodySchema mặc định bật banner và chuyển subtitle rỗng thành null', () => {
        const parsed = createBannerBodySchema.parse({ title: '  Xin chào ', subtitle: '' });

        expect(parsed).toEqual({ title: 'Xin chào', subtitle: null, isActive: true });
    });

    it('createBannerBodySchema nhận isActive dạng chuỗi từ multipart', () => {
        expect(createBannerBodySchema.parse({ title: 'A', isActive: 'false' }).isActive).toBe(false);
        expect(createBannerBodySchema.safeParse({ title: 'A', isActive: 'maybe' }).success).toBe(false);
    });

    it('createBannerBodySchema từ chối tiêu đề rỗng hoặc quá dài', () => {
        expect(createBannerBodySchema.safeParse({ title: '   ' }).success).toBe(false);
        expect(createBannerBodySchema.safeParse({ title: 'a'.repeat(151) }).success).toBe(false);
    });

    it('updateBannerSchema yêu cầu ít nhất một trường', () => {
        expect(updateBannerSchema.safeParse({}).success).toBe(false);
        expect(updateBannerSchema.safeParse({ isActive: false }).success).toBe(true);
    });

    it('reorderBannersSchema từ chối id trùng', () => {
        expect(reorderBannersSchema.safeParse({ bannerIds: [bannerId, bannerId] }).success).toBe(false);
    });
});
