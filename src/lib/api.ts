import type {
  AdminSummary,
  ApiPayload,
  Emergency,
  EmergencyStatus,
  Hospital,
  HospitalApplication,
  HospitalDepartment,
  HospitalJoinRequest,
  HospitalMember,
  Medicine,
  PharmacyApplication,
  PrescriptionOcrResult,
  PrescriptionMedicine,
  RequestStatus,
  SaleInvoice,
  SaleProduct,
  ShareRequest,
  User,
  UserStatus,
} from '@/types';

// API nằm cùng origin với giao diện (Next.js Route Handlers tại /api).
const API_BASE = '/api';

interface RequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  body?: unknown;
  headers?: Record<string, string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const isMultipart = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      credentials: 'include',
      headers: {
        ...(body !== undefined && !isMultipart ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? isMultipart ? body : JSON.stringify(body) : undefined,
      ...rest,
    });
  } catch {
    throw new Error('Không thể kết nối đến máy chủ API. Hãy kiểm tra backend đang chạy.');
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
  }

  if (!response.ok) {
    const message = isRecord(data) && (data.error || data.message);
    throw new ApiError(
      typeof message === 'string' ? message : `Yêu cầu thất bại (${response.status}).`,
      response.status,
      data,
    );
  }
  return data as T;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly data: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Đã xảy ra lỗi không xác định.';
}

interface MessageResponse {
  message: string;
}

interface EmergencyListResponse {
  emergencies: Emergency[];
  callPhone: string;
}

