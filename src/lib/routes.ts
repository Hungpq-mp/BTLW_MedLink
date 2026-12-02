import type { UserRole } from '@/types';

export function homeForRole(role: UserRole): string {
  if (role === 'super_admin' || role === 'admin') return '/admin';
  if (role === 'hospital_admin' || role === 'department_admin') return '/hospital-admin';
  if (role === 'staff') return '/dashboard';
  if (role === 'patient') return '/patient';
  return '/auth';
}
