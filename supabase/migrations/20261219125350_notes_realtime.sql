-- Bloc: edición a la vez
-- Copia de seguridad de las notas, fecha de edición puesta por el servidor (sirve de versión
-- para no pisar cambios de otra persona) y tiempo real en la tabla de notas.

-- Copia de las notas anteriores al editor nuevo. Sin políticas: la app no puede leerla.
create table public.notes_backup_20261219 as select * from public.notes;
alter table public.notes_backup_20261219 enable row level security;
revoke all on public.notes_backup_20261219 from anon, authenticated;

-- Solo cambia la fecha si cambia el texto (fijar no cuenta) y nunca retrocede ni se repite
create function public.touch_note()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.title is distinct from old.title or new.content is distinct from old.content then
    new.updated_at := greatest(
      date_trunc('milliseconds', clock_timestamp()),
      old.updated_at + interval '1 millisecond'
    );
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

create trigger notes_touch
  before update on public.notes
  for each row execute function public.touch_note();

alter publication supabase_realtime add table public.notes;
