-- ============================================================
-- Moderación de contenido (App Store 1.2)
--
-- · user_blocks: cada usuario bloquea a quien quiera. La app oculta los
--   mensajes y las fotos de los usuarios bloqueados.
-- · content_reports: reportes de mensajes, fotos y usuarios. Se revisan
--   desde el panel de Supabase.
-- ============================================================

-- 1. Bloqueos

create table public.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint user_blocks_not_self check (blocker_id <> blocked_id)
);

alter table public.user_blocks enable row level security;

create policy "Users can view their blocks"
  on public.user_blocks for select
  to authenticated
  using (blocker_id = (select auth.uid()));

create policy "Users can block others"
  on public.user_blocks for insert
  to authenticated
  with check (blocker_id = (select auth.uid()));

create policy "Users can unblock"
  on public.user_blocks for delete
  to authenticated
  using (blocker_id = (select auth.uid()));

-- 2. Reportes

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users(id) on delete set null,
  group_id uuid references public.groups(id) on delete set null,
  content_type text not null
    check (content_type in ('message', 'gallery_image', 'user')),
  -- Id del mensaje o de la foto; vacío cuando se reporta a un usuario
  content_id uuid,
  reported_user_id uuid references auth.users(id) on delete set null,
  reason text not null
    check (reason in ('spam', 'harassment', 'sexual', 'violence', 'hate', 'other')),
  details text check (char_length(details) <= 1000),
  -- Copia del texto o de la URL de la foto al reportar, por si luego se borra
  content_snapshot text,
  status text not null default 'pending'
    check (status in ('pending', 'reviewed', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index content_reports_status_idx
  on public.content_reports (status, created_at desc);

alter table public.content_reports enable row level security;

create policy "Members can report content of their groups"
  on public.content_reports for insert
  to authenticated
  with check (
    reporter_id = (select auth.uid())
    and status = 'pending'
    and exists (
      select 1 from public.group_members gm
      where gm.group_id = content_reports.group_id
        and gm.user_id = (select auth.uid())
        and gm.is_active
    )
  );

create policy "Users can view their own reports"
  on public.content_reports for select
  to authenticated
  using (reporter_id = (select auth.uid()));

-- El autor, el grupo y la copia del contenido salen de la base de datos,
-- no de lo que mande la app
create or replace function public.fill_content_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.content_type = 'message' then
    select m.sender_id, m.content, m.group_id
      into new.reported_user_id, new.content_snapshot, new.group_id
    from public.messages m
    where m.id = new.content_id;
  elsif new.content_type = 'gallery_image' then
    select gi.uploaded_by, gi.media_url, gi.group_id
      into new.reported_user_id, new.content_snapshot, new.group_id
    from public.gallery_images gi
    where gi.id = new.content_id;
  else
    new.content_id := null;
    new.content_snapshot := null;
  end if;

  if new.reported_user_id is null then
    raise exception 'Contenido reportado no encontrado';
  end if;

  return new;
end;
$$;

create trigger content_reports_fill
  before insert on public.content_reports
  for each row execute function public.fill_content_report();

-- Solo la usa el trigger: nadie debe poder llamarla por la API
revoke execute on function public.fill_content_report() from public, anon, authenticated;
