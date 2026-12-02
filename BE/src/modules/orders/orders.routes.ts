import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import { createPaymentLink } from '../payments/payments.controller';
import * as controller from './orders.controller';
import {
    cancelOrderSchema,
    createDesignOrderSchema,
    createOrderSchema,
    designQuoteQuerySchema,
    listOrdersQuerySchema,
    orderParamsSchema,
} from './orders.schema';

/** Đơn hàng của người dùng đang đăng nhập (mọi role). */
export const orderRoutes: Router = Router();
orderRoutes.use(authenticate);

// `/quote` phải đứng trước `/:orderId` để không bị coi là id đơn hàng.
orderRoutes.get('/quote', asyncHandler(controller.getCheckoutQuote));
orderRoutes.get('/design-quote', validateQuery(designQuoteQuerySchema), asyncHandler(controller.getDesignQuote));
orderRoutes.post('/from-design', validateBody(createDesignOrderSchema), asyncHandler(controller.createDesignOrder));
orderRoutes.get('/', validateQuery(listOrdersQuerySchema), asyncHandler(controller.listOrders));
orderRoutes.post('/', validateBody(createOrderSchema), asyncHandler(controller.createOrder));
orderRoutes.get('/:orderId', validateParams(orderParamsSchema), asyncHandler(controller.getOrder));
orderRoutes.post('/:orderId/pay', validateParams(orderParamsSchema), asyncHandler(createPaymentLink));
orderRoutes.post(
    '/:orderId/cancel',
    validateParams(orderParamsSchema),
    validateBody(cancelOrderSchema),
    asyncHandler(controller.cancelOrder),
);
