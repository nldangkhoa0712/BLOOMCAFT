import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

/** Gắn mã yêu cầu để truy vết một lỗi giữa log và phản hồi. Chỉ nhận mã do client gửi nếu hợp lệ và ngắn. */
export const requestId: RequestHandler = (request, response, next) => {
    const incoming = request.header('x-request-id');
    const id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    response.locals.requestId = id;
    response.setHeader('X-Request-Id', id);
    next();
};
