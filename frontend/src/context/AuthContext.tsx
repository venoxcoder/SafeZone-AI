import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { api, clearTokens, getAccessToken, setTokens } from "../api/client";

export interface User {
  id: string;
  full_name: string;
  email: string;
  username: string;
  role: "CITIZEN" | "OFFICER" | "ADMIN";
  created_at: string;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
}

interface RegisterData {
  full_name: string;
  email: string;
  username: string;
  password: string;
  confirm_password: string;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchMe = useCallback(async () => {
    try {
      const { data } = await api.get<User>("/users/me");
      setUser(data);
    } catch {
      clearTokens();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    if (getAccessToken()) {
      fetchMe().finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [fetchMe]);

  const login = async (identifier: string, password: string) => {
    const { data } = await api.post("/auth/login", { identifier, password });
    setTokens(data.access_token, data.refresh_token);
    await fetchMe();
  };

  const register = async (payload: RegisterData) => {
    await api.post("/auth/register", payload);
  };

  const logout = async () => {
    const refresh = localStorage.getItem("sz_refresh_token");
    if (refresh) {
      try {
        await api.post("/auth/logout", { refresh_token: refresh });
      } catch {
        /* best-effort server-side revocation */
      }
    }
    clearTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
