import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../src/utils/api-error';

const repository = vi.hoisted(() => ({
    productExists: vi.fn(),
    insertProductImage: vi.fn(),
    findProductImage: vi.fn(),
    deleteProductImageRow: vi.fn(),
    findCategoryById: vi.fn(),
    wouldCreateCategoryCycle: vi.fn(),
    updateCategory: vi.fn(),
    insertCategory: vi.fn(),
    insertProduct: vi.fn(),
}));

const storage = vi.hoisted(() => ({
    uploadProductImage: vi.fn(),
    deleteProductImage: vi.fn(),
}));

vi.mock('../../src/modules/admin-catalog/admin-catalog.repository', () => repository);
vi.mock('../../src/utils/image-storage', () => storage);

const service = await import('../../src/modules/admin-catalog/admin-catalog.service');

const productId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1d001';
const imageId = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1d002';
const stored = { publicId: 'bloomcraft/products/abc', secureUrl: 'https://example.com/abc.jpg' };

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
    storage.deleteProductImage.mockResolvedValue(undefined);
});

describe('uploadImage', () => {
    it('trả 404 và không upload khi sản phẩm không tồn tại', async () => {
        repository.productExists.mockResolvedValue(false);

        const error = await rejection(service.uploadImage(productId, Buffer.from('x'), undefined));

        expect(error.statusCode).toBe(404);
        expect(storage.uploadProductImage).not.toHaveBeenCalled();
    });

    it('dọn ảnh đã upload trên Cloudinary khi sản phẩm đã đủ 8 ảnh', async () => {
        repository.productExists.mockResolvedValue(true);
        storage.uploadProductImage.mockResolvedValue(stored);
        repository.insertProductImage.mockResolvedValue({ status: 'LIMIT_REACHED' });

        const error = await rejection(service.uploadImage(productId, Buffer.from('x'), undefined));

        expect(error.code).toBe('PRODUCT_IMAGE_LIMIT');
        expect(storage.deleteProductImage).toHaveBeenCalledWith(stored.publicId);
    });

    it('dọn ảnh trên Cloudinary khi ghi DB lỗi bất ngờ', async () => {
        repository.productExists.mockResolvedValue(true);
        storage.uploadProductImage.mockResolvedValue(stored);
        repository.insertProductImage.mockRejectedValue(new Error('db down'));

        await expect(service.uploadImage(productId, Buffer.from('x'), undefined)).rejects.toThrow('db down');
        expect(storage.deleteProductImage).toHaveBeenCalledWith(stored.publicId);
    });

    it('trả ảnh khi thành công và không xóa gì trên Cloudinary', async () => {
        const image = { id: imageId, secureUrl: stored.secureUrl, altText: null, sortOrder: 0, isPrimary: true };
        repository.productExists.mockResolvedValue(true);
        storage.uploadProductImage.mockResolvedValue(stored);
        repository.insertProductImage.mockResolvedValue({ status: 'OK', image });

        await expect(service.uploadImage(productId, Buffer.from('x'), 'alt')).resolves.toEqual(image);
        expect(repository.insertProductImage).toHaveBeenCalledWith(productId, stored, 'alt');
        expect(storage.deleteProductImage).not.toHaveBeenCalled();
    });
});

describe('deleteImage', () => {
    it('không xóa dòng DB khi Cloudinary lỗi', async () => {
        repository.findProductImage.mockResolvedValue({ id: imageId, cloudinaryPublicId: stored.publicId });
        storage.deleteProductImage.mockRejectedValue(new ApiError(502, 'IMAGE_DELETE_FAILED', 'lỗi'));

        const error = await rejection(service.deleteImage(productId, imageId));

        expect(error.code).toBe('IMAGE_DELETE_FAILED');
        expect(repository.deleteProductImageRow).not.toHaveBeenCalled();
    });

    it('xóa Cloudinary trước rồi mới xóa dòng DB', async () => {
        const order: string[] = [];
        repository.findProductImage.mockResolvedValue({ id: imageId, cloudinaryPublicId: stored.publicId });
        storage.deleteProductImage.mockImplementation(async () => {
            order.push('cloudinary');
        });
        repository.deleteProductImageRow.mockImplementation(async () => {
            order.push('db');
            return true;
        });

        await service.deleteImage(productId, imageId);

        expect(order).toEqual(['cloudinary', 'db']);
    });

    it('trả 404 khi ảnh không thuộc sản phẩm', async () => {
        repository.findProductImage.mockResolvedValue(null);

        const error = await rejection(service.deleteImage(productId, imageId));

        expect(error.statusCode).toBe(404);
        expect(storage.deleteProductImage).not.toHaveBeenCalled();
    });
});

describe('updateCategory', () => {
    it('chặn danh mục làm cha của chính nó', async () => {
        repository.findCategoryById.mockResolvedValue({ id: productId });

        const error = await rejection(service.updateCategory(productId, { parentId: productId }));

        expect(error.code).toBe('INVALID_CATEGORY_PARENT');
        expect(repository.updateCategory).not.toHaveBeenCalled();
    });

    it('chặn vòng lặp cha-con', async () => {
        repository.findCategoryById.mockResolvedValue({ id: 'x' });
        repository.wouldCreateCategoryCycle.mockResolvedValue(true);

        const error = await rejection(service.updateCategory(productId, { parentId: imageId }));

        expect(error.code).toBe('CATEGORY_CYCLE');
        expect(repository.updateCategory).not.toHaveBeenCalled();
    });
});

describe('createProduct', () => {
    it('chuyển lỗi unique SKU thành 409 PRODUCT_SKU_EXISTS', async () => {
        repository.insertProduct.mockRejectedValue(
            Object.assign(new Error('duplicate'), { code: '23505', constraint: 'products_sku_key' }),
        );

        const error = await rejection(
            service.createProduct({ sku: 'A', name: 'Hoa', price: 1, status: 'DRAFT', categoryIds: [] }),
        );

        expect(error.statusCode).toBe(409);
        expect(error.code).toBe('PRODUCT_SKU_EXISTS');
    });

    it('trả 422 khi không tạo được slug từ tên', async () => {
        const error = await rejection(
            service.createProduct({ sku: 'A', name: '***', price: 1, status: 'DRAFT', categoryIds: [] }),
        );

        expect(error.code).toBe('INVALID_SLUG');
    });
});
