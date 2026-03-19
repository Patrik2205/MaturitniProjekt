export interface Project {
  id: number;
  nazev: string;
  cesta: string;
}

export interface VetevVerze {
  id?: number;
  verze: string;
  vetev: string;
  projekt?: number;
}

export interface Zarizeni {
  id?: number;
  nazev: string;
  nazev_xml_soubor: string;
  nazev_files_soubor: string;
  vetev_verze?: number;
}

export interface Repozitar {
  id?: number;
  nazev: string;
  cesta: string;
  hash: string;
  datum: string;
  zarizeni?: number;
  projekt?: number;
  projektId?: number;
  projektNazev?: string;
  vetevVerzeId?: number;
  vetevVerze?: string;
  zarizeniId?: number;
  zarizeniNazev?: string;
}

export interface PackageItem {
  id: number;
  nazev: string;
  cesta: string;
}

export interface RepoHashDetail {
  hash: string;
  deviceName?: string;
  projectNazev?: string;
  vetevVerze?: string;
}

export interface User {
  id: number;
  email: string;
  role: string;
  managed_repositories: string | null;
}

export interface LogEntry {
  timestamp: string;
  email: string;
  actionType: string;
  entityType: string;
  entityData: any;
  beforeState: any;
  afterState: any;
}

export interface ActionLog {
  id: number;
  log_date: string;
  log_content: string;
  created_at: string;
  updated_at: string;
  status: 'active' | 'completed';
}

export interface YearGroup {
  year: number;
  count: number;
}

export interface MonthGroup {
  month: string;
  count: number;
}

export interface DayGroup {
  date: string;
  count: number;
  status: 'active' | 'completed';
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface DeleteConfirmState {
  open: boolean;
  entityType: 'project' | 'version';
  entityId: number;
  entityLabel: string;
  warningMessage: string;
}
