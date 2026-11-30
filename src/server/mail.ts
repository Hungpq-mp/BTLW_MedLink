import 'server-only';
import nodemailer from 'nodemailer';

function transport() {
  if (!process.env.SMTP_HOST) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
}

export async function sendMail({ to, subject, text }: { to: string; subject: string; text: string }) {
  const mailer = transport();
  if (!mailer) {
    console.log(`\n----- email (SMTP not configured) -----\nTo: ${to}\nSubject: ${subject}\n${text}\n---------------------------------------\n`);
    return { delivered: false };
  }
  await mailer.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to,
    subject,
    text,
  });
  return { delivered: true };
}
