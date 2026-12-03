-- =====================================================================
-- اعتماد وترحيل إيراد اليوم
--   pending  (بانتظار الاعتماد): يرسله العامل/المشرف أو يعدّله
--   approved (معتمد)           : اعتمده المالك أو الأدمن — لا يعدّله إلا المالك أو الأدمن
--   rejected (مرفوض)           : رفضه المالك أو الأدمن مع سبب — يعدّله العامل ويعيد إرساله
--   posted   (مُرحَّل)          : رحّله المالك أو الأدمن — لا يعدّله ولا يحذفه إلا الأدمن
-- ما يُدخله المالك أو الأدمن يكون معتمداً مباشرة.
-- =====================================================================

alter table public.revenues add column if not exists status text not null default 'approved';
alter table public.revenues add column if not exists review_note text;
alter table public.revenues add column if not exists reviewed_by uuid;
alter table public.revenues add column if not exists reviewed_at timestamptz;
alter table public.revenues add column if not exists posted_by uuid;
alter table public.revenues add column if not exists posted_at timestamptz;
do $$ begin
  alter table public.revenues add constraint revenues_status_check check (status in ('pending', 'approved', 'rejected', 'posted'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.revenues add constraint revenues_review_note_len check (review_note is null or char_length(review_note) <= 500);
exception when duplicate_object then null; end $$;
create index if not exists revenues_status_idx on public.revenues (status) where status in ('pending', 'rejected', 'approved');

-- هل المستخدم الحالي "مراجع" (أدمن أو مالك)؟
create or replace function public.is_reviewer()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.active and p.role in ('admin', 'owner'));
$$;

-- ---------- Trigger: قواعد التعديل حسب الحالة ----------
create or replace function public.revenue_status_guard()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_review   boolean := coalesce(current_setting('app.revenue_review', true), '') = 'on';
  v_system   boolean := auth.uid() is null;           -- محرر SQL / service role
  v_admin    boolean := public.is_admin();
  v_reviewer boolean := public.is_reviewer();
begin
  if tg_op = 'INSERT' then
    if v_review or v_system then return new; end if;
    new.status := case when v_reviewer then 'approved' else 'pending' end;
    new.reviewed_by := case when v_reviewer then auth.uid() end;
    new.reviewed_at := case when v_reviewer then now() end;
    new.review_note := null;
    new.posted_by := null;
    new.posted_at := null;
    return new;
  end if;

  -- UPDATE: إجراءات الاعتماد/الترحيل تمر من دوالها فقط
  if v_review or v_system then return new; end if;

  if old.status = 'posted' and not v_admin then
    raise exception 'POSTED_LOCKED' using errcode = 'P0001', hint = 'هذا اليوم مُرحَّل؛ التعديل للأدمن فقط';
  end if;
  if old.status = 'approved' and not v_reviewer then
    raise exception 'APPROVED_LOCKED' using errcode = 'P0001', hint = 'هذا اليوم معتمد؛ التعديل للمالك أو الأدمن';
  end if;

  -- لا يغيّر أحد الحالة أو بيانات المراجعة بتعديل مباشر
  new.status := old.status;
  new.review_note := old.review_note;
  new.reviewed_by := old.reviewed_by;
  new.reviewed_at := old.reviewed_at;
  new.posted_by := old.posted_by;
  new.posted_at := old.posted_at;

  -- تعديل من العامل/المشرف يعيده "بانتظار الاعتماد"
  if not v_reviewer and new.deleted_at is null then
    new.status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists revenues_status on public.revenues;
create trigger revenues_status before insert or update on public.revenues
  for each row execute function public.revenue_status_guard();

-- ---------- اعتماد / رفض ----------
create or replace function public.review_revenue(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare v_row public.revenues;
begin
  if not public.is_reviewer() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_row from public.revenues where id = p_id and deleted_at is null for update;
  if not found or not public.can_view_shop(v_row.shop_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_row.status = 'posted' then
    raise exception 'POSTED_LOCKED' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_note, '')) > 500 then
    raise exception 'INVALID_NOTE' using errcode = '22023';
  end if;

  perform set_config('app.revenue_review', 'on', true);
  update public.revenues set
    status = case when p_approve then 'approved' else 'rejected' end,
    review_note = nullif(btrim(coalesce(p_note, '')), ''),
    reviewed_by = auth.uid(),
    reviewed_at = now()
  where id = p_id;
  perform set_config('app.revenue_review', 'off', true);
end;
$$;

-- ---------- ترحيل (يقفل اليوم؛ التعديل بعدها للأدمن فقط) ----------
-- يُرحَّل المعتمد أو المنتظر (الترحيل يتضمن الاعتماد)، ولا يُرحَّل المرفوض
create or replace function public.post_revenues(p_ids uuid[])
returns integer
language plpgsql security definer set search_path = public
as $$
declare v_count integer;
begin
  if not public.is_reviewer() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (select 1 from public.revenues where id = any(p_ids) and deleted_at is null and status = 'rejected') then
    raise exception 'REJECTED_NOT_POSTABLE' using errcode = 'P0001';
  end if;

  perform set_config('app.revenue_review', 'on', true);
  update public.revenues set
    status = 'posted',
    reviewed_by = coalesce(reviewed_by, auth.uid()),
    reviewed_at = coalesce(reviewed_at, now()),
    posted_by = auth.uid(),
    posted_at = now()
  where id = any(p_ids) and deleted_at is null and status in ('pending', 'approved') and public.can_view_shop(shop_id);
  get diagnostics v_count = row_count;
  perform set_config('app.revenue_review', 'off', true);
  return v_count;
end;
$$;

-- إلغاء الترحيل (الأدمن فقط): يرجع معتمداً
create or replace function public.unpost_revenue(p_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.revenue_review', 'on', true);
  update public.revenues set status = 'approved', posted_by = null, posted_at = null
  where id = p_id and deleted_at is null and status = 'posted';
  if not found then
    perform set_config('app.revenue_review', 'off', true);
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  perform set_config('app.revenue_review', 'off', true);
end;
$$;

-- ---------- الصلاحيات ----------
revoke execute on function public.revenue_status_guard() from public, anon, authenticated;
revoke execute on function public.is_reviewer(), public.review_revenue(uuid, boolean, text), public.post_revenues(uuid[]), public.unpost_revenue(uuid) from public, anon;
grant execute on function public.is_reviewer(), public.review_revenue(uuid, boolean, text), public.post_revenues(uuid[]), public.unpost_revenue(uuid) to authenticated;
