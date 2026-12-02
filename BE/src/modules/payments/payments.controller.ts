import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type { ConfirmVnpayInput } from './payments.schema';
import * as service from './payments.service';
import type { VnpayParams } from './payments.vnpay';

export async function createPaymentLink(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.createPaymentLink(request.auth!.userId, String(request.params.orderId), request.ip),
    );
}

export async function confirmVnpayReturn(request: Request, response: Response): Promise<Response> {
    const { params } = request.body as ConfirmVnpayInput;
    return sendSuccess(response, await service.confirmReturn(request.auth!.userId, params));
}

/** IPN trả JSON `{RspCode, Message}` theo đúng định dạng VNPay yêu cầu, không bọc trong envelope của API. */
export async function vnpayIpn(request: Request, response: Response): Promise<Response> {
    const params: VnpayParams = {};
    for (const [key, value] of Object.entries(request.query)) {
        if (typeof value === 'string') params[key] = value;
    }
    return response.status(200).json(await service.handleIpn(params));
}
