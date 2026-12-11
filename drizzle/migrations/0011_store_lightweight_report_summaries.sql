ALTER TABLE public.work_reports
  ADD COLUMN IF NOT EXISTS summary_tipo text GENERATED ALWAYS AS (data->>'tipo') STORED,
  ADD COLUMN IF NOT EXISTS summary_cliente text GENERATED ALWAYS AS (data->>'cliente') STORED,
  ADD COLUMN IF NOT EXISTS summary_tecnico text GENERATED ALWAYS AS (data->>'tecnico') STORED;