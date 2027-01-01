-- Uploaded TIC report drafts, importer onboarding, and transactional sign-off recording.
-- Every function here runs as the calling user (security invoker) unless stated otherwise,
-- so the row-level security policies from 0001_vault.sql decide what each importer can touch.
-- Records written by record_sign_off and record_export are retained 5 years (16 CFR 1110.17).

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants (id) on delete restrict,
  created_by uuid not null default auth.uid(),
  document_name text not null check (length(btrim(document_name)) between 1 and 255),
  document_sha256 text not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  page_count integer not null check (page_count > 0),
  certificate_type text not null check (certificate_type in ('CPC', 'GCC')),
  review jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, id)
);

alter table public.drafts enable row level security;
revoke all on public.drafts from anon;
revoke all on public.drafts from authenticated;
grant select, insert, update, delete on public.drafts to authenticated;
create policy drafts_read on public.drafts for select to authenticated
  using (cpsc_vault.is_tenant_member(tenant_id));
create policy drafts_insert on public.drafts for insert to authenticated
  with check (cpsc_vault.can_edit_tenant(tenant_id) and created_by = auth.uid());
create policy drafts_update on public.drafts for update to authenticated
  using (cpsc_vault.can_edit_tenant(tenant_id)) with check (cpsc_vault.can_edit_tenant(tenant_id));
create policy drafts_delete on public.drafts for delete to authenticated
  using (cpsc_vault.can_edit_tenant(tenant_id));

alter table public.certificate_versions add column draft_id uuid;
alter table public.certificate_versions
  add constraint certificate_versions_draft_fk
  foreign key (tenant_id, draft_id) references public.drafts (tenant_id, id) on delete restrict;

-- Onboarding: a signed-in user with no workspace creates one and becomes its owner.
-- security definer because a brand-new user is not yet a member and RLS would block the insert;
-- the function only ever acts for auth.uid() and refuses users who already belong to a workspace.
create function public.create_my_tenant(tenant_name text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  me uuid := auth.uid();
  new_id uuid;
begin
  if me is null then
    raise exception 'NOT_AUTHENTICATED: sign in before creating a workspace.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(tenant_name, ''))) = 0 then
    raise exception 'TENANT_NAME_REQUIRED: give the workspace a name.' using errcode = '22023';
  end if;
  if exists (select 1 from public.tenant_members where user_id = me) then
    raise exception 'ALREADY_IN_TENANT: this user already belongs to a workspace.' using errcode = '42501';
  end if;
  insert into public.tenants (name) values (btrim(tenant_name)) returning id into new_id;
  insert into public.tenant_members (tenant_id, user_id, member_role) values (new_id, me, 'owner');
  return new_id;
end;
$$;

revoke all on function public.create_my_tenant(text) from public;
grant execute on function public.create_my_tenant(text) to authenticated;

-- One transaction: product family, SKU, certificate, prepared version, every field approval,
-- and the sign-off. The version is stored as 'Incomplete' with no certified_at: it is prepared
-- data, and only the CPSC Product Registry can make a certificate Complete.
create function public.record_sign_off(
  p_draft_id uuid,
  p_family text,
  p_sku text,
  p_certificate_type text,
  p_version_id text,
  p_certifier_name text,
  p_test_records_poc text,
  p_record jsonb,
  p_approvals jsonb,
  p_record_sha256 text
)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_tenant uuid;
  v_family uuid;
  v_sku uuid;
  v_certificate uuid;
  v_version uuid;
  v_sign_off uuid;
  v_count integer;
begin
  select tenant_id into v_tenant from public.drafts where id = p_draft_id;
  if v_tenant is null then
    raise exception 'DRAFT_NOT_FOUND: no draft % in your workspace.', p_draft_id using errcode = '42501';
  end if;
  if jsonb_typeof(p_approvals) <> 'array' then
    raise exception 'APPROVALS_REQUIRED: approvals must be a JSON array.' using errcode = '22023';
  end if;
  v_count := jsonb_array_length(p_approvals);

  select id into v_family from public.product_families
    where tenant_id = v_tenant and name = p_family order by created_at limit 1;
  if v_family is null then
    insert into public.product_families (tenant_id, name) values (v_tenant, p_family) returning id into v_family;
  end if;

  select id into v_sku from public.skus where tenant_id = v_tenant and sku = p_sku;
  if v_sku is null then
    insert into public.skus (tenant_id, family_id, sku) values (v_tenant, v_family, p_sku) returning id into v_sku;
  end if;

  insert into public.certificates (tenant_id, sku_id, certificate_type)
    values (v_tenant, v_sku, p_certificate_type) returning id into v_certificate;

  insert into public.certificate_versions
    (tenant_id, certificate_id, version_id, registry_status, certified_at, certifier_name,
     certifier_id, test_records_poc, ftz_mode, record, draft_id)
    values (v_tenant, v_certificate, p_version_id, 'Incomplete', null, p_certifier_name,
     auth.uid()::text, p_test_records_poc, 'NONE', p_record, p_draft_id)
    returning id into v_version;

  insert into public.field_approvals (tenant_id, certificate_version_id, field_path, approved_value, provenance)
    select v_tenant, v_version, a ->> 'path', coalesce(a ->> 'value', ''), a -> 'provenance'
    from jsonb_array_elements(p_approvals) as a;

  insert into public.sign_offs (tenant_id, certificate_version_id, approved_field_count, record_sha256)
    values (v_tenant, v_version, v_count, p_record_sha256) returning id into v_sign_off;

  insert into public.audit_log (tenant_id, action, entity, entity_id, detail)
    values (v_tenant, 'SIGN_OFF', 'sign_offs', v_sign_off,
      jsonb_build_object('draft_id', p_draft_id, 'approved_field_count', v_count));

  return v_sign_off;
end;
$$;

create function public.record_export(p_sign_off_id uuid, p_kind text, p_payload_sha256 text)
returns uuid
language plpgsql
security invoker
set search_path = pg_catalog, public
as $$
declare
  v_tenant uuid;
  v_export uuid;
begin
  select tenant_id into v_tenant from public.sign_offs where id = p_sign_off_id;
  if v_tenant is null then
    raise exception 'SIGN_OFF_NOT_FOUND: exports need a sign-off in your workspace.' using errcode = '42501';
  end if;
  insert into public.exports (tenant_id, sign_off_id, export_kind, payload_sha256)
    values (v_tenant, p_sign_off_id, p_kind, p_payload_sha256) returning id into v_export;
  insert into public.audit_log (tenant_id, action, entity, entity_id, detail)
    values (v_tenant, 'EXPORT', 'exports', v_export, jsonb_build_object('kind', p_kind));
  return v_export;
end;
$$;

revoke all on function public.record_sign_off(uuid, text, text, text, text, text, text, jsonb, jsonb, text) from public;
revoke all on function public.record_export(uuid, text, text) from public;
grant execute on function public.record_sign_off(uuid, text, text, text, text, text, text, jsonb, jsonb, text) to authenticated;
grant execute on function public.record_export(uuid, text, text) to authenticated;
