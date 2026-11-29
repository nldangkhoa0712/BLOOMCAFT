import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './admin-ingredients.controller';
import {
    adjustIngredientSchema,
    createIngredientSchema,
    ingredientLedgerQuerySchema,
    ingredientListQuerySchema,
    ingredientParamsSchema,
    receiveIngredientSchema,
    updateIngredientSchema,
} from './admin-ingredients.schema';

/** Nguyên liệu và tồn nguyên liệu. Mount tại `/api/v1/admin/inventory/ingredients`. */
export const adminIngredientRoutes: Router = Router();

adminIngredientRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminIngredientRoutes.get('/', validateQuery(ingredientListQuerySchema), asyncHandler(controller.listIngredients));
adminIngredientRoutes.post('/', validateBody(createIngredientSchema), asyncHandler(controller.createIngredient));
adminIngredientRoutes.get(
    '/:ingredientId',
    validateParams(ingredientParamsSchema),
    asyncHandler(controller.getIngredient),
);
adminIngredientRoutes.patch(
    '/:ingredientId',
    validateParams(ingredientParamsSchema),
    validateBody(updateIngredientSchema),
    asyncHandler(controller.updateIngredient),
);
adminIngredientRoutes.get(
    '/:ingredientId/transactions',
    validateParams(ingredientParamsSchema),
    validateQuery(ingredientLedgerQuerySchema),
    asyncHandler(controller.listLedger),
);
adminIngredientRoutes.post(
    '/:ingredientId/receive',
    validateParams(ingredientParamsSchema),
    validateBody(receiveIngredientSchema),
    asyncHandler(controller.receiveIngredient),
);
adminIngredientRoutes.post(
    '/:ingredientId/adjust',
    validateParams(ingredientParamsSchema),
    validateBody(adjustIngredientSchema),
    asyncHandler(controller.adjustIngredient),
);
