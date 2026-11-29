import type { Request, Response } from 'express';
import { sendStatusSuccess, sendSuccess } from '../../utils/api-response';
import type {
    CreateRecipeInput,
    RecipeListQuery,
    SetRecipeProductsInput,
    UpdateRecipeInput,
} from './admin-recipes.schema';
import * as service from './admin-recipes.service';

const recipeIdOf = (request: Request): string => String(request.params.recipeId);

export async function listRecipes(request: Request, response: Response): Promise<Response> {
    const { recipes, meta } = await service.listRecipes(request.query as unknown as RecipeListQuery);
    return sendSuccess(response, recipes, { meta });
}

export async function getRecipe(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getRecipe(recipeIdOf(request)));
}

export async function createRecipe(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.createRecipe(request.body as CreateRecipeInput), { statusCode: 201 });
}

export async function updateRecipe(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.updateRecipe(recipeIdOf(request), request.body as UpdateRecipeInput));
}

export async function deleteRecipe(request: Request, response: Response): Promise<Response> {
    await service.deleteRecipe(recipeIdOf(request));
    return sendStatusSuccess(response);
}

export async function setRecipeProducts(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.setRecipeProducts(recipeIdOf(request), request.body as SetRecipeProductsInput),
    );
}
