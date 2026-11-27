interface PostgresErrorLike {
    code?: unknown;
    constraint?: unknown;
    cause?: unknown;
}

function findPostgresError(error: unknown): PostgresErrorLike | null {
    let current: unknown = error;

    for (let depth = 0; depth < 4 && typeof current === 'object' && current !== null; depth += 1) {
        const candidate = current as PostgresErrorLike;
        if (typeof candidate.code === 'string') return candidate;
        current = candidate.cause;
    }

    return null;
}

/** Nhận biết vi phạm unique (23505), có thể kèm tên constraint. Drizzle bọc lỗi pg trong `cause`. */
export function isUniqueViolation(error: unknown, constraint?: string): boolean {
    const pgError = findPostgresError(error);
    if (pgError?.code !== '23505') return false;
    return constraint === undefined || pgError.constraint === constraint;
}
