import { describe, expect, it } from 'vitest';
import {
    createCategorySchema,
    createProductSchema,
    reorderImagesSchema,
    updateImageSchema,
    updateProductSchema,
} from '../../src/modules/admin-catalog/admin-catalog.schema';
import { slugify } from '../../src/utils/slugify';

const uuid = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1d001';
const uuid2 = '0e1c6d1e-7b7f-4a3c-9f55-2b5cf3a1d002';

describe('slugify', () => {
    it('bỏ dấu tiếng Việt và thay đ thành d', () => {
        expect(slugify('Hoa Hồng Đỏ Tươi!')).toBe('hoa-hong-do-tuoi');
    });

    it('trả chuỗi rỗng khi không còn ký tự hợp lệ', () => {
        expect(slugify('***')).toBe('');
    });
});

describe('createProductSchema', () => {
    const valid = { sku: 'HOA-001', name: 'Bó hồng', price: 350000 };

    it('áp dụng mặc định status DRAFT và categoryIds rỗng', () => {
        const parsed = createProductSchema.parse(valid);
        expect(parsed.status).toBe('DRAFT');
        expect(parsed.categoryIds).toEqual([]);
    });

    it('từ chối giá âm hoặc quá 2 chữ số thập phân', () => {
        expect(createProductSchema.safeParse({ ...valid, price: -1 }).success).toBe(false);
        expect(createProductSchema.safeParse({ ...valid, price: 10.123 }).success).toBe(false);
        expect(createProductSchema.safeParse({ ...valid, price: 10.5 }).success).toBe(true);
    });

    it('từ chối trường lạ và slug sai định dạng', () => {
        expect(createProductSchema.safeParse({ ...valid, id: uuid }).success).toBe(false);
        expect(createProductSchema.safeParse({ ...valid, slug: 'Co Dau Cach' }).success).toBe(false);
    });

    it('từ chối danh mục trùng', () => {
        expect(createProductSchema.safeParse({ ...valid, categoryIds: [uuid, uuid] }).success).toBe(false);
    });

    it('đổi mô tả rỗng thành null', () => {
        expect(createProductSchema.parse({ ...valid, description: '   ' }).description).toBeNull();
    });
});

describe('update schemas', () => {
    it('từ chối payload rỗng', () => {
        expect(updateProductSchema.safeParse({}).success).toBe(false);
    });

    it('cho phép ẩn sản phẩm bằng status INACTIVE', () => {
        expect(updateProductSchema.parse({ status: 'INACTIVE' })).toEqual({ status: 'INACTIVE' });
    });

    it('updateImage chỉ chấp nhận isPrimary = true', () => {
        expect(updateImageSchema.safeParse({ isPrimary: false }).success).toBe(false);
        expect(updateImageSchema.safeParse({ isPrimary: true }).success).toBe(true);
    });
});

describe('createCategorySchema', () => {
    it('chấp nhận danh mục tối thiểu chỉ có name', () => {
        expect(createCategorySchema.safeParse({ name: 'Hoa hồng' }).success).toBe(true);
    });

    it('từ chối parentId không phải UUID', () => {
        expect(createCategorySchema.safeParse({ name: 'A', parentId: 'abc' }).success).toBe(false);
    });
});

describe('reorderImagesSchema', () => {
    it('từ chối danh sách ảnh trùng hoặc rỗng', () => {
        expect(reorderImagesSchema.safeParse({ imageIds: [uuid, uuid] }).success).toBe(false);
        expect(reorderImagesSchema.safeParse({ imageIds: [] }).success).toBe(false);
        expect(reorderImagesSchema.safeParse({ imageIds: [uuid, uuid2] }).success).toBe(true);
    });
});
