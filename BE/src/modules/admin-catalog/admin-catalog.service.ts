import { ApiError } from '../../utils/api-error';
import { isUniqueViolation } from '../../utils/db-error';
import { deleteProductImage, uploadProductImage } from '../../utils/image-storage';
import type { PaginationMeta } from '../../utils/api-response';
import { slugify } from '../../utils/slugify';
import * as repository from './admin-catalog.repository';
import type {
    AdminProductListQuery,
    CreateCategoryInput,
    CreateProductInput,
    UpdateCategoryInput,
    UpdateImageInput,
    UpdateProductInput,
} from './admin-catalog.schema';

const categoryNotFound = () => new ApiError(404, 'CATEGORY_NOT_FOUND', 'Không tìm thấy danh mục');
const productNotFound = () => new ApiError(404, 'PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm');
const imageNotFound = () => new ApiError(404, 'PRODUCT_IMAGE_NOT_FOUND', 'Không tìm thấy ảnh sản phẩm');

function resolveSlug(explicitSlug: string | undefined, name: string): string {
    const slug = explicitSlug ?? slugify(name);
    if (!slug) {
        throw new ApiError(422, 'INVALID_SLUG', 'Không thể tạo slug từ tên, vui lòng nhập slug thủ công');
    }
    return slug;
}

function toPriceString(price: number): string {
    return price.toFixed(2);
}

// ---------- Categories ----------

export function listCategories() {
    return repository.findAllCategories();
}

async function assertParentCategoryExists(parentId: string): Promise<void> {
    if (!(await repository.findCategoryById(parentId))) {
        throw new ApiError(422, 'PARENT_CATEGORY_NOT_FOUND', 'Danh mục cha không tồn tại');
    }
}

export async function createCategory(input: CreateCategoryInput) {
    if (input.parentId) await assertParentCategoryExists(input.parentId);

    try {
        return await repository.insertCategory({ ...input, slug: resolveSlug(input.slug, input.name) });
    } catch (error) {
        if (isUniqueViolation(error)) {
            throw new ApiError(409, 'CATEGORY_SLUG_EXISTS', 'Slug danh mục đã tồn tại');
        }
        throw error;
    }
}

export async function updateCategory(id: string, input: UpdateCategoryInput) {
    if (!(await repository.findCategoryById(id))) throw categoryNotFound();

    if (input.parentId) {
        if (input.parentId === id) {
            throw new ApiError(422, 'INVALID_CATEGORY_PARENT', 'Danh mục không thể là cha của chính nó');
        }
        await assertParentCategoryExists(input.parentId);
        if (await repository.wouldCreateCategoryCycle(id, input.parentId)) {
            throw new ApiError(422, 'CATEGORY_CYCLE', 'Danh mục cha tạo vòng lặp trong cây danh mục');
        }
    }

    try {
        const category = await repository.updateCategory(id, input);
        if (!category) throw categoryNotFound();
        return category;
    } catch (error) {
        if (isUniqueViolation(error)) {
            throw new ApiError(409, 'CATEGORY_SLUG_EXISTS', 'Slug danh mục đã tồn tại');
        }
        throw error;
    }
}

// ---------- Products ----------

async function assertCategoriesExist(categoryIds: string[]): Promise<void> {
    if (categoryIds.length === 0) return;
    if ((await repository.countCategoriesByIds(categoryIds)) !== categoryIds.length) {
        throw new ApiError(422, 'CATEGORY_NOT_FOUND', 'Có danh mục không tồn tại');
    }
}

function mapProductWriteError(error: unknown): never {
    if (isUniqueViolation(error, 'products_sku_key')) {
        throw new ApiError(409, 'PRODUCT_SKU_EXISTS', 'SKU đã tồn tại');
    }
    if (isUniqueViolation(error, 'products_slug_key')) {
        throw new ApiError(409, 'PRODUCT_SLUG_EXISTS', 'Slug sản phẩm đã tồn tại');
    }
    throw error;
}

