import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type {
    AdminOrderListQuery,
    RefundOrderInput,
    UpdateOrderDeliveryInput,
    UpdateOrderStatusInput,
} from './admin-orders.schema';
import * as service from './admin-orders.service';

const orderIdOf = (request: Request): string => String(request.params.orderId);

export async function listOrders(request: Request, response: Response): Promise<Response> {
    const { orders, meta } = await service.listAdminOrders(request.query as unknown as AdminOrderListQuery);
    return sendSuccess(response, orders, { meta });
}

export async function getOrder(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getAdminOrder(orderIdOf(request)));
}

export async function updateDelivery(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.updateOrderDelivery(request.auth!.userId, orderIdOf(request), request.body as UpdateOrderDeliveryInput),
    );
}

export async function refundOrder(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.refundOrder(request.auth!.userId, orderIdOf(request), request.body as RefundOrderInput),
    );
}

export async function updateStatus(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.updateOrderStatus(request.auth!.userId, orderIdOf(request), request.body as UpdateOrderStatusInput),
    );
}
