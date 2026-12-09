'use client';

import React, { useEffect, useId, useState } from 'react';
import { Activity, CircleHelp, Eye, EyeOff, ArrowRight, Menu, type LucideIcon } from 'lucide-react';
import { api } from '@/lib/api';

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
  suggestionType?: 'drug' | 'organization';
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
      <span>MedLink</span>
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
  rows = 3,
  suggestionType,
}: FieldProps) {
  const [show, setShow] = useState(false);
  const [focus, setFocus] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionError, setSuggestionError] = useState('');
  const listId = `field-suggestions-${useId().replace(/:/g, '')}`;
  const searchValue = typeof value === 'string' ? value.trim() : '';

  useEffect(() => {
    if (!suggestionType || as !== 'input' || type !== 'text' || searchValue.length < 2) {
      setSuggestions([]);
      setSuggestionError('');
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      api.catalog.suggestions(suggestionType, searchValue)
        .then((results) => {
          if (cancelled) return;
          setSuggestions(results);
          setSuggestionError('');
        })
        .catch(() => {
          if (cancelled) return;
          setSuggestions([]);
          setSuggestionError('Không thể tải gợi ý; bạn vẫn có thể nhập tên thủ công.');
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [as, searchValue, suggestionType, type]);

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
          <>
            <input
              {...common}
              type={type === 'password' ? (show ? 'text' : 'password') : type}
              list={suggestionType ? listId : undefined}
            />
            {suggestionType && (
              <datalist id={listId}>
                {suggestions.map((suggestion) => <option value={suggestion} key={suggestion} />)}
              </datalist>
            )}
          </>
        )}
        {type === 'password' && (
          <button type="button" className="field-eye" onClick={() => setShow(!show)}>
            {show ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
      </span>
      {hint && <span className="field-hint"><CircleHelp size={12} />{hint}</span>}
      {suggestionError && <span className="field-hint" role="status">{suggestionError}</span>}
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
