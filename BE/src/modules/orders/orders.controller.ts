import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type {
    CancelOrderInput,
    CreateDesignOrderInput,
    CreateOrderInput,
    DesignQuoteQuery,
    ListOrdersQuery,
} from './orders.schema';
import * as service from './orders.service';

const userIdOf = (request: Request): string => request.auth!.userId;
const orderIdOf = (request: Request): string => String(request.params.orderId);

export async function getCheckoutQuote(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getCheckoutQuote(userIdOf(request)));
}

export async function listOrders(request: Request, response: Response): Promise<Response> {
    const { orders, meta } = await service.listOrders(userIdOf(request), request.query as unknown as ListOrdersQuery);
    return sendSuccess(response, orders, { meta });
}

export async function getOrder(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getOrder(userIdOf(request), orderIdOf(request)));
}

export async function createOrder(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.createOrder(userIdOf(request), request.body as CreateOrderInput, new Date(), request.ip), {
        statusCode: 201,
    });
}

export async function getDesignQuote(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getDesignQuote(userIdOf(request), request.query as unknown as DesignQuoteQuery));
}

export async function createDesignOrder(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.createDesignOrder(userIdOf(request), request.body as CreateDesignOrderInput, new Date(), request.ip),
        { statusCode: 201 },
    );
}

export async function cancelOrder(request: Request, response: Response): Promise<Response> {
    const { reason } = request.body as CancelOrderInput;
    return sendSuccess(response, await service.cancelOrder(userIdOf(request), orderIdOf(request), reason ?? null));
}
