import { ArrowLeftRight, Package, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Card } from '@/components/ui';
import { StatusBadge } from '@/components/StatusBadge';
import { enumLabel } from '@/utils/enum-labels';
import { formatNumber } from '@/utils/format';
import type { ReactNode } from 'react';

type ShipmentCardProps = {
  id: string;
  requestNumber: string;
  caseNumber?: string;
  cargoName: string;
  numberOfTrucks: number;
  status: string;
  priority?: string;
  vehicleType?: string;
  origin?: string;
  destination?: string;
  actions?: ReactNode;
};

export function ShipmentCard({
  id,
  requestNumber,
  caseNumber,
  cargoName,
  numberOfTrucks,
  status,
  priority,
  vehicleType,
  origin,
  destination,
  actions,
}: ShipmentCardProps) {
  const { t, i18n } = useTranslation();

  return (
    <Card className="group overflow-hidden p-0">
      <div className="h-1 bg-linear-to-r from-(--accent) via-(--accent-strong) to-transparent" />
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link
              to={`/transport-requests/${id}`}
              className="text-lg font-extrabold tracking-[-0.035em] text-(--text) transition hover:text-(--accent)"
              dir="ltr"
            >
              {caseNumber || requestNumber}
            </Link>
            {caseNumber ? (
              <div className="mt-0.5 text-xs text-(--text-subtle)" dir="ltr">
                {requestNumber}
              </div>
            ) : null}
            <div className="mt-1 flex items-center gap-2 text-sm text-(--text-muted)">
              <Package size={15} />
              <span>{cargoName}</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <StatusBadge status={status} />
            {priority ? (
              <span className="text-[10px] font-bold uppercase tracking-wide text-(--text-subtle)">
                {enumLabel(t, 'casePriorities', priority)}
              </span>
            ) : null}
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3 rounded-2xl border border-(--border-soft) bg-(--surface-muted) p-4">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-(--text-subtle)">
              {t('common.origin')}
            </div>
            <div className="mt-1 truncate text-sm font-bold">
              {origin || t('common.none')}
            </div>
          </div>
          <div className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-(--accent) text-white shadow-md shadow-orange-500/20">
            <ArrowLeftRight
              className={i18n.language === 'ar' ? 'rotate-180' : ''}
              size={18}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold uppercase tracking-wide text-(--text-subtle)">
              {t('common.destination')}
            </div>
            <div className="mt-1 truncate text-sm font-bold">
              {destination || t('common.none')}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-(--text-muted)">
            <Truck size={17} className="text-(--accent)" />
            <span className="font-semibold">
              {formatNumber(numberOfTrucks)} {t('requests.trucks')}
            </span>
            {vehicleType ? (
              <>
                <span className="text-(--border)">•</span>
                <span>{enumLabel(t, 'vehicleTypes', vehicleType)}</span>
              </>
            ) : null}
          </div>
          {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
        </div>
      </div>
    </Card>
  );
}
