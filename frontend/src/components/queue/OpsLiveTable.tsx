import { useTranslation } from 'react-i18next';
import {
  CheckCheck,
  PackageCheck,
  PhoneCall,
  SkipForward,
  XCircle,
} from 'lucide-react';
import { Button, Td, Th, Tr } from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import {
  CountdownTimer,
  QueueStepBadge,
  WaitingTimer,
} from '@/components/queue/QueueWidgets';
import { enumLabel } from '@/utils/enum-labels';
import { formatDate, tonsLabel } from '@/utils/format';
import type { OpsRow } from '@/components/queue/opsTypes';

const stickyTh = 'sticky top-0 z-10';

export function OpsLiveTable({
  rows,
  onRowClick,
  canMutate,
  onCallNext,
  onSkip,
  onFinalConfirm,
  onReady,
  onCancel,
}: {
  rows: OpsRow[];
  onRowClick: (row: OpsRow) => void;
  canMutate: boolean;
  onCallNext: (row: OpsRow) => void;
  onSkip: (row: OpsRow) => void;
  onFinalConfirm: (row: OpsRow) => void;
  onReady: (row: OpsRow) => void;
  onCancel: (row: OpsRow) => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="max-h-[70vh] overflow-auto rounded-[var(--radius-lg)] border border-(--border-soft) bg-(--surface) shadow-(--shadow-card)">
      <table className="min-w-full text-start text-[13px]">
        <thead>
          <Tr>
            <Th className={stickyTh}>{t('queueOps.col.queueNumber')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.plate')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.trailer')}</Th>
            <Th className={stickyTh}>{t('common.company')}</Th>
            <Th className={stickyTh}>{t('queue.driver')}</Th>
            <Th className={stickyTh}>{t('common.type')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.cargo')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.weight')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.permit')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.document')}</Th>
            <Th className={stickyTh}>{t('common.status')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.confirmation')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.eta')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.zone')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.operator')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.created')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.lastUpdate')}</Th>
            <Th className={stickyTh}>{t('queueOps.col.actions')}</Th>
          </Tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const canCallNext = canMutate && !!row.transportRequestId;
            const canSkip = canMutate && !!row.offerId;
            const canFinal = canMutate && !!row.slotId && row.status === 'PRELIMINARY';
            const canReady =
              canMutate &&
              !!row.slotId &&
              (row.status === 'DOCUMENT_ISSUED' || row.status === 'FINAL_CONFIRMED');
            const canCancel = canMutate && !!row.queueEntryId;

            return (
              <Tr
                key={row.id}
                className="cursor-pointer"
                onClick={() => onRowClick(row)}
              >
                <Td className="font-semibold">{row.queueNumber ?? '—'}</Td>
                <Td className="font-semibold">
                  <span dir="ltr">{row.plateNumber ?? '—'}</span>
                </Td>
                <Td>
                  <span dir="ltr">{row.trailerPlate ?? '—'}</span>
                </Td>
                <Td>{row.company?.name ?? '—'}</Td>
                <Td>{row.driver?.fullName ?? '—'}</Td>
                <Td>
                  {row.vehicleType
                    ? enumLabel(t, 'vehicleTypes', row.vehicleType)
                    : '—'}
                </Td>
                <Td>
                  <div className="max-w-[9rem] truncate">
                    {row.cargoName ?? '—'}
                  </div>
                </Td>
                <Td>
                  <span dir="ltr">
                    {row.weightTons != null ? tonsLabel(row.weightTons) : '—'}
                  </span>
                </Td>
                <Td>
                  {row.permitNumber ? (
                    <div className="space-y-1">
                      <div className="font-medium" dir="ltr">
                        {row.permitNumber}
                      </div>
                      <StatusBadge status={row.permitStatus ?? ''} />
                    </div>
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  {row.documentNumber ? (
                    <div className="space-y-1">
                      <div className="font-medium" dir="ltr">
                        {row.documentNumber}
                      </div>
                      <StatusBadge status={row.documentStatus ?? ''} />
                    </div>
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  <QueueStepBadge status={row.status} currentStep={row.currentStep} />
                </Td>
                <Td>
                  {row.confirmationStep ? (
                    <StatusBadge status={row.confirmationStep} />
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  {row.expiresAt ? (
                    <CountdownTimer expiresAt={row.expiresAt} />
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>
                  <div className="max-w-[8rem] truncate">
                    {row.loadingLocation ?? '—'}
                  </div>
                </Td>
                <Td>{row.assignedOperatorName ?? '—'}</Td>
                <Td>
                  <WaitingTimer
                    waitingSince={row.waitingSince}
                    waitingSeconds={row.waitingSeconds}
                  />
                </Td>
                <Td>
                  <span className="text-[11px] text-(--text-muted)" dir="ltr">
                    {row.waitingSince
                      ? formatDate(row.waitingSince)
                      : '—'}
                  </span>
                </Td>
                <Td className="whitespace-nowrap">
                  <div
                    className="flex flex-wrap gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >

                    {canCallNext ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-8 px-2 text-[11px]"
                        onClick={() => onCallNext(row)}
                        title={t('queueOps.callNext')}
                      >
                        <PhoneCall size={14} />
                      </Button>
                    ) : null}
                    {canSkip ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-8 px-2 text-[11px]"
                        onClick={() => onSkip(row)}
                        title={t('queue.skipOffer')}
                      >
                        <SkipForward size={14} />
                      </Button>
                    ) : null}
                    {canFinal ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-8 px-2 text-[11px]"
                        onClick={() => onFinalConfirm(row)}
                        title={t('queue.final')}
                      >
                        <CheckCheck size={14} />
                      </Button>
                    ) : null}
                    {canReady ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-8 px-2 text-[11px]"
                        onClick={() => onReady(row)}
                        title={t('queue.readyForLoading')}
                      >
                        <PackageCheck size={14} />
                      </Button>
                    ) : null}
                    {canCancel ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="min-h-8 px-2 text-[11px] text-(--danger)"
                        onClick={() => onCancel(row)}
                        title={t('queue.cancelPreliminary')}
                      >
                        <XCircle size={14} />
                      </Button>
                    ) : null}
                  </div>
                </Td>
              </Tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
