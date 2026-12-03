type Level = 'error' | 'info' | 'warn';

const SENSITIVE_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|otp|hash/i;
const MAX_DEPTH = 4;

/** Che các trường nhạy cảm (mật khẩu, token, khoá API...) trước khi ghi log. */
export function redact(value: unknown, depth = 0): unknown {
    if (value === null || typeof value !== 'object') return value;
    if (depth >= MAX_DEPTH) return '[...]';
    if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
    return Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([key, item]) => [
            key,
            SENSITIVE_KEY.test(key) ? '[REDACTED]' : redact(item, depth + 1),
        ]),
    );
}

function serializeError(error: unknown): unknown {
    if (error instanceof Error) {
        return { name: error.name, message: error.message, ...(process.env.NODE_ENV === 'production' ? {} : { stack: error.stack }) };
    }
    return redact(error);
}

function write(level: Level, message: string, meta?: Record<string, unknown>): void {
    if (process.env.NODE_ENV === 'test' && level !== 'error') return;
    const entry = { time: new Date().toISOString(), level, message, ...(meta ? (redact(meta) as Record<string, unknown>) : {}) };
    const line = JSON.stringify(entry);
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
}

export const logger = {
    error: (message: string, error?: unknown, meta?: Record<string, unknown>) =>
        write('error', message, { ...(error === undefined ? {} : { error: serializeError(error) }), ...meta }),
    info: (message: string, meta?: Record<string, unknown>) => write('info', message, meta),
    warn: (message: string, meta?: Record<string, unknown>) => write('warn', message, meta),
};
