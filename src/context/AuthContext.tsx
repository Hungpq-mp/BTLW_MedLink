'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { homeForRole, isStaffRole } from '@/lib/routes';
import type { AuthMode, User, UserRole } from '@/types';

interface AuthContextValue {
  user: User | null;
  setUser: (user: User | null) => void;
  /** Đã kiểm tra xong phiên đăng nhập (cookie) hay chưa. */
  ready: boolean;
  /** Đang hiển thị splash screen khi khởi động. */
  booting: boolean;
  authMode: AuthMode;
  setAuthMode: (mode: AuthMode) => void;
  handleLogin: (user: User) => void;
  logout: () => Promise<void>;
  /** Từ trang chủ: nhân viên/admin vào thẳng khu làm việc, còn lại tới trang đăng nhập. */
  goAuth: () => void;
  /** true trong lúc đăng xuất để các guard không chuyển hướng chen ngang. */
  loggingOut: React.MutableRefObject<boolean>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const [booting, setBooting] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const loggingOut = useRef(false);

  useEffect(() => {
    let active = true;
    const minSplash = new Promise(resolve => setTimeout(resolve, 420));
    const checkSession = api.auth.me().catch(() => null);
    Promise.all([checkSession, minSplash]).then(([me]) => {
      if (!active) return;
      setUser(me);
      setReady(true);
      setBooting(false);
    });
    return () => { active = false; };
  }, []);

  // Điều hướng xong thì cho phép guard hoạt động lại.
  useEffect(() => { loggingOut.current = false; }, [pathname]);

  useEffect(() => {
    if (ready && user?.mustChangePassword && pathname !== '/auth/change-password') {
      router.replace('/auth/change-password');
    }
  }, [ready, user, pathname, router]);

  const handleLogin = useCallback((loggedUser: User) => {
    setUser(loggedUser);
    router.replace(loggedUser.mustChangePassword ? '/auth/change-password' : homeForRole(loggedUser.role));
  }, [router]);

  const logout = useCallback(async () => {
    await api.auth.logout().catch(() => {});
    loggingOut.current = true;
    setUser(null);
    router.replace('/');
  }, [router]);

  const goAuth = useCallback(() => {
    if ((user && isStaffRole(user.role)) || user?.role === 'admin'
      || user?.role === 'ops_admin' || user?.role === 'medical_reviewer'
      || user?.role === 'content_moderator'
      || user?.role === 'super_admin' || user?.role === 'hospital_admin'
      || user?.role === 'department_admin') {
      router.push(homeForRole(user.role));
      return;
    }
    setAuthMode('login');
    router.push('/auth');
  }, [router, user]);

  const value = useMemo<AuthContextValue>(() => ({
    user, setUser, ready, booting, authMode, setAuthMode, handleLogin, logout, goAuth, loggingOut,
  }), [user, ready, booting, authMode, handleLogin, logout, goAuth]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được dùng bên trong <AuthProvider>.');
  return ctx;
}

/**
 * Bảo vệ trang theo vai trò (thay cho renderStaffRoute/renderAdminRoute/renderPatientRoute).
 * Trả về user khi hợp lệ; ngược lại trả về null và chuyển hướng.
 */
export function useRoleGuard(role: UserRole): User | null {
  const { user, ready, loggingOut } = useAuth();
  const router = useRouter();
  const hasRequiredRole = user?.role === role
    || (role === 'staff' && user !== null && isStaffRole(user.role))
    || (role === 'admin' && user?.role === 'super_admin');

  useEffect(() => {
    if (!ready || loggingOut.current) return;
    if (!user) router.replace('/auth');
    else if (!hasRequiredRole) {
      router.replace(homeForRole(user.role));
    }
  }, [ready, user, role, router, loggingOut, hasRequiredRole]);

  return ready && hasRequiredRole ? user : null;
}
