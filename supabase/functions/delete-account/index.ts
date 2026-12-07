/**
 * Edge Function delete-account
 * Elimina la cuenta del usuario que la llama (App Store 5.1.1): prepara sus
 * grupos y datos con prepare_account_deletion, borra sus archivos de Storage
 * y elimina el usuario de Auth, que arrastra en cascada el resto de filas.
 *
 * Se despliega con verify_jwt = false: la sesión se comprueba aquí con
 * auth.getUser, que acepta tanto los JWT antiguos como las nuevas claves.
 */

import { createClient } from "npm:@supabase/supabase-js@2";

const STORAGE_BATCH = 100;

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

  // 1. Grupos, gastos y lista de archivos (borra los grupos que se quedan vacíos)
  const { data: files, error: prepareError } = await admin.rpc(
    "prepare_account_deletion",
    { p_user_id: user.id },
  );
  if (prepareError) {
    console.error("prepare_account_deletion", prepareError);
    return json({ error: "No se pudo preparar el borrado" }, 500);
  }

  // 2. Archivos de Storage. Un fallo aquí no detiene el borrado de la cuenta.
  const byBucket = new Map<string, string[]>();
  for (const file of (files ?? []) as {
    bucket_id: string;
    object_name: string;
  }[]) {
    const names = byBucket.get(file.bucket_id) ?? [];
    names.push(file.object_name);
    byBucket.set(file.bucket_id, names);
  }

  for (const [bucket, names] of byBucket) {
    for (let i = 0; i < names.length; i += STORAGE_BATCH) {
      const { error } = await admin.storage
        .from(bucket)
        .remove(names.slice(i, i + STORAGE_BATCH));
      if (error) console.error("storage.remove", bucket, error);
    }
  }

  // 3. Usuario de Auth: el resto de sus datos se borra en cascada
  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteError) {
    console.error("auth.admin.deleteUser", deleteError);
    return json({ error: "No se pudo eliminar la cuenta" }, 500);
  }

  return json({ ok: true });
});
