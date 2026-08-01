import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Printer, ShieldAlert, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { permitsApi } from '@/services/endpoints';
import { Button, Textarea } from '@/components/ui';
import { ConfirmDialog, FullscreenPreviewDialog } from '@/components/overlays';
import { useAuth } from '@/contexts/useAuth';
import {
  PermitPreviewContent,
  TERMINAL_PERMIT_STATUSES,
  usePermitPreview,
} from '@/components/permits/PermitPreviewContent';

export function PermitPreviewDialog({
  open,
  id,
  onClose,
}: {
  open: boolean;
  id: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const canRevoke = hasRole('ADMIN', 'SUPERVISOR');
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState('');

  const { detailQuery } = usePermitPreview(id, open && Boolean(id));
  const permit = detailQuery.data;
  const terminal = permit
    ? TERMINAL_PERMIT_STATUSES.includes(permit.status)
    : false;

  const evaluateMutation = useMutation({
    mutationFn: () => permitsApi.evaluate(id),
    onSuccess: (result) => {
      const advanced = Boolean((result as { advanced?: boolean })?.advanced);
      toast.success(
        advanced ? t('permits.evaluateSuccess') : t('permits.evaluateNoChange'),
      );
      qc.invalidateQueries({ queryKey: ['permit', id] });
      qc.invalidateQueries({ queryKey: ['permit-qr', id] });
      qc.invalidateQueries({ queryKey: ['permits'] });
      qc.invalidateQueries({ queryKey: ['permits-stats'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revokeMutation = useMutation({
    mutationFn: () => permitsApi.revoke(id, revokeReason.trim()),
    onSuccess: () => {
      toast.success(t('permits.revokeSuccess'));
      setRevokeReason('');
      setRevokeOpen(false);
      qc.invalidateQueries({ queryKey: ['permit', id] });
      qc.invalidateQueries({ queryKey: ['permits'] });
      qc.invalidateQueries({ queryKey: ['permits-stats'] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const closeRevoke = () => {
    if (revokeMutation.isPending) return;
    setRevokeOpen(false);
    setRevokeReason('');
  };

  const confirmRevoke = () => {
    if (revokeReason.trim().length < 3) {
      toast.error(t('permits.revokeReasonRequired'));
      return;
    }
    revokeMutation.mutate();
  };

  const print = async () => {
    try {
      const html = await permitsApi.printHtml(id);
      const win = window.open('', '_blank');
      if (!win) {
        toast.error(t('permits.printBlocked'));
        return;
      }
      win.document.write(html);
      win.document.close();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('common.loadError'));
    }
  };

  return (
    <>
      <FullscreenPreviewDialog
        open={open}
        title={permit?.permitNumber ?? t('common.loading')}
        description={
          permit
            ? t('permits.detailDescription', {
                case: permit.transportRequest.caseNumber,
              })
            : undefined
        }
        onClose={onClose}
        footer={
          <>
            <Button variant="secondary" onClick={print} disabled={!permit}>
              <Printer size={16} />
              {t('permits.print')}
            </Button>
            {permit && !terminal ? (
              <Button
                onClick={() => evaluateMutation.mutate()}
                disabled={evaluateMutation.isPending}
              >
                <Sparkles size={16} />
                {t('permits.evaluate')}
              </Button>
            ) : null}
            {canRevoke && permit && !terminal ? (
              <Button variant="danger" onClick={() => setRevokeOpen(true)}>
                <ShieldAlert size={16} />
                {t('permits.revoke')}
              </Button>
            ) : null}
          </>
        }
      >
        {open && id ? <PermitPreviewContent id={id} /> : null}
      </FullscreenPreviewDialog>

      <ConfirmDialog
        open={revokeOpen}
        title={t('permits.revokeConfirmTitle')}
        description={t('permits.revokePlaceholder')}
        confirmLabel={t('permits.confirmRevoke')}
        danger
        loading={revokeMutation.isPending}
        onClose={closeRevoke}
        onConfirm={confirmRevoke}
      >
        <Textarea
          value={revokeReason}
          onChange={(e) => setRevokeReason(e.target.value)}
          placeholder={t('permits.revokePlaceholder')}
          rows={3}
        />
      </ConfirmDialog>
    </>
  );
}
