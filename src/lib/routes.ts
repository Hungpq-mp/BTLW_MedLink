import type { UserRole } from '@/types';

export function isStaffRole(role: UserRole): boolean {
  return role === 'staff'
    || role === 'doctor'
    || role === 'nurse'
    || role === 'pharmacist'
    || role === 'department_admin';
}

export function homeForRole(role: UserRole): string {
  if (role === 'super_admin' || role === 'admin' || role === 'ops_admin'
    || role === 'medical_reviewer' || role === 'content_moderator') return '/admin';
  if (role === 'hospital_admin' || role === 'department_admin') return '/hospital-admin';
  if (isStaffRole(role)) return '/dashboard';
  if (role === 'patient') return '/patient';
  return '/auth';
}
