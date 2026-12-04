CREATE TABLE public.telemetry_sources (
 machine_id uuid PRIMARY KEY REFERENCES public.machines(id) ON DELETE CASCADE,
 topic text NOT NULL UNIQUE CHECK (length(topic) BETWEEN 1 AND 200),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.telemetry_sources TO authenticated;
GRANT ALL ON public.telemetry_sources TO service_role;
ALTER TABLE public.telemetry_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY telemetry_sources_admin ON public.telemetry_sources FOR ALL TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE TABLE public.telemetry_access (
 user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 machine_id uuid NOT NULL REFERENCES public.telemetry_sources(machine_id) ON DELETE CASCADE,
 PRIMARY KEY(user_id, machine_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.telemetry_access TO authenticated;
GRANT ALL ON public.telemetry_access TO service_role;
ALTER TABLE public.telemetry_access ENABLE ROW LEVEL SECURITY;
CREATE POLICY telemetry_access_read ON public.telemetry_access FOR SELECT TO authenticated USING (user_id = (select auth.uid()) OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY telemetry_access_insert ON public.telemetry_access FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY telemetry_access_delete ON public.telemetry_access FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX telemetry_access_machine_idx ON public.telemetry_access(machine_id);
CREATE TABLE public.telemetry_ingest_keys (
 machine_id uuid PRIMARY KEY REFERENCES public.telemetry_sources(machine_id) ON DELETE CASCADE,
 key_hash text NOT NULL UNIQUE
);
GRANT ALL ON public.telemetry_ingest_keys TO service_role;
ALTER TABLE public.telemetry_ingest_keys ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.telemetry_readings (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 machine_id uuid NOT NULL REFERENCES public.telemetry_sources(machine_id) ON DELETE CASCADE,
 received_at timestamptz NOT NULL DEFAULT now(),
 values jsonb NOT NULL
);
GRANT SELECT ON public.telemetry_readings TO authenticated;
GRANT ALL ON public.telemetry_readings TO service_role;
ALTER TABLE public.telemetry_readings ENABLE ROW LEVEL SECURITY;
CREATE POLICY telemetry_readings_read ON public.telemetry_readings FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) OR machine_id IN (SELECT machine_id FROM public.telemetry_access WHERE user_id = (select auth.uid())));
CREATE INDEX telemetry_readings_machine_time_idx ON public.telemetry_readings(machine_id, received_at DESC);
CREATE FUNCTION public.list_telemetry_machines() RETURNS TABLE(machine_id uuid, name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT s.machine_id, m.name FROM public.telemetry_sources s JOIN public.machines m ON m.id=s.machine_id
 WHERE public.has_role((select auth.uid()), 'admin') OR s.machine_id IN (SELECT a.machine_id FROM public.telemetry_access a WHERE a.user_id=(select auth.uid())) ORDER BY m.name LIMIT 500;
$$;
REVOKE ALL ON FUNCTION public.list_telemetry_machines() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_telemetry_machines() TO authenticated, service_role;