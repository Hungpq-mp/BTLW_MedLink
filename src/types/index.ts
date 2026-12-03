export type UserRole =
  | 'super_admin'
  | 'hospital_admin'
  | 'department_admin'
  | 'doctor'
  | 'nurse'
  | 'pharmacist'
  | 'staff'
  | 'patient'
  | 'admin';
export type UserStatus = 'active' | 'pending' | 'suspended';
export type MedicineStatus = 'available' | 'pending' | 'reserved';
export type RequestStatus = 'pending' | 'accepted' | 'declined';
export type EmergencyStatus = 'open' | 'pending' | 'completed';
export type AuthMode = 'login' | 'register';

export interface User {
  id: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword?: boolean;
  username: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  age?: string | number | null;
  address?: string | null;
  bloodType?: string | null;
  condition?: string | null;
  hospital?: string | null;
  license?: string | null;
  bio?: string | null;
}

export interface HospitalMember {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  status: UserStatus;
  role: string;
  position: string | null;
  department_id: string | null;
  active: boolean;
  license_no: string | null;
  department_name: string | null;
}

export interface HospitalDepartment {
  id: string;
  name: string;
  code: string | null;
  description: string | null;
  active: boolean;
  createdAt?: string;
}

export interface HospitalJoinRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  position: string | null;
  licenseNo: string | null;
  note: string | null;
  createdAt: string;
  departmentId: string | null;
  departmentName: string | null;
  userId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
}

export interface Medicine {
  id: string;
  pharmacy_id?: string | null;
  pharmacy_name?: string | null;
  opening_hours?: Record<string, string> | null;
  base_unit?: string | null;
  owner_id?: string;
  name: string;
  form?: string | null;
  quantity: number;
  unit_price_vnd?: number | null;
  stock_updated_at?: string | null;
  expiry?: string | null;
  ingredient?: string | null;
  supplier?: string | null;
  notes?: string | null;
  status: MedicineStatus;
  owner_name?: string | null;
  owner_role?: UserRole;
  hospital?: string | null;
  owner_address?: string | null;
  lat?: number | null;
  lng?: number | null;
  created_at?: string;
}

export interface PrescriptionMedicine {
  name: string;
  quantity: number;
  unit: string;
  prescriptionRequired: boolean;
}

export interface PrescriptionOcrResult {
  items: PrescriptionMedicine[];
  rawText: string;
}

export interface ShareRequest {
  id: string;
  source?: 'sharing' | 'pharmacy';
  requester_id?: string;
  medicine_id?: string;
  requester_name?: string;
  quantity: number;
  status: RequestStatus;
  note?: string | null;
  created_at?: string;
  medicine_name?: string;
  form?: string | null;
  owner_id?: string;
  owner_hospital?: string | null;
  medicine_quantity?: number;
  requester_hospital?: string | null;
}

export interface Emergency {
  id: string;
  patient_id?: string | null;
  patient_name?: string | null;
  patient_phone?: string | null;
  note?: string | null;
  status: EmergencyStatus;
  assignee_id?: string | null;
  called_doctor: boolean;
  called_ambulance: boolean;
  hospital_id?: string | null;
  hospital_name?: string | null;
  lat: number;
  lng: number;
  distance_m?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface Hospital {
  id: string;
  name: string;
  phone?: string | null;
  lat: number;
  lng: number;
  distance_m?: number | null;
}

export interface HospitalApplication {
  id: string;
  reference_code: string;
  hospital_name: string;
  license_no: string | null;
  address_text: string | null;
  phone: string | null;
  contact_email: string;
  representative_name: string;
  representative_phone: string | null;
  requested_username: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  rejection_reason: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface AdminSummary {
  users: number;
  medicines: number;
  openRequests: number;
  openEmergencies: number;
}

export type ApiPayload = Record<string, unknown>;
