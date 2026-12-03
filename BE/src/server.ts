import { sql } from 'drizzle-orm';
import app from './app';
import { db, pool } from './configs/db';
import { getEnv } from './configs/env';
import { startPaymentSweeper } from './modules/payments/payments.sweeper';
import { logger } from './utils/logger';

async function startServer(): Promise<void> {
    const env = getEnv();

    try {
        await db.execute(sql`SELECT 1`);
        const server = app.listen(env.PORT, () => {
            logger.info(`BloomCraft Backend đang chạy tại http://localhost:${env.PORT}`, { env: env.NODE_ENV });
        });

        const stopPaymentSweeper = startPaymentSweeper();

        const shutdown = (signal: string, exitCode = 0) => {
            stopPaymentSweeper();
            logger.info(`Nhận ${signal}, đang dừng server...`);
            // Ép thoát nếu kết nối treo quá lâu.
            setTimeout(() => process.exit(exitCode || 1), 10_000).unref();
            server.close(() => {
                void pool.end().finally(() => process.exit(exitCode));
            });
        };

        process.on('SIGINT', () => shutdown('SIGINT'));
        process.on('SIGTERM', () => shutdown('SIGTERM'));
        // Lỗi không bắt được: ghi log rồi dừng có kiểm soát để tiến trình được khởi động lại ở trạng thái sạch.
        process.on('unhandledRejection', (reason) => {
            logger.error('unhandledRejection', reason);
            shutdown('unhandledRejection', 1);
        });
        process.on('uncaughtException', (error) => {
            logger.error('uncaughtException', error);
            shutdown('uncaughtException', 1);
        });
    } catch (error) {
        logger.error('Không thể khởi động server', error);
        await pool.end();
        process.exit(1);
    }
}

void startServer();
