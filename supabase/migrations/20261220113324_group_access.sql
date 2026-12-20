-- Acceso a los grupos: hasta ahora cualquier cuenta podía leer todos los grupos y sus códigos,
-- añadirse a cualquiera y cambiarse el rol.

-- Entrar con código --------------------------------------------------------------------------
-- Quien aún no es miembro ya no puede leer el grupo: estas funciones le dan lo justo.

-- Lo que enseña la pantalla de invitación
create function public.get_group_invite(p_code text)
returns table (id uuid, name text, description text, cover_image_url text)
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name, g.description, g.cover_image_url
  from public.groups g
  where g.invite_code = upper(trim(p_code)) and g.status = 'active';
$$;

-- Devuelve el id del grupo. Quien vuelve tras salir o ser expulsado entra como miembro.
create function public.join_group(p_code text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_group uuid;
  v_active boolean;
begin
  if v_user is null then
    raise exception 'Not authenticated';
  end if;

  select g.id into v_group
  from public.groups g
  where g.invite_code = upper(trim(p_code)) and g.status = 'active';

  if v_group is null then
    raise exception 'Invalid invite code';
  end if;

  select gm.is_active into v_active
  from public.group_members gm
  where gm.group_id = v_group and gm.user_id = v_user;

  if v_active then
    raise exception 'You are already a member of this group';
  end if;

  insert into public.group_members (group_id, user_id, role, is_active)
  values (v_group, v_user, 'member', true)
  on conflict (group_id, user_id) do update set role = 'member', is_active = true;

  return v_group;
end;
$$;

revoke all on function public.get_group_invite(text) from public, anon;
revoke all on function public.join_group(text) from public, anon;
grant execute on function public.get_group_invite(text) to authenticated;
grant execute on function public.join_group(text) to authenticated;

-- Miembros -----------------------------------------------------------------------------------
-- Las altas solo llegan por join_group o al crear el grupo
drop policy group_members_insert_policy on public.group_members;

drop policy group_members_select_policy on public.group_members;
create policy "Members can view their groups' members"
on public.group_members for select to authenticated
using (user_id = auth.uid() or group_id in (select public.get_my_group_ids()));

-- Cada uno edita su ficha y los administradores la de los demás, salvo la del propietario.
-- La de administradores se rehace con las mismas reglas: consultaba la tabla desde su propio
-- permiso, y con la lectura ya limitada eso daría un error de recursión.
drop policy group_members_update_policy on public.group_members;
create policy "Members can update their own membership"
on public.group_members for update to authenticated
using (user_id = auth.uid() and is_active)
with check (user_id = auth.uid());

drop policy "Admins can update members" on public.group_members;
create policy "Admins can update members"
on public.group_members for update to authenticated
using (
  public.is_group_admin(group_id)
  and (role <> 'owner' or public.is_group_owner(group_id))
)
with check (
  public.is_group_admin(group_id)
  and (role <> 'owner' or public.is_group_owner(group_id))
);

-- Los permisos deciden qué filas se tocan; esto, qué columnas. Las funciones del servidor
-- (join_group, borrado de cuenta) no pasan por aquí porque no se ejecutan como el usuario.
create function public.guard_group_member_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if (new.id, new.group_id, new.user_id, new.joined_at)
      is distinct from (old.id, old.group_id, old.user_id, old.joined_at)
    or new.invited_by is distinct from old.invited_by then
    raise exception 'Esta parte de la ficha no se puede cambiar' using errcode = '42501';
  end if;

  if new.is_active and not old.is_active then
    raise exception 'Para volver al grupo hace falta el código' using errcode = '42501';
  end if;

  if new.role is distinct from old.role and not (
    public.is_group_owner(old.group_id)
    or (public.is_group_admin(old.group_id) and 'owner' not in (old.role::text, new.role::text))
  ) then
    raise exception 'No tienes permiso para cambiar este rol' using errcode = '42501';
  end if;

  if old.user_id <> auth.uid()
    and (new.group_display_name, new.group_avatar_url, new.group_bio)
      is distinct from (old.group_display_name, old.group_avatar_url, old.group_bio) then
    raise exception 'Cada miembro edita su propio perfil' using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger guard_group_member_update
before update on public.group_members
for each row execute function public.guard_group_member_update();

-- La vista se saltaba los permisos de la tabla, incluso sin haber iniciado sesión
alter view public.group_members_view set (security_invoker = true);

-- Grupos -------------------------------------------------------------------------------------
-- La segunda parte permite leer el grupo en el instante de crearlo, antes de ser miembro
drop policy groups_select_policy on public.groups;
create policy "Members can view their groups"
on public.groups for select to authenticated
using (
  id in (select public.get_my_group_ids())
  or (
    created_by = auth.uid()
    and not exists (
      select 1 from public.group_members gm
      where gm.group_id = groups.id and gm.user_id = auth.uid()
    )
  )
);

-- Igual que antes, pero sin contar a los administradores que ya no están en el grupo
drop policy groups_update_policy on public.groups;
create policy "Admins can update their groups"
on public.groups for update to authenticated
using (public.is_group_admin(id))
with check (public.is_group_admin(id));
