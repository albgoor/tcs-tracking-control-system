import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/ui';
import { DocumentPreviewDialog } from '@/components/documents/DocumentPreviewDialog';
import { useAuth } from '@/contexts/useAuth';

/** Thin host that renders the same fullscreen preview shell used by the documents dashboard. */
export function DocumentDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const canView = hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR');
  const canMutate = hasRole('ADMIN', 'SUPERVISOR', 'LOGISTICS_OPERATOR');

  if (!canView) {
    return <EmptyState message={t('documents.accessDenied')} />;
  }

  return (
    <DocumentPreviewDialog
      open={Boolean(id)}
      id={id}
      onClose={() => navigate('/documents')}
      canMutate={canMutate}
    />
  );
}
