import { v2 as cloudinary } from 'cloudinary';
import { getEnv } from '../configs/env';
import { ApiError } from './api-error';

export interface StoredImage {
    publicId: string;
    secureUrl: string;
}

const PRODUCT_IMAGE_FOLDER = 'bloomcraft/products';

let configured = false;

function ensureConfigured(): void {
    if (configured) return;

    const env = getEnv();
    if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET) {
        throw new ApiError(503, 'IMAGE_STORAGE_NOT_CONFIGURED', 'Dịch vụ lưu trữ ảnh chưa được cấu hình');
    }

    cloudinary.config({
        cloud_name: env.CLOUDINARY_CLOUD_NAME,
        api_key: env.CLOUDINARY_API_KEY,
        api_secret: env.CLOUDINARY_API_SECRET,
        secure: true,
    });
    configured = true;
}

const BANNER_IMAGE_FOLDER = 'bloomcraft/banners';

export function uploadProductImage(buffer: Buffer): Promise<StoredImage> {
    return uploadToFolder(buffer, PRODUCT_IMAGE_FOLDER);
}

export function uploadBannerImage(buffer: Buffer): Promise<StoredImage> {
    return uploadToFolder(buffer, BANNER_IMAGE_FOLDER);
}

async function uploadToFolder(buffer: Buffer, folder: string): Promise<StoredImage> {
    ensureConfigured();

    return new Promise<StoredImage>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            { folder, resource_type: 'image' },
            (error, result) => {
                if (error || !result) {
                    reject(new ApiError(502, 'IMAGE_UPLOAD_FAILED', 'Không thể tải ảnh lên dịch vụ lưu trữ'));
                    return;
                }
                resolve({ publicId: result.public_id, secureUrl: result.secure_url });
            },
        );
        stream.end(buffer);
    });
}

/** Xóa ảnh trên Cloudinary. `not found` được coi là đã xóa; mọi lỗi khác ném ApiError. */
export async function deleteProductImage(publicId: string): Promise<void> {
    ensureConfigured();

    try {
        const result = await cloudinary.uploader.destroy(publicId, { resource_type: 'image', invalidate: true });
        if (result.result !== 'ok' && result.result !== 'not found') {
            throw new Error(`Cloudinary destroy trả về ${String(result.result)}`);
        }
    } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(502, 'IMAGE_DELETE_FAILED', 'Không thể xóa ảnh trên dịch vụ lưu trữ');
    }
}

export const deleteBannerImage = deleteProductImage;

const JOURNEY_PHOTO_FOLDER = 'bloomcraft/journeys';

/** Ảnh từng bước làm hoa (hành trình hoa). */
export function uploadJourneyPhoto(buffer: Buffer): Promise<StoredImage> {
    return uploadToFolder(buffer, JOURNEY_PHOTO_FOLDER);
}

export const deleteJourneyPhoto = deleteProductImage;
