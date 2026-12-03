import cors from 'cors';
import express, { type Application } from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { sql } from 'drizzle-orm';
import { db } from './configs/db';
import { getEnv } from './configs/env';
import { errorHandler, notFoundHandler } from './middlewares/error.middleware';
import { requestId } from './middlewares/request-id.middleware';
import { addressRoutes } from './modules/addresses/addresses.routes';
import { adminCatalogRoutes } from './modules/admin-catalog/admin-catalog.routes';
import { adminIngredientRoutes } from './modules/admin-ingredients/admin-ingredients.routes';
import { adminOrderRoutes } from './modules/admin-orders/admin-orders.routes';
import { adminRecipeRoutes } from './modules/admin-recipes/admin-recipes.routes';
import { adminStockRoutes } from './modules/admin-stock/admin-stock.routes';
import { adminUserRoutes } from './modules/admin-users/admin-users.routes';
import { bannerAdminRoutes, bannerPublicRoutes } from './modules/banner/banner.routes';
import { cartRoutes } from './modules/cart/cart.routes';
import { catalogRoutes } from './modules/catalog/catalog.routes';
import { designRoutes } from './modules/designs/designs.routes';
import { adminJourneyRoutes, floristJourneyRoutes } from './modules/fulfillment/fulfillment.routes';
import { identityRoutes } from './modules/identity/identity.routes';
import { orderRoutes } from './modules/orders/orders.routes';
import { paymentRoutes } from './modules/payments/payments.routes';

const env = getEnv();
const app: Application = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(requestId);
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

/** Kiểm tra cả kết nối DB để công cụ giám sát biết API thật sự dùng được. */
app.get('/health', async (_request, response) => {
    try {
        await db.execute(sql`SELECT 1`);
        response.status(200).json({ success: true, data: { status: 'ok', service: 'BloomCraft Backend' } });
    } catch {
        response.status(503).json({ success: false, error: { code: 'DATABASE_UNAVAILABLE', message: 'Không kết nối được cơ sở dữ liệu' } });
    }
});

app.use('/api/v1/identity', identityRoutes);
app.use('/api/v1/catalog', catalogRoutes);
app.use('/api/v1/cart', cartRoutes);
app.use('/api/v1/addresses', addressRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/payments', paymentRoutes);
app.use('/api/v1/designs', designRoutes);
app.use('/api/v1/banners', bannerPublicRoutes);
app.use('/api/v1/admin/banners', bannerAdminRoutes);
app.use('/api/v1/admin/orders', adminOrderRoutes);
app.use('/api/v1/admin/journeys', adminJourneyRoutes);
app.use('/api/v1/florist/journeys', floristJourneyRoutes);
app.use('/api/v1/admin/users', adminUserRoutes);
app.use('/api/v1/admin/recipes', adminRecipeRoutes);
app.use('/api/v1/admin/inventory/products', adminStockRoutes);
app.use('/api/v1/admin/inventory/ingredients', adminIngredientRoutes);
app.use('/api/v1/admin', adminCatalogRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
