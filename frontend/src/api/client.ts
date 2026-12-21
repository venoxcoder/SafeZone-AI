import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";

const ACCESS_KEY = "sz_access_token";
const REFRESH_KEY = "sz_refresh_token";

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}
export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}
export function setTokens(access: string, refresh: string) {
  localStorage.setItem(ACCESS_KEY, access);
  localStorage.setItem(REFRESH_KEY, refresh);
}
export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
}

// In dev, requests go through the Vite proxy (/api -> localhost:8000).
// On static hosts (GitHub Pages) set VITE_API_URL to the deployed backend origin.
const API_BASE = (import.meta.env.VITE_API_URL as string | undefined) || "/api/v1";

// 60s: free-tier backends (e.g. Render) can take ~30-50s to wake from sleep.
export const api = axios.create({ baseURL: API_BASE, timeout: 60000 });

const API_ORIGIN = API_BASE.startsWith("http") ? new URL(API_BASE).origin : "";

// Backend returns paths like "/uploads/xxx" — resolve them against the API
// origin when the frontend is hosted separately (e.g. GitHub Pages).
export function fileUrl(path: string): string {
  if (!path.startsWith("/") || !API_ORIGIN) return path;
  return `${API_ORIGIN}${path}`;
}

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = getAccessToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing: Promise<string | null> | null = null;

async function tryRefresh(): Promise<string | null> {
  const refresh = getRefreshToken();
  if (!refresh) return null;
  try {
    const { data } = await axios.post(`${API_BASE}/auth/refresh`, { refresh_token: refresh });
    setTokens(data.access_token, data.refresh_token);
    return data.access_token as string;
  } catch {
    clearTokens();
    return null;
  }
}

api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const original = error.config as InternalAxiosRequestConfig & { _retried?: boolean };
    if (error.response?.status === 401 && original && !original._retried && !original.url?.includes("/auth/")) {
      original._retried = true;
      refreshing = refreshing ?? tryRefresh();
      const token = await refreshing;
      refreshing = null;
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      }
      clearTokens();
      if (window.location.pathname !== "/login") window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);
