import { Router } from 'express';
import { authenticate, authorizeRoles } from '../../middlewares/auth.middleware';
import { uploadSingleImage } from '../../middlewares/upload.middleware';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.middleware';
import { asyncHandler } from '../../utils/async-handler';
import * as controller from './fulfillment.controller';
import {
    assignSchema,
    journeyListQuerySchema,
    journeyParamsSchema,
    photoBodySchema,
    photoParamsSchema,
    photoVisibilitySchema,
    qcSchema,
    stepActionSchema,
    stepParamsSchema,
} from './fulfillment.schema';

/** Admin: toàn quyền trên hành trình (phân công, QC, bàn giao, làm thay florist). */
export const adminJourneyRoutes: Router = Router();
adminJourneyRoutes.use(authenticate, authorizeRoles('ADMIN'));

adminJourneyRoutes.get('/', validateQuery(journeyListQuerySchema), asyncHandler(controller.listJourneys));
// `/florists` đứng trước `/:journeyId` để không bị coi là id hành trình.
adminJourneyRoutes.get('/florists', asyncHandler(controller.listFlorists));
adminJourneyRoutes.get('/:journeyId', validateParams(journeyParamsSchema), asyncHandler(controller.getJourney));
adminJourneyRoutes.post(
    '/:journeyId/assign',
    validateParams(journeyParamsSchema),
    validateBody(assignSchema),
    asyncHandler(controller.assign),
);
adminJourneyRoutes.get(
    '/:journeyId/assignments',
    validateParams(journeyParamsSchema),
    asyncHandler(controller.assignmentHistory),
);
adminJourneyRoutes.post('/:journeyId/unassign', validateParams(journeyParamsSchema), asyncHandler(controller.unassign));
adminJourneyRoutes.post(
    '/:journeyId/qc',
    validateParams(journeyParamsSchema),
    validateBody(qcSchema),
    asyncHandler(controller.reviewQuality),
);

/** Các thao tác trên bước dùng chung cho admin và florist; quyền chi tiết do tầng dữ liệu kiểm tra. */
function mountStepRoutes(router: Router): void {
    router.post(
        '/:journeyId/steps/:stepCode/start',
        validateParams(stepParamsSchema),
        validateBody(stepActionSchema),
        asyncHandler(controller.startStep),
    );
    router.post(
        '/:journeyId/steps/:stepCode/complete',
        validateParams(stepParamsSchema),
        validateBody(stepActionSchema),
        asyncHandler(controller.completeStep),
    );
    router.post(
        '/:journeyId/steps/:stepCode/photos',
        validateParams(stepParamsSchema),
        uploadSingleImage,
        validateBody(photoBodySchema),
        asyncHandler(controller.addPhoto),
    );
    router.patch(
        '/:journeyId/photos/:photoId',
        validateParams(photoParamsSchema),
        validateBody(photoVisibilitySchema),
        asyncHandler(controller.setPhotoVisibility),
    );
    router.delete('/:journeyId/photos/:photoId', validateParams(photoParamsSchema), asyncHandler(controller.deletePhoto));
}
mountStepRoutes(adminJourneyRoutes);

/** Florist: chỉ thấy và làm trên hành trình đang được phân công cho mình. */
export const floristJourneyRoutes: Router = Router();
floristJourneyRoutes.use(authenticate, authorizeRoles('FLORIST'));

floristJourneyRoutes.get('/', validateQuery(journeyListQuerySchema), asyncHandler(controller.listMyJourneys));
floristJourneyRoutes.get('/:journeyId', validateParams(journeyParamsSchema), asyncHandler(controller.getJourney));
mountStepRoutes(floristJourneyRoutes);
