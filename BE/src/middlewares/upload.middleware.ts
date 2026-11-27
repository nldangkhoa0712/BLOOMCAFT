import type { RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { ApiError } from '../utils/api-error';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    fileFilter: (_request, file, callback) => {
        if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
            callback(new ApiError(422, 'INVALID_IMAGE_TYPE', 'Chỉ chấp nhận ảnh JPG, PNG hoặc WebP'));
            return;
        }
        callback(null, true);
    },
});

/** Nhận một ảnh trong field `image`, chuyển lỗi multer thành ApiError tiếng Việt. */
export const uploadSingleImage: RequestHandler = (request, response, next) => {
    upload.single('image')(request, response, (error: unknown) => {
        if (error instanceof MulterError) {
            const tooLarge = error.code === 'LIMIT_FILE_SIZE';
            next(
                new ApiError(
                    tooLarge ? 413 : 422,
                    tooLarge ? 'IMAGE_TOO_LARGE' : 'INVALID_IMAGE_UPLOAD',
                    tooLarge ? 'Ảnh vượt quá dung lượng tối đa 5MB' : 'Dữ liệu tải ảnh không hợp lệ',
                ),
            );
            return;
        }

        if (error) {
            next(error);
            return;
        }

        if (!request.file) {
            next(new ApiError(422, 'IMAGE_REQUIRED', 'Cần chọn một ảnh trong field "image"'));
            return;
        }

        next();
    });
};
