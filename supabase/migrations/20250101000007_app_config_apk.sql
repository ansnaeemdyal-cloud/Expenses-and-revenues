-- =====================================================================
-- إعدادات تحديث تطبيق Android + تخزين ملفات الـ APK في Supabase Storage
-- =====================================================================

-- صف واحد فقط (id = 1)
create table if not exists public.app_config (
  id                  smallint primary key default 1 check (id = 1),
  latest_version_code integer not null default 0 check (latest_version_code >= 0),
  latest_version_name text check (latest_version_name is null or char_length(latest_version_name) <= 30),
  -- أي APK رقمه (versionCode) أقل من هذا يُمنع من الاستخدام حتى يُحدَّث
  min_version_code    integer not null default 0 check (min_version_code >= 0),
  apk_url             text check (apk_url is null or apk_url ~ '^https://'),
  apk_path            text check (apk_path is null or char_length(apk_path) <= 255),
  release_notes       text check (release_notes is null or char_length(release_notes) <= 2000),
  updated_at          timestamptz not null default now(),
  updated_by          uuid,
  constraint app_config_min_le_latest check (min_version_code <= latest_version_code)
);

insert into public.app_config (id) values (1) on conflict (id) do nothing;

create or replace function public.app_config_touch()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.id := 1;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists app_config_touch on public.app_config;
create trigger app_config_touch before update on public.app_config
  for each row execute function public.app_config_touch();

drop trigger if exists app_config_audit on public.app_config;
create trigger app_config_audit after update on public.app_config
  for each row execute function public.audit_trigger();

alter table public.app_config enable row level security;

-- القراءة لأي مستخدم مسجّل وفعّال، والتعديل للمالك فقط
drop policy if exists app_config_select on public.app_config;
create policy app_config_select on public.app_config for select to authenticated
  using (public.current_app_role() is not null);
drop policy if exists app_config_update on public.app_config;
create policy app_config_update on public.app_config for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

revoke all on public.app_config from anon;
grant select, update on public.app_config to authenticated;
revoke insert, delete, truncate on public.app_config from authenticated;
revoke execute on function public.app_config_touch() from public, anon, authenticated;

-- ---------- Storage: bucket عام للقراءة لملفات الـ APK ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('apk', 'apk', true, 104857600, array['application/vnd.android.package-archive', 'application/octet-stream'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- التنزيل عام عبر الرابط العام للـ bucket. الرفع والتعديل والحذف للمالك فقط.
drop policy if exists apk_owner_select on storage.objects;
create policy apk_owner_select on storage.objects for select to authenticated
  using (bucket_id = 'apk' and public.is_owner());
drop policy if exists apk_owner_insert on storage.objects;
create policy apk_owner_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'apk' and public.is_owner());
drop policy if exists apk_owner_update on storage.objects;
create policy apk_owner_update on storage.objects for update to authenticated
  using (bucket_id = 'apk' and public.is_owner()) with check (bucket_id = 'apk' and public.is_owner());
drop policy if exists apk_owner_delete on storage.objects;
create policy apk_owner_delete on storage.objects for delete to authenticated
  using (bucket_id = 'apk' and public.is_owner());
