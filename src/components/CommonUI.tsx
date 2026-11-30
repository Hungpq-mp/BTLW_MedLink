'use client';

import React, { useEffect, useState } from 'react';
import { Activity, CircleHelp, Eye, EyeOff, ArrowRight, Menu, type LucideIcon } from 'lucide-react';

interface LogoProps {
  light?: boolean;
}

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

interface FieldProps {
  label: string;
  hint?: string;
  type?: string;
  placeholder?: string;
  value: string | number;
  onChange?: (value: string) => void;
  required?: boolean;
  icon?: LucideIcon;
  as?: 'input' | 'select' | 'textarea';
  options?: string[];
  rows?: number;
}

interface TopNavProps {
  onStart: () => void;
}

interface PageLoaderProps {
  triggerKey: string;
}

export function Logo({ light = false }: LogoProps) {
  return (
    <div className={'brand ' + (light ? 'brand-light' : '')}>
      <span className="brand-mark"><Activity size={17} /></span>
      <span>an mạch</span>
    </div>
  );
}

export function Reveal({ children, className = '', delay = 0 }: RevealProps) {
  const ref = React.useRef(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVis(true); obs.disconnect(); }
    }, { threshold: 0.12 });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      style={delay ? { transitionDelay: delay + 'ms' } : undefined}
      className={'reveal ' + (vis ? 'is-visible ' : '') + className}
    >
      {children}
    </div>
  );
}

export function Field({
  label,
  hint,
  type = 'text',
  placeholder = '',
  value,
  onChange,
  required = false,
  icon: Icon,
  as = 'input',
  options = [],
  rows = 3
}: FieldProps) {
  const [show, setShow] = useState(false);
  const [focus, setFocus] = useState(false);
  const common = {
    value,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      onChange?.(event.target.value),
    required,
    onFocus: () => setFocus(true),
    onBlur: () => setFocus(false),
    placeholder
  };

  return (
    <label className={'field ' + (focus ? 'is-focused' : '')}>
      <span className="field-label">{label}{required && <i>*</i>}</span>
      <span className="field-control">
        {Icon && <Icon size={16} />}
        {as === 'select' ? (
          <select {...common}>
            <option value="">Chọn {label.toLowerCase()}</option>
            {options.map(x => <option key={x}>{x}</option>)}
          </select>
        ) : as === 'textarea' ? (
          <textarea {...common} rows={rows} />
        ) : (
          <input {...common} type={type === 'password' ? (show ? 'text' : 'password') : type} />
        )}
        {type === 'password' && (
          <button type="button" className="field-eye" onClick={() => setShow(!show)}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </span>
      {hint && <span className="field-hint"><CircleHelp size={12} />{hint}</span>}
    </label>
  );
}

export function TopNav({ onStart }: TopNavProps) {
  return (
    <header className="site-nav">
      <Logo />
      <nav>
        <a href="#giai-phap">Giải pháp</a>
        <a href="#quy-trinh">Quy trình</a>
        <a href="#ket-noi">Đối tác y tế</a>
        <a href="#faq">Câu hỏi thường gặp</a>
      </nav>
      <button className="btn btn-primary nav-cta" onClick={onStart}>
        Bắt đầu ngay <ArrowRight size={15} />
      </button>
      <button className="mobile-menu"><Menu /></button>
    </header>
  );
}

export function PageLoader({ triggerKey }: PageLoaderProps) {
  const [phase, setPhase] = useState('idle');
  useEffect(() => {
    setPhase('loading');
    const t1 = setTimeout(() => setPhase('finishing'), 160);
    const t2 = setTimeout(() => setPhase('idle'), 540);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [triggerKey]);
  return <div className={'top-page-loader ' + phase} aria-hidden="true"><span /></div>;
}
