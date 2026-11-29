import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './admin-recipes.controller';
import {
    createRecipeSchema,
    recipeListQuerySchema,
    recipeParamsSchema,
    setRecipeProductsSchema,
    updateRecipeSchema,
} from './admin-recipes.schema';

/** Công thức bó hoa. Mount tại `/api/v1/admin/recipes`. */
export const adminRecipeRoutes: Router = Router();

adminRecipeRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminRecipeRoutes.get('/', validateQuery(recipeListQuerySchema), asyncHandler(controller.listRecipes));
adminRecipeRoutes.post('/', validateBody(createRecipeSchema), asyncHandler(controller.createRecipe));
adminRecipeRoutes.get('/:recipeId', validateParams(recipeParamsSchema), asyncHandler(controller.getRecipe));
adminRecipeRoutes.patch(
    '/:recipeId',
    validateParams(recipeParamsSchema),
    validateBody(updateRecipeSchema),
    asyncHandler(controller.updateRecipe),
);
adminRecipeRoutes.delete('/:recipeId', validateParams(recipeParamsSchema), asyncHandler(controller.deleteRecipe));
adminRecipeRoutes.put(
    '/:recipeId/products',
    validateParams(recipeParamsSchema),
    validateBody(setRecipeProductsSchema),
    asyncHandler(controller.setRecipeProducts),
);
