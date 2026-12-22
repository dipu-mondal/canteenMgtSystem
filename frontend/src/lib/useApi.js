import { useEffect, useState } from 'react';

import { api } from '../lib/api';

/** Tiny data loader so screens stay declarative. */
export function useApi(path, enabled = true) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(enabled);

  const reload = async () => {
    if (!enabled || !path) return;
    setLoading(true);
    try {
      setData(await api(path));
      setError(null);
    } catch (failure) {
      setError(failure);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, enabled]);

  return { data, error, loading, reload, setData };
}
