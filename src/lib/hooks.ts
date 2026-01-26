import { useState, useEffect, useCallback, useRef } from 'react';

type AsyncState<T> =
  | { status: 'idle'; data: null; error: null }
  | { status: 'loading'; data: null; error: null }
  | { status: 'success'; data: T; error: null }
  | { status: 'error'; data: null; error: Error };

// Simple in-memory cache for stale-while-revalidate pattern
const cache = new Map<string, { data: unknown; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export function useAsync<T>(
  asyncFn: () => Promise<T>,
  deps: React.DependencyList = [],
  cacheKey?: string
) {
  // Check cache for initial state
  const cached = cacheKey ? cache.get(cacheKey) : null;
  const initialState: AsyncState<T> = cached
    ? { status: 'success', data: cached.data as T, error: null }
    : { status: 'idle', data: null, error: null };

  const [state, setState] = useState<AsyncState<T>>(initialState);
  const mountedRef = useRef(true);

  const execute = useCallback(async () => {
    // Only show loading if we don't have cached data
    if (!cache.get(cacheKey ?? '')) {
      setState({ status: 'loading', data: null, error: null });
    }
    try {
      const data = await asyncFn();
      if (mountedRef.current) {
        setState({ status: 'success', data, error: null });
        if (cacheKey) {
          cache.set(cacheKey, { data, timestamp: Date.now() });
        }
      }
    } catch (error) {
      if (mountedRef.current) {
        setState({ status: 'error', data: null, error: error as Error });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    mountedRef.current = true;
    execute();
    return () => {
      mountedRef.current = false;
    };
  }, [execute]);

  return { ...state, refetch: execute };
}

// Clear cache entries (useful after mutations)
export function invalidateCache(keyPrefix?: string) {
  if (keyPrefix) {
    for (const key of cache.keys()) {
      if (key.startsWith(keyPrefix)) {
        cache.delete(key);
      }
    }
  } else {
    cache.clear();
  }
}
