import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type { CreateAddressInput, UpdateAddressInput } from './addresses.schema';
import * as service from './addresses.service';

const userIdOf = (request: Request): string => request.auth!.userId;
const addressIdOf = (request: Request): string => String(request.params.addressId);

export async function listAddresses(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.listAddresses(userIdOf(request)));
}

export async function createAddress(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.createAddress(userIdOf(request), request.body as CreateAddressInput), {
        statusCode: 201,
    });
}

export async function updateAddress(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.updateAddress(userIdOf(request), addressIdOf(request), request.body as UpdateAddressInput),
    );
}

export async function setDefaultAddress(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.setDefaultAddress(userIdOf(request), addressIdOf(request)));
}

export async function deleteAddress(request: Request, response: Response): Promise<Response> {
    await service.deleteAddress(userIdOf(request), addressIdOf(request));
    return sendSuccess(response, null);
}
