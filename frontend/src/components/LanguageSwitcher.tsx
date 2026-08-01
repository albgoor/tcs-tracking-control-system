import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/utils/cn';

export function LanguageSwitcher({ className }: { className?: string }) {
  const { i18n, t } = useTranslation();
  const isArabic = i18n.language !== 'en';

  return (
    <button
      type="button"
      aria-label={t('common.switchLanguage')}
      title={t('common.switchLanguage')}
      onClick={() => void i18n.changeLanguage(isArabic ? 'en' : 'ar')}
      className={cn(
        'inline-flex h-10 items-center gap-2 rounded-xl border border-(--border-soft)',
        'bg-(--surface-muted) px-3 text-xs font-bold text-(--text-muted)',
        'shadow-(--shadow-xs) transition hover:-translate-y-0.5 hover:border-(--accent) hover:text-(--accent)',
        className,
      )}
    >
      <Languages size={17} aria-hidden="true" />
      <span>{t('common.language')}</span>
    </button>
  );
}
