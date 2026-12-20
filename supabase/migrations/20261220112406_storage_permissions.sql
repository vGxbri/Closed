-- Permisos de los archivos: hasta ahora bastaba con tener cuenta para subir, sustituir o borrar
-- archivos de cualquier grupo. Verlos no cambia.

-- Galería y Flashback ------------------------------------------------------------------------
-- Rutas: <grupo>/…  y  flashback/<fiesta>/…
drop policy "Group members can upload gallery images" on storage.objects;
create policy "Group members can upload gallery images"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'gallery'
  and case
    when (storage.foldername(objects.name))[1] = 'flashback' then exists (
      select 1 from public.flashback_parties fp
      where fp.id::text = (storage.foldername(objects.name))[2]
        and public.is_group_member(fp.group_id)
    )
    else public.is_group_member(((storage.foldername(objects.name))[1])::uuid)
  end
);

-- Borra quien subió el archivo, los administradores del grupo o quien creó la fiesta
drop policy "Users can delete own gallery images" on storage.objects;
create policy "Uploaders and admins can delete gallery images"
on storage.objects for delete to authenticated
using (
  bucket_id = 'gallery'
  and (
    owner_id = auth.uid()::text
    or case
      when (storage.foldername(objects.name))[1] = 'flashback' then exists (
        select 1 from public.flashback_parties fp
        where fp.id::text = (storage.foldername(objects.name))[2]
          and (fp.created_by = auth.uid() or public.is_group_admin(fp.group_id))
      )
      else public.is_group_admin(((storage.foldername(objects.name))[1])::uuid)
    end
  )
);

-- Premios ------------------------------------------------------------------------------------
-- Ruta: <premio>/…
drop policy "Authenticated Upload Awards" on storage.objects;
create policy "Group members can upload award media"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'awards'
  and exists (
    select 1 from public.awards a
    where a.id::text = (storage.foldername(objects.name))[1]
      and public.is_group_member(a.group_id)
  )
);

-- Portadas y avatares de grupo ---------------------------------------------------------------
-- Rutas: <grupo>/<archivo> (administradores) y <grupo>/avatars/<usuario>_… (cada uno el suyo)
drop policy "Authenticated Upload Groups" on storage.objects;
create policy "Admins upload covers and members their avatar"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'groups'
  and case
    when (storage.foldername(objects.name))[2] = 'avatars' then
      public.is_group_member(((storage.foldername(objects.name))[1])::uuid)
      and starts_with(storage.filename(objects.name), auth.uid()::text || '_')
    else public.is_group_admin(((storage.foldername(objects.name))[1])::uuid)
  end
);

drop policy "Authenticated Update Groups" on storage.objects;
create policy "Admins replace covers and members their avatar"
on storage.objects for update to authenticated
using (
  bucket_id = 'groups'
  and case
    when (storage.foldername(objects.name))[2] = 'avatars' then
      public.is_group_member(((storage.foldername(objects.name))[1])::uuid)
      and starts_with(storage.filename(objects.name), auth.uid()::text || '_')
    else public.is_group_admin(((storage.foldername(objects.name))[1])::uuid)
  end
);

-- La app nunca borra de aquí; al eliminar una cuenta lo hace la función del servidor
drop policy "Authenticated Delete Groups" on storage.objects;

-- Avatares de perfil -------------------------------------------------------------------------
drop policy "Auth Upload" on storage.objects;
create policy "Users upload their own avatar"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(objects.name))[1] = auth.uid()::text
);

-- Grupos -------------------------------------------------------------------------------------
-- Cualquier cuenta podía borrar cualquier grupo. La app no borra filas: marca el grupo como
-- eliminado, y eso ya lo limitan los permisos de edición.
drop policy groups_delete_policy on public.groups;
