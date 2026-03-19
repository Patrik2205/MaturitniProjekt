import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export const api = {

  getProjects: (userId?: number, search?: string, limit?: number, offset?: number) =>
    userId
      ? axios.get(`${API_BASE}/api/projekty/select/user`, { params: { userId, search, limit, offset } })
      : axios.get(`${API_BASE}/api/projekty/select/vse`, { params: { search, limit, offset } }),

  login: (email: string) =>
    axios.post(`${API_BASE}/api/login`, { email }),
  
  getProjectId: (nazev: string, cesta: string) => 
    axios.get(`${API_BASE}/api/projekty/select/id`, { params: { nazev, cesta } }),
  
  createProject: (nazev: string, cesta: string, userEmail?: string) =>
    axios.post(`${API_BASE}/api/projekty/novy`, { nazev, cesta, userEmail }),
  
  getVersions: (projektId: number, userId?: number) =>
    userId
      ? axios.get(`${API_BASE}/api/vetve_verze/select/user`, { params: { projekt: projektId, userId } })
      : axios.get(`${API_BASE}/api/vetve_verze/select`, { params: { projekt: projektId } }),
  
  getVersionId: (vetev: string, verze: string, projekt: number) => 
    axios.get(`${API_BASE}/api/vetve_verze/select/id`, { params: { vetev, verze, projekt } }),
  
  createVersion: (verze: string, vetev: string, projekt: number, userEmail?: string) =>
    axios.post(`${API_BASE}/api/vetve_verze/novy`, { verze, vetev, projekt, userEmail }),
  
  getDevices: (vetevVerzeId: number, userId?: number) =>
    userId
      ? axios.get(`${API_BASE}/api/zarizeni/select/user`, { params: { vetev: vetevVerzeId, userId } })
      : axios.get(`${API_BASE}/api/zarizeni/select/vse`, { params: { vetev: vetevVerzeId } }),
  
  getDeviceId: (vetevVerzeId: number, nazev: string) => 
    axios.get(`${API_BASE}/api/zarizeni/select/id`, { params: { vetev: vetevVerzeId, nazev } }),
  
  getRepositoriesByDevice: (zarizeniId: number, userId?: number) =>
    userId
      ? axios.get(`${API_BASE}/api/repozitare/select/user/zarizeni`, { params: { userId, zarizeni: zarizeniId } })
      : axios.get(`${API_BASE}/api/repozitare/select/vse/zarizeni`, { params: { zarizeni: zarizeniId } }),

  getRepositoriesByPath: (cesta: string) =>
    axios.get(`${API_BASE}/api/repozitare/select/vse/cesta`, { params: { cesta } }),

  updateHash: (hash: string, cesta: string, userEmail?: string) =>
    axios.post(`${API_BASE}/api/repozitare/hash`, { hash, cesta, userEmail }),

  getAllRepositories: () =>
    axios.get(`${API_BASE}/api/repozitare/select/vse`),

  getPackages: (userId?: number, search?: string, limit?: number, offset?: number) =>
    userId
      ? axios.get(`${API_BASE}/api/repozitar_list/select/user`, { params: { userId, search, limit, offset } })
      : axios.get(`${API_BASE}/api/repozitar_list/select/vse`, { params: { search, limit, offset } }),

  deleteProject: (id: number, userId: number, userEmail: string) =>
    axios.delete(`${API_BASE}/api/projekty/${id}`, { params: { userId, userEmail } }),

  deleteVersion: (id: number, userId: number, userEmail: string) =>
    axios.delete(`${API_BASE}/api/vetve_verze/${id}`, { params: { userId, userEmail } }),

  getRepositoriesByPackage: (packageId: number, userId?: number) =>
    userId
      ? axios.get(`${API_BASE}/api/repozitare/select/user/package`, { params: { packageId, userId } })
      : axios.get(`${API_BASE}/api/repozitare/select/package`, { params: { packageId } }),

  runUpdateScript: (verze: string, vetev: string, projekId: number, updateAll: boolean = false, userEmail?: string) =>
    axios.post(`${API_BASE}/api/script/novaVerze/`, { verze, vetev, projekId, updateAll, userEmail }),

  runSpecificImport: (projektId: number, vetevVerzeId: number, userEmail?: string) =>
    axios.post(`${API_BASE}/api/script/specificImport/`, { projektId, vetevVerzeId, userEmail }),

  getReposFiltered: (params: { projektId?: number; vetevVerzeId?: number; zarizeniId?: number; userId?: number }) =>
    axios.get(`${API_BASE}/api/repozitare/filter`, { params }),

  updateHashMulti: (hash: string, ids: number[], userEmail?: string, autoCommit: boolean = true) =>
    axios.post(`${API_BASE}/api/repozitare/hash/multi`, { hash, ids, userEmail, autoCommit }),

  commitAndPush: (userEmail?: string) =>
    axios.post(`${API_BASE}/api/repozitare/hash/commit-push`, { userEmail }),

  getActionLogYears: (userId?: number) =>
    axios.get(`${API_BASE}/api/action-logs/years`, { params: { userId } }),

  getActionLogMonths: (year: number, userId?: number) =>
    axios.get(`${API_BASE}/api/action-logs/${year}/months`, { params: { userId } }),

  getActionLogDays: (year: number, month: string, userId?: number) =>
    axios.get(`${API_BASE}/api/action-logs/${year}/${month}/days`, { params: { userId } }),

  getActionLogsForDate: (date: string, userId?: number) =>
    axios.get(`${API_BASE}/api/action-logs/date/${date}`, { params: { userId } }),
};
