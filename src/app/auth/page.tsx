'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import AuthPage from '@/views/AuthPage';
import { useAuth } from '@/context/AuthContext';
import { homeForRole, isStaffRole } from '@/lib/routes';

export default function Page() {
  const router = useRouter();
  const { user, ready, authMode, setAuthMode, handleLogin } = useAuth();
  const redirectTo = ready && user?.mustChangePassword
    ? '/auth/change-password'
    : ready && (
    (user && isStaffRole(user.role))
    || user?.role === 'admin'
    || user?.role === 'super_admin'
    || user?.role === 'hospital_admin'
    || user?.role === 'department_admin'
  ) ? homeForRole(user.role) : null;

  useEffect(() => {
    if (redirectTo) router.replace(redirectTo);
  }, [redirectTo, router]);

  if (redirectTo) return null;
  return (
    <AuthPage
      mode={authMode}
      setMode={setAuthMode}
      onLogin={handleLogin}
      onContact={() => router.push('/professional-access')}
      goHome={() => router.push('/')}
    />
  );
}
