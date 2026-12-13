import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/data';

interface AuthState {
  ready: boolean;
  userId: string | null;
  /** El usuario llegó desde un enlace de "recuperar contraseña" */
  recovering: boolean;
  clearRecovering: () => void;
}

const Ctx = createContext<AuthState>({ ready: false, userId: null, recovering: false, clearRecovering: () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);

  useEffect(() => {
    let alive = true;
    void api.currentUserId().then((id) => {
      if (!alive) return;
      setUserId(id);
      setReady(true);
    });
    const unsub = api.onAuthChange((id, event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      setUserId((prev) => {
        if (prev !== id) qc.clear();
        return id;
      });
      setReady(true);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, [qc]);

  return (
    <Ctx.Provider value={{ ready, userId, recovering, clearRecovering: () => setRecovering(false) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuth() {
  return useContext(Ctx);
}
