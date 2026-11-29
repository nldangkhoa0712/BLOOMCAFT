import nodemailer, { type Transporter } from 'nodemailer';
import { getEnv } from '../configs/env';

export interface MailMessage {
    to: string;
    subject: string;
    text: string;
}

/** Ranh giới gửi mail. Test thay bằng bản giả bằng `setMailerForTests`. */
export type Mailer = (message: MailMessage) => Promise<void>;

let transporter: Transporter | undefined;
let overrideMailer: Mailer | undefined;

export function setMailerForTests(mailer: Mailer | undefined): void {
    overrideMailer = mailer;
}

function getTransporter(): Transporter | null {
    const env = getEnv();
    if (!env.SMTP_HOST) return null;

    transporter ??= nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        ...(env.SMTP_USER && env.SMTP_PASS ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } } : {}),
    });
    return transporter;
}

/**
 * Gửi mail qua SMTP. Chưa cấu hình SMTP: môi trường phát triển in nội dung ra console để thử nghiệm,
 * production không in (nội dung có thể chứa mã OTP) và chỉ ghi cảnh báo.
 */
export async function sendMail(message: MailMessage): Promise<void> {
    if (overrideMailer) return overrideMailer(message);

    const env = getEnv();
    const smtp = getTransporter();
    if (!smtp) {
        if (env.NODE_ENV === 'production') {
            console.warn('[mailer] SMTP chưa được cấu hình, không gửi được email');
        } else {
            console.info(`[mailer] (chưa cấu hình SMTP) gửi tới ${message.to}\n${message.subject}\n${message.text}`);
        }
        return;
    }

    await smtp.sendMail({ from: env.SMTP_FROM, to: message.to, subject: message.subject, text: message.text });
}
