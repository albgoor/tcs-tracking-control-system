import { AppDrawer } from '@/components/overlays/AppDrawer';
import { cn } from '@/utils/cn';
import type { ReactNode } from 'react';

export type EntityDrawerTab = {
  id: string;
  label: string;
  content: ReactNode;
};

export function EntityDetailsDrawer({
  open,
  title,
  description,
  tabs,
  activeTab,
  onTabChange,
  onClose,
  footer,
  size = 'xl',
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  tabs?: EntityDrawerTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
  onClose: () => void;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'xl' | 'full';
  /** Content when not using tabs */
  children?: ReactNode;
}) {
  const current = activeTab ?? tabs?.[0]?.id;
  const panel = tabs?.find((t) => t.id === current)?.content ?? children;

  return (
    <AppDrawer
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={footer}
      size={size}
    >
      {tabs && tabs.length > 0 ? (
        <div className="space-y-4">
          <div
            role="tablist"
            className="flex flex-wrap gap-1 border-b border-(--border-soft) pb-2"
          >
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={tab.id === current}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                  tab.id === current
                    ? 'bg-(--surface-muted) text-(--text)'
                    : 'text-(--text-muted) hover:bg-(--surface-muted)/60 hover:text-(--text)',
                )}
                onClick={() => onTabChange?.(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <div role="tabpanel">{panel}</div>
        </div>
      ) : (
        panel
      )}
    </AppDrawer>
  );
}
