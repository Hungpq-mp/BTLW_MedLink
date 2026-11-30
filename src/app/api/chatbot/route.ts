import { NextResponse } from 'next/server';
import { authed } from '@/server/auth';
import { getHealthAdvice, type ChatMessage } from '@/server/chatbotService';
import { HttpError, readBody } from '@/server/http';

const MAX_MESSAGES = 10;
const MAX_MESSAGE_LENGTH = 1500;

export const POST = authed(['patient', 'staff'], async (req, { user }) => {
  if (!process.env.GROQ_API_KEY?.trim()) {
    throw new HttpError(503, 'Trợ lý sức khỏe chưa được cấu hình GROQ_API_KEY.');
  }

  const body = await readBody(req);
  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > MAX_MESSAGES) {
    throw new HttpError(400, `Cuộc trò chuyện cần có từ 1 đến ${MAX_MESSAGES} tin nhắn.`);
  }

  const messages: ChatMessage[] = body.messages.map((item: unknown) => {
    if (
      typeof item !== 'object'
      || item === null
      || !('role' in item)
      || !('content' in item)
      || (item.role !== 'user' && item.role !== 'assistant')
      || typeof item.content !== 'string'
      || !item.content.trim()
      || item.content.length > MAX_MESSAGE_LENGTH
    ) {
      throw new HttpError(400, 'Tin nhắn không hợp lệ hoặc vượt quá giới hạn độ dài.');
    }

    return { role: item.role, content: item.content.trim() };
  });

  if (messages[messages.length - 1]?.role !== 'user') {
    throw new HttpError(400, 'Tin nhắn cuối cùng phải là câu hỏi của bạn.');
  }

  const answer = await getHealthAdvice(messages, user.role === 'patient' ? 'patient' : 'staff');
  return NextResponse.json({ answer });
});
