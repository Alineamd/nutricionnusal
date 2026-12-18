import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CircleCheck, CircleExclamationPoint, X } from 'lucide-react';
import { friendlyError } from '@/lib/errors';

type Tone = 'ok' | 'error' | 'info';
interface Toast {
  id: number;
  tone: Tone;
  text: string;
}
interface ToastApi {
  ok: (text: string) => void;
  error: (errOrText: unknown) => void;
  info: (text: string) => void;
}

const Ctx = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const remove = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (tone: Tone, text: string) => {
      const id = Date.now() + Math.random();
      setItems((l) => [...l.slice(-3), { id, tone, text }]);
      setTimeout(() => remove(id), tone === 'error' ? 7000 : 4000);
    },
    [remove],
  );
  const api = useMemo<ToastApi>(
    () => ({
      ok: (t) => push('ok', t),
      info: (t) => push('info', t),
      error: (e) => push('error', typeof e === 'string' ? e : friendlyError(e)),
    }),
    [push],
  );
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.tone}`} role={t.tone === 'error' ? 'alert' : 'status'}>
            {t.tone === 'error' ? <CircleExclamationPoint size={16} aria-hidden="true" /> : <CircleCheck size={16} aria-hidden="true" />}
            <span>{t.text}</span>
            <button type="button" onClick={() => remove(t.id)} aria-label="Cerrar aviso">
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useToast fuera de ToastProvider');
  return ctx;
}
