import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Sửa địa chỉ và ngày giao của đơn với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let deliveryDateRange: Awaited<typeof import('../../src/modules/orders/orders.rules')>['deliveryDateRange'];

    const marker = randomUUID();
    const password = 'Valid@Test123';
    const emails = { admin: `test.dadmin.${marker}@bloomcraft.local`, customer: `test.dcustomer.${marker}@bloomcraft.local` };
    const ids = { admin: '', customer: '' };
    const orderIds: string[] = [];
    let adminToken = '';
    let customerToken = '';

    const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
    const address = {
        recipientName: 'TEST Người nhận',
        recipientPhone: '0901234567',
        province: 'TP. Hồ Chí Minh',
        ward: 'Phường Bến Nghé',
        addressLine: '12 Nguyễn Huệ',
    };

    async function register(email: string) {
        const response = await request(app).post('/api/v1/identity/register').send({ email, password, fullName: `TEST ${marker.slice(0, 6)}` });
        expect(response.status).toBe(201);
        const [row] = await dbModule.db.select({ id: schema.usersInIdentity.id }).from(schema.usersInIdentity).where(eq(schema.usersInIdentity.email, email));
        return row!.id;
    }

    async function login(email: string) {
        const response = await request(app).post('/api/v1/identity/login').send({ email, password });
        return response.body.data.accessToken as string;
    }

    /** Chèn thẳng một dòng đơn (không cần giỏ hàng hay tồn kho) để thử riêng phần sửa thông tin giao. */
    async function insertOrder(status: string, deliveryDate: string) {
        const [row] = await dbModule.db
            .insert(schema.ordersInCommerce)
            .values({
                orderNumber: `TEST-${randomUUID().slice(0, 12)}`,
                userId: ids.customer,
                recipientName: address.recipientName,
                recipientPhone: address.recipientPhone,
                shippingAddress: address,
                deliveryDate,
                subtotal: '100000.00',
                shippingFee: '30000.00',
                totalAmount: '130000.00',
                status,
            })
            .returning({ id: schema.ordersInCommerce.id });
        orderIds.push(row!.id);
        return row!.id;
    }

    const patchDelivery = (orderId: string, body: Record<string, unknown>, token = adminToken) =>
        request(app).patch(`/api/v1/admin/orders/${orderId}/delivery`).set(auth(token)).send(body);

    async function readOrder(orderId: string) {
        const [row] = await dbModule.db.select().from(schema.ordersInCommerce).where(eq(schema.ordersInCommerce.id, orderId));
        return row!;
    }

    async function readHistory(orderId: string) {
        return dbModule.db.select().from(schema.orderStatusHistoriesInCommerce).where(eq(schema.orderStatusHistoriesInCommerce.orderId, orderId));
    }

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        const [appModule, loadedDb, loadedSchema, rules] = await Promise.all([
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
            import('../../src/modules/orders/orders.rules'),
        ]);
        app = appModule.default;
        dbModule = loadedDb;
        schema = loadedSchema;
        deliveryDateRange = rules.deliveryDateRange;

        ids.admin = await register(emails.admin);
        ids.customer = await register(emails.customer);
        const [adminRole] = await dbModule.db.select({ id: schema.rolesInIdentity.id }).from(schema.rolesInIdentity).where(eq(schema.rolesInIdentity.code, 'ADMIN'));
        await dbModule.db.insert(schema.userRolesInIdentity).values({ userId: ids.admin, roleId: adminRole!.id });

        adminToken = await login(emails.admin);
        customerToken = await login(emails.customer);
    });

    afterAll(async () => {
        if (!dbModule) return;
        const { db } = dbModule;
        if (orderIds.length) {
            await db.delete(schema.orderStatusHistoriesInCommerce).where(inArray(schema.orderStatusHistoriesInCommerce.orderId, orderIds));
            await db.delete(schema.ordersInCommerce).where(inArray(schema.ordersInCommerce.id, orderIds));
        }
        if (ids.admin) await db.delete(schema.userRolesInIdentity).where(eq(schema.userRolesInIdentity.userId, ids.admin));
        await dbModule.pool.end();
    });

    it('đổi địa chỉ và ngày: cập nhật JSON, hai cột người nhận, ngày giao và ghi lịch sử', async () => {
        const { min } = deliveryDateRange(new Date());
        const orderId = await insertOrder('CONFIRMED', min);
        const newAddress = { ...address, recipientName: 'TEST Người nhận mới', recipientPhone: '0912345678', addressLine: '99 Lê Lợi' };
        const { max } = deliveryDateRange(new Date());

        const response = await patchDelivery(orderId, { address: newAddress, deliveryDate: max, reason: 'Khách đổi lịch và địa chỉ' });

        expect(response.status).toBe(200);
        expect(response.body.data.deliveryDate).toBe(max);
        expect(response.body.data.canEditDelivery).toBe(true);

        const row = await readOrder(orderId);
        expect(row.shippingAddress).toEqual(newAddress);
        expect(row.recipientName).toBe('TEST Người nhận mới');
        expect(row.recipientPhone).toBe('0912345678');
        expect(row.deliveryDate).toBe(max);
        expect(row.status).toBe('CONFIRMED');

        const history = await readHistory(orderId);
        expect(history).toHaveLength(1);
        expect(history[0]).toMatchObject({ fromStatus: 'CONFIRMED', toStatus: 'CONFIRMED', changedBy: ids.admin });
        expect(history[0]!.reason).toContain('Khách đổi lịch và địa chỉ');
        expect(history[0]!.reason).toContain('99 Lê Lợi');

        // Khách thấy địa chỉ và ngày mới nhưng không thấy ghi chú nội bộ trong lịch sử.
        const customerView = await request(app).get(`/api/v1/orders/${orderId}`).set(auth(customerToken));
        expect(customerView.status).toBe(200);
        expect(customerView.body.data.deliveryDate).toBe(max);
        expect(customerView.body.data.shippingAddress.addressLine).toBe('99 Lê Lợi');
        expect(JSON.stringify(customerView.body.data.history)).not.toContain('Khách đổi lịch');
    });

    it('gửi lại đúng nội dung hiện tại trả 422 NO_DELIVERY_CHANGES và không ghi thêm lịch sử', async () => {
        const { min } = deliveryDateRange(new Date());
        const orderId = await insertOrder('PENDING', min);

        const response = await patchDelivery(orderId, { address, deliveryDate: min, reason: 'Không đổi gì' });

        expect(response.status).toBe(422);
        expect(response.body.error.code).toBe('NO_DELIVERY_CHANGES');
        expect(await readHistory(orderId)).toHaveLength(0);
    });

    it('ngày ngoài khoảng bị từ chối, DB không đổi', async () => {
        const { min } = deliveryDateRange(new Date());
        const orderId = await insertOrder('PENDING', min);

        const response = await patchDelivery(orderId, { deliveryDate: '2020-01-01', reason: 'Thử ngày quá khứ' });

        expect(response.status).toBe(422);
        expect(response.body.error.code).toBe('INVALID_DELIVERY_DATE');
        expect((await readOrder(orderId)).deliveryDate).toBe(min);
        expect(await readHistory(orderId)).toHaveLength(0);
    });

    it('đơn có ngày giao cũ đã qua vẫn sửa được địa chỉ khi giữ nguyên ngày', async () => {
        const orderId = await insertOrder('PROCESSING', '2020-01-01');

        const response = await patchDelivery(orderId, {
            address: { ...address, addressLine: '5 Pasteur' },
            deliveryDate: '2020-01-01',
            reason: 'Sửa số nhà',
        });

        expect(response.status).toBe(200);
        expect((await readOrder(orderId)).deliveryDate).toBe('2020-01-01');
        expect(((await readOrder(orderId)).shippingAddress as { addressLine: string }).addressLine).toBe('5 Pasteur');
    });

    it.each(['SHIPPING', 'COMPLETED', 'CANCELLED'])('đơn đã %s không sửa được', async (status) => {
        const { min } = deliveryDateRange(new Date());
        const orderId = await insertOrder(status, min);

        const response = await patchDelivery(orderId, { address: { ...address, addressLine: 'Sai' }, reason: 'Thử sửa' });

        expect(response.status).toBe(422);
        expect(response.body.error.code).toBe('ORDER_DELIVERY_NOT_EDITABLE');
        expect(((await readOrder(orderId)).shippingAddress as { addressLine: string }).addressLine).toBe(address.addressLine);
    });

    it('đơn không tồn tại trả 404 và khách không được gọi API này', async () => {
        const missing = await patchDelivery(randomUUID(), { deliveryDate: '2030-01-01', reason: 'Thử' });
        expect(missing.status).toBe(404);

        const { min } = deliveryDateRange(new Date());
        const orderId = await insertOrder('PENDING', min);
        const forbidden = await patchDelivery(orderId, { address, reason: 'Khách tự sửa' }, customerToken);
        expect(forbidden.status).toBe(403);
    });
});
