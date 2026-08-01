import { AppDialog } from '@/components/overlays/AppDialog';
import type { ReactNode } from 'react';

export function FullscreenPreviewDialog({
  open,
  title,
  description,
  children,
  onClose,
  footer,
}: {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
}) {
  return (
    <AppDialog
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={footer}
      size="full"
    >
      {children}
    </AppDialog>
  );
}
