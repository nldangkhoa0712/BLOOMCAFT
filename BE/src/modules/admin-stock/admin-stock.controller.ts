import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type { AdjustStockInput, ReceiveStockInput, StockLedgerQuery, StockListQuery } from './admin-stock.schema';
import * as service from './admin-stock.service';

const productIdOf = (request: Request): string => String(request.params.productId);

export async function listStock(request: Request, response: Response): Promise<Response> {
    const { items, meta } = await service.listStock(request.query as unknown as StockListQuery);
    return sendSuccess(response, items, { meta });
}

export async function getStock(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getStock(productIdOf(request)));
}

export async function listLedger(request: Request, response: Response): Promise<Response> {
    const { entries, meta } = await service.listLedger(
        productIdOf(request),
        request.query as unknown as StockLedgerQuery,
    );
    return sendSuccess(response, entries, { meta });
}

export async function receiveStock(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.receiveStock(request.auth!.userId, productIdOf(request), request.body as ReceiveStockInput),
        { statusCode: 201 },
    );
}

export async function adjustStock(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.adjustStock(request.auth!.userId, productIdOf(request), request.body as AdjustStockInput),
    );
}
