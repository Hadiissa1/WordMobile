import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/** Ce que l'application garde sur le téléphone : favoris, messages, panier. */
const KEY = 'saved';
let values: Record<string, unknown> = {};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

async function restore() {
  try {
    values = { ...JSON.parse((await AsyncStorage.getItem(KEY)) ?? '{}'), ...values };
  } catch {
    // Rien de lisible : on repart de l'application telle que dessinée.
  }
  listeners.forEach((l) => l());
}

/** Vrai quand ce qui était gardé est relu : l'application peut s'afficher. */
export function useRestored(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void restore().then(() => setReady(true));
  }, []);
  return ready;
}

/** Garde une valeur, et la montre partout où elle est lue. */
export function save(name: string, next: unknown) {
  values = { ...values, [name]: next };
  listeners.forEach((l) => l());
  AsyncStorage.setItem(KEY, JSON.stringify(values)).catch(() => {});
}

/** Comme `useState`, mais la valeur reste après la fermeture de l'application. */
export function useSaved<T>(name: string, first: T): [T, (next: T) => void] {
  const kept = useSyncExternalStore(subscribe, () => values[name], () => values[name]);
  const keep = useCallback((next: T) => save(name, next), [name]);
  return [kept === undefined ? first : (kept as T), keep];
}
