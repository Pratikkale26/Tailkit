"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * State mirrored into the URL query string, so every result is a shareable link.
 * Uses history.replaceState, which Next keeps in sync with useSearchParams.
 */
export function useQueryState(key: string, fallback = ""): [string, (v: string) => void] {
  const params = useSearchParams();
  const value = params.get(key) ?? fallback;
  const set = useCallback(
    (v: string) => {
      const next = new URLSearchParams(window.location.search);
      if (v === "" || v === fallback) next.delete(key);
      else next.set(key, v);
      const qs = next.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    },
    [key, fallback],
  );
  return [value, set];
}

type FetchState<T> = { key: string | null; data?: T; error?: string };

/**
 * Runs `fn` whenever `key` changes (null = idle). Stale responses are dropped.
 * `loading` is derived (key not yet resolved) so no state is set synchronously in effects.
 */
export function useFetch<T>(key: string | null, fn: () => Promise<T>) {
  const [state, setState] = useState<FetchState<T>>({ key: null });
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });

  const runKey = key === null ? null : `${key}#${nonce}`;
  useEffect(() => {
    if (runKey === null) return;
    let live = true;
    fnRef
      .current()
      .then((data) => live && setState({ key: runKey, data }))
      .catch((e: unknown) => live && setState({ key: runKey, error: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [runKey]);

  const settled = state.key === runKey;
  return {
    data: settled ? state.data : undefined,
    error: settled ? state.error : undefined,
    loading: runKey !== null && !settled,
    retry: () => setNonce((n) => n + 1),
  };
}

/** Debounced copy of a value. */
export function useDebounced<T>(value: T, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
