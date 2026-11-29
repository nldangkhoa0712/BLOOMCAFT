import { getEnv } from '../../configs/env';
import { ApiError } from '../../utils/api-error';
import type { PaginationMeta } from '../../utils/api-response';
import { toThousandths } from '../admin-ingredients/admin-ingredients.rules';
import {
    AiProviderError,
    buildOptimizePrompt,
    buildParsePrompt,
    createDeadline,
    getAiProvider,
    optimizeOutputSchema,
    parsedRequirementsSchema,
    runJsonStep,
    type AiProvider,
    type ParsedRequirements,
} from './designs.ai';
import * as repository from './designs.repository';
import type { DesignListRow, DesignRow, VersionItemRow, VersionRow } from './designs.repository';
import {
    MAX_PROPOSALS,
    MIN_BUDGET_MINOR,
    canRegenerate,
    evaluateProposal,
    isBudgetTooLow,
    proposalSignature,
    type Candidate,
    type RejectReason,
} from './designs.rules';
import type { CreateDesignInput, ListDesignsQuery } from './designs.schema';

const HOUR_MS = 60 * 60 * 1000;

export interface VersionItemView extends VersionItemRow {
    /** Tồn khả dụng hiện tại đủ cho số lượng của dòng này. */
    enough: boolean;
}

export interface VersionView extends Omit<VersionRow, 'items'> {
    items: VersionItemView[];
    /** Giá dự kiến vượt ngân sách của thiết kế (chỉ có thể xảy ra nếu ngân sách bị đổi sau khi tạo; BE loại phương án vượt lúc tạo). */
    overBudget: boolean;
    /** Có nguyên liệu không còn đủ tồn hoặc đã ngừng dùng. */
    stockWarning: boolean;
    canSelect: boolean;
}

export interface DesignDetailView extends Omit<DesignRow, 'userId'> {
    versions: VersionView[];
    canRegenerate: boolean;
}

export function buildDesignDetail(detail: { design: DesignRow; versions: VersionRow[] }): DesignDetailView {
    const { userId: _userId, ...design } = detail.design;
    const budgetMinor = design.budget === null ? null : Math.round(Number(design.budget) * 100);
    const confirmed = design.status === 'CONFIRMED';

    const versions = detail.versions.map((version): VersionView => {
        const items = version.items.map(
            (item): VersionItemView => ({
                ...item,
                enough: item.active && toThousandths(item.availableQty) >= toThousandths(item.quantity),
            }),
        );
        const stockWarning = items.some((item) => !item.enough);
        const overBudget = budgetMinor !== null && Math.round(Number(version.estimatedPrice) * 100) > budgetMinor;

        return {
            ...version,
            items,
            overBudget,
            stockWarning,
            canSelect: !confirmed && version.status === 'PROPOSED' && !stockWarning && items.length > 0,
        };
    });

    return { ...design, versions, canRegenerate: canRegenerate(design.status) };
}

const designNotFound = (): ApiError => new ApiError(404, 'DESIGN_NOT_FOUND', 'Không tìm thấy thiết kế');
const designConfirmed = (): ApiError =>
    new ApiError(409, 'DESIGN_CONFIRMED', 'Thiết kế đã được chốt phương án, không thể tạo lại hoặc chọn lại');

function requireProvider(): AiProvider {
    const provider = getAiProvider();
    if (!provider) {
        throw new ApiError(503, 'AI_NOT_CONFIGURED', 'Tính năng AI Designer chưa được cấu hình');
    }
    return provider;
}

async function assertWithinRateLimit(userId: string, now: Date): Promise<void> {
    const limit = getEnv().DESIGN_GENERATION_LIMIT_PER_HOUR;
    const used = await repository.countRecentAttempts(userId, new Date(now.getTime() - HOUR_MS));
    if (used >= limit) {
        throw new ApiError(429, 'DESIGN_RATE_LIMITED', `Bạn chỉ được tạo thiết kế tối đa ${limit} lần mỗi giờ, vui lòng thử lại sau`);
    }
}

function toApiError(error: unknown, designId: string): ApiError {
    if (error instanceof AiProviderError) {
        const details = { designId };
        switch (error.kind) {
            case 'TIMEOUT':
                return new ApiError(504, 'AI_TIMEOUT', 'AI xử lý quá lâu, vui lòng thử lại', details);
            case 'INVALID_OUTPUT':
                return new ApiError(502, 'AI_INVALID_RESPONSE', 'AI trả về kết quả không hợp lệ, vui lòng thử lại', details);
            default:
                return new ApiError(502, 'AI_UNAVAILABLE', 'Không kết nối được dịch vụ AI, vui lòng thử lại sau', details);
        }
    }
    return error instanceof ApiError ? error : new ApiError(500, 'INTERNAL_ERROR', 'Không thể tạo thiết kế');
}

