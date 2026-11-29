import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './admin-users.controller';
import { adminUserListQuerySchema, adminUserParamsSchema, updateRolesSchema } from './admin-users.schema';

/** Quản trị người dùng. Mount tại `/api/v1/admin/users`. */
export const adminUserRoutes: Router = Router();

adminUserRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminUserRoutes.get('/', validateQuery(adminUserListQuerySchema), asyncHandler(controller.listUsers));
adminUserRoutes.get('/:userId', validateParams(adminUserParamsSchema), asyncHandler(controller.getUser));
adminUserRoutes.put(
    '/:userId/roles',
    validateParams(adminUserParamsSchema),
    validateBody(updateRolesSchema),
    asyncHandler(controller.updateRoles),
);
adminUserRoutes.post('/:userId/lock', validateParams(adminUserParamsSchema), asyncHandler(controller.lockUser));
adminUserRoutes.post('/:userId/unlock', validateParams(adminUserParamsSchema), asyncHandler(controller.unlockUser));
