import { and, asc, desc, eq, ne } from 'drizzle-orm';
import { db } from '../../configs/db';
import { userAddressesInIdentity as addresses } from '../../db/drizzle/schema';
import { MAX_ADDRESSES_PER_USER, type AddressFields, type UpdateAddressInput } from './addresses.schema';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const now = (): string => new Date().toISOString();

export interface AddressRow {
    id: string;
    recipientName: string;
    recipientPhone: string;
    province: string;
    ward: string | null;
    addressLine: string;
    label: string | null;
    isDefault: boolean;
}

const addressColumns = {
    id: addresses.id,
    recipientName: addresses.recipientName,
    recipientPhone: addresses.recipientPhone,
    province: addresses.province,
    ward: addresses.ward,
    addressLine: addresses.addressLine,
    label: addresses.label,
    isDefault: addresses.isDefault,
};

export async function findAddresses(userId: string): Promise<AddressRow[]> {
    return db
        .select(addressColumns)
        .from(addresses)
        .where(eq(addresses.userId, userId))
        .orderBy(desc(addresses.isDefault), desc(addresses.createdAt), asc(addresses.id));
}

export async function findAddressForUser(tx: Tx, userId: string, addressId: string): Promise<AddressRow | null> {
    const [row] = await tx
        .select(addressColumns)
        .from(addresses)
        .where(and(eq(addresses.id, addressId), eq(addresses.userId, userId)))
        .limit(1);
    return row ?? null;
}

/** Khóa mọi địa chỉ của người dùng để các thao tác đổi mặc định chạy tuần tự. */
async function lockUserAddresses(tx: Tx, userId: string) {
    return tx
        .select({ id: addresses.id, isDefault: addresses.isDefault, createdAt: addresses.createdAt })
        .from(addresses)
        .where(eq(addresses.userId, userId))
        .orderBy(asc(addresses.createdAt), asc(addresses.id))
        .for('update');
}

export type CreateAddressResult = { status: 'OK'; address: AddressRow } | { status: 'LIMIT_REACHED' };

/** Thêm địa chỉ trong transaction có sẵn; địa chỉ đầu tiên luôn là mặc định. */
export async function insertAddress(
    tx: Tx,
    userId: string,
    input: AddressFields & { isDefault?: boolean },
): Promise<CreateAddressResult> {
    const existing = await lockUserAddresses(tx, userId);
    if (existing.length >= MAX_ADDRESSES_PER_USER) return { status: 'LIMIT_REACHED' };

    const makeDefault = input.isDefault === true || existing.length === 0;
    if (makeDefault) {
        await tx
            .update(addresses)
            .set({ isDefault: false, updatedAt: now() })
            .where(and(eq(addresses.userId, userId), eq(addresses.isDefault, true)));
    }

    const [created] = await tx
        .insert(addresses)
        .values({
            userId,
            recipientName: input.recipientName,
            recipientPhone: input.recipientPhone,
            province: input.province,
            ward: input.ward ?? null,
            addressLine: input.addressLine,
            label: input.label ?? null,
            isDefault: makeDefault,
        })
        .returning(addressColumns);

    return { status: 'OK', address: created! };
}

export async function createAddress(
    userId: string,
    input: AddressFields & { isDefault?: boolean },
): Promise<CreateAddressResult> {
    return db.transaction((tx) => insertAddress(tx, userId, input));
}

export type UpdateAddressResult = { status: 'OK'; address: AddressRow } | { status: 'NOT_FOUND' };

export async function updateAddress(
    userId: string,
    addressId: string,
    input: UpdateAddressInput,
): Promise<UpdateAddressResult> {
    return db.transaction(async (tx): Promise<UpdateAddressResult> => {
        const existing = await lockUserAddresses(tx, userId);
        if (!existing.some((row) => row.id === addressId)) return { status: 'NOT_FOUND' };

        if (input.isDefault === true) {
            await tx
                .update(addresses)
                .set({ isDefault: false, updatedAt: now() })
                .where(and(eq(addresses.userId, userId), ne(addresses.id, addressId), eq(addresses.isDefault, true)));
        }

        const { isDefault, ...fields } = input;
        const [updated] = await tx
            .update(addresses)
            .set({
                ...(fields.recipientName !== undefined ? { recipientName: fields.recipientName } : {}),
                ...(fields.recipientPhone !== undefined ? { recipientPhone: fields.recipientPhone } : {}),
                ...(fields.province !== undefined ? { province: fields.province } : {}),
                ...(fields.ward !== undefined ? { ward: fields.ward } : {}),
                ...(fields.addressLine !== undefined ? { addressLine: fields.addressLine } : {}),
                ...(fields.label !== undefined ? { label: fields.label } : {}),
                ...(isDefault === true ? { isDefault: true } : {}),
                updatedAt: now(),
            })
            .where(eq(addresses.id, addressId))
            .returning(addressColumns);

        return { status: 'OK', address: updated! };
    });
}

/** Xóa địa chỉ; nếu xóa địa chỉ mặc định thì địa chỉ cũ nhất còn lại trở thành mặc định. */
export async function deleteAddress(userId: string, addressId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
        const existing = await lockUserAddresses(tx, userId);
        const target = existing.find((row) => row.id === addressId);
        if (!target) return false;

        await tx.delete(addresses).where(eq(addresses.id, addressId));

        if (target.isDefault) {
            const next = existing.find((row) => row.id !== addressId);
            if (next) {
                await tx.update(addresses).set({ isDefault: true, updatedAt: now() }).where(eq(addresses.id, next.id));
            }
        }

        return true;
    });
}

export async function setDefaultAddress(userId: string, addressId: string): Promise<UpdateAddressResult> {
    return updateAddress(userId, addressId, { isDefault: true });
}
