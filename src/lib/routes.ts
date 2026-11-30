import type { UserRole } from '@/types';

export function homeForRole(role: UserRole): string {
  if (role === 'admin') return '/admin';
  if (role === 'staff') return '/dashboard';
  if (role === 'patient') return '/patient';
  return '/auth';
}
