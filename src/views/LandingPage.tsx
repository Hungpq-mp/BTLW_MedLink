'use client';

import React, { useState } from 'react';
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Check, CheckCircle2,
  HeartHandshake, Hospital, Pill, Plus, ShieldCheck, X
} from 'lucide-react';
import { Logo, Reveal, TopNav } from '@/components/CommonUI';

interface LandingPageProps {
  goAuth: () => void;
}

export default function LandingPage({ goAuth }: LandingPageProps) {
  const [faq, setFaq] = useState(0);

  return (
    <div className="landing">
      <TopNav onStart={goAuth} />
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span /> NỀN TẢNG KẾT NỐI Y TẾ CỘNG ĐỒNG</div>
          <h1>Nối nguồn thuốc.<br /><em>Nối nhịp sống.</em></h1>
          <p>MedLink kết nối bệnh viện, dược sĩ và cộng đồng để nguồn thuốc được chia sẻ đúng lúc, đúng nơi — minh bạch, an toàn và đầy nhân văn.</p>
          <div className="hero-actions">
            <button className="btn btn-primary" onClick={goAuth}>Khám phá nền tảng <ArrowRight size={16} /></button>
            <a className="text-link" href="#giai-phap">Tìm hiểu thêm <ArrowDownRight size={16} /></a>
          </div>
          <div className="hero-proof">
            <div className="avatar-stack"><span>DS</span><span>BS</span><span>BV</span></div>
            <div><b>Cùng nhau tạo nên thay đổi</b><small>Một mạng lưới — nhiều cơ hội sẻ chia</small></div>
            <span className="proof-dot"><Check size={15} /></span>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-photo">
            <div className="photo-overlay"></div>
            <div className="photo-note">
              <span className="note-icon"><HeartHandshake size={17} /></span>
              <span><b>Chăm sóc bắt đầu từ kết nối</b><small>Trao đúng thuốc, gửi trọn niềm tin.</small></span>
            </div>
          </div>
          <div className="floating-stat">
            <span className="stat-icon"><Pill size={17} /></span>
            <div><b>Chung tay vì sức khỏe</b><small>Nguồn thuốc được kết nối mỗi ngày</small></div>
            <ArrowUpRight size={16} />
          </div>
        </div>
      </section>

      <section className="trust-strip">
        <span>ĐỒNG HÀNH CÙNG HỆ SINH THÁI Y TẾ</span>
        <div><b>Y tế</b><b>Chuyên môn</b><b>Cộng đồng</b><b>Minh bạch</b></div>
      </section>

      <section className="section solutions" id="giai-phap">
        <div className="section-heading">
          <div>
            <div className="eyebrow">MỘT NỀN TẢNG — NHIỀU GIÁ TRỊ</div>
            <h2>Chăm sóc bắt đầu từ<br /><em>đúng kết nối.</em></h2>
          </div>
          <p>Từ chia sẻ thuốc, hỗ trợ cấp cứu đến quản lý nguồn lực — mọi mắt xích đều được kết nối trên một nền tảng thống nhất.</p>
        </div>
        <div className="solution-grid">
          {[
            { n: '01', icon: Pill, title: 'Chia sẻ thuốc', desc: 'Kết nối nguồn thuốc còn dư, thuốc sắp hết hạn phù hợp đến nơi đang cần.', tone: 'mint' },
            { n: '02', icon: HeartHandshake, title: 'Hỗ trợ cấp cứu', desc: 'Rút ngắn thời gian tìm kiếm nguồn thuốc và hỗ trợ y tế khẩn cấp.', tone: 'peach' },
            { n: '03', icon: Hospital, title: 'Quản lý nguồn thuốc', desc: 'Theo dõi tồn kho, điều phối và cập nhật thông tin minh bạch.', tone: 'blue' }
          ].map(x => (
            <Reveal className={'solution-card ' + x.tone} key={x.n}>
              <div className="card-top"><span>{x.n}</span><x.icon size={20} /></div>
              <h3>{x.title}</h3>
              <p>{x.desc}</p>
              <a href="#quy-trinh">Khám phá <ArrowUpRight size={14} /></a>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="section story" id="quy-trinh">
        <Reveal className="story-image">
          <div className="story-image-caption">
            <span className="mini-mark"><Pill size={14} /></span>
            <span><b>Thuốc còn giá trị.</b><small>Sự sẻ chia cũng vậy.</small></span>
          </div>
        </Reveal>
        <Reveal className="story-copy" delay={120}>
          <div className="eyebrow">KẾT NỐI ĐỂ LAN TỎA GIÁ TRỊ</div>
          <h2>Thuốc còn giá trị.<br /><em>Sự sẻ chia cũng vậy.</em></h2>
          <p>Mỗi hộp thuốc phù hợp được trao đi là thêm một cơ hội chăm sóc sức khỏe. MedLink giúp các đơn vị y tế chia sẻ nguồn lực một cách có trách nhiệm.</p>
          <ul className="check-list">
            <li><CheckCircle2 /> Thông tin thuốc rõ ràng, dễ kiểm chứng</li>
            <li><CheckCircle2 /> Kết nối đúng đơn vị, đúng nhu cầu</li>
            <li><CheckCircle2 /> Theo dõi trạng thái trong suốt quy trình</li>
          </ul>
          <button className="btn btn-outline" onClick={goAuth}>Tham gia mạng lưới <ArrowRight size={15} /></button>
        </Reveal>
      </section>

      <section className="section process">
        <Reveal>
          <div className="eyebrow">ĐƠN GIẢN VÀ MINH BẠCH</div>
          <h2>Lòng tốt cần một quy trình <em>rõ ràng.</em></h2>
        </Reveal>
        <div className="process-grid">
          {[
            ['01', 'Ghi thông tin', 'Cập nhật nguồn thuốc, nhu cầu và thông tin liên hệ.'],
            ['02', 'Đối chiếu & xác minh', 'Đội ngũ chuyên môn kiểm tra thông tin cần thiết.'],
            ['03', 'Trao đúng nơi, đúng cách', 'Điều phối nguồn lực và theo dõi kết quả kết nối.']
          ].map((x, idx) => (
            <Reveal className="process-item" key={x[0]} delay={idx * 110}>
              <span>{x[0]}</span>
              <h3>{x[1]}</h3>
              <p>{x[2]}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="emergency">
        <Reveal>
          <div>
            <div className="eyebrow">KẾT NỐI KHI CẦN THIẾT</div>
            <h2>Khi khẩn cấp,<br />cần rõ bước tiếp theo.</h2>
            <p>MedLink hỗ trợ hiển thị nhu cầu và nguồn lực liên quan để các đơn vị y tế chủ động phối hợp.</p>
            <button className="btn btn-white" onClick={goAuth}>Tìm hiểu nền tảng <ArrowRight size={15} /></button>
          </div>
        </Reveal>
        <Reveal className="emergency-panel" delay={140}>
          <div className="panel-head"><ShieldCheck /><b>Thông tin cần chuẩn bị</b><span>03 bước</span></div>
          {['Thông tin thuốc / nhu cầu cụ thể', 'Địa điểm và thời gian cần hỗ trợ', 'Thông tin đơn vị phụ trách'].map((t, i) => (
            <div className="prep-row" key={t}>
              <span>{i + 1}</span>
              <div><b>{t}</b><small>Được hướng dẫn trong quy trình tạo yêu cầu</small></div>
              <CheckCircle2 size={17} />
            </div>
          ))}
        </Reveal>
      </section>

      <section className="section faq" id="faq">
        <Reveal>
          <div>
            <div className="eyebrow">BẠN CÓ THỂ ĐANG BĂN KHOĂN</div>
            <h2>Có thể bạn<br /><em>đang băn khoăn.</em></h2>
            <p>MedLink được xây dựng để quy trình chia sẻ nguồn thuốc dễ hiểu và đáng tin cậy.</p>
          </div>
        </Reveal>
        <Reveal className="faq-list" delay={100}>
          {[
            'Ai có thể tham gia mạng lưới MedLink?',
            'Tôi có thể đăng ký tài khoản như thế nào?',
            'MedLink có thay thế hoạt động chuyên môn y tế không?',
            'Thông tin thuốc và đơn vị được xác minh ra sao?'
          ].map((q, i) => (
            <div className={'faq-item ' + (faq === i ? 'open' : '')} key={q}>
              <button onClick={() => setFaq(faq === i ? -1 : i)}>
                {q}
                <span className="faq-toggle-icon">{faq === i ? <X size={16} /> : <Plus size={16} />}</span>
              </button>
              <div className="faq-answer">
                <p>MedLink dành cho các đơn vị y tế, bác sĩ, dược sĩ và người dùng có nhu cầu kết nối. Tài khoản chuyên môn được đội ngũ quản trị xác minh trước khi cấp quyền sử dụng.</p>
              </div>
            </div>
          ))}
        </Reveal>
      </section>

      <Reveal>
        <section className="closing" id="ket-noi">
          <div className="closing-orb"></div>
          <div className="eyebrow">CÙNG NHAU KẾT NỐI</div>
          <h2>Một nguồn lực được sẻ chia.<br /><em>Một hành trình được tiếp nối.</em></h2>
          <p>Tham gia cùng MedLink để mỗi nguồn lực y tế đều đến gần hơn với người cần.</p>
          <button className="btn btn-primary" onClick={goAuth}>Bắt đầu hành trình <ArrowRight size={16} /></button>
        </section>
      </Reveal>

      <footer className="site-footer">
        <Logo />
        <div><b>Nền tảng</b><a href="#giai-phap">Giải pháp</a><a href="#quy-trinh">Quy trình</a></div>
        <div><b>Kết nối</b><a href="#ket-noi">Đối tác y tế</a><a href="#faq">Trợ giúp</a></div>
        <div><b>Thông tin</b><a href="#faq">Chính sách</a><a href="#faq">Điều khoản</a></div>
        <small>© 2026 MedLink. Kết nối để sẻ chia.</small>
      </footer>
    </div>
  );
}
