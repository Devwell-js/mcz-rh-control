export type UserRole = 'admin' | 'operational';

export type ViewId =
  | 'dashboard'
  | 'scales'
  | 'employees'
  | 'courses'
  | 'credentials'
  | 'delays'
  | 'sectors'
  | 'leave'
  | 'compensations'
  | 'overtime'
  | 'reminders'
  | 'settings';

export interface AuthUser {
  username: string;
  role: UserRole;
}

export interface UserAccount {
  id: string;
  username: string;
  role: UserRole;
  created_at?: string;
  updated_at?: string;
}

export interface Sector {
  id: string;
  name: string;
  active: boolean;
  deleted: boolean;
  order: number;
}

export interface ChildInfo {
  name: string;
  age: string;
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  sectorId: string;
  entry: string;
  exit: string;
  status: 'ativo' | 'inativo' | string;
  notes: string;
  cpf: string;
  admission: string;
  periodicDate: string;
  birthDate: string;
  sex: string;
  maritalStatus: string;
  street: string;
  houseNumber: string;
  neighborhood: string;
  city: string;
  address: string;
  addressFull: string;
  cep: string;
  dependents: string;
  dependentsList: string[];
  hasChildren: string;
  childrenList: ChildInfo[];
  cnhType: string;
  cnhExpiry: string;
  phone: string;
  email: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ScheduleCell {
  entry: string;
  exit: string;
  status?: string;
  notes?: string;
  value?: string;
}

export interface ScheduleData {
  rows?: Record<string, unknown>;
  cells: Record<string, ScheduleCell>;
}

export interface Course {
  id: string;
  name: string;
  employeeId: string;
  start: string;
  expiry: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface Credential {
  id: string;
  employeeId: string;
  date: string;
  type: 'Temporária' | 'Permanente' | string;
  expiry: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface DelayRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  expectedEntry: string;
  expectedExit: string;
  actualEntry: string;
  actualExit: string;
  entryLate: number;
  exitEarly: number;
  exitLate: number;
  overtimeMinutes: number;
  nightMinutes: number;
  nightHours: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface LeaveRecord {
  id: string;
  type: 'Férias' | 'Atestado' | string;
  employeeId: string;
  sectorId: string;
  start: string;
  end: string;
  returnDate: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface NoticeRecord {
  id: string;
  employeeId: string;
  sectorId: string;
  type: string;
  start: string;
  end: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompensationRecord {
  id: string;
  employeeId: string;
  sectorId: string;
  holiday: string;
  workDate: string;
  hours: number;
  leaveDate: string;
  status: 'pendente' | 'programada' | 'compensada' | string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface OvertimeRecord {
  id: string;
  sourceDelayId?: string;
  employeeId: string;
  employeeName: string;
  sectorId: string;
  date: string;
  expected: string;
  actual: string;
  manualHours: number;
  reason: string;
  notes: string;
  status: 'pendente' | 'conferida' | 'aprovada' | 'arquivada' | string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ReminderRecord {
  id: string;
  title: string;
  text: string;
  date: string;
  done: boolean;
  notes: string;
  manual: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLog {
  id: string;
  user_id: string;
  username: string;
  action: string;
  entity: string;
  entity_id: string;
  summary: string;
  created_at: string;
}

export interface AppSettings {
  username: string;
  lastBackup: string;
  storageMode: 'local' | 'turso' | string;
}

export interface AppState {
  settings: AppSettings;
  sectors: Sector[];
  employees: Employee[];
  schedules: Record<string, ScheduleData>;
  leaves: LeaveRecord[];
  notices: NoticeRecord[];
  compensations: CompensationRecord[];
  overtime: OvertimeRecord[];
  reminders: ReminderRecord[];
  courses: Course[];
  credentials: Credential[];
  delays: DelayRecord[];
}
