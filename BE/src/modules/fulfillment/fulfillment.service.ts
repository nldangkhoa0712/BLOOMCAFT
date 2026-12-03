import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import { deleteJourneyPhoto, uploadJourneyPhoto } from '../../utils/image-storage';
import * as repository from './fulfillment.repository';
import type { Actor, ApplyActionResult, JourneyDetailRow, JourneyListRow } from './fulfillment.repository';
import {
    MAX_PHOTOS_PER_STEP,
    canActOnStep,
    toRecipeView,
    type RecipeView,
    type StepAction,
    type StepCode,
    type StepState,
    type TransitionFailure,
} from './fulfillment.rules';
import type {
    AssignInput,
    JourneyListQuery,
    PhotoBodyInput,
    PhotoVisibilityInput,
    QcInput,
    StepActionInput,
} from './fulfillment.schema';

const journeyNotFound = (): ApiError => new ApiError(404, 'JOURNEY_NOT_FOUND', 'Không tìm thấy hành trình');

const transitionMessages: Record<TransitionFailure, string> = {
    STEP_NOT_STARTABLE: 'Bước này không thể bắt đầu ở trạng thái hiện tại',
    STEP_NOT_COMPLETABLE: 'Bước này không thể hoàn thành ở trạng thái hiện tại',
    PREVIOUS_STEP_INCOMPLETE: 'Cần hoàn thành bước trước đó trước',
    QC_NOT_PENDING: 'Bó hoa này chưa ở bước chờ kiểm tra chất lượng',
    JOURNEY_CANCELLED: 'Hành trình đã bị huỷ',
};

/** Bước đang chờ làm tiếp theo, để danh sách hiển thị "đang ở đâu" mà không cần mở chi tiết. */
export function currentStepOf(steps: readonly StepState[]): StepCode | null {
    return steps.find((step) => step.status !== 'COMPLETED')?.code ?? null;
}

export interface JourneySummaryView extends Omit<JourneyListRow, 'steps'> {
    steps: StepState[];
    currentStep: StepCode | null;
}

const toSummary = (row: JourneyListRow): JourneySummaryView => ({ ...row, currentStep: currentStepOf(row.steps) });

export async function listJourneys(
    query: JourneyListQuery,
    scope: { floristId?: string } = {},
): Promise<{ journeys: JourneySummaryView[]; meta: PaginationMeta }> {
    const { rows, total } = await repository.findJourneysPage(
        {
            status: query.status,
            group: query.group,
            itemType: query.itemType,
            assigned: query.assigned,
            open: query.open,
            floristId: scope.floristId ?? query.floristId,
            search: query.search,
        },
        query.page,
        query.limit,
    );
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);

    return {
        journeys: rows.map(toSummary),
        meta: {
            page: query.page,
            limit: query.limit,
            totalItems: total,
            totalPages,
            hasNextPage: query.page < totalPages,
            hasPreviousPage: query.page > 1 && totalPages > 0,
        },
    };
}

export interface JourneyDetailView extends Omit<JourneyDetailRow, 'detailSteps' | 'recipeSnapshot'> {
    steps: JourneyDetailRow['detailSteps'];
    currentStep: StepCode | null;
    /** Công thức, nguyên liệu và hướng dẫn từ bản chụp lúc đặt; `null` với đơn không có công thức. */
    recipe: RecipeView | null;
}

/** Florist chỉ xem được hành trình mình đang phụ trách; hành trình khác trả 404 như không tồn tại. */
export async function getJourney(journeyId: string, actor: Actor): Promise<JourneyDetailView> {
    const detail = await repository.findJourneyDetail(journeyId);
    if (!detail) throw journeyNotFound();
    if (!actor.isAdmin && detail.floristId !== actor.userId) throw journeyNotFound();

    const { detailSteps, recipeSnapshot, ...rest } = detail;
    return { ...rest, steps: detailSteps, currentStep: currentStepOf(detailSteps), recipe: toRecipeView(recipeSnapshot) };
}

export const listFlorists = () => repository.findFlorists();

export async function assignFlorist(journeyId: string, input: AssignInput, adminId: string) {
    const result = await repository.assignFlorist(journeyId, input.floristId, adminId, input.note ?? null);

    switch (result.status) {
        case 'OK':
            return getJourney(journeyId, { userId: adminId, isAdmin: true });
        case 'JOURNEY_NOT_FOUND':
            throw journeyNotFound();
        case 'JOURNEY_CLOSED':
            throw new ApiError(409, 'JOURNEY_CLOSED', 'Hành trình đã xong hoặc đã huỷ, không thể phân công');
        case 'FLORIST_INVALID':
            throw new ApiError(422, 'FLORIST_INVALID', 'Chỉ có thể phân công người dùng đang hoạt động có vai trò florist');
    }
}

export async function unassignFlorist(journeyId: string, adminId: string) {
    const result = await repository.unassignFlorist(journeyId);
    if (result.status === 'JOURNEY_NOT_FOUND') throw journeyNotFound();
    if (result.status === 'JOURNEY_CLOSED') {
        throw new ApiError(409, 'JOURNEY_CLOSED', 'Hành trình đã xong hoặc đã huỷ, không thể bỏ phân công');
    }
    return getJourney(journeyId, { userId: adminId, isAdmin: true });
}

