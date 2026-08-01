import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Download, Printer, ShieldCheck, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { documentsApi } from '@/services/endpoints';
import { Button, Textarea } from '@/components/ui';
import { ConfirmDialog, FullscreenPreviewDialog } from '@/components/overlays';
import {
  DocumentPreviewContent,
  PRINTABLE_DOCUMENT_STATUSES,
  TERMINAL_DOCUMENT_STATUSES,
  useDocumentPreview,
} from '@/components/documents/DocumentPreviewContent';

export function DocumentPreviewDialog({
  open,
  id,
  onClose,
  canMutate,
}: {
  open: boolean;
  id: string;
  onClose: () => void;
  canMutate: boolean;
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');

  const { detailQuery } = useDocumentPreview(id, open && Boolean(id));
  const doc = detailQuery.data;
  const terminal = doc ? TERMINAL_DOCUMENT_STATUSES.includes(doc.status) : false;
  const canPrint = doc ? PRINTABLE_DOCUMENT_STATUSES.includes(doc.status) : false;

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['document', id] });
    qc.invalidateQueries({ queryKey: ['document-qr', id] });
    qc.invalidateQueries({ queryKey: ['documents'] });
    qc.invalidateQueries({ queryKey: ['documents-stats'] });
  };

  const promoteMutation = useMutation({
    mutationFn: () => documentsApi.promote(id),
    onSuccess: () => {
      toast.success(t('documents.promoteSuccess'));
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const printMutation = useMutation({
    mutationFn: async () => {
      await documentsApi.print(id);
      const html = await documentsApi.printHtml(id);
      const win = window.open('', '_blank');
      if (!win) throw new Error(t('documents.printBlocked'));
      win.document.write(html);
      win.document.close();
    },
    onSuccess: () => {
      toast.success(t('documents.printSuccess'));
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const issueMutation = useMutation({
    mutationFn: () => documentsApi.issue(id),
    onSuccess: () => {
      toast.success(t('documents.issueSuccess'));
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: () => documentsApi.cancel(id, cancelReason.trim()),
    onSuccess: () => {
      toast.success(t('documents.cancelSuccess'));
      setCancelReason('');
      setCancelOpen(false);
      invalidate();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const closeCancel = () => {
    if (cancelMutation.isPending) return;
    setCancelOpen(false);
    setCancelReason('');
  };

  const confirmCancel = () => {
    if (cancelReason.trim().length < 3) {
      toast.error(t('documents.cancelReasonRequired'));
      return;
    }
    cancelMutation.mutate();
  };

  const downloadPdf = async () => {
    try {
      const blob = await documentsApi.pdf(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `transport-document-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.loadError'));
    }
  };

  return (
    <>
      <FullscreenPreviewDialog
        open={open}
        title={doc?.documentNumber ?? t('common.loading')}
        description={
          doc
            ? t('documents.detailDescription', {
                case: doc.transportRequest.caseNumber,
              })
            : undefined
        }
        onClose={onClose}
        footer={
          <>
            {canMutate && doc?.status === 'PREPARED' ? (
              <Button
                onClick={() => promoteMutation.mutate()}
                disabled={promoteMutation.isPending}
              >
                <Sparkles size={16} />
                {t('documents.promote')}
              </Button>
            ) : null}
            {canMutate && canPrint ? (
              <>
                <Button
                  variant="secondary"
                  onClick={() => printMutation.mutate()}
                  disabled={printMutation.isPending}
                >
                  <Printer size={16} />
                  {t('documents.print')}
                </Button>
                <Button variant="secondary" onClick={downloadPdf}>
                  <Download size={16} />
                  {t('documents.pdf')}
                </Button>
              </>
            ) : null}
            {canMutate && doc && ['PRINTED', 'GENERATED', 'ISSUED'].includes(doc.status) ? (
              <Button
                onClick={() => issueMutation.mutate()}
                disabled={issueMutation.isPending}
              >
                <ShieldCheck size={16} />
                {t('documents.issue')}
              </Button>
            ) : null}
            {canMutate && doc && !terminal ? (
              <Button variant="danger" onClick={() => setCancelOpen(true)}>
                {t('documents.cancel')}
              </Button>
            ) : null}
          </>
        }
      >
        {open && id ? (
          <DocumentPreviewContent id={id} canMutate={canMutate} />
        ) : null}
      </FullscreenPreviewDialog>

      <ConfirmDialog
        open={cancelOpen}
        title={t('documents.cancelConfirmTitle')}
        description={t('documents.cancelPlaceholder')}
        confirmLabel={t('documents.confirmCancel')}
        danger
        loading={cancelMutation.isPending}
        onClose={closeCancel}
        onConfirm={confirmCancel}
      >
        <Textarea
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder={t('documents.cancelPlaceholder')}
          rows={3}
        />
      </ConfirmDialog>
    </>
  );
}
