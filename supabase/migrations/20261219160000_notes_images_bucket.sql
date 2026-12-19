-- Imágenes de las notas del Bloc.
-- Ruta: <grupo>/<nota>/<archivo>. Cualquiera con el enlace directo puede ver una imagen, como en
-- la galería; subirlas, listarlas y borrarlas, solo los miembros del grupo.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notes', 'notes', true, 10485760, array['image/*'])
on conflict (id) do nothing;

create policy "Group members can list note images"
on storage.objects for select to authenticated
using (bucket_id = 'notes' and public.is_group_member(((storage.foldername(name))[1])::uuid));

create policy "Group members can upload note images"
on storage.objects for insert to authenticated
with check (bucket_id = 'notes' and public.is_group_member(((storage.foldername(name))[1])::uuid));

create policy "Group members can delete note images"
on storage.objects for delete to authenticated
using (bucket_id = 'notes' and public.is_group_member(((storage.foldername(name))[1])::uuid));
