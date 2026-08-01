import { useEffect, useState } from 'react';
import { useQuery, type UseQueryOptions, type QueryKey } from '@tanstack/react-query';

/**
 * useQuery wrapper that polls on an interval while the document is visible,
 * and pauses polling when the tab is hidden to save bandwidth.
 */
export function usePollingQuery<
  TQueryFnData = unknown,
  TError = Error,
  TData = TQueryFnData,
  TQueryKey extends QueryKey = QueryKey,
>(
  options: UseQueryOptions<TQueryFnData, TError, TData, TQueryKey> & {
    pollSeconds?: number;
  },
) {
  const { pollSeconds = 15, ...queryOptions } = options;
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || !document.hidden,
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const query = useQuery({
    ...queryOptions,
    refetchInterval: visible ? pollSeconds * 1000 : false,
  });

  return {
    ...query,
    lastUpdated: query.dataUpdatedAt,
    refresh: query.refetch,
  };
}
