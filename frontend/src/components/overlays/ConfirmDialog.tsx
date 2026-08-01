import { AppDialog } from '@/components/overlays/AppDialog';
import { Button } from '@/components/ui';
import { useTranslation } from 'react-i18next';

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onClose,
  loading,
  danger,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  onClose: () => void;
  loading?: boolean;
  danger?: boolean;
  children?: React.ReactNode;
}) {
  const { t } = useTranslation();

  return (
    <AppDialog
      open={open}
      title={title}
      description={description}
      onClose={loading ? () => undefined : onClose}
      closeOnBackdrop={!loading}
      size="sm"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={loading}
          >
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button
            type="button"
            variant={danger ? 'danger' : 'primary'}
            onClick={() => void onConfirm()}
            disabled={loading}
          >
            {loading ? t('common.loading') : (confirmLabel ?? t('common.confirm'))}
          </Button>
        </>
      }
    >
      {children}
    </AppDialog>
  );
}
