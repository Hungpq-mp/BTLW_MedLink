'use client';

import React from 'react';
import { usePathname } from 'next/navigation';
import { Activity } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { PageLoader } from './CommonUI';

/** Splash screen, thanh tải trang và hiệu ứng chuyển route (trước đây nằm trong App.tsx). */
export default function AppShell({ children }: { children: React.ReactNode }) {
  const { booting } = useAuth();
  const pathname = usePathname();

  return (
    <>
      <div className={'app-splash ' + (booting ? 'is-active' : 'is-done')} aria-hidden={!booting}>
        <div className="splash-inner">
          <span className="splash-mark"><Activity size={24} /></span>
          <b>MedLink</b>
          <div className="splash-bar"><i /></div>
        </div>
      </div>
      <PageLoader triggerKey={pathname} />
      <div className="route-stage" key={pathname}>{children}</div>
    </>
  );
}
