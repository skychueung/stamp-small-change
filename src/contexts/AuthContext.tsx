import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

export type UserRole = 'viewer' | 'researcher' | 'admin';

interface AuthContextValue {
  role: UserRole;
  setRole: (role: UserRole) => void;
  isViewer: boolean;
  isResearcher: boolean;
  isAdmin: boolean;
  canSubmit: boolean;
  canManage: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const STORAGE_KEY = 'stamp_user_role';

function readRole(): UserRole {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'viewer' || stored === 'researcher' || stored === 'admin') {
      return stored;
    }
  } catch {
    // ignore
  }
  return 'viewer';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [role, setRoleState] = useState<UserRole>(readRole);

  const setRole = useCallback((newRole: UserRole) => {
    setRoleState(newRole);
    try {
      localStorage.setItem(STORAGE_KEY, newRole);
    } catch {
      // ignore
    }
  }, []);

  const isViewer = role === 'viewer';
  const isResearcher = role === 'researcher';
  const isAdmin = role === 'admin';
  const canSubmit = isResearcher || isAdmin;
  const canManage = isAdmin;

  return (
    <AuthContext.Provider
      value={{ role, setRole, isViewer, isResearcher, isAdmin, canSubmit, canManage }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
