import { Router } from 'express';
import { authenticate } from '../../middlewares/auth.middleware';
import {
    forgotPasswordRateLimiter,
    loginRateLimiter,
    refreshRateLimiter,
    registerRateLimiter,
    resetPasswordRateLimiter,
} from '../../middlewares/rate-limit.middleware';
import { validateBody } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './identity.controller';
import {
    forgotPasswordSchema,
    googleLoginSchema,
    loginSchema,
    registerSchema,
    resetPasswordSchema,
    updateProfileSchema,
} from './identity.schema';

export const identityRoutes: Router = Router();

identityRoutes.post('/register', registerRateLimiter, validateBody(registerSchema), asyncHandler(controller.register));
identityRoutes.post('/login', loginRateLimiter, validateBody(loginSchema), asyncHandler(controller.login));
identityRoutes.post('/google', loginRateLimiter, validateBody(googleLoginSchema), asyncHandler(controller.googleLogin));
identityRoutes.post(
    '/forgot-password',
    forgotPasswordRateLimiter,
    validateBody(forgotPasswordSchema),
    asyncHandler(controller.forgotPassword),
);
identityRoutes.post(
    '/reset-password',
    resetPasswordRateLimiter,
    validateBody(resetPasswordSchema),
    asyncHandler(controller.resetPassword),
);
identityRoutes.post('/refresh', refreshRateLimiter, asyncHandler(controller.refresh));
identityRoutes.post('/logout', asyncHandler(controller.logout));
identityRoutes.get('/profile', authenticate, asyncHandler(controller.getProfile));
identityRoutes.patch(
    '/profile',
    authenticate,
    validateBody(updateProfileSchema),
    asyncHandler(controller.updateProfile),
);
