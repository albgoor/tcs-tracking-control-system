import { Drawer } from '@/components/ui';
import type { ReactNode } from 'react';

export function AppDrawer({
  open,
  title,
  description,
  children,
  onClose,
  footer,
  size = 'lg',
}: {
  open: boolean;
  title: string;
  description?: string;
  children?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  size?: 'md' | 'lg' | 'xl' | 'full';
}) {
  return (
    <Drawer
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={footer}
      size={size}
    >
      {children}
    </Drawer>
  );
}
