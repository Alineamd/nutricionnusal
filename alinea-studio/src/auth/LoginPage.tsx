import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { KeyRound, Mail } from 'lucide-react';
import { api } from '@/data';
import { DEMO_MODE } from '@/lib/config';
import { friendlyError } from '@/lib/errors';
import { DEMO_PEOPLE } from '@/data/demoSeed';
import { resetDemo } from '@/data/demoApi';
import { Avatar, Logo, Notice } from '@/components/ui';
import { useAuth } from './AuthProvider';

type Mode = 'clave' | 'enlace' | 'recuperar' | 'nueva-clave';

const DEMO_PERSONAS = [
  { id: DEMO_PEOPLE.admin, name: 'Admin ALINEA', role: 'Administración de la agencia · todos los clientes' },
  { id: DEMO_PEOPLE.editora, name: 'Producción ALINEA', role: 'Equipo de producción · NUSAL y Yandai' },
  { id: DEMO_PEOPLE.clienteNusal, name: 'Cliente NUSAL', role: 'Cliente · revisa y aprueba' },
  { id: DEMO_PEOPLE.lectorNusal, name: 'Equipo NUSAL', role: 'Cliente · solo comenta' },
  { id: DEMO_PEOPLE.clienteYandai, name: 'Cliente Yandai', role: 'Cliente · revisa y aprueba' },
];

export function LoginPage() {
  const { userId, recovering, clearRecovering } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const initial: Mode = recovering || params.get('modo') === 'nueva-clave' ? 'nueva-clave' : 'clave';
  const [mode, setMode] = useState<Mode>(initial);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  // Solo rutas internas: evita redirigir a otra web con ?volver=//dominio
  const volver = params.get('volver') ?? '';
  const back = /^\/(?![/\\])/.test(volver) ? volver : '/';
  if (userId && mode !== 'nueva-clave') return <Navigate to={back} replace />;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'clave') void run(() => api.signInWithPassword(email, password));
    if (mode === 'enlace')
      void run(async () => {
        await api.sendMagicLink(email);
        setSent('Te hemos enviado un enlace de acceso. Ábrelo desde este mismo dispositivo.');
      });
    if (mode === 'recuperar')
      void run(async () => {
        await api.sendPasswordReset(email);
        setSent('Si el correo está registrado, recibirás un enlace para crear una contraseña nueva.');
      });
    if (mode === 'nueva-clave')
      void run(async () => {
        if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
        await api.updatePassword(password);
        clearRecovering();
        navigate('/', { replace: true });
      });
  };

  return (
    <div className="auth">
      <section className="auth-brand" aria-label="ALINEA Studio">
        <div className="guides" aria-hidden="true" />
        <div style={{ position: 'relative' }}>
          <Logo />
        </div>
        <p className="auth-claim">
          Cada pieza, <em>en su línea.</em>
        </p>
        <ol className="auth-steps">
          <li>
            <span className="mono">01</span>
            <span>La agencia prepara guion, copy y materiales de cada publicación.</span>
          </li>
          <li>
            <span className="mono">02</span>
            <span>El cliente revisa, comenta y da el visto bueno desde el móvil.</span>
          </li>
          <li>
            <span className="mono">03</span>
            <span>Lo aprobado se exporta para programarlo en Metricool.</span>
          </li>
        </ol>
      </section>

      <main className="auth-panel" id="contenido">
        {DEMO_MODE ? (
          <div className="auth-form stack">
            <h1>Modo demostración</h1>
            <p className="muted">
              Esta copia no está conectada a Supabase. Elige una persona de ejemplo para ver la app desde su punto de vista. Los
              datos son de ejemplo y se guardan solo en este navegador.
            </p>
            <ul className="stack persona-list" aria-label="Personas de ejemplo">
              {DEMO_PERSONAS.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className="persona"
                    disabled={busy}
                    onClick={() => void run(() => api.signInWithPassword(p.id, ''))}
                  >
                    <Avatar profile={{ full_name: p.name, email: '' }} size="lg" />
                    <span>
                      <strong>{p.name}</strong>
                      <span>{p.role}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {error && <Notice tone="danger">{error}</Notice>}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                resetDemo();
                window.location.reload();
              }}
            >
              Restablecer los datos de ejemplo
            </button>
          </div>
        ) : (
          <form className="auth-form stack" onSubmit={submit} noValidate>
            <h1>
              {mode === 'nueva-clave' ? 'Crea tu contraseña' : mode === 'recuperar' ? 'Recuperar contraseña' : 'Entrar'}
            </h1>
            <p className="muted">
              {mode === 'enlace'
                ? 'Te enviamos un enlace al correo y entras sin contraseña.'
                : mode === 'recuperar'
                  ? 'Escribe tu correo y te enviaremos un enlace para crear una contraseña nueva.'
                  : mode === 'nueva-clave'
                    ? 'Mínimo 8 caracteres. La usarás a partir de ahora para entrar.'
                    : 'Accede a tu espacio de contenidos.'}
            </p>

            {mode !== 'nueva-clave' && (
              <div className="field">
                <label htmlFor="email">Correo electrónico</label>
                <input
                  id="email"
                  className="input"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            )}
            {(mode === 'clave' || mode === 'nueva-clave') && (
              <div className="field">
                <label htmlFor="password">{mode === 'nueva-clave' ? 'Contraseña nueva' : 'Contraseña'}</label>
                <input
                  id="password"
                  className="input"
                  type="password"
                  autoComplete={mode === 'nueva-clave' ? 'new-password' : 'current-password'}
                  required
                  minLength={mode === 'nueva-clave' ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            )}

            {error && <Notice tone="danger">{error}</Notice>}
            {sent && <Notice tone="ok">{sent}</Notice>}

            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy}>
              {busy && <span className="spinner" aria-hidden="true" />}
              {mode === 'clave' && 'Entrar'}
              {mode === 'enlace' && 'Enviarme el enlace'}
              {mode === 'recuperar' && 'Enviar enlace'}
              {mode === 'nueva-clave' && 'Guardar contraseña'}
            </button>

            {mode !== 'nueva-clave' && (
              <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
                {mode === 'clave' ? (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('enlace')}>
                    <Mail size={15} aria-hidden="true" /> Entrar con un enlace al correo
                  </button>
                ) : (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('clave')}>
                    <KeyRound size={15} aria-hidden="true" /> Entrar con contraseña
                  </button>
                )}
                {mode !== 'recuperar' && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('recuperar')}>
                    He olvidado mi contraseña
                  </button>
                )}
              </div>
            )}
            <p className="small muted">
              ¿No tienes acceso? Pide a ALINEA que te invite con tu correo: al entrar por primera vez verás tus contenidos.
            </p>
          </form>
        )}
      </main>
    </div>
  );
}
