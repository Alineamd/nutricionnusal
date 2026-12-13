/** Traduce errores de Supabase/Postgres a mensajes comprensibles */
export function friendlyError(err: unknown): string {
  if (!err) return 'Algo ha fallado. Inténtalo de nuevo.';
  const e = err as { message?: string; code?: string; status?: number; statusCode?: string | number };
  const msg = e.message ?? String(err);
  const code = e.code ?? '';

  if (/Failed to fetch|NetworkError|fetch failed/i.test(msg)) return 'No hay conexión con el servidor. Revisa tu conexión a internet.';
  if (/Invalid login credentials/i.test(msg)) return 'El correo o la contraseña no son correctos.';
  if (/Email not confirmed/i.test(msg)) return 'Confirma tu correo desde el enlace que te hemos enviado.';
  if (/rate limit|too many/i.test(msg)) return 'Demasiados intentos seguidos. Espera unos minutos.';
  if (/JWT expired|session/i.test(msg) && /expired|missing/i.test(msg)) return 'Tu sesión ha caducado. Vuelve a entrar.';
  if (/Password should be at least/i.test(msg)) return 'La contraseña debe tener al menos 8 caracteres.';
  if (/row-level security|permission denied|not allowed/i.test(msg)) return 'No tienes permiso para hacer esto.';
  if (/mime type|invalid_mime_type/i.test(msg)) return 'Ese tipo de archivo no está permitido (imágenes, vídeos, audio o PDF).';
  if (/exceeded the maximum allowed size|Payload too large|413/i.test(msg)) return 'El archivo es demasiado grande para tu plan de Supabase.';
  if (code === '23505' || /duplicate key/i.test(msg)) {
    if (/slug/.test(msg)) return 'Ya existe un espacio con esa dirección. Elige otra.';
    if (/invitations/.test(msg)) return 'Esa persona ya estaba invitada a este espacio.';
    return 'Ya existe un registro igual.';
  }
  if (code === '23514' || /violates check constraint/i.test(msg)) return 'Algún dato no tiene el formato correcto.';
  // Mensajes propios de la base de datos (ya en español)
  if (code === '42501' || code === '22023' || code === '55000' || code === 'P0002') return msg;
  return msg.length < 200 ? msg : 'Algo ha fallado. Inténtalo de nuevo.';
}
