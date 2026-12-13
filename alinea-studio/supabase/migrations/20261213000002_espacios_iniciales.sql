-- =====================================================================
-- ALINEA Studio · espacios iniciales
-- Los colores son provisionales (supuesto): cámbialos en Ajustes del espacio
-- cuando tengamos los de cada marca.
-- =====================================================================
insert into public.workspaces (slug, name, sector, color, publishing_days, default_platforms)
values
  ('nusal',  'NUSAL Nutrición & Salud',    'Consulta de dietética y nutrición', '#2F7D5B', '{2,4,6}', '{instagram,facebook}'),
  ('yandai', 'Yandai Clínica de Estética', 'Clínica de estética · Aguadulce',   '#B4547C', '{2,4,6}', '{instagram,facebook}')
on conflict (slug) do nothing;
