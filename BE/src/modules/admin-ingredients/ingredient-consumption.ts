import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import {
    inventoryBalancesInInventory,
    inventoryReservationsInInventory,
    inventoryTransactionsInInventory,
} from '../../db/drizzle/schema';
import type { Tx } from '../addresses/addresses.repository';
import { fromThousandths, toThousandths } from './admin-ingredients.rules';

const now = (): string => new Date().toISOString();

export type IngredientConsumeResult =
    | { status: 'OK' }
    | { status: 'INVENTORY_MISMATCH'; productId: string | null; ingredientId: string | null };

/**
 * Xuất kho nguyên liệu của bó hoa thiết kế bằng AI: giảm `on_hand_qty` và `reserved_qty`, ghi sổ OUT, chuyển
 * reservation sang `CONSUMED`. Số lượng là `numeric(12,3)` nên so sánh bằng đơn vị nghìn (số nguyên).
 * Chỉ nhận các dòng đã đọc từ reservation `ACTIVE` (người gọi khoá chúng), nên không thể tiêu thụ hai lần.
 */
export async function consumeIngredientReservations(
    tx: Tx,
    order: { id: string; orderNumber: string },
    userId: string,
    lines: Array<{ id: string; ingredientId: string; quantity: string }>,
): Promise<IngredientConsumeResult> {
    const balanceRows = await tx
        .select({
            ingredientId: inventoryBalancesInInventory.ingredientId,
            onHandQty: inventoryBalancesInInventory.onHandQty,
            reservedQty: inventoryBalancesInInventory.reservedQty,
        })
        .from(inventoryBalancesInInventory)
        .where(
            inArray(
                inventoryBalancesInInventory.ingredientId,
                lines.map((line) => line.ingredientId),
            ),
        )
        .orderBy(asc(inventoryBalancesInInventory.ingredientId))
        .for('update');
    const balanceByIngredient = new Map(balanceRows.map((row) => [row.ingredientId, row]));

    for (const line of lines) {
        const balance = balanceByIngredient.get(line.ingredientId);
        const needed = toThousandths(line.quantity);
        if (!balance || toThousandths(balance.reservedQty) < needed || toThousandths(balance.onHandQty) < needed) {
            return { status: 'INVENTORY_MISMATCH', productId: null, ingredientId: line.ingredientId };
        }
    }

    for (const line of [...lines].sort((a, b) => a.ingredientId.localeCompare(b.ingredientId))) {
        await tx
            .update(inventoryBalancesInInventory)
            .set({
                onHandQty: sql`${inventoryBalancesInInventory.onHandQty} - ${line.quantity}::numeric`,
                reservedQty: sql`${inventoryBalancesInInventory.reservedQty} - ${line.quantity}::numeric`,
                updatedAt: now(),
            })
            .where(eq(inventoryBalancesInInventory.ingredientId, line.ingredientId));
    }

    await tx.insert(inventoryTransactionsInInventory).values(
        lines.map((line) => ({
            ingredientId: line.ingredientId,
            transactionType: 'OUT',
            quantityDelta: fromThousandths(-toThousandths(line.quantity)),
            referenceType: 'ORDER',
            referenceId: order.id,
            note: `Xuất nguyên liệu cho đơn ${order.orderNumber}`,
            createdBy: userId,
        })),
    );

    await tx
        .update(inventoryReservationsInInventory)
        .set({ status: 'CONSUMED', updatedAt: now() })
        .where(
            inArray(
                inventoryReservationsInInventory.id,
                lines.map((line) => line.id),
            ),
        );

    return { status: 'OK' };
}

/**
 * Tiêu thụ nguyên liệu của một dòng đơn lúc sản xuất (hoàn thành PREPARING): khoá reservation nguyên liệu còn
 * `ACTIVE` của dòng đó rồi trừ kho. Dòng không có reservation nguyên liệu (sản phẩm thường, hoặc đã tiêu thụ rồi)
 * thì không làm gì, nên gọi lại không trừ lần hai.
 */
export async function consumeOrderItemIngredients(
    tx: Tx,
    order: { id: string; orderNumber: string },
    orderItemId: string,
    userId: string,
): Promise<IngredientConsumeResult> {
    const reservations = await tx
        .select({
            id: inventoryReservationsInInventory.id,
            ingredientId: inventoryReservationsInInventory.ingredientId,
            quantity: inventoryReservationsInInventory.quantity,
        })
        .from(inventoryReservationsInInventory)
        .where(
            and(
                eq(inventoryReservationsInInventory.orderId, order.id),
                eq(inventoryReservationsInInventory.orderItemId, orderItemId),
                eq(inventoryReservationsInInventory.status, 'ACTIVE'),
                isNotNull(inventoryReservationsInInventory.ingredientId),
            ),
        )
        .orderBy(asc(inventoryReservationsInInventory.ingredientId))
        .for('update');

    const lines = reservations.flatMap((reservation) =>
        reservation.ingredientId === null
            ? []
            : [{ id: reservation.id, ingredientId: reservation.ingredientId, quantity: reservation.quantity }],
    );
    if (lines.length === 0) return { status: 'OK' };

    return consumeIngredientReservations(tx, order, userId, lines);
}
