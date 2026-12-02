import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './admin-orders.controller';
import {
    adminOrderListQuerySchema,
    adminOrderParamsSchema,
    refundOrderSchema,
    updateOrderDeliverySchema,
    updateOrderStatusSchema,
} from './admin-orders.schema';

export const adminOrderRoutes: Router = Router();

// Mọi route quản trị đơn hàng yêu cầu đăng nhập và role ADMIN.
adminOrderRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminOrderRoutes.get('/', validateQuery(adminOrderListQuerySchema), asyncHandler(controller.listOrders));
adminOrderRoutes.get('/:orderId', validateParams(adminOrderParamsSchema), asyncHandler(controller.getOrder));
adminOrderRoutes.patch(
    '/:orderId/delivery',
    validateParams(adminOrderParamsSchema),
    validateBody(updateOrderDeliverySchema),
    asyncHandler(controller.updateDelivery),
);
adminOrderRoutes.post(
    '/:orderId/refund',
    validateParams(adminOrderParamsSchema),
    validateBody(refundOrderSchema),
    asyncHandler(controller.refundOrder),
);
adminOrderRoutes.patch(
    '/:orderId/status',
    validateParams(adminOrderParamsSchema),
    validateBody(updateOrderStatusSchema),
    asyncHandler(controller.updateStatus),
);
