import { describe, expect, it } from 'vitest';
import { redact } from '../../src/utils/logger';

describe('redact', () => {
    it('che mật khẩu, token, khoá API và header authorization ở mọi cấp', () => {
        const result = redact({
            email: 'a@b.c',
            password: 'Secret@123',
            nested: { accessToken: 'abc', headers: { authorization: 'Bearer x', host: 'h' } },
            list: [{ apiKey: 'k', name: 'ok' }],
        });

        expect(result).toEqual({
            email: 'a@b.c',
            password: '[REDACTED]',
            nested: { accessToken: '[REDACTED]', headers: { authorization: '[REDACTED]', host: 'h' } },
            list: [{ apiKey: '[REDACTED]', name: 'ok' }],
        });
    });

    it('giữ nguyên giá trị không phải object và cắt đối tượng lồng quá sâu', () => {
        expect(redact('text')).toBe('text');
        expect(redact(5)).toBe(5);
        expect(redact({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({ a: { b: { c: { d: '[...]' } } } });
    });
});
