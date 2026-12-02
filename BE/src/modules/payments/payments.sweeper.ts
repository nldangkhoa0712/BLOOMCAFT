import { sweepOverduePayments } from './payments.service';

const DEFAULT_INTERVAL_MS = 60_000;

/**
 * Quét định kỳ các đơn VNPay quá hạn trong chính tiến trình server (không cần dịch vụ nền riêng).
 * Không chồng lượt: lượt trước chưa xong thì bỏ qua tick này. Trả hàm dừng.
 */
export function startPaymentSweeper(intervalMs: number = DEFAULT_INTERVAL_MS): () => void {
    let running = false;

    const tick = async (): Promise<void> => {
        if (running) return;
        running = true;
        try {
            const { expired, paid } = await sweepOverduePayments();
            if (expired > 0 || paid > 0) console.log(`Quét thanh toán: huỷ ${expired} đơn quá hạn, ghi nhận ${paid} đơn đã trả`);
        } catch (error) {
            console.error('Quét đơn quá hạn thanh toán thất bại:', error);
        } finally {
            running = false;
        }
    };

    const timer = setInterval(() => void tick(), intervalMs);
    timer.unref();
    void tick();
    return () => clearInterval(timer);
}
