import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, post } from '../../api';

export interface User { id: number; email: string; full_name: string; role: string; clinic_id: number; }

const Ctx = createContext<{ user: User | null; loading: boolean; login: (e: string, p: string) => Promise<void>; logout: () => Promise<void>; }>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    api<{ user: User }>('/api/auth/me').then((r) => setUser(r.user)).catch(() => {}).finally(() => setLoading(false));
  }, []);
  const login = async (email: string, password: string) => {
    const r = await post<{ user: User }>('/api/auth/login', { email, password });
    setUser(r.user);
  };
  const logout = async () => { await post('/api/auth/logout', {}); setUser(null); };
  return <Ctx.Provider value={{ user, loading, login, logout }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
