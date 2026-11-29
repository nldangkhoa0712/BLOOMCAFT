import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiError } from '../../src/utils/api-error';

const repository = vi.hoisted(() => ({
    findAddresses: vi.fn(),
    createAddress: vi.fn(),
    updateAddress: vi.fn(),
    deleteAddress: vi.fn(),
    setDefaultAddress: vi.fn(),
}));

vi.mock('../../src/modules/addresses/addresses.repository', () => repository);
vi.mock('../../src/configs/db', () => ({ db: {}, pool: { end: () => Promise.resolve() } }));

const service = await import('../../src/modules/addresses/addresses.service');
const { createAddressSchema, updateAddressSchema, MAX_ADDRESSES_PER_USER } = await import(
    '../../src/modules/addresses/addresses.schema'
);
const { phoneSchema } = await import('../../src/utils/phone');
const { default: app } = await import('../../src/app');

const userId = 'b75659a2-2a83-47a5-93ad-37ebfd2224cf';
const addressId = '5a1c6d1e-7b7f-4a3c-9f55-2b5cf3a1f003';

const address = {
    id: addressId,
    recipientName: 'Nguyễn Văn A',
    recipientPhone: '0901234567',
    province: 'TP. Hồ Chí Minh',
    ward: null,
    addressLine: '12 Nguyễn Huệ',
    label: 'Nhà',
    isDefault: true,
};

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
    try {
        await promise;
    } catch (error) {
        return error as ApiError;
    }
    throw new Error('Mong đợi promise bị reject');
}

beforeEach(() => {
    vi.clearAllMocks();
});

describe('số điện thoại', () => {
    it.each([
        ['0901234567', '0901234567'],
        ['0901 234 567', '0901234567'],
        ['090-123-4567', '0901234567'],
        ['+84901234567', '+84901234567'],
        ['(028) 3822 1234', '02838221234'],
    ])('chuẩn hóa %j thành %j', (input, expected) => {
        expect(phoneSchema.parse(input)).toBe(expected);
    });

    it.each(['', '12345', '9012345678', 'abcdefghijk', '+1 202 555 0100', '090123456789012'])(
        'từ chối %j',
        (input) => {
            expect(phoneSchema.safeParse(input).success).toBe(false);
        },
    );
});

describe('validate địa chỉ', () => {
    const body = {
        recipientName: 'Nguyễn Văn A',
        recipientPhone: '0901234567',
        province: 'TP. Hồ Chí Minh',
        addressLine: '12 Nguyễn Huệ',
    };

    it('isDefault mặc định false và cắt khoảng trắng', () => {
        const parsed = createAddressSchema.parse({ ...body, recipientName: '  An  ' });

        expect(parsed.isDefault).toBe(false);
        expect(parsed.recipientName).toBe('An');
    });

    it('từ chối thiếu trường bắt buộc và field lạ', () => {
        expect(createAddressSchema.safeParse({ ...body, province: '' }).success).toBe(false);
        expect(createAddressSchema.safeParse({ ...body, userId }).success).toBe(false);
    });

    it('cập nhật cần ít nhất một trường và chỉ nhận isDefault = true', () => {
        expect(updateAddressSchema.safeParse({}).success).toBe(false);
        expect(updateAddressSchema.safeParse({ label: 'Công ty' }).success).toBe(true);
        expect(updateAddressSchema.safeParse({ isDefault: true }).success).toBe(true);
        expect(updateAddressSchema.safeParse({ isDefault: false }).success).toBe(false);
    });
});

describe('sổ địa chỉ', () => {
    it('liệt kê địa chỉ của người dùng', async () => {
        repository.findAddresses.mockResolvedValue([address]);

        await expect(service.listAddresses(userId)).resolves.toEqual([address]);
        expect(repository.findAddresses).toHaveBeenCalledWith(userId);
    });

    it('thêm địa chỉ thành công', async () => {
        repository.createAddress.mockResolvedValue({ status: 'OK', address });

        const input = createAddressSchema.parse({
            recipientName: 'Nguyễn Văn A',
            recipientPhone: '0901234567',
            province: 'TP. Hồ Chí Minh',
            addressLine: '12 Nguyễn Huệ',
        });

        await expect(service.createAddress(userId, input)).resolves.toEqual(address);
    });

    it('vượt số địa chỉ tối đa trả 422 kèm giới hạn', async () => {
        repository.createAddress.mockResolvedValue({ status: 'LIMIT_REACHED' });

        const error = await rejection(
            service.createAddress(
                userId,
                createAddressSchema.parse({
                    recipientName: 'A',
                    recipientPhone: '0901234567',
                    province: 'HN',
                    addressLine: 'x',
                }),
            ),
        );

        expect(error).toMatchObject({ statusCode: 422, code: 'ADDRESS_LIMIT_REACHED' });
        expect(error.details).toEqual({ maxAddresses: MAX_ADDRESSES_PER_USER });
    });

    it('sửa hoặc đặt mặc định địa chỉ không tồn tại trả 404', async () => {
        repository.updateAddress.mockResolvedValue({ status: 'NOT_FOUND' });
        repository.setDefaultAddress.mockResolvedValue({ status: 'NOT_FOUND' });

        const updateError = await rejection(service.updateAddress(userId, addressId, { label: 'Nhà' }));
        const defaultError = await rejection(service.setDefaultAddress(userId, addressId));

        expect(updateError).toMatchObject({ statusCode: 404, code: 'ADDRESS_NOT_FOUND' });
        expect(defaultError).toMatchObject({ statusCode: 404, code: 'ADDRESS_NOT_FOUND' });
    });

    it('xóa địa chỉ thành công và xóa địa chỉ không tồn tại trả 404', async () => {
        repository.deleteAddress.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

        await expect(service.deleteAddress(userId, addressId)).resolves.toBeUndefined();
        const error = await rejection(service.deleteAddress(userId, addressId));

        expect(error).toMatchObject({ statusCode: 404, code: 'ADDRESS_NOT_FOUND' });
    });
});

describe('route sổ địa chỉ yêu cầu đăng nhập', () => {
    it.each([
        ['get', '/api/v1/addresses'],
        ['post', '/api/v1/addresses'],
        ['patch', `/api/v1/addresses/${addressId}`],
        ['put', `/api/v1/addresses/${addressId}/default`],
        ['delete', `/api/v1/addresses/${addressId}`],
    ] as const)('%s %s trả 401 khi chưa đăng nhập', async (method, path) => {
        const response = await request(app)[method](path);

        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe('AUTHENTICATION_REQUIRED');
    });
});
