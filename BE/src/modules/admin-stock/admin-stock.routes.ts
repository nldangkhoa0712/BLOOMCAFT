import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './admin-stock.controller';
import {
    adjustStockSchema,
    receiveStockSchema,
    stockLedgerQuerySchema,
    stockListQuerySchema,
    stockProductParamsSchema,
} from './admin-stock.schema';

/** Tồn kho thành phẩm theo sản phẩm. Mount tại `/api/v1/admin/inventory/products`. */
export const adminStockRoutes: Router = Router();

adminStockRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminStockRoutes.get('/', validateQuery(stockListQuerySchema), asyncHandler(controller.listStock));
adminStockRoutes.get('/:productId', validateParams(stockProductParamsSchema), asyncHandler(controller.getStock));
adminStockRoutes.get(
    '/:productId/transactions',
    validateParams(stockProductParamsSchema),
    validateQuery(stockLedgerQuerySchema),
    asyncHandler(controller.listLedger),
);
adminStockRoutes.post(
    '/:productId/receive',
    validateParams(stockProductParamsSchema),
    validateBody(receiveStockSchema),
    asyncHandler(controller.receiveStock),
);
adminStockRoutes.post(
    '/:productId/adjust',
    validateParams(stockProductParamsSchema),
    validateBody(adjustStockSchema),
    asyncHandler(controller.adjustStock),
);
