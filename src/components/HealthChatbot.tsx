'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Bot, LoaderCircle, MessageCircle, Send, Stethoscope, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { api, getErrorMessage } from '@/lib/api';
import styles from './HealthChatbot.module.css';

type MessageRole = 'user' | 'assistant';

interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
}

export default function HealthChatbot({ audience, hidden = false }: { audience: 'patient' | 'staff'; hidden?: boolean }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const messagesContainer = useRef<HTMLDivElement | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (hidden) setOpen(false);
  }, [hidden]);

  useEffect(() => {
    const container = messagesContainer.current;
    container?.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;

    const userMessage: ChatMessage = {
      id: `${Date.now()}-user`,
      role: 'user',
      content,
    };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setDraft('');
    setError('');
    setSending(true);

    try {
      const response = await api.chatbot.ask(
        nextMessages.slice(-10).map(({ role, content: messageContent }) => ({
          role,
          content: messageContent,
        })),
      );
      setMessages((current) => [
        ...current,
        { id: `${Date.now()}-assistant`, role: 'assistant', content: response.answer },
      ]);
    } catch (failure) {
      setError(getErrorMessage(failure));
    } finally {
      setSending(false);
    }
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  };

  if (hidden) return null;

  return (
    <div className={styles.widget}>
      {open && (
        <section className={styles.panel} role="dialog" aria-label="Trợ lý sức khỏe">
          <header className={styles.header}>
            <div className={styles.headingIcon}><Stethoscope size={19} /></div>
            <div className={styles.headingText}>
              <strong>Trợ lý sức khỏe</strong>
              <span>{audience === 'patient' ? 'Thông tin tham khảo cho bạn' : 'Hỗ trợ tham khảo cho nhân viên y tế'}</span>
            </div>
            <button className={styles.close} type="button" onClick={() => setOpen(false)} aria-label="Đóng chatbot">
              <X size={19} />
            </button>
          </header>

          <div className={styles.notice}>
            Thông tin chỉ mang tính tham khảo, không thay thế khám hoặc tư vấn y tế. Trường hợp khẩn cấp, gọi 115.
          </div>

          <div className={styles.messages} ref={messagesContainer} aria-live="polite">
            {messages.length === 0 && (
              <div className={styles.welcome}>
                <span className={styles.botIcon}><Bot size={19} /></span>
                <strong>Bạn cần tìm hiểu điều gì?</strong>
                <p>Hãy hỏi về kiến thức sức khỏe phổ thông. Không gửi thông tin định danh hoặc hồ sơ bệnh án.</p>
                <div className={styles.suggestions}>
                  {['Khi nào nên đi khám nếu bị sốt?', 'Tôi nên chuẩn bị gì trước khi gặp bác sĩ?'].map((suggestion) => (
                    <button key={suggestion} type="button" onClick={() => setDraft(suggestion)}>
                      {suggestion}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((message) => (
              <article
                key={message.id}
                className={`${styles.message} ${message.role === 'user' ? styles.userMessage : styles.assistantMessage}`}
              >
                {message.role === 'assistant' && <Bot className={styles.messageIcon} size={15} />}
                {message.role === 'assistant' ? (
                  <div className={styles.markdown}>
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        table: ({ children }) => (
                          <div className={styles.tableWrap}>
                            <table>{children}</table>
                          </div>
                        ),
                      }}
                    >
                      {message.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p>{message.content}</p>
                )}
              </article>
            ))}

            {sending && (
              <div className={`${styles.message} ${styles.assistantMessage} ${styles.loading}`}>
                <LoaderCircle size={16} className={styles.spinner} />
                <span>Đang soạn câu trả lời...</span>
              </div>
            )}
            {error && <p className={styles.error} role="alert">{error}</p>}
          </div>

          <form className={styles.composer} ref={formRef} onSubmit={sendMessage}>
            <textarea
              aria-label="Nhập câu hỏi sức khỏe"
              maxLength={1500}
              placeholder="Nhập câu hỏi của bạn..."
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleInputKeyDown}
              rows={2}
              disabled={sending}
            />
            <button type="submit" disabled={sending || !draft.trim()} aria-label="Gửi câu hỏi">
              {sending ? <LoaderCircle size={17} className={styles.spinner} /> : <Send size={17} />}
            </button>
            <small>Enter để gửi · Shift+Enter xuống dòng</small>
          </form>
        </section>
      )}

      <button
        className={styles.launcher}
        type="button"
        aria-expanded={open}
        aria-label={open ? 'Đóng trợ lý sức khỏe' : 'Mở trợ lý sức khỏe'}
        onClick={() => setOpen((current) => !current)}
      >
        {open ? <X size={20} /> : <MessageCircle size={20} />}
        <span>{open ? 'Đóng' : 'Hỏi trợ lý sức khỏe'}</span>
      </button>
    </div>
  );
}
