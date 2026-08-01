import { AppDialog } from '@/components/overlays/AppDialog';
import { UnsavedChangesDialog } from '@/components/overlays/UnsavedChangesDialog';
import { Button, type OverlaySize } from '@/components/ui';
import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export function FormDialog({
  open,
  title,
  description,
  children,
  onClose,
  onSubmit,
  submitLabel,
  cancelLabel,
  loading,
  dirty,
  size = 'lg',
  formId = 'overlay-form',
  footerExtra,
}: {
  open: boolean;
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  onSubmit: (e: FormEvent) => void | Promise<void>;
  submitLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  dirty?: boolean;
  size?: OverlaySize;
  formId?: string;
  footerExtra?: ReactNode;
}) {
  const { t } = useTranslation();
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const requestClose = useCallback(() => {
    if (loading) return;
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  }, [dirty, loading, onClose]);

  return (
    <>
      <AppDialog
        open={open}
        title={title}
        description={description}
        onClose={requestClose}
        closeOnBackdrop={!loading}
        size={size}
        footer={
          <>
            {footerExtra}
            <Button
              type="button"
              variant="secondary"
              onClick={requestClose}
              disabled={loading}
            >
              {cancelLabel ?? t('common.cancel')}
            </Button>
            <Button
              type="submit"
              form={formId}
              disabled={loading}
            >
              {loading ? t('common.loading') : (submitLabel ?? t('common.save'))}
            </Button>
          </>
        }
      >
        <form
          id={formId}
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onSubmit(e);
          }}
        >
          {children}
        </form>
      </AppDialog>
      <UnsavedChangesDialog
        open={confirmDiscard}
        onDiscard={() => {
          setConfirmDiscard(false);
          onClose();
        }}
        onKeepEditing={() => setConfirmDiscard(false)}
      />
    </>
  );
}
