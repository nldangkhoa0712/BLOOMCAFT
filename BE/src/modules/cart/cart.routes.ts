import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validateBody, validateParams } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './cart.controller';
import { addCartItemSchema, cartProductParamsSchema, updateCartItemSchema } from './cart.schema';

/** Giỏ hàng của người dùng đang đăng nhập (mọi role). */
export const cartRoutes: Router = Router();
cartRoutes.use(authenticate);

cartRoutes.get('/', asyncHandler(controller.getCart));
cartRoutes.delete('/', asyncHandler(controller.clearCart));
cartRoutes.post('/items', validateBody(addCartItemSchema), asyncHandler(controller.addItem));
cartRoutes.patch(
    '/items/:productId',
    validateParams(cartProductParamsSchema),
    validateBody(updateCartItemSchema),
    asyncHandler(controller.setItemQuantity),
);
cartRoutes.delete('/items/:productId', validateParams(cartProductParamsSchema), asyncHandler(controller.removeItem));
