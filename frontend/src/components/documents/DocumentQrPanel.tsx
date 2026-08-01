import { useTranslation } from 'react-i18next';

type Props = {
  available: boolean;
  official: boolean;
  qrCodeData?: string;
  message?: string;
};

export function DocumentQrPanel({
  available,
  official,
  qrCodeData,
  message,
}: Props) {
  const { t } = useTranslation();

  if (!available || !qrCodeData) {
    return (
      <div className="rounded-xl border border-dashed border-(--border) bg-(--surface-muted) p-4 text-sm text-(--text-muted)">
        {message || t('documents.qrUnavailable')}
      </div>
    );
  }

  const src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrCodeData)}`;

  return (
    <div className="space-y-3">
      {!official ? (
        <div className="rounded-lg bg-(--warning-soft) px-3 py-2 text-xs font-bold text-(--warning)">
          {t('documents.qrNotOfficial')}
        </div>
      ) : null}
      <img
        src={src}
        alt={t('documents.qrTitle')}
        className="mx-auto h-[220px] w-[220px] rounded-xl border border-(--border) bg-white p-2"
      />
    </div>
  );
}
