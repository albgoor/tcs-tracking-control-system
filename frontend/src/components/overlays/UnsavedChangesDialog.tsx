import { ConfirmDialog } from '@/components/overlays/ConfirmDialog';
import { useTranslation } from 'react-i18next';

export function UnsavedChangesDialog({
  open,
  onDiscard,
  onKeepEditing,
}: {
  open: boolean;
  onDiscard: () => void;
  onKeepEditing: () => void;
}) {
  const { t } = useTranslation();

  return (
    <ConfirmDialog
      open={open}
      title={t('overlay.unsavedTitle')}
      description={t('overlay.unsavedBody')}
      confirmLabel={t('overlay.discard')}
      cancelLabel={t('overlay.keepEditing')}
      onConfirm={onDiscard}
      onClose={onKeepEditing}
      danger
    />
  );
}
