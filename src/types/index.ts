export type UserRole = 'admin' | 'staff' | 'patient';
export type UserStatus = 'active' | 'pending' | 'suspended';
export type MedicineStatus = 'available' | 'pending' | 'reserved';
export type RequestStatus = 'pending' | 'accepted' | 'declined';
export type EmergencyStatus = 'open' | 'pending' | 'completed';
export type AuthMode = 'login' | 'register';

export interface User {
  id: number;
  role: UserRole;
  status: UserStatus;
  username: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  age?: string | number | null;
  address?: string | null;
  condition?: string | null;
  hospital?: string | null;
  license?: string | null;
  bio?: string | null;
}

export interface Medicine {
  id: number;
  owner_id?: number;
  name: string;
  form?: string | null;
  quantity: number;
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

export interface ShareRequest {
  id: number;
  requester_id?: number;
  medicine_id?: number;
  requester_name?: string;
  quantity: number;
  status: RequestStatus;
  note?: string | null;
  created_at?: string;
  medicine_name?: string;
  form?: string | null;
  owner_id?: number;
  owner_hospital?: string | null;
  medicine_quantity?: number;
  requester_hospital?: string | null;
}

export interface Emergency {
  id: number;
  patient_id?: number | null;
  patient_name?: string | null;
  patient_phone?: string | null;
  note?: string | null;
  status: EmergencyStatus;
  assignee_id?: number | null;
  called_doctor: boolean;
  called_ambulance: boolean;
  hospital_id?: number | null;
  hospital_name?: string | null;
  lat: number;
  lng: number;
  distance_m?: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface Hospital {
  id: number;
  name: string;
  phone?: string | null;
  lat: number;
  lng: number;
  distance_m?: number | null;
}

export interface AdminSummary {
  users: number;
  medicines: number;
  openRequests: number;
  openEmergencies: number;
}

export type ApiPayload = Record<string, unknown>;
