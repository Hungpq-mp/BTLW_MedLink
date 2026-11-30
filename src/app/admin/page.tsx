'use client';

import AdminPage from '@/views/AdminPage';
import { useAuth, useRoleGuard } from '@/context/AuthContext';

export default function Page() {
  const { logout } = useAuth();
  const user = useRoleGuard('admin');
  if (!user) return null;
  return <AdminPage user={user} onLogout={logout} />;
}
