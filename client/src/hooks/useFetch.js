import { useCallback, useEffect, useState } from 'react';

/**
 * Small data-loading hook for GET endpoints.
 * `deps` controls when the request re-runs; `reload()` refreshes on demand.
 */
export function useFetch(fetcher, deps = []) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.resolve()
      .then(() => fetcher())
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.message || 'Unable to load data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((value) => value + 1), []);
  const setDataOptimistic = useCallback((updater) => {
    setData((current) => (typeof updater === 'function' ? updater(current) : updater));
  }, []);

  return { data, loading, error, reload, setData: setDataOptimistic };
}
