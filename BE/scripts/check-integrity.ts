/**
 * Kiểm tra toàn vẹn dữ liệu (CHỈ ĐỌC): `pnpm db:integrity`.
 * Mỗi kiểm tra là một câu truy vấn trả về các dòng vi phạm; không có dòng nào là đạt.
 * Thoát với mã 1 nếu có vi phạm.
 */
import { sql } from 'drizzle-orm';
import { db, pool } from '../src/configs/db';

interface Check {
    name: string;
    query: ReturnType<typeof sql>;
}

const checks: Check[] = [
    {
        name: 'Đơn hàng không có dòng sản phẩm nào',
        query: sql`SELECT o.order_number AS ref FROM commerce.orders o
            WHERE NOT EXISTS (SELECT 1 FROM commerce.order_items i WHERE i.order_id = o.id)`,
    },
    {
        name: 'Tổng tiền đơn khác tổng các dòng (subtotal)',
        query: sql`SELECT o.order_number AS ref FROM commerce.orders o
            WHERE o.subtotal <> COALESCE((SELECT sum(i.line_total) FROM commerce.order_items i WHERE i.order_id = o.id), 0)`,
    },
    {
        name: 'Nguyên liệu: số đang giữ chỗ khác tổng reservation ACTIVE',
        query: sql`SELECT b.ingredient_id::text AS ref FROM inventory.inventory_balances b
            WHERE b.reserved_qty <> COALESCE((SELECT sum(r.quantity) FROM inventory.inventory_reservations r
                WHERE r.ingredient_id = b.ingredient_id AND r.status = 'ACTIVE'), 0)`,
    },
    {
        name: 'Thành phẩm: số đang giữ chỗ khác tổng reservation ACTIVE',
        query: sql`SELECT f.product_id::text AS ref FROM inventory.finished_goods_inventory f
            WHERE f.reserved_qty <> COALESCE((SELECT sum(r.quantity) FROM inventory.inventory_reservations r
                WHERE r.product_id = f.product_id AND r.status = 'ACTIVE'), 0)`,
    },
    {
        name: 'Reservation ACTIVE của đơn đã huỷ hoặc đã hoàn tất',
        query: sql`SELECT r.id::text AS ref FROM inventory.inventory_reservations r
            JOIN commerce.orders o ON o.id = r.order_id
            WHERE r.status = 'ACTIVE' AND o.status IN ('CANCELLED', 'COMPLETED')`,
    },
    {
        name: 'Reservation nguyên liệu CONSUMED nhưng thiếu giao dịch kho OUT của đơn',
        query: sql`SELECT r.id::text AS ref FROM inventory.inventory_reservations r
            WHERE r.status = 'CONSUMED' AND r.ingredient_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM inventory.inventory_transactions t
                WHERE t.reference_id = r.order_id AND t.ingredient_id = r.ingredient_id AND t.transaction_type = 'OUT')`,
    },
    {
        name: 'Đơn đã xác nhận trở đi nhưng số hành trình khác tổng số bó',
        query: sql`SELECT o.order_number AS ref FROM commerce.orders o
            WHERE o.status IN ('CONFIRMED', 'PROCESSING', 'SHIPPING', 'COMPLETED')
            AND (SELECT count(*) FROM fulfillment.flower_journeys j WHERE j.order_id = o.id)
                <> COALESCE((SELECT sum(i.quantity) FROM commerce.order_items i WHERE i.order_id = o.id), 0)`,
    },
    {
        name: 'Hành trình không đủ 5 bước',
        query: sql`SELECT j.id::text AS ref FROM fulfillment.flower_journeys j
            WHERE (SELECT count(*) FROM fulfillment.journey_steps s WHERE s.journey_id = j.id) <> 5`,
    },
    {
        name: 'Hành trình READY/COMPLETED nhưng bước QC chưa được duyệt',
        query: sql`SELECT j.id::text AS ref FROM fulfillment.flower_journeys j
            WHERE j.status IN ('READY', 'COMPLETED')
            AND NOT EXISTS (SELECT 1 FROM fulfillment.journey_steps s
                WHERE s.journey_id = j.id AND s.step_code = 'QC' AND s.status = 'COMPLETED')`,
    },
    {
        name: 'Hành trình đang chạy của đơn đã huỷ',
        query: sql`SELECT j.id::text AS ref FROM fulfillment.flower_journeys j
            JOIN commerce.orders o ON o.id = j.order_id
            WHERE o.status = 'CANCELLED' AND j.status NOT IN ('CANCELLED', 'COMPLETED')`,
    },
    {
        name: 'Bước ARRANGING đã xong nhưng không có ảnh thành phẩm',
        query: sql`SELECT s.id::text AS ref FROM fulfillment.journey_steps s
            WHERE s.step_code = 'ARRANGING' AND s.status = 'COMPLETED'
            AND NOT EXISTS (SELECT 1 FROM fulfillment.journey_photos p WHERE p.step_id = s.id)`,
    },
    {
        // Bỏ qua tài khoản do test tự động tạo (`test.*@bloomcraft.local`): test xoá vai trò khi dọn nhưng giữ lại người dùng.
        name: 'Người dùng thật không có vai trò nào',
        query: sql`SELECT u.email AS ref FROM identity.users u
            WHERE u.email NOT LIKE 'test.%@bloomcraft.local'
            AND NOT EXISTS (SELECT 1 FROM identity.user_roles r WHERE r.user_id = u.id)`,
    },
    {
        name: 'Đơn thanh toán VNPAY đã PAID nhưng không có giao dịch thành công',
        query: sql`SELECT o.order_number AS ref FROM commerce.orders o
            WHERE o.payment_method = 'VNPAY' AND o.payment_status = 'PAID'
            AND NOT EXISTS (SELECT 1 FROM commerce.payment_transactions p WHERE p.order_id = o.id AND p.status = 'SUCCESS')`,
    },
];

async function main(): Promise<void> {
    let violations = 0;

    for (const check of checks) {
        let rows: Array<{ ref: string }> = [];
        try {
            rows = (await db.execute(check.query)).rows as Array<{ ref: string }>;
        } catch (error) {
            console.log(`[LỖI TRUY VẤN] ${check.name}: ${error instanceof Error ? error.message : error}`);
            violations += 1;
            continue;
        }
        if (rows.length === 0) {
            console.log(`[ĐẠT]  ${check.name}`);
        } else {
            violations += rows.length;
            const sample = rows.slice(0, 5).map((row) => row.ref).join(', ');
            console.log(`[LỖI]  ${check.name}: ${rows.length} dòng (ví dụ: ${sample})`);
        }
    }

    console.log(violations === 0 ? '\nDữ liệu toàn vẹn.' : `\nPhát hiện ${violations} vấn đề.`);
    process.exitCode = violations === 0 ? 0 : 1;
}

main()
    .catch((error) => {
        console.error('Không chạy được kiểm tra:', error instanceof Error ? error.message : error);
        process.exitCode = 1;
    })
    .finally(() => void pool.end());
