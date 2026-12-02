import 'dotenv/config';
import { z } from 'zod';

const booleanFromString = z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true');

const envSchema = z.object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(5000),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL là bắt buộc'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET phải có ít nhất 32 ký tự'),
    JWT_ISSUER: z.string().min(1, 'JWT_ISSUER là bắt buộc'),
    JWT_AUDIENCE: z.string().min(1, 'JWT_AUDIENCE là bắt buộc'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
    /** Thời hạn phiên khi khách KHÔNG chọn "Ghi nhớ đăng nhập". Phải ngắn hơn REFRESH_TOKEN_TTL_DAYS để phân biệt được hai loại phiên. */
    REFRESH_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(24),
    CORS_ORIGIN: z.string().url().default('http://localhost:5173'),
    COOKIE_SECURE: booleanFromString,
    DATABASE_SSL: z
        .enum(['true', 'false'])
        .default('true')
        .transform((value) => value === 'true'),
    REGISTER_RATE_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(5),
    LOGIN_RATE_LIMIT_PER_15_MINUTES: z.coerce.number().int().positive().default(10),
    REFRESH_RATE_LIMIT_PER_15_MINUTES: z.coerce.number().int().positive().default(30),
    CLOUDINARY_CLOUD_NAME: z.string().min(1).optional(),
    CLOUDINARY_API_KEY: z.string().min(1).optional(),
    CLOUDINARY_API_SECRET: z.string().min(1).optional(),
    /** OAuth Client ID của Google (công khai). Không có thì `POST /identity/google` trả `503 GOOGLE_NOT_CONFIGURED`. */
    GOOGLE_CLIENT_ID: z.string().min(1).optional(),
    /** Gửi email OTP. Thiếu `SMTP_HOST` thì không gửi thật: môi trường phát triển chỉ in nội dung mail ra console. */
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_SECURE: booleanFromString,
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM: z.string().min(1).default('BloomCraft <no-reply@bloomcraft.local>'),
    FORGOT_PASSWORD_RATE_LIMIT_PER_15_MINUTES: z.coerce.number().int().positive().default(5),
    RESET_PASSWORD_RATE_LIMIT_PER_15_MINUTES: z.coerce.number().int().positive().default(10),
    /** Khoá OpenAI API cho AI Designer. Không có khoá thì API thiết kế trả `503 AI_NOT_CONFIGURED`, phần còn lại vẫn chạy. */
    OPENAI_API_KEY: z.string().min(1).optional(),
    OPENAI_MODEL: z.string().min(1).default('gpt-4o-mini'),
    /** Tổng thời gian tối đa cho các lần gọi AI của một lượt tạo hoặc tạo lại thiết kế. */
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(45_000),
    /** Số lượt tạo hoặc tạo lại thiết kế tối đa mỗi người mỗi giờ. */
    DESIGN_GENERATION_LIMIT_PER_HOUR: z.coerce.number().int().positive().default(10),
    /** Thanh toán VNPay (sandbox). Thiếu một trong ba biến đầu thì VNPay báo "chưa cấu hình", COD vẫn chạy. */
    VNPAY_TMN_CODE: z.string().min(1).optional(),
    VNPAY_HASH_SECRET: z.string().min(1).optional(),
    VNPAY_URL: z.string().url().optional(),
    /** API hỏi kết quả giao dịch; mặc định suy ra từ `VNPAY_URL`. */
    VNPAY_API_URL: z.string().url().optional(),
    /** Trang FE VNPay đưa khách về sau khi trả tiền; mặc định `${CORS_ORIGIN}/payment/vnpay-return`. */
    VNPAY_RETURN_URL: z.string().url().optional(),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | undefined;

export function getEnv(): AppEnv {
    if (!cachedEnv) {
        const result = envSchema.safeParse(process.env);

        if (!result.success) {
            const details = result.error.issues
                .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
                .join('; ');
            throw new Error(`Cấu hình môi trường không hợp lệ: ${details}`);
        }

        cachedEnv = result.data;
    }

    return cachedEnv;
}

export function resetEnvCacheForTests(): void {
    cachedEnv = undefined;
}
