-- Thittam PM — Supabase PostgreSQL Migration & RLS Tenant Isolation Pack
-- Run in Supabase SQL Editor or via `supabase db push`.
-- Warning: Free Supabase cloud projects pause after 7 days of inactivity.

CREATE TABLE IF NOT EXISTS public.thittam_records (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('project', 'task')),
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'TODO',
  version INT NOT NULL DEFAULT 1,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_thittam_records_tenant_id ON public.thittam_records (tenant_id, kind, id);

ALTER TABLE public.thittam_records ENABLE ROW LEVEL SECURITY;

-- Strict tenant isolation using JWT app_metadata.tenant_id claim
CREATE POLICY thittam_tenant_select ON public.thittam_records
  FOR SELECT USING (
    tenant_id = COALESCE(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')
  );

CREATE POLICY thittam_tenant_insert ON public.thittam_records
  FOR INSERT WITH CHECK (
    tenant_id = COALESCE(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', 'VIEWER') <> 'VIEWER'
  );

CREATE POLICY thittam_tenant_update ON public.thittam_records
  FOR UPDATE USING (
    tenant_id = COALESCE(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', 'VIEWER') <> 'VIEWER'
  ) WITH CHECK (
    tenant_id = COALESCE(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')
  );

CREATE POLICY thittam_tenant_delete ON public.thittam_records
  FOR DELETE USING (
    tenant_id = COALESCE(auth.jwt() -> 'app_metadata' ->> 'tenant_id', '')
    AND COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', 'VIEWER') IN ('ADMIN', 'HOD', 'TEAM_LEAD')
  );
