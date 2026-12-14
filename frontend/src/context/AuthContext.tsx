import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { translations, type Lang } from '../i18n/translations';

export type UserRole =
  | 'system_admin'
  | 'fleet_manager'
  | 'dispatcher'
  | 'maintenance_officer'
  | 'driver'
  | 'customer_service';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  cityId: string | null;
  preferredLang: Lang;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('ff_lang') as Lang) || 'en');

  useEffect(() => {
    const token = localStorage.getItem('ff_token');
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<{ user: AuthUser }>('/auth/me')
      .then((res) => {
        setUser(res.user);
        if (res.user.preferredLang) setLangState(res.user.preferredLang);
      })
      .catch(() => {
        localStorage.removeItem('ff_token');
      })
      .finally(() => setLoading(false));
  }, []);

  const setLang = (next: Lang) => {
    setLangState(next);
    localStorage.setItem('ff_lang', next);
    if (user) {
      apiFetch('/auth/language', { method: 'PATCH', body: JSON.stringify({ lang: next }) }).catch(() => {});
    }
  };

  const t = (key: string) => translations[lang][key] ?? translations.en[key] ?? key;

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('ff_token', res.token);
    setUser(res.user);
    if (res.user.preferredLang) setLangState(res.user.preferredLang);
  };

  const logout = async () => {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    localStorage.removeItem('ff_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, lang, setLang, t, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
