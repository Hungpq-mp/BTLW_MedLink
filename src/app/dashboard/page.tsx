'use client';

import DashboardPage from '@/views/DashboardPage';
import { useAuth, useRoleGuard } from '@/context/AuthContext';

export default function Page() {
  const { setUser, logout } = useAuth();
  const user = useRoleGuard('staff');
  if (!user) return null;
  return <DashboardPage profile={user} setProfile={setUser} onLogout={logout} />;
}
