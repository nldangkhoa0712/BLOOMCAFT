import type { Request, Response } from 'express';
import type { StepCode } from './fulfillment.rules';
import { sendSuccess } from '../../utils/api-response';
import type { Actor } from './fulfillment.repository';
import type {
    AssignInput,
    JourneyListQuery,
    PhotoBodyInput,
    PhotoVisibilityInput,
    QcInput,
    StepActionInput,
} from './fulfillment.schema';
import * as service from './fulfillment.service';

const journeyIdOf = (request: Request): string => String(request.params.journeyId);
const stepOf = (request: Request): StepCode => String(request.params.stepCode) as StepCode;

/** Admin làm được mọi việc; florist chỉ trên hành trình được phân công cho mình (kiểm tra ở tầng dữ liệu). */
const actorOf = (request: Request): Actor => ({
    userId: request.auth!.userId,
    isAdmin: request.auth!.roles.includes('ADMIN'),
});

export async function listJourneys(request: Request, response: Response): Promise<Response> {
    const { journeys, meta } = await service.listJourneys(request.query as unknown as JourneyListQuery);
    return sendSuccess(response, journeys, { meta });
}

/** Việc của tôi: luôn giới hạn theo florist đang đăng nhập, bỏ qua `floristId` trong query. */
export async function listMyJourneys(request: Request, response: Response): Promise<Response> {
    const { journeys, meta } = await service.listJourneys(request.query as unknown as JourneyListQuery, {
        floristId: request.auth!.userId,
    });
    return sendSuccess(response, journeys, { meta });
}

export async function listFlorists(_request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.listFlorists());
}

export async function getJourney(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getJourney(journeyIdOf(request), actorOf(request)));
}

export async function assign(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.assignFlorist(journeyIdOf(request), request.body as AssignInput, request.auth!.userId),
    );
}

export async function unassign(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.unassignFlorist(journeyIdOf(request), request.auth!.userId));
}

export async function assignmentHistory(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.getAssignmentHistory(journeyIdOf(request)));
}

const photoIdOf = (request: Request): string => String(request.params.photoId);

export async function deletePhoto(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.deletePhoto(journeyIdOf(request), photoIdOf(request), actorOf(request)));
}

export async function setPhotoVisibility(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.setPhotoVisibility(journeyIdOf(request), photoIdOf(request), request.body as PhotoVisibilityInput, actorOf(request)),
    );
}

export async function startStep(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.startStep(journeyIdOf(request), stepOf(request), request.body as StepActionInput, actorOf(request)),
    );
}

export async function completeStep(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.completeStep(journeyIdOf(request), stepOf(request), request.body as StepActionInput, actorOf(request)),
    );
}

export async function reviewQuality(request: Request, response: Response): Promise<Response> {
    return sendSuccess(response, await service.reviewQuality(journeyIdOf(request), request.body as QcInput, actorOf(request)));
}

export async function addPhoto(request: Request, response: Response): Promise<Response> {
    return sendSuccess(
        response,
        await service.addPhoto(
            journeyIdOf(request),
            stepOf(request),
            request.body as PhotoBodyInput,
            request.file!.buffer,
            actorOf(request),
        ),
        { statusCode: 201 },
    );
}
