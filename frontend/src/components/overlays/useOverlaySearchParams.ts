import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

export type OverlayMode = 'create' | 'edit' | 'view' | 'preview' | null;

/**
 * Sync overlay open state with URL search params.
 * Browser Back clears the overlay param before leaving the page when used with replace=false opens.
 */
export function useOverlaySearchParams() {
  const [params, setParams] = useSearchParams();

  const mode: OverlayMode = useMemo(() => {
    if (params.get('create') === 'true') return 'create';
    if (params.get('edit')) return 'edit';
    if (params.get('preview')) return 'preview';
    if (params.get('view')) return 'view';
    return null;
  }, [params]);

  const id =
    params.get('edit') ||
    params.get('preview') ||
    params.get('view') ||
    null;

  const tab = params.get('tab') || undefined;

  const openCreate = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete('edit');
    next.delete('view');
    next.delete('preview');
    next.set('create', 'true');
    setParams(next, { replace: false });
  }, [params, setParams]);

  const openEdit = useCallback(
    (entityId: string) => {
      const next = new URLSearchParams(params);
      next.delete('create');
      next.delete('view');
      next.delete('preview');
      next.set('edit', entityId);
      setParams(next, { replace: false });
    },
    [params, setParams],
  );

  const openView = useCallback(
    (entityId: string, nextTab?: string) => {
      const next = new URLSearchParams(params);
      next.delete('create');
      next.delete('edit');
      next.delete('preview');
      next.set('view', entityId);
      if (nextTab) next.set('tab', nextTab);
      else next.delete('tab');
      setParams(next, { replace: false });
    },
    [params, setParams],
  );

  const openPreview = useCallback(
    (entityId: string) => {
      const next = new URLSearchParams(params);
      next.delete('create');
      next.delete('edit');
      next.delete('view');
      next.set('preview', entityId);
      setParams(next, { replace: false });
    },
    [params, setParams],
  );

  const setTab = useCallback(
    (nextTab: string) => {
      const next = new URLSearchParams(params);
      next.set('tab', nextTab);
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  const close = useCallback(() => {
    const next = new URLSearchParams(params);
    next.delete('create');
    next.delete('edit');
    next.delete('view');
    next.delete('preview');
    next.delete('tab');
    setParams(next, { replace: true });
  }, [params, setParams]);

  return {
    mode,
    id,
    tab,
    openCreate,
    openEdit,
    openView,
    openPreview,
    setTab,
    close,
    isOpen: mode !== null,
  };
}