const failureMessage = (error: unknown): string =>
    error instanceof AiProviderError ? `${error.kind}: ${error.message}` : 'Lỗi không xác định';

/** Lấy yêu cầu đã phân tích; tạo lại thiết kế dùng lại kết quả cũ, chỉ chạy PARSE khi chưa có. */
async function resolveRequirements(
    provider: AiProvider,
    design: DesignRow,
    deadline: ReturnType<typeof createDeadline>,
): Promise<ParsedRequirements> {
    const stored = parsedRequirementsSchema.safeParse(design.parsedRequirements);
    if (design.parsedRequirements && stored.success) return stored.data;

    const colors = Array.isArray(design.preferredColors) ? (design.preferredColors as string[]) : [];
    const startedAt = Date.now();
    try {
        const parsed = await runJsonStep(
            provider,
            buildParsePrompt({
                prompt: design.originalPrompt,
                occasion: design.occasion,
                recipientType: design.recipientType,
                budget: design.budget === null ? null : Number(design.budget),
                colors,
                style: design.style,
            }),
            parsedRequirementsSchema,
            deadline,
            600,
        );
        await repository.saveParsedRequirements(design.id, parsed);
        await repository.insertLog({
            designId: design.id,
            operation: 'PARSE',
            modelName: provider.modelName,
            status: 'SUCCESS',
            durationMs: Date.now() - startedAt,
            inputMetadata: { promptLength: design.originalPrompt.length },
            outputMetadata: { colors: parsed.colors.length, keywords: parsed.keywords.length },
        });
        return parsed;
    } catch (error) {
        await repository.insertLog({
            designId: design.id,
            operation: 'PARSE',
            modelName: provider.modelName,
            status: 'FAILED',
            durationMs: Date.now() - startedAt,
            inputMetadata: { promptLength: design.originalPrompt.length },
            errorMessage: failureMessage(error),
        });
        throw toApiError(error, design.id);
    }
}

function countReasons(reasons: RejectReason[]): Record<string, number> {
    return reasons.reduce<Record<string, number>>((acc, reason) => ({ ...acc, [reason]: (acc[reason] ?? 0) + 1 }), {});
}

/** Một lượt tạo hoặc tạo lại: PARSE (nếu chưa có) -> chọn ứng viên -> OPTIMIZE -> BE kiểm tra -> lưu phương án hợp lệ. */
async function runGeneration(userId: string, design: DesignRow, provider: AiProvider): Promise<DesignDetailView> {
    const deadline = createDeadline(getEnv().AI_TIMEOUT_MS);
    const requirements = await resolveRequirements(provider, design, deadline);

    const formColors = Array.isArray(design.preferredColors) ? (design.preferredColors as string[]) : [];
    const candidates = await repository.findCandidates([...formColors, ...requirements.colors]);
    if (!candidates.some((candidate) => candidate.ingredientType === 'FLOWER')) {
        throw new ApiError(
            422,
            'NOT_ENOUGH_INGREDIENTS',
            'Hiện chưa đủ nguyên liệu trong kho để thiết kế bó hoa, vui lòng thử lại sau',
            { designId: design.id },
        );
    }

    // Giới hạn cứng chỉ lấy từ ô ngân sách khách nhập; số AI trích từ prompt chỉ làm gợi ý cho bước tối ưu.
    const budgetMinor = design.budget === null ? null : Math.round(Number(design.budget) * 100);
    const budgetVnd = design.budget !== null ? Number(design.budget) : requirements.budgetVnd;
    const previous = design.status === 'GENERATED' ? await repository.findPreviousProposals(design.id) : [];
    const seenSignatures = new Set(previous.map(proposalSignature));
    const byId: ReadonlyMap<string, Candidate> = new Map(candidates.map((candidate) => [candidate.id, candidate]));

    const startedAt = Date.now();
    const inputMetadata = { candidateCount: candidates.length, hasBudget: budgetMinor !== null };

    let output;
    try {
        output = await runJsonStep(
            provider,
            buildOptimizePrompt(requirements, budgetVnd, candidates, previous),
            optimizeOutputSchema,
            deadline,
        );
    } catch (error) {
        await repository.insertLog({
            designId: design.id,
            operation: 'OPTIMIZE',
            modelName: provider.modelName,
            status: 'FAILED',
            durationMs: Date.now() - startedAt,
            inputMetadata,
            errorMessage: failureMessage(error),
        });
        throw toApiError(error, design.id);
    }

    const accepted = [];
    const rejected: RejectReason[] = [];
    for (const proposal of output.proposals) {
        if (accepted.length >= MAX_PROPOSALS) break;
        const evaluation = evaluateProposal(proposal, byId, budgetMinor);
        if (!evaluation.ok) {
            rejected.push(evaluation.reason);
            continue;
        }
        const signature = proposalSignature(proposal.items);
        if (seenSignatures.has(signature)) {
            rejected.push('DUPLICATE_PROPOSAL');
            continue;
        }
        seenSignatures.add(signature);
        accepted.push({ title: proposal.title, explanation: proposal.explanation, evaluation });
    }

    await repository.insertLog({
        designId: design.id,
        operation: 'OPTIMIZE',
        modelName: provider.modelName,
        status: accepted.length > 0 ? 'SUCCESS' : 'FAILED',
        durationMs: Date.now() - startedAt,
        inputMetadata,
        outputMetadata: { proposalCount: output.proposals.length, acceptedCount: accepted.length, rejected: countReasons(rejected) },
        errorMessage: accepted.length > 0 ? null : 'Không có phương án hợp lệ',
    });

    if (accepted.length === 0) {
        throw new ApiError(
            422,
            'NO_VALID_PROPOSAL',
            'Chưa tạo được phương án phù hợp với ngân sách và nguyên liệu hiện có. Hãy thử tăng ngân sách hoặc đổi yêu cầu',
            { designId: design.id, rejected: countReasons(rejected) },
        );
    }

    const saved = await repository.saveProposals(userId, design.id, accepted, new Date());
    if (saved.status === 'DESIGN_NOT_FOUND') throw designNotFound();
    if (saved.status === 'DESIGN_CONFIRMED') throw designConfirmed();

    return getDesign(userId, design.id);
}

