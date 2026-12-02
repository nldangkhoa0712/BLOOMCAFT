import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validateBody } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './payments.controller';
import { confirmVnpaySchema } from './payments.schema';

export const paymentRoutes: Router = Router();

// IPN do VNPay gọi, không có token đăng nhập; tính xác thực nằm ở chữ ký.
paymentRoutes.get('/vnpay/ipn', asyncHandler(controller.vnpayIpn));
paymentRoutes.post(
    '/vnpay/confirm',
    authenticate,
    validateBody(confirmVnpaySchema),
    asyncHandler(controller.confirmVnpayReturn),
);
