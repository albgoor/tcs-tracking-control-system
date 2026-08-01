import type { ReactNode } from 'react';
import { EmptyState } from '@/components/ui';

export function ReportEmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return <EmptyState message={message} action={action} />;
}
