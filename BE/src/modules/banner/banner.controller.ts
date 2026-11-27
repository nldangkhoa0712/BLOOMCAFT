import type { Request, Response } from 'express';
import { sendStatusSuccess, sendSuccess } from '../../utils/api-response';
import * as service from './banner.service';
import { createBannerBodySchema, type UpdateBannerInput } from './banner.schema';

const idOf = (request: Request): string => String(request.params.id);

export async function listPublicBanners(_request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.listPublicBanners());
}

export async function listAdminBanners(_request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.listAdminBanners());
}

export async function createBanner(request: Request, response: Response): Promise<Response> {
    const input = createBannerBodySchema.parse(request.body ?? {});
    const banner = await service.createBanner(input, request.file!.buffer);
    return sendSuccess(response, banner, { statusCode: 201 });
}

export async function updateBanner(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.updateBanner(idOf(request), request.body as UpdateBannerInput));
}

export async function replaceBannerImage(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.replaceBannerImage(idOf(request), request.file!.buffer));
}

export async function deleteBanner(request: Request, response: Response): Promise<Response> {
    await service.deleteBanner(idOf(request));
    return sendStatusSuccess(response);
}

export async function reorderBanners(request: Request, response: Response): Promise<Response> {
    const { bannerIds } = request.body as { bannerIds: string[] };
    return sendSuccess(response, await service.reorderBanners(bannerIds));
}
