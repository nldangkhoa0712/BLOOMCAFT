import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type { AddCartItemInput, UpdateCartItemInput } from './cart.schema';
import * as service from './cart.service';

const userIdOf = (request: Request): string => request.auth!.userId;
const productIdOf = (request: Request): string => String(request.params.productId);

export async function getCart(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getCart(userIdOf(request)));
}

export async function addItem(request: Request, response: Response): Promise<Response> {
    const { productId, quantity } = request.body as AddCartItemInput;
    return sendSuccess(response, await service.addItem(userIdOf(request), productId, quantity), {
        statusCode: 201,
    });
}

export async function setItemQuantity(request: Request, response: Response): Promise<Response> {
    const { quantity } = request.body as UpdateCartItemInput;
    return sendSuccess(response, await service.setItemQuantity(userIdOf(request), productIdOf(request), quantity));
}

export async function removeItem(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.removeItem(userIdOf(request), productIdOf(request)));
}

export async function clearCart(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.clearCart(userIdOf(request)));
}