export async function createDesign(userId: string, input: CreateDesignInput): Promise<DesignDetailView> {
    // Ngân sách dưới giá tối thiểu không thể đạt: báo ngay, không tạo thiết kế và không gọi AI.
    if (input.budget !== undefined && isBudgetTooLow(Math.round(input.budget * 100))) {
        throw new ApiError(
            422,
            'BUDGET_TOO_LOW',
            `Ngân sách tối thiểu là ${MIN_BUDGET_MINOR / 100} đ để có thể tạo một bó hoa`,
            { minBudget: MIN_BUDGET_MINOR / 100 },
        );
    }
    const provider = requireProvider();
    await assertWithinRateLimit(userId, new Date());

    const design = await repository.insertDesign(userId, input);
    return runGeneration(userId, design, provider);
}

export async function regenerateDesign(userId: string, designId: string): Promise<DesignDetailView> {
    const provider = requireProvider();
    const design = await repository.findOwnedDesign(userId, designId);
    if (!design) throw designNotFound();
    if (!canRegenerate(design.status)) throw designConfirmed();

    await assertWithinRateLimit(userId, new Date());
    return runGeneration(userId, design, provider);
}

export async function getDesign(userId: string, designId: string): Promise<DesignDetailView> {
    const detail = await repository.findDesignDetail(userId, designId);
    if (!detail) throw designNotFound();
    return buildDesignDetail(detail);
}

export async function listDesigns(
    userId: string,
    query: ListDesignsQuery,
): Promise<{ designs: DesignListRow[]; meta: PaginationMeta }> {
    const { rows, total } = await repository.findDesignsPage(userId, query.page, query.limit);
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    return {
        designs: rows,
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

export async function selectVersion(userId: string, designId: string, versionId: string): Promise<DesignDetailView> {
    const result = await repository.selectVersion(userId, designId, versionId);

    switch (result.status) {
        case 'OK':
            return getDesign(userId, designId);
        case 'DESIGN_NOT_FOUND':
            throw designNotFound();
        case 'VERSION_NOT_FOUND':
            throw new ApiError(404, 'VERSION_NOT_FOUND', 'Không tìm thấy phiên bản thiết kế');
        case 'DESIGN_CONFIRMED':
            throw designConfirmed();
        case 'INSUFFICIENT_STOCK':
            throw new ApiError(
                409,
                'INSUFFICIENT_STOCK',
                'Phương án này không còn đủ nguyên liệu trong kho, vui lòng chọn phương án khác hoặc tạo lại',
                { ingredientIds: result.ingredientIds },
            );
    }
}