export async function listProducts(query: AdminProductListQuery) {
    const result = await repository.findAdminProducts(query);
    const totalPages = result.total === 0 ? 0 : Math.ceil(result.total / query.limit);
    const meta: PaginationMeta = {
        page: query.page,
        limit: query.limit,
        totalItems: result.total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1 && totalPages > 0,
    };

    return { products: result.products, meta };
}

export async function getProduct(id: string) {
    const product = await repository.findAdminProductById(id);
    if (!product) throw productNotFound();
    return product;
}

export async function createProduct(input: CreateProductInput) {
    await assertCategoriesExist(input.categoryIds);

    try {
        const id = await repository.insertProduct(
            {
                sku: input.sku,
                name: input.name,
                slug: resolveSlug(input.slug, input.name),
                description: input.description ?? null,
                price: toPriceString(input.price),
                status: input.status,
            },
            input.categoryIds,
        );
        return await getProduct(id);
    } catch (error) {
        return mapProductWriteError(error);
    }
}

export async function updateProduct(id: string, input: UpdateProductInput) {
    if (input.categoryIds) await assertCategoriesExist(input.categoryIds);

    const { categoryIds, price, sku, name, slug, description, status } = input;
    const values: Partial<repository.ProductWriteValues> = {
        ...(sku !== undefined ? { sku } : {}),
        ...(name !== undefined ? { name } : {}),
        ...(slug !== undefined ? { slug } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(price !== undefined ? { price: toPriceString(price) } : {}),
    };

    try {
        const updated = await repository.updateProduct(id, values, categoryIds);
        if (!updated) throw productNotFound();
    } catch (error) {
        if (error instanceof ApiError) throw error;
        return mapProductWriteError(error);
    }

    return getProduct(id);
}

// ---------- Product images ----------

export async function uploadImage(productId: string, file: Buffer, altText: string | undefined) {
    if (!(await repository.productExists(productId))) throw productNotFound();

    const stored = await uploadProductImage(file);

    try {
        const result = await repository.insertProductImage(productId, stored, altText ?? null);

        if (result.status === 'OK') return result.image;

        await deleteProductImage(stored.publicId).catch(() => undefined);
        if (result.status === 'PRODUCT_NOT_FOUND') throw productNotFound();
        throw new ApiError(422, 'PRODUCT_IMAGE_LIMIT', 'Mỗi sản phẩm chỉ có tối đa 8 ảnh');
    } catch (error) {
        if (!(error instanceof ApiError)) {
            await deleteProductImage(stored.publicId).catch(() => undefined);
        }
        throw error;
    }
}

export async function deleteImage(productId: string, imageId: string): Promise<void> {
    const image = await repository.findProductImage(productId, imageId);
    if (!image) throw imageNotFound();

    // Xóa trên Cloudinary trước; nếu lỗi thì ném 502 và giữ nguyên dòng DB.
    await deleteProductImage(image.cloudinaryPublicId);

    if (!(await repository.deleteProductImageRow(productId, imageId))) throw imageNotFound();
}

export async function updateImage(productId: string, imageId: string, input: UpdateImageInput) {
    const updated = await repository.updateProductImage(productId, imageId, {
        ...(input.altText !== undefined ? { altText: input.altText } : {}),
        ...(input.isPrimary ? { makePrimary: true } : {}),
    });
    if (!updated) throw imageNotFound();
    return repository.findImagesByProductId(productId);
}

export async function reorderImages(productId: string, imageIds: string[]) {
    const result = await repository.reorderProductImages(productId, imageIds);

    if (result === 'PRODUCT_NOT_FOUND') throw productNotFound();
    if (result === 'IMAGE_SET_MISMATCH') {
        throw new ApiError(422, 'IMAGE_SET_MISMATCH', 'Danh sách ảnh không khớp với ảnh hiện có của sản phẩm');
    }

    return repository.findImagesByProductId(productId);
}
