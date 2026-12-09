/**
 * Id del grupo en sus pestañas
 * Inicio, chat y perfil del grupo leen el id de los parámetros globales.
 */

import { useGlobalSearchParams, useIsFocused } from "expo-router";
import { useState } from "react";

// Los parámetros globales son los de la pantalla enfocada: al abrir un premio
// encima, `id` pasa a ser el del premio y las pestañas recargaban el grupo con
// ese id, vaciaban el chat y al volver lo cargaban todo de nuevo. El id solo se
// acepta mientras la pestaña está enfocada.
export function useGroupRouteId() {
  const { id: globalId } = useGlobalSearchParams<{ id: string }>();
  const isFocused = useIsFocused();
  const [id, setId] = useState(globalId);

  if (isFocused && globalId && globalId !== id) {
    setId(globalId);
  }

  return id;
}