interface VietmapRouteResponse {
  distance: number;
  time: number;
  points: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

type CatalogSuggestionType = 'drug' | 'organization';

export const api = {
  health: () => request<{ ok: boolean; database: boolean }>('/health'),

  auth: {
    me: () => request<User>('/auth/me'),
    login: (identity: string, password: string) =>
      request<User>('/auth/login', { method: 'POST', body: { identity, password } }),
    changePassword: (currentPassword: string, newPassword: string) =>
      request<User>('/auth/change-password', {
        method: 'POST',
        body: { currentPassword, newPassword },
      }),
    register: (payload: ApiPayload) =>
      request<User>('/auth/register', { method: 'POST', body: payload }),
    staffApplication: (payload: ApiPayload) =>
      request<MessageResponse>('/auth/staff-application', { method: 'POST', body: payload }),
    logout: () => request<{ ok: boolean }>('/auth/logout', { method: 'POST' }),
    updateMe: (payload: ApiPayload) =>
      request<User>('/auth/me', { method: 'PATCH', body: payload }),
    forgotPassword: (email: string) =>
      request<MessageResponse>('/auth/forgot-password', { method: 'POST', body: { email } }),
    resetPassword: (token: string, password: string) =>
      request<MessageResponse>('/auth/reset-password', { method: 'POST', body: { token, password } }),
  },

  hospitalApplications: {
    submit: (payload: ApiPayload) =>
      request<{ referenceCode: string; status: string }>('/hospital-applications', { method: 'POST', body: payload }),
    lookup: (referenceCode: string) =>
      request<ApiPayload>(`/hospital-applications?referenceCode=${encodeURIComponent(referenceCode)}`),
  },

  pharmacyApplications: {
    submit: (payload: ApiPayload) =>
      request<{ referenceCode: string; status: string }>('/pharmacy-applications', { method: 'POST', body: payload }),
    lookup: (referenceCode: string) =>
      request<ApiPayload>(`/pharmacy-applications?referenceCode=${encodeURIComponent(referenceCode)}`),
  },

  hospitalAdmin: {
    members: () => request<HospitalMember[]>('/hospital-admin/members'),
    createMember: (payload: ApiPayload) =>
      request<User>('/hospital-admin/members', { method: 'POST', body: payload }),
    updateMember: (id: string, payload: ApiPayload) =>
      request<{ ok: boolean }>(`/hospital-admin/members/${id}`, { method: 'PATCH', body: payload }),
    departments: () => request<HospitalDepartment[]>('/hospital-admin/departments'),
    createDepartment: (payload: ApiPayload) =>
      request<HospitalDepartment>('/hospital-admin/departments', { method: 'POST', body: payload }),
    joinRequests: () => request<HospitalJoinRequest[]>('/hospital-admin/join-requests'),
    decideJoinRequest: (id: string, action: 'approve' | 'reject', reason?: string) =>
      request<{ ok: boolean }>(`/hospital-admin/join-requests/${id}`, { method: 'PATCH', body: { action, reason } }),
  },

  medicines: {
    list: (scope?: string) =>
      request<Medicine[]>(scope ? `/medicines?scope=${encodeURIComponent(scope)}` : '/medicines'),
    create: (payload: ApiPayload) =>
      request<Medicine>('/medicines', { method: 'POST', body: payload }),
    update: (id: string, payload: ApiPayload) =>
      request<Medicine>(`/medicines/${id}`, { method: 'PATCH', body: payload }),
    remove: (id: string) =>
      request<{ ok: boolean }>(`/medicines/${id}`, { method: 'DELETE' }),
  },

  catalog: {
    suggestions: (type: CatalogSuggestionType, query: string) =>
      request<string[]>(`/catalog/suggestions?type=${type}&q=${encodeURIComponent(query)}`),
  },

  sales: {
    list: () => request<SaleInvoice[]>('/sales'),
    products: () => request<SaleProduct[]>('/sales/products'),
    create: (payload: {
      customerName?: string;
      discount?: number;
      paymentMethod: 'cash' | 'vietqr';
      items: Array<{ medicineId: string; unitId: string; quantity: number }>;
    }) => request<SaleInvoice>('/sales', { method: 'POST', body: payload }),
    confirmPayment: (id: string) =>
      request<{ ok: boolean }>(`/sales/${id}`, { method: 'PATCH', body: { action: 'confirm_vietqr' } }),
  },

  prescription: {
    get: () => request<{ medicines: PrescriptionMedicine[] }>('/prescription'),
    recognize: (image: File) => {
      const body = new FormData();
      body.append('image', image);
      return request<PrescriptionOcrResult>('/prescription', {
        method: 'POST',
        body,
      });
    },
    save: (medicines: PrescriptionMedicine[]) =>
      request<{ medicines: PrescriptionMedicine[] }>('/prescription', { method: 'PUT', body: { medicines } }),
  },

  requests: {
    list: () => request<ShareRequest[]>('/requests'),
    create: (payload: ApiPayload) =>
      request<ShareRequest>('/requests', { method: 'POST', body: payload }),
    createGroup: (payload: { pharmacyId: string; items: Array<{ medicineId: string; quantity: number; unit: string }> }) =>
      request<ShareRequest[]>('/requests', { method: 'POST', body: payload }),
    update: (id: string, status: RequestStatus) =>
      request<ShareRequest>(`/requests/${id}`, { method: 'PATCH', body: { status } }),
  },

  emergencies: {
    list: (lat?: number, lng?: number) => {
      const hasCoordinates = lat !== undefined && lng !== undefined
        && Number.isFinite(lat) && Number.isFinite(lng);
      const qs = hasCoordinates ? `?lat=${lat}&lng=${lng}` : '';
      return request<EmergencyListResponse>(`/emergencies${qs}`);
    },
    create: (payload: ApiPayload) =>
      request<Emergency>('/emergencies', { method: 'POST', body: payload }),
    update: (id: string, payload: ApiPayload) =>
      request<Emergency>(`/emergencies/${id}`, { method: 'PATCH', body: payload }),
    updateLocation: (id: string, payload: { lat: number; lng: number; accuracy: number }) =>
      request<{ ok: boolean; lat: number; lng: number; accuracy: number }>(
        `/emergencies/${id}/location`,
        { method: 'POST', body: payload },
      ),
  },

  hospitals: {
    list: (lat?: number, lng?: number, radius?: number) => {
      const params = new URLSearchParams();
      if (lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng)) {
        params.set('lat', String(lat));
        params.set('lng', String(lng));
        if (radius) params.set('radius', String(radius));
      }
      const qs = params.toString();
      return request<Hospital[]>(qs ? `/hospitals?${qs}` : '/hospitals');
    },
  },

