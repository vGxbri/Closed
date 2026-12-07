/**
 * Edge Function notify-report
 * Avisa por correo de un reporte nuevo (App Store 1.2 pide responder en 24 h).
 * La app la llama justo después de crear el reporte, con su id.
 *
 * Solo envía si quien llama es el autor del reporte y si aún no se avisó
 * (notified_at vacío), así que cada reporte manda como mucho un correo.
 *
 * Secretos: RESEND_API_KEY (obligatorio) y REPORTS_EMAIL (opcional).
 * Se despliega con verify_jwt = false: la sesión se comprueba aquí.
 */

import { createClient } from "npm:@supabase/supabase-js@2";

const DEFAULT_TO = "soporte.closed@gmail.com";
const DASHBOARD_URL =
  "https://supabase.com/dashboard/project/jvderjobtwvtzxcdidsa/editor";

const REASONS: Record<string, string> = {
  harassment: "Acoso o insultos",
  sexual: "Contenido sexual",
  violence: "Violencia o amenazas",
  hate: "Odio o discriminación",
  spam: "Spam",
  other: "Otro motivo",
};

const CONTENT_TYPES: Record<string, string> = {
  message: "Mensaje",
  gallery_image: "Foto",
  user: "Usuario",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function getSecretKey(): string {
  const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (secretKeys) {
    try {
      const key = JSON.parse(secretKeys)["default"];
      if (key) return key;
    } catch {
      // Sin claves nuevas: se usa la antigua
    }
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "Método no permitido" }, 405);
  }

  const token = req.headers
    .get("Authorization")
    ?.replace(/^Bearer\s+/i, "")
    .trim();
  if (!token) {
    return json({ error: "Falta la sesión" }, 401);
  }

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, getSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const {
    data: { user },
    error: userError,
  } = await admin.auth.getUser(token);
  if (userError || !user) {
    return json({ error: "Sesión no válida" }, 401);
  }

  let reportId: string | undefined;
  try {
    reportId = (await req.json())?.reportId;
  } catch {
    // Cuerpo vacío o no válido
  }
  if (!reportId || typeof reportId !== "string") {
    return json({ error: "Falta el reporte" }, 400);
  }

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) {
    console.error("notify-report: falta el secreto RESEND_API_KEY");
    return json({ ok: true, sent: false });
  }

  // Se marca como avisado antes de enviar, para que dos llamadas a la vez
  // no manden dos correos. Si el envío falla, se desmarca.
  const { data: report } = await admin
    .from("content_reports")
    .update({ notified_at: new Date().toISOString() })
    .eq("id", reportId)
    .eq("reporter_id", user.id)
    .is("notified_at", null)
    .select("*")
    .maybeSingle();
  if (!report) {
    // No existe, no es suyo o ya se avisó: nada que hacer
    return json({ ok: true, sent: false });
  }

  const ids = [report.reporter_id, report.reported_user_id].filter(Boolean);
  const [{ data: profiles }, { data: group }] = await Promise.all([
    admin.from("profiles").select("id, display_name").in("id", ids),
    report.group_id
      ? admin
          .from("groups")
          .select("name")
          .eq("id", report.group_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  const nameOf = (id: string | null) =>
    profiles?.find((p) => p.id === id)?.display_name ?? "Desconocido";

  const reason = REASONS[report.reason] ?? report.reason;
  const type = CONTENT_TYPES[report.content_type] ?? report.content_type;

  const text = [
    `Nuevo reporte en Closed: ${type.toLowerCase()} por «${reason}».`,
    "",
    `Reportado: ${nameOf(report.reported_user_id)} (${report.reported_user_id})`,
    `Reporta: ${nameOf(report.reporter_id)}`,
    `Grupo: ${group?.name ?? "—"}`,
    `Fecha: ${new Date(report.created_at).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}`,
    "",
    "Contenido:",
    report.content_snapshot ?? "(reporte de usuario, sin contenido)",
    "",
    `Id del reporte: ${report.id}`,
    `Revísalo en la tabla content_reports: ${DASHBOARD_URL}`,
    "Apple pide actuar en menos de 24 horas.",
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: "Closed <onboarding@resend.dev>",
      to: [Deno.env.get("REPORTS_EMAIL") || DEFAULT_TO],
      subject: `Reporte: ${type} · ${reason}`,
      text,
    }),
  });

  if (!res.ok) {
    console.error(
      "notify-report: Resend respondió",
      res.status,
      await res.text(),
    );
    await admin
      .from("content_reports")
      .update({ notified_at: null })
      .eq("id", report.id);
    return json({ ok: true, sent: false });
  }

  return json({ ok: true, sent: true });
});
