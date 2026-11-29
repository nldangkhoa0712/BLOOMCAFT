import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type { CreateDesignInput, ListDesignsQuery } from './designs.schema';
import * as service from './designs.service';

const userIdOf = (request: Request): string => request.auth!.userId;
const designIdOf = (request: Request): string => String(request.params.designId);

export async function createDesign(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.createDesign(userIdOf(request), request.body as CreateDesignInput), {
        statusCode: 201,
    });
}

export async function listDesigns(request: Request, response: Response): Promise<Response> {
    const { designs, meta } = await service.listDesigns(userIdOf(request), request.query as unknown as ListDesignsQuery);
    return sendSuccess(response, designs, { meta });
}

export async function getDesign(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getDesign(userIdOf(request), designIdOf(request)));
}

export async function regenerateDesign(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.regenerateDesign(userIdOf(request), designIdOf(request)));
}

export async function selectVersion(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.selectVersion(userIdOf(request), designIdOf(request), String(request.params.versionId)),
    );
}