  maps: {
    route: (origin: { lat: number; lng: number }, destination: { lat: number; lng: number }) => {
      const params = new URLSearchParams({
        originLat: String(origin.lat),
        originLng: String(origin.lng),
        destinationLat: String(destination.lat),
        destinationLng: String(destination.lng),
      });
      return request<VietmapRouteResponse>(`/maps/route?${params}`);
    },
    reverseGeocode: (location: { lat: number; lng: number }) => {
      const params = new URLSearchParams({ lat: String(location.lat), lng: String(location.lng) });
      return request<{ address: string | null }>(`/maps/reverse?${params}`);
    },
  },

  chatbot: {
    ask: (messages: ChatMessage[]) =>
      request<{ answer: string }>('/chatbot', { method: 'POST', body: { messages } }),
  },

  admin: {
    summary: () => request<AdminSummary>('/admin/summary'),
    users: () => request<User[]>('/admin/users'),
    updateUser: (id: string, status: UserStatus) =>
      request<User>(`/admin/users/${id}`, { method: 'PATCH', body: { status } }),
    createStaff: (payload: ApiPayload) =>
      request<User>('/admin/staff', { method: 'POST', body: payload }),
    medicines: () => request<Medicine[]>('/admin/medicines'),
    updateMedicine: (id: string, payload: ApiPayload) =>
      request<Medicine>(`/admin/medicines/${id}`, { method: 'PATCH', body: payload }),
    deleteMedicine: (id: string) =>
      request<{ ok: boolean }>(`/admin/medicines/${id}`, { method: 'DELETE' }),
    requests: () => request<ShareRequest[]>('/admin/requests'),
    updateRequest: (id: string, status: RequestStatus) =>
      request<ShareRequest>(`/admin/requests/${id}`, { method: 'PATCH', body: { status } }),
    emergencies: () => request<Emergency[]>('/admin/emergencies'),
    updateEmergency: (id: string, payload: ApiPayload) =>
      request<Emergency>(`/admin/emergencies/${id}`, { method: 'PATCH', body: payload }),
    hospitals: () => request<Hospital[]>('/admin/hospitals'),
    hospitalApplications: () =>
      request<HospitalApplication[]>('/admin/hospital-applications?status=pending'),
    pharmacyApplications: () =>
      request<PharmacyApplication[]>('/admin/pharmacy-applications?status=pending'),
    decidePharmacyApplication: (id: string, action: 'approve' | 'reject', reason?: string) =>
      request<PharmacyApplication>(`/admin/pharmacy-applications/${id}`, {
        method: 'PATCH',
        body: { action, reason },
      }),
    approvedHospitalsMissingFacility: () =>
      request<HospitalApplication[]>('/admin/hospital-applications?status=missing_facility'),
    decideHospitalApplication: (id: string, action: 'approve' | 'reject', reason?: string) =>
      request<HospitalApplication>(`/admin/hospital-applications/${id}`, {
        method: 'PATCH',
        body: { action, reason },
      }),
    syncApprovedHospital: (id: string) =>
      request<HospitalApplication>(`/admin/hospital-applications/${id}`, {
        method: 'PATCH',
        body: { action: 'sync' },
      }),
    createHospital: (payload: ApiPayload) =>
      request<Hospital>('/admin/hospitals', { method: 'POST', body: payload }),
    updateHospital: (id: string, payload: ApiPayload) =>
      request<Hospital>(`/admin/hospitals/${id}`, { method: 'PATCH', body: payload }),
    deleteHospital: (id: string) =>
      request<{ ok: boolean }>(`/admin/hospitals/${id}`, { method: 'DELETE' }),
  },
};
