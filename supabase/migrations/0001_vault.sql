-- Importer workspace and 5-year certificate vault (16 CFR 1110.17).
-- Requires the Supabase-provided auth schema (auth.uid()) and the anon/authenticated roles.

-- Schema is cpsc_vault, not vault: Supabase reserves vault for its supabase_vault extension (owned by supabase_admin).
create schema if not exists cpsc_vault;

create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.tenant_members (
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  user_id uuid not null,
  member_role text not null check (member_role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create function cpsc_vault.is_tenant_member(target_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = target_tenant and m.user_id = auth.uid()
  );
$$;

create function cpsc_vault.can_edit_tenant(target_tenant uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1 from public.tenant_members m
    where m.tenant_id = target_tenant
      and m.user_id = auth.uid()
      and m.member_role in ('owner', 'editor')
  );
$$;

create table public.product_families (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  name text not null check (length(btrim(name)) > 0),
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

create table public.skus (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  family_id uuid not null,
  sku text not null check (length(btrim(sku)) > 0),
  color text,
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  unique (tenant_id, sku),
  foreign key (tenant_id, family_id) references public.product_families (tenant_id, id) on delete restrict
);

create table public.certificates (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sku_id uuid not null,
  certificate_type text not null check (certificate_type in ('CPC', 'GCC')),
  created_at timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, sku_id) references public.skus (tenant_id, id) on delete restrict
);

create function cpsc_vault.stamp_retention()
returns trigger
language plpgsql
as $$
begin
  new.created_at := now();
  new.retention_until := now() + interval '5 years';
  return new;
end;
$$;

create function cpsc_vault.forbid_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    raise exception 'IMMUTABLE_RECORD: % rows are append-only; record a new version instead (16 CFR 1110.17).', tg_table_name
      using errcode = '42501';
  end if;
  if tg_op = 'TRUNCATE' then
    raise exception 'IMMUTABLE_RECORD: % cannot be truncated (16 CFR 1110.17).', tg_table_name
      using errcode = '42501';
  end if;
  if old.retention_until > now() then
    raise exception 'RETENTION_HOLD: % row is retained until % (16 CFR 1110.17).', tg_table_name, old.retention_until
      using errcode = '42501';
  end if;
  return old;
end;
$$;

create table public.certificate_versions (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  certificate_id uuid not null,
  version_id text not null check (length(btrim(version_id)) > 0),
  registry_status text not null check (registry_status in ('Complete', 'Incomplete', 'Awaiting Certification')),
  certified_at timestamptz,
  certifier_name text not null,
  certifier_id text not null,
  test_records_poc text not null,
  ftz_mode text not null check (ftz_mode in ('NONE', 'ADMISSION', 'WITHDRAWAL')),
  ftz_admitted_on date,
  ftz_planned_withdrawal_on date,
  supersedes_version_id uuid references public.certificate_versions (id) on delete restrict,
  record jsonb not null,
  created_at timestamptz not null default now(),
  retention_until timestamptz not null default now(),
  unique (tenant_id, id),
  unique (certificate_id, version_id),
  foreign key (tenant_id, certificate_id) references public.certificates (tenant_id, id) on delete restrict,
  check (
    (ftz_mode = 'NONE' and ftz_admitted_on is null and ftz_planned_withdrawal_on is null)
    or (ftz_mode = 'ADMISSION' and ftz_admitted_on is not null and ftz_planned_withdrawal_on is null)
    or (ftz_mode = 'WITHDRAWAL' and ftz_admitted_on is not null and ftz_planned_withdrawal_on is not null)
  )
);

create table public.field_approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  certificate_version_id uuid not null,
  field_path text not null,
  approved_value text not null,
  provenance jsonb not null,
  approved_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  retention_until timestamptz not null default now(),
  unique (certificate_version_id, field_path),
  foreign key (tenant_id, certificate_version_id) references public.certificate_versions (tenant_id, id) on delete restrict
);

create table public.sign_offs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  certificate_version_id uuid not null,
  signed_by uuid not null default auth.uid(),
  approved_field_count integer not null check (approved_field_count > 0),
  record_sha256 text not null check (record_sha256 ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  retention_until timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, certificate_version_id) references public.certificate_versions (tenant_id, id) on delete restrict
);

create table public.exports (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sign_off_id uuid not null,
  export_kind text not null check (export_kind in ('CSV_V3', 'API_V4_IMPORT', 'BROKER_HANDOFF')),
  payload_sha256 text not null check (payload_sha256 ~ '^[0-9a-f]{64}$'),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  retention_until timestamptz not null default now(),
  foreign key (tenant_id, sign_off_id) references public.sign_offs (tenant_id, id) on delete restrict
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  actor uuid not null default auth.uid(),
  action text not null,
  entity text not null,
  entity_id uuid,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  retention_until timestamptz not null default now()
);

do $$
declare
  t text;
begin
  foreach t in array array['certificate_versions', 'field_approvals', 'sign_offs', 'exports', 'audit_log'] loop
    execute format('create trigger stamp_retention before insert on public.%I for each row execute function cpsc_vault.stamp_retention()', t);
    execute format('create trigger forbid_mutation before update or delete on public.%I for each row execute function cpsc_vault.forbid_mutation()', t);
    execute format('create trigger forbid_truncate before truncate on public.%I for each statement execute function cpsc_vault.forbid_mutation()', t);
  end loop;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'tenants', 'tenant_members', 'product_families', 'skus', 'certificates',
    'certificate_versions', 'field_approvals', 'sign_offs', 'exports', 'audit_log'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke all on public.%I from authenticated', t);
  end loop;
end;
$$;

grant usage on schema cpsc_vault to authenticated;
grant execute on function cpsc_vault.is_tenant_member(uuid) to authenticated;
grant execute on function cpsc_vault.can_edit_tenant(uuid) to authenticated;

grant select on public.tenants, public.tenant_members to authenticated;
create policy tenants_member_read on public.tenants for select to authenticated
  using (cpsc_vault.is_tenant_member(id));
create policy tenant_members_member_read on public.tenant_members for select to authenticated
  using (cpsc_vault.is_tenant_member(tenant_id));

do $$
declare
  t text;
begin
  foreach t in array array['product_families', 'skus', 'certificates'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (cpsc_vault.is_tenant_member(tenant_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (cpsc_vault.can_edit_tenant(tenant_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (cpsc_vault.can_edit_tenant(tenant_id)) with check (cpsc_vault.can_edit_tenant(tenant_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (cpsc_vault.can_edit_tenant(tenant_id))', t || '_delete', t);
  end loop;
  foreach t in array array['certificate_versions', 'field_approvals', 'sign_offs', 'exports', 'audit_log'] loop
    execute format('grant select, insert on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using (cpsc_vault.is_tenant_member(tenant_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (cpsc_vault.can_edit_tenant(tenant_id))', t || '_insert', t);
  end loop;
end;
$$;

grant usage on sequence public.audit_log_id_seq to authenticated;
