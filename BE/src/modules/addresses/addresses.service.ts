import { ApiError } from '../../utils/api-error';
import * as repository from './addresses.repository';
import type { AddressRow, CreateAddressResult, UpdateAddressResult } from './addresses.repository';
import { MAX_ADDRESSES_PER_USER, type CreateAddressInput, type UpdateAddressInput } from './addresses.schema';

export type AddressView = AddressRow;

const addressNotFound = (): ApiError => new ApiError(404, 'ADDRESS_NOT_FOUND', 'Không tìm thấy địa chỉ');

function unwrapAddress(result: CreateAddressResult | UpdateAddressResult): AddressView {
    switch (result.status) {
        case 'OK':
            return result.address;
        case 'NOT_FOUND':
            throw addressNotFound();
        case 'LIMIT_REACHED':
            throw new ApiError(
                422,
                'ADDRESS_LIMIT_REACHED',
                `Chỉ được lưu tối đa ${MAX_ADDRESSES_PER_USER} địa chỉ`,
                { maxAddresses: MAX_ADDRESSES_PER_USER },
            );
    }
}

export async function listAddresses(userId: string): Promise<AddressView[]> {
    return repository.findAddresses(userId);
}

export async function createAddress(userId: string, input: CreateAddressInput): Promise<AddressView> {
    return unwrapAddress(await repository.createAddress(userId, input));
}

export async function updateAddress(
    userId: string,
    addressId: string,
    input: UpdateAddressInput,
): Promise<AddressView> {
    return unwrapAddress(await repository.updateAddress(userId, addressId, input));
}

export async function setDefaultAddress(userId: string, addressId: string): Promise<AddressView> {
    return unwrapAddress(await repository.setDefaultAddress(userId, addressId));
}

export async function deleteAddress(userId: string, addressId: string): Promise<void> {
    if (!(await repository.deleteAddress(userId, addressId))) throw addressNotFound();
}
