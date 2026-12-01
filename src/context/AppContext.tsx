import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import { normalizeEmployee } from '../lib/formatters';
import type { AppState, AuthUser, Sector, ViewId } from '../types/rh';

const emptyState: AppState = {
  settings: { username: 'Cateringmcz', lastBackup: '', storageMode: 'local' },
  sectors: [],
  employees: [],
  schedules: {},
  leaves: [],
  notices: [],
  compensations: [],
  overtime: [],
  reminders: [],
  courses: [],
  credentials: [],
  delays: []
};

export type SaveStatus = 'saved' | 'saving' | 'error';
export type ThemeMode = 'light' | 'dark';

interface AppContextValue {
  user: AuthUser | null;
  authChecked: boolean;
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  saveStatus: SaveStatus;
  setSaveStatus: (s: SaveStatus) => void;
  theme: ThemeMode;
  toggleTheme: () => void;
  activeView: ViewId;
  navigate: (view: ViewId) => void;
  isOperational: boolean;
  motoristasSector: Sector | undefined;
  loginSuccess: (user: AuthUser) => Promise<void>;
  logout: () => Promise<void>;
  refreshState: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const OPERATIONAL_VIEWS: ViewId[] = ['scales', 'employees', 'courses', 'credentials'];

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [state, setState] = useState<AppState>(emptyState);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [activeView, setActiveView] = useState<ViewId>('dashboard');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      return localStorage.getItem('mcz-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('mcz-theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const refreshState = useCallback(async () => {
    const raw = await api.getState();
    setState({
      ...emptyState,
      ...raw,
      employees: (raw.employees || []).map(normalizeEmployee),
      leaves: (raw.leaves || []).map((l) => ({
        ...l,
        type: l.type === 'Dispensa médica' ? 'Atestado' : l.type
      }))
    });
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setState(emptyState);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.me();
        if (!active) return;
        if (res?.user) {
          setUser(res.user);
          await refreshState();
          if (!active) return;
          setActiveView(res.user.role === 'operational' ? 'scales' : 'dashboard');
        }
      } catch {
        // not authenticated
      } finally {
        if (active) setAuthChecked(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshState]);

  const loginSuccess = useCallback(
    async (loggedUser: AuthUser) => {
      setUser(loggedUser);
      await refreshState();
      setSaveStatus('saved');
      setActiveView(loggedUser.role === 'operational' ? 'scales' : 'dashboard');
    },
    [refreshState]
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setUser(null);
    setState(emptyState);
  }, []);

  const isOperational = user?.role === 'operational';

  const navigate = useCallback(
    (view: ViewId) => {
      if (isOperational && !OPERATIONAL_VIEWS.includes(view)) {
        setActiveView('scales');
        return;
      }
      setActiveView(view);
    },
    [isOperational]
  );

  const motoristasSector = useMemo(
    () =>
      state.sectors.find(
        (s) => s.active && !s.deleted && s.name.trim().toLocaleLowerCase('pt-BR') === 'motoristas'
      ),
    [state.sectors]
  );

  const value: AppContextValue = {
    user,
    authChecked,
    state,
    setState,
    saveStatus,
    setSaveStatus,
    theme,
    toggleTheme,
    activeView,
    navigate,
    isOperational,
    motoristasSector,
    loginSuccess,
    logout,
    refreshState
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
