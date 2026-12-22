"use client";

import { useEffect, useState } from "react";

export interface Loadable<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

// Load once per change of `key`. Ignores answers that arrive after the key has changed.
export function useApi<T>(load: () => Promise<T>, key: string): Loadable<T> {
  const [state, setState] = useState<Loadable<T>>({ data: null, error: null, loading: true });
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    load()
      .then((data) => {
        if (live) setState({ data, error: null, loading: false });
      })
      .catch((err: unknown) => {
        if (live) setState({ data: null, error: err instanceof Error ? err.message : String(err), loading: false });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state;
}
