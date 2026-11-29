import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validateBody, validateParams } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './addresses.controller';
import { addressParamsSchema, createAddressSchema, updateAddressSchema } from './addresses.schema';

/** Sổ địa chỉ của người dùng đang đăng nhập (mọi role). */
export const addressRoutes: Router = Router();
addressRoutes.use(authenticate);

addressRoutes.get('/', asyncHandler(controller.listAddresses));
addressRoutes.post('/', validateBody(createAddressSchema), asyncHandler(controller.createAddress));
addressRoutes.patch(
    '/:addressId',
    validateParams(addressParamsSchema),
    validateBody(updateAddressSchema),
    asyncHandler(controller.updateAddress),
);
addressRoutes.put('/:addressId/default', validateParams(addressParamsSchema), asyncHandler(controller.setDefaultAddress));
addressRoutes.delete('/:addressId', validateParams(addressParamsSchema), asyncHandler(controller.deleteAddress));
