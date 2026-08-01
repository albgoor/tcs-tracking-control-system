import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/ui';
import { PermitPreviewDialog } from '@/components/permits/PermitPreviewDialog';
import { useAuth } from '@/contexts/useAuth';

/** Thin host that renders the same fullscreen preview shell used by the permits dashboard. */
export function PermitDetailPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const canView = hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR');

  if (!canView) {
    return <EmptyState message={t('permits.accessDenied')} />;
  }

  return (
    <PermitPreviewDialog
      open={Boolean(id)}
      id={id}
      onClose={() => navigate('/permits')}
    />
  );
}
