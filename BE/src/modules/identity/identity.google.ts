import { createPublicKey, verify, type JsonWebKeyInput } from 'node:crypto';
import { ApiError } from '../../utils/api-error';

const GOOGLE_CERTS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const CERTS_TTL_MS = 60 * 60 * 1000;

export interface GoogleProfile {
    /** Mã định danh ổn định của tài khoản Google. */
    sub: string;
    email: string;
    name: string;
    picture: string | null;
}

interface GoogleJwk {
    kid?: string;
    kty?: string;
    alg?: string;
    use?: string;
    n?: string;
    e?: string;
}

let certsCache: { keys: GoogleJwk[]; fetchedAt: number } | null = null;

export function resetGoogleCertsCacheForTests(): void {
    certsCache = null;
}

async function loadKeys(forceRefresh: boolean, now: number): Promise<GoogleJwk[]> {
    if (!forceRefresh && certsCache && now - certsCache.fetchedAt < CERTS_TTL_MS) return certsCache.keys;

    let body: { keys?: GoogleJwk[] } | null;
    try {
        const response = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`status ${response.status}`);
        body = (await response.json()) as { keys?: GoogleJwk[] } | null;
    } catch {
        throw new ApiError(502, 'GOOGLE_UNAVAILABLE', 'Không kết nối được Google, vui lòng thử lại');
    }

    certsCache = { keys: body?.keys ?? [], fetchedAt: now };
    return certsCache.keys;
}

const invalidToken = (): ApiError => new ApiError(401, 'INVALID_GOOGLE_TOKEN', 'Đăng nhập Google không hợp lệ');

function decodePart(part: string): Record<string, unknown> {
    try {
        const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
        if (typeof value === 'object' && value !== null) return value as Record<string, unknown>;
    } catch {
        // rơi xuống lỗi chung bên dưới
    }
    throw invalidToken();
}

/**
 * Kiểm tra ID token của Google: chữ ký RS256 theo khoá công khai của Google, nơi phát hành, `aud` đúng Client ID
 * của ứng dụng, chưa hết hạn và email đã được Google xác minh. Không dùng thư viện ngoài.
 */
export async function verifyGoogleIdToken(
    idToken: string,
    clientId: string,
    now: () => number = Date.now,
): Promise<GoogleProfile> {
    const parts = idToken.split('.');
    if (parts.length !== 3) throw invalidToken();
    const [headerPart, payloadPart, signaturePart] = parts as [string, string, string];

    const header = decodePart(headerPart);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw invalidToken();

    // Google xoay khoá định kỳ: không thấy `kid` thì tải lại một lần trước khi từ chối.
    let keys = await loadKeys(false, now());
    let jwk = keys.find((key) => key.kid === header.kid);
    if (!jwk) {
        keys = await loadKeys(true, now());
        jwk = keys.find((key) => key.kid === header.kid);
    }
    if (!jwk) throw invalidToken();

    let signatureValid = false;
    try {
        signatureValid = verify(
            'RSA-SHA256',
            Buffer.from(`${headerPart}.${payloadPart}`),
            createPublicKey({ key: jwk as JsonWebKeyInput['key'], format: 'jwk' }),
            Buffer.from(signaturePart, 'base64url'),
        );
    } catch {
        signatureValid = false;
    }
    if (!signatureValid) throw invalidToken();

    const payload = decodePart(payloadPart);
    const { iss, aud, exp, sub, email, email_verified: emailVerified, name, picture } = payload;

    if (typeof iss !== 'string' || !GOOGLE_ISSUERS.has(iss)) throw invalidToken();
    if (aud !== clientId) throw invalidToken();
    if (typeof exp !== 'number' || exp * 1000 <= now()) throw invalidToken();
    if (typeof sub !== 'string' || sub === '' || typeof email !== 'string' || email === '') throw invalidToken();
    if (emailVerified !== true && emailVerified !== 'true') {
        throw new ApiError(401, 'GOOGLE_EMAIL_NOT_VERIFIED', 'Email Google chưa được xác minh');
    }

    return {
        sub,
        email: email.toLowerCase(),
        name: typeof name === 'string' && name.trim() !== '' ? name.trim().slice(0, 150) : email.split('@')[0]!,
        picture: typeof picture === 'string' && picture.startsWith('https://') ? picture : null,
    };
}
