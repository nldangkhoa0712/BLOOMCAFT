import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const testDatabaseUrl = process.env.DATABASE_URL;
const runIntegration = testDatabaseUrl ? describe : describe.skip;

runIntegration('Quên mật khẩu bằng OTP với PostgreSQL thật', () => {
    let app: Awaited<typeof import('../../src/app')>['default'];
    let dbModule: Awaited<typeof import('../../src/configs/db')>;
    let schema: Awaited<typeof import('../../src/db/drizzle/schema')>;
    let mailer: Awaited<typeof import('../../src/utils/mailer')>;

    const marker = randomUUID();
    const email = `test.recovery.${marker}@bloomcraft.local`;
    const oldPassword = 'Valid@Test123';
    const newPassword = 'Moi@Test12345';
    const sent: string[] = [];

    beforeAll(async () => {
        process.env.DATABASE_URL = testDatabaseUrl!;
        const [appModule, loadedDb, loadedSchema, loadedMailer] = await Promise.all([
            import('../../src/app'),
            import('../../src/configs/db'),
            import('../../src/db/drizzle/schema'),
            import('../../src/utils/mailer'),
        ]);
        app = appModule.default;
        dbModule = loadedDb;
        schema = loadedSchema;
        mailer = loadedMailer;
        mailer.setMailerForTests(async (message) => {
            sent.push(message.text);
        });

        const registration = await request(app)
            .post('/api/v1/identity/register')
            .send({ email, password: oldPassword, fullName: `TEST Recovery ${marker}` });
        expect(registration.status).toBe(201);
    });

    afterAll(async () => {
        mailer?.setMailerForTests(undefined);
        if (dbModule) {
            const [user] = await dbModule.db
                .select({ id: schema.usersInIdentity.id })
                .from(schema.usersInIdentity)
                .where(eq(schema.usersInIdentity.email, email));
            if (user) {
                await dbModule.db.delete(schema.passwordResetOtpsInIdentity).where(eq(schema.passwordResetOtpsInIdentity.userId, user.id));
            }
            await dbModule.pool.end();
        }
    });

    it('OTP sai bị từ chối, OTP đúng đổi mật khẩu và thu hồi phiên cũ, OTP chỉ dùng một lần', async () => {
        const login = await request(app).post('/api/v1/identity/login').send({ email, password: oldPassword });
        expect(login.status).toBe(200);
        const oldCookie = login.headers['set-cookie']?.[0] as string;

        const unknown = await request(app).post('/api/v1/identity/forgot-password').send({ email: `khong.co.${marker}@bloomcraft.local` });
        expect(unknown.status).toBe(200);
        expect(sent).toHaveLength(0);

        const forgot = await request(app).post('/api/v1/identity/forgot-password').send({ email });
        expect(forgot.status).toBe(200);
        expect(sent).toHaveLength(1);
        const otp = /: (\d{6})/.exec(sent[0]!)![1]!;

        const wrongOtp = otp === '000000' ? '111111' : '000000';
        const wrong = await request(app).post('/api/v1/identity/reset-password').send({ email, otp: wrongOtp, newPassword });
        expect(wrong.status).toBe(400);
        expect(wrong.body.error.code).toBe('INVALID_OTP');

        const ok = await request(app).post('/api/v1/identity/reset-password').send({ email, otp, newPassword });
        expect(ok.status).toBe(200);

        const reused = await request(app).post('/api/v1/identity/reset-password').send({ email, otp, newPassword: 'Khac@Test12345' });
        expect(reused.status).toBe(400);

        const oldLogin = await request(app).post('/api/v1/identity/login').send({ email, password: oldPassword });
        expect(oldLogin.status).toBe(401);
        const newLogin = await request(app).post('/api/v1/identity/login').send({ email, password: newPassword });
        expect(newLogin.status).toBe(200);

        const refresh = await request(app).post('/api/v1/identity/refresh').set('Cookie', oldCookie);
        expect(refresh.status).toBe(401);

        // Gửi lại ngay trong vòng 60 giây bị bỏ qua, không có mail thứ hai
        await request(app).post('/api/v1/identity/forgot-password').send({ email });
        expect(sent).toHaveLength(1);
    });
});
