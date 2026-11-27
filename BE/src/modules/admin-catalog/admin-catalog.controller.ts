import type { Request, Response } from 'express';
import { sendStatusSuccess, sendSuccess } from '../../utils/api-response';
import * as service from './admin-catalog.service';
import { uploadImageBodySchema } from './admin-catalog.schema';
import type {
    AdminProductListQuery,
    CreateCategoryInput,
    CreateProductInput,
    UpdateCategoryInput,
    UpdateImageInput,
    UpdateProductInput,
} from './admin-catalog.schema';

const idOf = (request: Request): string => String(request.params.id);
const imageIdOf = (request: Request): string => String(request.params.imageId);

export async function listCategories(_request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.listCategories());
}

export async function createCategory(request: Request, response: Response): Promise<Response> {
    const category = await service.createCategory(request.body as CreateCategoryInput);
    return sendSuccess(response, category, { statusCode: 201 });
}

export async function updateCategory(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.updateCategory(idOf(request), request.body as UpdateCategoryInput));
}

export async function listProducts(request: Request, response: Response): Promise<Response> {
    const result = await service.listProducts(request.query as unknown as AdminProductListQuery);
    return sendSuccess(response, result.products, { meta: result.meta });
}

export async function getProduct(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getProduct(idOf(request)));
}

export async function createProduct(request: Request, response: Response): Promise<Response> {
    const product = await service.createProduct(request.body as CreateProductInput);
    return sendSuccess(response, product, { statusCode: 201 });
}

export async function updateProduct(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.updateProduct(idOf(request), request.body as UpdateProductInput));
}

export async function uploadImage(request: Request, response: Response): Promise<Response> {
    const { altText } = uploadImageBodySchema.parse(request.body ?? {});
    const image = await service.uploadImage(idOf(request), request.file!.buffer, altText);
    return sendSuccess(response, image, { statusCode: 201 });
}

export async function updateImage(request: Request, response: Response): Promise<Response> {
    const images = await service.updateImage(idOf(request), imageIdOf(request), request.body as UpdateImageInput);
    return sendSuccess(response, images);
}

export async function reorderImages(request: Request, response: Response): Promise<Response> {
    const { imageIds } = request.body as { imageIds: string[] };
    return sendSuccess(response, await service.reorderImages(idOf(request), imageIds));
}

export async function deleteImage(request: Request, response: Response): Promise<Response> {
    await service.deleteImage(idOf(request), imageIdOf(request));
    return sendStatusSuccess(response);
}
