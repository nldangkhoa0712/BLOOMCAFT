import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { uploadSingleImage } from '../../middlewares/upload.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './admin-catalog.controller';
import {
    adminProductListQuerySchema,
    createCategorySchema,
    createProductSchema,
    idParamsSchema,
    imageParamsSchema,
    reorderImagesSchema,
    updateCategorySchema,
    updateImageSchema,
    updateProductSchema,
} from './admin-catalog.schema';

export const adminCatalogRoutes: Router = Router();

// Mọi route admin yêu cầu đăng nhập và role ADMIN.
adminCatalogRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminCatalogRoutes.get('/categories', asyncHandler(controller.listCategories));
adminCatalogRoutes.post('/categories', validateBody(createCategorySchema), asyncHandler(controller.createCategory));
adminCatalogRoutes.patch(
    '/categories/:id',
    validateParams(idParamsSchema),
    validateBody(updateCategorySchema),
    asyncHandler(controller.updateCategory),
);

adminCatalogRoutes.get('/products', validateQuery(adminProductListQuerySchema), asyncHandler(controller.listProducts));
adminCatalogRoutes.post('/products', validateBody(createProductSchema), asyncHandler(controller.createProduct));
adminCatalogRoutes.get('/products/:id', validateParams(idParamsSchema), asyncHandler(controller.getProduct));
adminCatalogRoutes.patch(
    '/products/:id',
    validateParams(idParamsSchema),
    validateBody(updateProductSchema),
    asyncHandler(controller.updateProduct),
);

adminCatalogRoutes.post(
    '/products/:id/images',
    validateParams(idParamsSchema),
    uploadSingleImage,
    asyncHandler(controller.uploadImage),
);
adminCatalogRoutes.put(
    '/products/:id/images/order',
    validateParams(idParamsSchema),
    validateBody(reorderImagesSchema),
    asyncHandler(controller.reorderImages),
);
adminCatalogRoutes.patch(
    '/products/:id/images/:imageId',
    validateParams(imageParamsSchema),
    validateBody(updateImageSchema),
    asyncHandler(controller.updateImage),
);
adminCatalogRoutes.delete(
    '/products/:id/images/:imageId',
    validateParams(imageParamsSchema),
    asyncHandler(controller.deleteImage),
);
