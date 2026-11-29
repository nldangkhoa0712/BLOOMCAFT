import type { Request, Response } from 'express';
import { sendSuccess } from '../../utils/api-response';
import type {
    AdjustIngredientInput,
    CreateIngredientInput,
    IngredientLedgerQuery,
    IngredientListQuery,
    ReceiveIngredientInput,
    UpdateIngredientInput,
} from './admin-ingredients.schema';
import * as service from './admin-ingredients.service';

const ingredientIdOf = (request: Request): string => String(request.params.ingredientId);

export async function listIngredients(request: Request, response: Response): Promise<Response> {
    const { items, meta } = await service.listIngredients(request.query as unknown as IngredientListQuery);
    return sendSuccess(response, items, { meta });
}

export async function getIngredient(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getIngredient(ingredientIdOf(request)));
}

export async function createIngredient(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.createIngredient(request.body as CreateIngredientInput), {
        statusCode: 201,
    });
}

export async function updateIngredient(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.updateIngredient(ingredientIdOf(request), request.body as UpdateIngredientInput),
    );
}

export async function listLedger(request: Request, response: Response): Promise<Response> {
    const { entries, meta } = await service.listLedger(
        ingredientIdOf(request),
        request.query as unknown as IngredientLedgerQuery,
    );
    return sendSuccess(response, entries, { meta });
}

export async function receiveIngredient(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.receiveIngredient(request.auth!.userId, ingredientIdOf(request), request.body as ReceiveIngredientInput),
        { statusCode: 201 },
    );
}

export async function adjustIngredient(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.adjustIngredient(request.auth!.userId, ingredientIdOf(request), request.body as AdjustIngredientInput),
    );
}
