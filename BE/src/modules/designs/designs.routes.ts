import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './designs.controller';
import { createDesignSchema, designParamsSchema, listDesignsQuerySchema, versionParamsSchema } from './designs.schema';

/** Thiết kế bó hoa bằng AI của người dùng đang đăng nhập. Mount tại `/api/v1/designs`. */
export const designRoutes: Router = Router();
designRoutes.use(authenticate);

designRoutes.get('/', validateQuery(listDesignsQuerySchema), asyncHandler(controller.listDesigns));
designRoutes.post('/', validateBody(createDesignSchema), asyncHandler(controller.createDesign));
designRoutes.get('/:designId', validateParams(designParamsSchema), asyncHandler(controller.getDesign));
designRoutes.post('/:designId/regenerate', validateParams(designParamsSchema), asyncHandler(controller.regenerateDesign));
designRoutes.post(
    '/:designId/versions/:versionId/select',
    validateParams(versionParamsSchema),
    asyncHandler(controller.selectVersion),
);
