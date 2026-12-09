/**
 * Refresco al volver a la pantalla
 * Repite la carga cada vez que la pantalla recupera el foco, salvo la primera
 * vez, que ya cubre la carga inicial.
 */

import { useCallback, useLayoutEffect, useRef } from "react";
import { useFocusEffect } from "expo-router";

export function useRefreshOnFocus(refresh: () => unknown) {
  const refreshRef = useRef(refresh);
  const isFirstFocusRef = useRef(true);

  useLayoutEffect(() => {
    refreshRef.current = refresh;
  });

  useFocusEffect(
    useCallback(() => {
      if (isFirstFocusRef.current) {
        isFirstFocusRef.current = false;
        return;
      }
      refreshRef.current();
    }, []),
  );
}
