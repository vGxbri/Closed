-- ============================================================
-- Eliminación de cuenta (App Store 5.1.1)
--
-- La Edge Function `delete-account` llama a prepare_account_deletion con la
-- clave de servicio, borra de Storage los archivos que devuelve y después
-- elimina el usuario de auth.users. El borrado en cascada de las claves
-- foráneas se encarga del resto de filas.
-- ============================================================

-- 1. Claves foráneas que impedían borrar el usuario (NO ACTION)

-- Las notas del Bloc se borran con su autor, como el resto de lo que crea
alter table public.notes
  drop constraint notes_created_by_fkey,
  add constraint notes_created_by_fkey
    foreign key (created_by) references auth.users(id) on delete cascade;

-- Quién invitó o enlazó es solo informativo: se deja vacío
alter table public.event_participants
  drop constraint event_participants_invited_by_fkey,
  add constraint event_participants_invited_by_fkey
    foreign key (invited_by) references auth.users(id) on delete set null;

alter table public.event_gallery_links
  drop constraint event_gallery_links_linked_by_fkey,
  add constraint event_gallery_links_linked_by_fkey
    foreign key (linked_by) references auth.users(id) on delete set null;

-- 2. Preparación del borrado
--
-- · Grupos de los que es propietario: pasan al administrador activo más
--   antiguo o, si no hay, al miembro activo más antiguo. Si no queda nadie
--   activo, el grupo se borra entero.
-- · Gastos que registró pero pagó otra persona: pasan a quien pagó, para no
--   descuadrar las cuentas del resto. Los que pagó él se borran en cascada.
-- · Devuelve los archivos de Storage que quedarían huérfanos, para que la
--   Edge Function los borre (SQL no puede borrar de storage.objects).
create or replace function public.prepare_account_deletion(p_user_id uuid)
returns table (bucket_id text, object_name text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_owned record;
  v_successor uuid;
  v_groups_to_delete uuid[] := '{}';
begin
  if p_user_id is null then
    raise exception 'p_user_id es obligatorio';
  end if;

  for v_owned in
    select gm.group_id, g.status
    from public.group_members gm
    join public.groups g on g.id = gm.group_id
    where gm.user_id = p_user_id and gm.role = 'owner'
  loop
    v_successor := null;

    if v_owned.status <> 'deleted' then
      select gm.user_id into v_successor
      from public.group_members gm
      where gm.group_id = v_owned.group_id
        and gm.user_id <> p_user_id
        and gm.is_active
      order by (gm.role = 'admin') desc, gm.joined_at asc
      limit 1;
    end if;

    if v_successor is null then
      v_groups_to_delete := v_groups_to_delete || v_owned.group_id;
    else
      update public.group_members
      set role = 'owner'
      where group_id = v_owned.group_id and user_id = v_successor;
    end if;
  end loop;

  update public.shared_expenses
  set created_by = paid_by
  where created_by = p_user_id and paid_by <> p_user_id;

  -- Archivos que dejan de usarse. RETURN QUERY guarda las filas en el
  -- resultado en este momento, antes de borrar nada.
  return query
  with
    parties as (
      select fp.id
      from public.flashback_parties fp
      where fp.created_by = p_user_id
         or fp.group_id = any (v_groups_to_delete)
    ),
    urls (url, allowed_bucket) as (
      select gm.group_avatar_url, null::text
      from public.group_members gm
      where gm.user_id = p_user_id
      union all
      select gi.media_url, 'gallery'
      from public.gallery_images gi
      where gi.uploaded_by = p_user_id
      union all
      select gi.thumbnail_url, 'gallery'
      from public.gallery_images gi
      where gi.uploaded_by = p_user_id
      union all
      select ph.photo_url, 'gallery'
      from public.flashback_photos ph
      where ph.taken_by = p_user_id
         or ph.party_id in (select id from parties)
      union all
      select bi.image_url, 'bucket-list'
      from public.bucket_list_items bi
      where bi.created_by = p_user_id and bi.gallery_image_id is null
      union all
      select n.content_url, 'awards'
      from public.nominees n
      join public.awards a on a.id = n.award_id
      where n.user_id = p_user_id or a.created_by = p_user_id
    ),
    paths as (
      select
        split_part(p.path, '/', 1) as bucket_id,
        substr(p.path, length(split_part(p.path, '/', 1)) + 2) as object_name,
        p.allowed_bucket
      from (
        select
          split_part(split_part(u.url, '/storage/v1/object/public/', 2), '?', 1) as path,
          u.allowed_bucket
        from urls u
        where u.url like '%/storage/v1/object/public/%'
      ) p
    )
  select distinct o.bucket_id::text, o.name::text
  from storage.objects o
  where
    -- Avatar general del usuario
    (o.bucket_id = 'avatars' and o.name like p_user_id::text || '/%')
    -- Todo lo de los grupos que se borran
    or split_part(o.name, '/', 1) = any (
      select g::text from unnest(v_groups_to_delete) g
    )
    -- Carretes de Flashback que desaparecen
    or (o.bucket_id = 'gallery' and split_part(o.name, '/', 1) = 'flashback'
        and split_part(o.name, '/', 2) in (select id::text from parties))
    -- Archivos sueltos de filas que se borran
    or exists (
      select 1 from paths p
      where p.bucket_id = o.bucket_id
        and p.object_name = o.name
        and (p.allowed_bucket is null or p.allowed_bucket = o.bucket_id)
    );

  delete from public.groups where id = any (v_groups_to_delete);
end;
$$;

-- Solo la Edge Function (clave de servicio) puede llamarla
revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
