CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS work_reports_created_at_idx
  ON public.work_reports (created_at DESC);

CREATE INDEX IF NOT EXISTS work_reports_user_id_created_at_idx
  ON public.work_reports (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS materials_codigo_trgm_idx
  ON public.materials USING gin (codigo gin_trgm_ops);

CREATE INDEX IF NOT EXISTS materials_descripcion_trgm_idx
  ON public.materials USING gin (descripcion gin_trgm_ops);