/** Lịch sử phân công (admin xem): ai được giao, bởi ai, từ lúc nào đến lúc nào. */
export async function getAssignmentHistory(journeyId: string) {
    const history = await repository.findAssignmentHistory(journeyId);
    if (!history) throw journeyNotFound();
    return history;
}

function throwActionError(result: Exclude<ApplyActionResult, { status: 'OK' }>): never {
    switch (result.status) {
        case 'JOURNEY_NOT_FOUND':
            throw journeyNotFound();
        case 'FORBIDDEN':
            throw new ApiError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện bước này');
        case 'INVALID_TRANSITION':
            throw new ApiError(409, 'INVALID_STEP_TRANSITION', transitionMessages[result.reason], { reason: result.reason });
        case 'PHOTO_REQUIRED':
            throw new ApiError(
                409,
                'PHOTO_REQUIRED',
                'Cần tải ít nhất một ảnh thành phẩm ở bước cắm hoa trước khi hoàn thành bước này',
            );
        case 'INVENTORY_MISMATCH':
            throw new ApiError(
                409,
                'INVENTORY_MISMATCH',
                'Tồn kho nguyên liệu không khớp với giữ chỗ của đơn nên chưa thể hoàn thành bước chuẩn bị. Hãy báo admin kiểm tra tồn kho.',
                { ingredientId: result.ingredientId },
            );
    }
}

async function perform(journeyId: string, actor: Actor, action: StepAction, note: string | null): Promise<JourneyDetailView> {
    const result = await repository.applyAction({ journeyId, actor, action, note, canAct: canActOnStep });
    if (result.status !== 'OK') throwActionError(result);
    return getJourney(journeyId, actor);
}

export const startStep = (journeyId: string, step: StepCode, input: StepActionInput, actor: Actor) =>
    perform(journeyId, actor, { type: 'START', step }, input.note ?? null);

export const completeStep = (journeyId: string, step: StepCode, input: StepActionInput, actor: Actor) =>
    perform(journeyId, actor, { type: 'COMPLETE', step }, input.note ?? null);

/** QC là việc của admin. Từ chối bắt buộc có ghi chú (đã kiểm tra ở schema). */
export function reviewQuality(journeyId: string, input: QcInput, actor: Actor) {
    return perform(journeyId, actor, { type: 'QC', result: input.result }, input.remarks ?? null);
}

/**
 * Tải ảnh của một bước: kiểm tra quyền trước khi tải lên Cloudinary, và dọn ảnh đã tải nếu ghi DB thất bại
 * để không để lại ảnh mồ côi.
 */
export async function addPhoto(
    journeyId: string,
    stepCode: StepCode,
    body: PhotoBodyInput,
    file: Buffer,
    actor: Actor,
): Promise<JourneyDetailView> {
    const access = await repository.checkPhotoAccess(journeyId, stepCode, actor, canActOnStep);

    switch (access.status) {
        case 'JOURNEY_NOT_FOUND':
        case 'STEP_NOT_FOUND':
            throw journeyNotFound();
        case 'FORBIDDEN':
            throw new ApiError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện bước này');
        case 'JOURNEY_CLOSED':
            throw new ApiError(409, 'JOURNEY_CLOSED', 'Hành trình đã huỷ, không thể thêm ảnh');
        case 'PHOTO_LIMIT':
            throw new ApiError(409, 'PHOTO_LIMIT_REACHED', `Mỗi bước chỉ có tối đa ${MAX_PHOTOS_PER_STEP} ảnh`);
        case 'OK':
            break;
    }

    const stored = await uploadJourneyPhoto(file);
    try {
        await repository.insertPhoto({
            stepId: access.stepId,
            publicId: stored.publicId,
            secureUrl: stored.secureUrl,
            caption: body.caption && body.caption !== '' ? body.caption : null,
            isPublic: body.isPublic,
            uploadedBy: actor.userId,
        });
    } catch (error) {
        await deleteJourneyPhoto(stored.publicId).catch(() => undefined);
        throw error;
    }

    return getJourney(journeyId, actor);
}

async function changePhoto(
    journeyId: string,
    photoId: string,
    change: repository.PhotoChange,
    actor: Actor,
): Promise<JourneyDetailView> {
    const result = await repository.mutatePhoto({ journeyId, photoId, actor, change, canAct: canActOnStep });

    switch (result.status) {
        case 'JOURNEY_NOT_FOUND':
            throw journeyNotFound();
        case 'FORBIDDEN':
            throw new ApiError(403, 'FORBIDDEN', 'Bạn không có quyền thay đổi ảnh này');
        case 'JOURNEY_CLOSED':
            throw new ApiError(409, 'JOURNEY_CLOSED', 'Hành trình đã xong hoặc đã huỷ, không thể thay đổi ảnh');
        case 'OK':
            // Xoá trên Cloudinary sau khi đã ghi DB; lỗi ở đây chỉ để lại ảnh mồ côi trên Cloudinary, không làm hỏng dữ liệu.
            if (change.type === 'DELETE') await deleteJourneyPhoto(result.publicId).catch(() => undefined);
            return getJourney(journeyId, actor);
    }
}

export const deletePhoto = (journeyId: string, photoId: string, actor: Actor) =>
    changePhoto(journeyId, photoId, { type: 'DELETE' }, actor);

export const setPhotoVisibility = (journeyId: string, photoId: string, input: PhotoVisibilityInput, actor: Actor) =>
    changePhoto(journeyId, photoId, { type: 'VISIBILITY', isPublic: input.isPublic }, actor);
