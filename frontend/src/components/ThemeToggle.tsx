import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/utils/cn';

export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useTranslation();
  const [dark, setDark] = useState(
    () => localStorage.getItem('tcs_theme') !== 'light',
  );

  useEffect(() => {
    document.documentElement.classList.toggle('light', !dark);
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('tcs_theme', dark ? 'dark' : 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0b1020' : '#f5f5f7');
  }, [dark]);

  return (
    <button
      type="button"
      aria-label={t('common.toggleTheme')}
      title={t('common.toggleTheme')}
      onClick={() => setDark((value) => !value)}
      className={cn(
        'grid h-10 w-10 place-items-center rounded-xl border border-(--border-soft)',
        'bg-(--surface-muted) text-(--text-muted) shadow-(--shadow-xs) transition',
        'hover:-translate-y-0.5 hover:border-(--accent) hover:text-(--accent)',
        className,
      )}
    >
      {dark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
