import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  ArrowRight,
  CheckCircle2,
  LockKeyhole,
  Mail,
  Route,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/useAuth';
import { Button, Field, Input } from '@/components/ui';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeToggle } from '@/components/ThemeToggle';

type FormValues = {
  email: string;
  password: string;
};

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [submitting, setSubmitting] = useState(false);
  const schema = z.object({
    email: z.string().email(t('auth.validationEmail')),
    password: z.string().min(8, t('auth.validationPassword')),
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setSubmitting(true);
    try {
      await login(values.email, values.password);
      toast.success(t('auth.success'));
      navigate('/');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('auth.failed'));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <div className="relative min-h-screen overflow-hidden bg-(--bg)">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_12%_15%,rgba(255,100,34,0.20),transparent_30%),radial-gradient(circle_at_88%_85%,rgba(17,24,59,0.24),transparent_34%)]" />
      <div className="pointer-events-none absolute inset-y-0 start-0 hidden w-[55%] bg-(--navy) lg:block" />
      <div className="pointer-events-none absolute start-[48%] top-0 hidden h-full w-32 -skew-x-6 bg-(--navy) lg:block" />
      <div className="absolute end-5 top-5 z-20 flex items-center gap-2">
        <LanguageSwitcher />
        <ThemeToggle />
      </div>

      <div className="relative mx-auto grid min-h-screen max-w-[1440px] items-center gap-14 px-5 py-24 lg:grid-cols-[1.12fr_0.88fr] lg:px-14">
        <section className="hidden text-white lg:block">
          <div className="mb-10 flex items-center gap-4">
            <div className="grid h-14 w-14 place-items-center rounded-2xl bg-(--accent) text-white shadow-xl shadow-orange-950/30">
              <Truck size={28} aria-hidden="true" />
            </div>
            <div>
              <div className="text-2xl font-black tracking-tight">
                {t('app.shortName')}
              </div>
              <div className="text-sm text-white/55">
                {t('app.name')}
              </div>
            </div>
          </div>
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/6 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-(--accent-strong)">
            {t('auth.eyebrow')}
          </div>
          <h1 className="max-w-2xl text-5xl font-extrabold leading-[1.08] tracking-[-0.06em] xl:text-6xl">
            {t('auth.title')}
          </h1>
          <p className="mt-6 max-w-xl text-base font-medium leading-8 text-white/62">
            {t('auth.description')}
          </p>

          <div className="mt-10 grid max-w-xl gap-4 sm:grid-cols-3">
            {[
              [ShieldCheck, 'auth.secureAccess'],
              [Route, 'auth.workflow'],
              [CheckCircle2, 'auth.visibility'],
            ].map(([Icon, label]) => {
              const FeatureIcon = Icon as typeof ShieldCheck;
              return (
                <div
                  key={label as string}
                  className="rounded-2xl border border-white/10 bg-white/6 p-4 shadow-xl shadow-black/10 backdrop-blur"
                >
                  <FeatureIcon className="mb-3 text-(--accent-strong)" size={21} />
                  <div className="text-sm font-bold leading-6 text-white/90">
                    {t(label as string)}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <form
          onSubmit={onSubmit}
          className="mx-auto w-full max-w-md rounded-[2rem] border border-(--border-soft) bg-(--surface) p-7 shadow-(--shadow-card-hover) sm:p-10"
        >
          <div className="mb-8 lg:hidden">
            <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-(--accent) text-white shadow-lg shadow-orange-500/20">
              <Truck size={24} />
            </div>
            <div className="text-sm font-bold text-(--accent)">{t('app.name')}</div>
          </div>
          <div className="mb-3 h-1 w-10 rounded-full bg-(--accent)" />
          <h2 className="text-3xl font-extrabold tracking-[-0.05em]">
            {t('auth.signInTitle')}
          </h2>
          <p className="mt-2.5 text-sm font-medium leading-6 text-(--text-muted)">
            {t('auth.signInDescription')}
          </p>

          <div className="mt-8 space-y-5">
            <Field label={t('auth.email')}>
              <div className="relative">
                <Mail
                  className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-(--text-subtle)"
                  size={18}
                />
                <Input className="ps-11" type="email" {...register('email')} />
              </div>
              {errors.email ? (
                <p className="mt-1.5 text-xs font-medium text-(--danger)">
                  {errors.email.message}
                </p>
              ) : null}
            </Field>
            <Field label={t('auth.password')}>
              <div className="relative">
                <LockKeyhole
                  className="pointer-events-none absolute start-3.5 top-1/2 -translate-y-1/2 text-(--text-subtle)"
                  size={18}
                />
                <Input className="ps-11" type="password" {...register('password')} />
              </div>
              {errors.password ? (
                <p className="mt-1.5 text-xs font-medium text-(--danger)">
                  {errors.password.message}
                </p>
              ) : null}
            </Field>
            <Button type="submit" className="mt-2 w-full" disabled={submitting}>
              {submitting ? t('auth.signingIn') : t('auth.signIn')}
              {!submitting ? (
                <ArrowRight
                  className={i18n.language === 'ar' ? 'rotate-180' : ''}
                  size={17}
                />
              ) : null}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
