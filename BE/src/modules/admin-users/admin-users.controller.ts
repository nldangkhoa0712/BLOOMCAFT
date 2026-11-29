import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type { AdminUserListQuery, UpdateRolesInput } from './admin-users.schema';
import * as service from './admin-users.service';

const adminIdOf = (request: Request): string => request.auth!.userId;
const userIdOf = (request: Request): string => String(request.params.userId);

export async function listUsers(request: Request, response: Response): Promise<Response> {
    const { users, meta } = await service.listUsers(request.query as unknown as AdminUserListQuery);
    return sendSuccess(response, users, { meta });
}

export async function getUser(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getUser(adminIdOf(request), userIdOf(request)));
}

export async function updateRoles(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.changeRoles(adminIdOf(request), userIdOf(request), request.body as UpdateRolesInput),
    );
}

export async function lockUser(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.changeStatus(adminIdOf(request), userIdOf(request), 'LOCK'));
}

export async function unlockUser(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.changeStatus(adminIdOf(request), userIdOf(request), 'UNLOCK'));
}
