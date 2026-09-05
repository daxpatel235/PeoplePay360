"use client";

import { useCallback, useRef, useSyncExternalStore } from "react";

/**
 * localStorage-backed state.
 *
 * Uses useSyncExternalStore so the server render and the client's first
 * (hydration) render both see `initialValue`; the stored value is applied
 * immediately afterwards. Reading localStorage directly during the first
 * render instead would desync SSR HTML from client HTML and break hydration.
 */

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  // Keep tabs in sync when storage changes elsewhere.
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useLocalStorage<T>(key: string, initialValue: T) {
  // Cache the parsed value so getSnapshot returns a stable reference for
  // unchanged JSON — returning a fresh object each call would loop forever.
  const cache = useRef<{ raw: string | null; parsed: T } | null>(null);

  const getSnapshot = useCallback((): T => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return initialValue;
    }

    if (raw === null) return initialValue;
    if (cache.current && cache.current.raw === raw) return cache.current.parsed;

    try {
      const parsed = JSON.parse(raw) as T;
      cache.current = { raw, parsed };
      return parsed;
    } catch {
      return initialValue;
    }
  }, [key, initialValue]);

  // Server and first client render agree on this.
  const getServerSnapshot = useCallback(() => initialValue, [initialValue]);

  const value = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = next instanceof Function ? next(getSnapshot()) : next;
      try {
        window.localStorage.setItem(key, JSON.stringify(resolved));
      } catch {
        // ignore write failures (private mode, quota, etc.)
      }
      emit();
    },
    [key, getSnapshot]
  );

  const remove = useCallback(() => {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // ignore
    }
    cache.current = null;
    emit();
  }, [key]);

  /**
   * False until hydration completes. Guard any render branch that depends on
   * the stored value with this, or the branch will flip after hydration.
   */
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );

  return { value, setValue, remove, hydrated };
}
