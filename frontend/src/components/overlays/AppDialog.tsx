import { Dialog, type OverlaySize } from '@/components/ui';
import type { ReactNode } from 'react';

export function AppDialog({
  open,
  title,
  description,
  children,
  onClose,
  footer,
  size = 'md',
  closeOnBackdrop = true,
}: {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: OverlaySize;
  closeOnBackdrop?: boolean;
}) {
  return (
    <Dialog
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={footer}
      size={size}
      closeOnBackdrop={closeOnBackdrop}
    >
      {children}
    </Dialog>
  );
}
