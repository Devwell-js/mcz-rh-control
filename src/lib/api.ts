import type { AppState, AuditLog, AuthUser, UserAccount } from '../types/rh';

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;

  constructor(message: string, status: number, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

export async function apiFetch<T = unknown>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect = false, headers = {}, ...rest } = options;
  const response = await fetch(path, {
    credentials: 'same-origin',
    ...rest,
    headers: {
      ...(rest.body ? { 'Content-Type': 'application/json' } : {}),
      ...headers
    }
  });

  if (response.status === 401 && !skipAuthRedirect) {
    if (unauthorizedHandler) unauthorizedHandler();
    throw new ApiError('Sessão expirada. Faça login novamente.', 401);
  }

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const msg = typeof data.error === 'string' ? data.error : 'Erro na comunicação com o servidor.';
    throw new ApiError(msg, response.status, data);
  }
  return data as T;
}

export const api = {
  me: () => apiFetch<{ user: AuthUser }>('/api/auth/me', { skipAuthRedirect: true }),
  login: (username: string, password: string) =>
    apiFetch<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
      skipAuthRedirect: true
    }),
  logout: () =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST', skipAuthRedirect: true }),
  updateOwnCredentials: (username: string, password: string) =>
    apiFetch<{ ok: boolean; username: string }>('/api/auth/credentials', {
      method: 'PUT',
      body: JSON.stringify({ username, password })
    }),
  getState: () => apiFetch<AppState>('/api/state'),

  // Users
  listUsers: () => apiFetch<UserAccount[]>('/api/users'),
  createUser: (payload: { username: string; password: string; role: string }) =>
    apiFetch<UserAccount>('/api/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateUser: (id: string, payload: { username: string; password?: string; role: string }) =>
    apiFetch<UserAccount>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }),
  deleteUser: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Sectors
  createSector: (payload: { name: string; active: boolean; order: number }) =>
    apiFetch('/api/sectors', { method: 'POST', body: JSON.stringify(payload) }),
  updateSector: (id: string, payload: { name: string; active: boolean; order: number }) =>
    apiFetch(`/api/sectors/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteSector: (id: string) =>
    apiFetch(`/api/sectors/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Employees
  createEmployee: (payload: Record<string, unknown>) =>
    apiFetch('/api/employees', { method: 'POST', body: JSON.stringify(payload) }),
  updateEmployee: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/employees/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteEmployee: (id: string) =>
    apiFetch(`/api/employees/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Schedules
  saveSchedule: (key: string, cells: Record<string, unknown>, keepalive = false) =>
    apiFetch(`/api/schedules/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ cells }),
      keepalive
    }),
  deleteSchedule: (key: string, keepalive = false) =>
    apiFetch(`/api/schedules/${encodeURIComponent(key)}`, { method: 'DELETE', keepalive }),

  // Courses
  createCourse: (payload: Record<string, unknown>) =>
    apiFetch('/api/courses', { method: 'POST', body: JSON.stringify(payload) }),
  updateCourse: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/courses/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCourse: (id: string) =>
    apiFetch(`/api/courses/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Credentials
  createCredential: (payload: Record<string, unknown>) =>
    apiFetch('/api/credentials', { method: 'POST', body: JSON.stringify(payload) }),
  updateCredential: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/credentials/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCredential: (id: string) =>
    apiFetch(`/api/credentials/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Delays
  createDelay: (payload: Record<string, unknown>) =>
    apiFetch('/api/delays', { method: 'POST', body: JSON.stringify(payload) }),
  updateDelay: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/delays/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDelay: (id: string) =>
    apiFetch(`/api/delays/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Leaves & Notices
  createLeave: (payload: Record<string, unknown>) =>
    apiFetch('/api/leaves', { method: 'POST', body: JSON.stringify(payload) }),
  updateLeave: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/leaves/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteLeave: (id: string) =>
    apiFetch(`/api/leaves/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  createNotice: (payload: Record<string, unknown>) =>
    apiFetch('/api/notices', { method: 'POST', body: JSON.stringify(payload) }),
  updateNotice: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/notices/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteNotice: (id: string) =>
    apiFetch(`/api/notices/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Compensations
  createCompensation: (payload: Record<string, unknown>) =>
    apiFetch('/api/compensations', { method: 'POST', body: JSON.stringify(payload) }),
  updateCompensation: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/compensations/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteCompensation: (id: string) =>
    apiFetch(`/api/compensations/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Overtime
  createOvertime: (payload: Record<string, unknown>) =>
    apiFetch('/api/overtime', { method: 'POST', body: JSON.stringify(payload) }),
  updateOvertime: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/overtime/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteOvertime: (id: string) =>
    apiFetch(`/api/overtime/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Reminders
  createReminder: (payload: Record<string, unknown>) =>
    apiFetch('/api/reminders', { method: 'POST', body: JSON.stringify(payload) }),
  updateReminder: (id: string, payload: Record<string, unknown>) =>
    apiFetch(`/api/reminders/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteReminder: (id: string) =>
    apiFetch(`/api/reminders/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // Audit & Backup
  listAudit: (q = '', entity = '') => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (entity) params.set('entity', entity);
    const qs = params.toString();
    return apiFetch<AuditLog[]>(`/api/audit${qs ? `?${qs}` : ''}`);
  },
  exportBackup: () => apiFetch<AppState>('/api/backup/export'),
  importBackup: (data: unknown) =>
    apiFetch<{ ok: boolean }>('/api/backup/import', { method: 'POST', body: JSON.stringify(data) })
};
