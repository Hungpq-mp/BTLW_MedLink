'use client';

import MedlinkPatientPage from '@/views/MedlinkPatientPage';
import { useAuth, useRoleGuard } from '@/context/AuthContext';

export default function Page() {
  const { logout } = useAuth();
  const user = useRoleGuard('patient');
  if (!user) return null;
  return <MedlinkPatientPage user={user} onLogout={logout} />;
}
