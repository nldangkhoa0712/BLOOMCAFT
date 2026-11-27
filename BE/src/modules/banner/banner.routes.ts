import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { uploadSingleImage } from '../../middlewares/upload.middleware';
import { validateBody, validateParams } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './banner.controller';
import { idParamsSchema, reorderBannersSchema, updateBannerSchema } from './banner.schema';

/** Công khai: banner đang bật cho trang chủ. */
export const bannerPublicRoutes: Router = Router();
bannerPublicRoutes.get('/', asyncHandler(controller.listPublicBanners));

/** Quản trị: yêu cầu đăng nhập và role ADMIN. */
export const bannerAdminRoutes: Router = Router();
bannerAdminRoutes.use(authenticate, authorizeRoles('ADMIN'));

bannerAdminRoutes.get('/', asyncHandler(controller.listAdminBanners));
bannerAdminRoutes.post('/', uploadSingleImage, asyncHandler(controller.createBanner));
bannerAdminRoutes.put('/order', validateBody(reorderBannersSchema), asyncHandler(controller.reorderBanners));
bannerAdminRoutes.patch(
    '/:id',
    validateParams(idParamsSchema),
    validateBody(updateBannerSchema),
    asyncHandler(controller.updateBanner),
);
bannerAdminRoutes.put(
    '/:id/image',
    validateParams(idParamsSchema),
    uploadSingleImage,
    asyncHandler(controller.replaceBannerImage),
);
bannerAdminRoutes.delete('/:id', validateParams(idParamsSchema), asyncHandler(controller.deleteBanner));
