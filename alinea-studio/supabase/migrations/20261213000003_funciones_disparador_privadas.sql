-- =====================================================================
-- ALINEA Studio · las funciones de los disparadores no se llaman por la API
-- Supabase concede EXECUTE a "authenticated" en cada función nueva del
-- esquema public. Las de los disparadores no deben poder llamarse por
-- /rest/v1/rpc (los disparadores se ejecutan igual: PostgreSQL no comprueba
-- este permiso al dispararlos).
-- =====================================================================
revoke execute on function
  public.handle_new_user(), public.invitation_before_insert(), public.content_before_write(),
  public.content_log(), public.asset_before_insert(), public.asset_log(),
  public.comment_before_insert(), public.comment_log()
from authenticated;
