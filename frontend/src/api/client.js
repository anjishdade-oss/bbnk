import axios from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api/v1';

const apiClient = axios.create({
  baseURL,
  headers: {
    'Content-Type': 'application/json',
    'X-Firebase-AppCheck': 'central-reserve-appcheck-token',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('cr_sim_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getPdfDownloadUrl(type, id) {
  return `${baseURL}/reports/pdf/${type}/${id}`;
}

export function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export async function downloadAuthenticatedPdf(type, id) {
  const response = await apiClient.get(`/reports/pdf/${type}/${id}`, {
    responseType: 'blob',
  });
  const blob = new Blob([response.data], { type: 'application/pdf' });
  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `CENTRAL-RESERVE-${type}-${id}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => window.URL.revokeObjectURL(objectUrl), 1000);
}

let handling401 = false;
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error?.response?.status;
    const url = error?.config?.url || '';
    if (status === 401 && !url.includes('/auth/login')) {
      localStorage.removeItem('cr_sim_token');
      localStorage.removeItem('cr_sim_user');
      if (!handling401 && window.location.pathname !== '/login' && window.location.pathname !== '/') {
        handling401 = true;
        window.location.replace('/login?reason=session_expired');
      }
    }
    return Promise.reject(error);
  }
);

export default apiClient;
