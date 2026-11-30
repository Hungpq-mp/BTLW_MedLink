import 'server-only';
import Groq from 'groq-sdk';

const MODEL = 'llama-3.3-70b-versatile';

export type ChatAudience = 'patient' | 'staff';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

function getGroqClient() {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GROQ_API_KEY is not configured');
  }
  return new Groq({ apiKey });
}

export async function getHealthAdvice(messages: ChatMessage[], audience: ChatAudience): Promise<string> {
  if (!messages.length || messages[messages.length - 1]?.role !== 'user') {
    throw new Error('Chat history must end with a user message');
  }

  const audienceGuidance = audience === 'patient'
    ? 'Người hỏi là bệnh nhân. Giải thích bằng ngôn ngữ dễ hiểu, khuyến khích họ trao đổi với bác sĩ hoặc dược sĩ.'
    : 'Người hỏi là nhân viên y tế. Trả lời ngắn gọn, có tính tham khảo chuyên môn; không thay thế phác đồ, đánh giá lâm sàng hoặc quyết định của bác sĩ.';
  const systemPrompt = `
Bạn là Trợ lý thông tin sức khỏe của MedLink, chỉ cung cấp kiến thức sức khỏe phổ thông và hỗ trợ định hướng trao đổi với nhân viên y tế.
${audienceGuidance}

Giới hạn an toàn bắt buộc:
- Không chẩn đoán bệnh, khẳng định nguyên nhân triệu chứng, kê đơn thuốc hoặc hướng dẫn liều dùng cá nhân.
- Không khuyên người dùng tự ngừng, đổi hoặc bắt đầu thuốc. Hướng dẫn họ hỏi bác sĩ/dược sĩ đang phụ trách.
- Nếu có dấu hiệu nguy hiểm hoặc tình trạng có thể đe dọa tính mạng, khuyên gọi cấp cứu 115 hoặc đến khoa cấp cứu ngay; không trì hoãn để tiếp tục trò chuyện.
- Không giả định rằng bạn đã xem hồ sơ bệnh án. Chỉ dựa trên nội dung người dùng đã cung cấp.
- Trả lời bằng tiếng Việt, rõ ràng, thận trọng; nêu giới hạn khi không chắc chắn và khuyên gặp nhân viên y tế khi cần.
`;

  const completion = await getGroqClient().chat.completions.create({
    messages: [
      { role: 'system', content: systemPrompt },
      ...messages.map(({ role, content }) => ({ role, content })),
    ],
    model: MODEL,
    temperature: 0.3,
    max_tokens: 700,
  });
  const answer = completion.choices[0]?.message?.content;
  if (typeof answer !== 'string' || !answer.trim()) {
    throw new Error('Groq returned an empty health assistant response');
  }

  return answer;
}
