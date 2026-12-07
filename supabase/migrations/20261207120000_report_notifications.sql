-- Aviso por correo de reportes nuevos (Edge Function notify-report).
-- notified_at marca los reportes ya avisados para no mandar dos correos.
alter table public.content_reports add column notified_at timestamptz;
