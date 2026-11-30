import 'server-only';
import { hashToken, newToken } from './auth';
import { query } from './db';
import { sendMail } from './mail';

export async function issueReset(user: { id: number; name: string; email: string }) {
  const token = newToken();
  const expires = new Date(Date.now() + 30 * 60 * 1000);
  await query(
    `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES ($1, $2, $3)`,
    [user.id, hashToken(token), expires],
  );
  const link = `${process.env.APP_URL || 'http://localhost:3000'}/auth/reset?token=${token}`;
  await sendMail({
    to: user.email,
    subject: 'Đặt lại mật khẩu An Mạch',
    text: `Xin chào ${user.name},\n\nBạn nhận được email này vì có yêu cầu đặt lại mật khẩu An Mạch.\nMở liên kết sau trong vòng 30 phút:\n\n${link}\n\nNếu bạn không yêu cầu, hãy bỏ qua email này.\n`,
  });
}
