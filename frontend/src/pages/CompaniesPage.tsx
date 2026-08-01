import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { useEffect, useMemo, useState } from 'react';
import { Building2, Eye, Pencil, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { companiesApi } from '@/services/endpoints';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconAvatar,
  Input,
  LoadingState,
  PageHeader,
  SearchInput,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import {
  DetailRow,
  DetailSection,
  EntityDetailsDrawer,
  FormDialog,
  useOverlaySearchParams,
} from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';

type FormValues = {
  name: string;
  registrationNumber: string;
  licenseNumber: string;
  phone?: string;
  email?: string;
  address?: string;
};

type CompanyRow = {
  id: string;
  name: string;
  registrationNumber: string;
  licenseNumber: string;
  phone?: string;
  email?: string;
  address?: string;
  status: string;
};

const emptyForm: FormValues = {
  name: '',
  registrationNumber: '',
  licenseNumber: '',
  phone: '',
  email: '',
  address: '',
};

export function CompaniesPage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const canWrite = hasRole('ADMIN', 'SUPERVISOR');
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const overlay = useOverlaySearchParams();
  const isCreate = overlay.mode === 'create';
  const isEdit = overlay.mode === 'edit';
  const isView = overlay.mode === 'view';
  const formOpen = isCreate || isEdit;

  const schema = z.object({
    name: z.string().min(2, t('common.required')),
    registrationNumber: z.string().min(2, t('common.required')),
    licenseNumber: z.string().min(2, t('common.required')),
    phone: z.string().optional(),
    email: z.string().email().optional().or(z.literal('')),
    address: z.string().optional(),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['companies', search],
    queryFn: () => companiesApi.list({ search, page: 1, limit: 50 }),
  });

  const items = (data?.items as CompanyRow[] | undefined) ?? [];
  const selected = useMemo(
    () => items.find((c) => c.id === overlay.id),
    [items, overlay.id],
  );

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyForm,
  });

  useEffect(() => {
    if (isCreate) {
      form.reset(emptyForm);
      return;
    }
    if (isEdit && selected) {
      form.reset({
        name: selected.name,
        registrationNumber: selected.registrationNumber,
        licenseNumber: selected.licenseNumber,
        phone: selected.phone ?? '',
        email: selected.email ?? '',
        address: selected.address ?? '',
      });
    }
  }, [form, isCreate, isEdit, selected]);

  const createMutation = useMutation({
    mutationFn: (values: FormValues) => companiesApi.create(values),
    onSuccess: () => {
      toast.success(t('companies.created'));
      qc.invalidateQueries({ queryKey: ['companies'] });
      overlay.close();
      form.reset(emptyForm);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: (values: FormValues) => companiesApi.update(overlay.id!, values),
    onSuccess: () => {
      toast.success(t('companies.updated'));
      qc.invalidateQueries({ queryKey: ['companies'] });
      overlay.close();
      form.reset(emptyForm);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saving = createMutation.isPending || updateMutation.isPending;
  const activeTab = overlay.tab ?? 'overview';

  return (
    <div>
      <PageHeader
        title={t('companies.title')}
        description={t('companies.description')}
        actions={
          canWrite ? (
            <Button onClick={() => overlay.openCreate()}>
              <Plus size={17} />
              {t('companies.new')}
            </Button>
          ) : null
        }
      />

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder={t('companies.search')}
      />

      {isLoading ? (
        <LoadingState rows={5} />
      ) : isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : !items.length ? (
        <EmptyState message={t('companies.noData')} />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>{t('common.name')}</Th>
              <Th>{t('companies.registration')}</Th>
              <Th>{t('companies.license')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('common.actions')}</Th>
            </tr>
          </thead>
          <tbody>
            {items.map((c) => (
              <Tr key={c.id}>
                <Td>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 text-start"
                    onClick={() => overlay.openView(c.id)}
                  >
                    <IconAvatar tone="accent" size="sm">
                      <Building2 size={18} />
                    </IconAvatar>
                    <div>
                      <div className="font-bold">{c.name}</div>
                      <div className="mt-0.5 text-xs text-(--text-muted)">
                        {c.email || c.phone || t('common.none')}
                      </div>
                    </div>
                  </button>
                </Td>
                <Td>
                  <span dir="ltr">{c.registrationNumber}</span>
                </Td>
                <Td>
                  <span dir="ltr">{c.licenseNumber}</span>
                </Td>
                <Td>
                  <StatusBadge status={c.status} />
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => overlay.openView(c.id)}>
                      <Eye size={16} />
                      {t('common.view')}
                    </Button>
                    {canWrite ? (
                      <Button variant="secondary" onClick={() => overlay.openEdit(c.id)}>
                        <Pencil size={16} />
                        {t('common.edit')}
                      </Button>
                    ) : null}
                  </div>
                </Td>
              </Tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <FormDialog
        open={formOpen && canWrite}
        title={isEdit ? t('companies.edit') : t('companies.new')}
        onClose={() => {
          overlay.close();
          form.reset(emptyForm);
        }}
        onSubmit={form.handleSubmit((v) =>
          isEdit ? updateMutation.mutate(v) : createMutation.mutate(v),
        )}
        loading={saving}
        dirty={form.formState.isDirty}
        submitLabel={isEdit ? t('companies.save') : t('companies.create')}
        size="lg"
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={t('common.name')} error={form.formState.errors.name?.message}>
            <Input {...form.register('name')} />
          </Field>
          <Field
            label={t('companies.registrationNumber')}
            error={form.formState.errors.registrationNumber?.message}
          >
            <Input dir="ltr" {...form.register('registrationNumber')} />
          </Field>
          <Field
            label={t('companies.licenseNumber')}
            error={form.formState.errors.licenseNumber?.message}
          >
            <Input dir="ltr" {...form.register('licenseNumber')} />
          </Field>
          <Field label={t('common.phone')}>
            <Input dir="ltr" {...form.register('phone')} />
          </Field>
          <Field label={t('common.email')} error={form.formState.errors.email?.message}>
            <Input dir="ltr" {...form.register('email')} />
          </Field>
          <Field label={t('companies.address')}>
            <Input {...form.register('address')} />
          </Field>
        </div>
      </FormDialog>

      <EntityDetailsDrawer
        open={isView && !!selected}
        title={selected?.name ?? t('companies.title')}
        description={selected?.registrationNumber}
        onClose={overlay.close}
        activeTab={activeTab}
        onTabChange={overlay.setTab}
        size="xl"
        footer={
          canWrite && selected ? (
            <Button variant="secondary" onClick={() => overlay.openEdit(selected.id)}>
              <Pencil size={16} />
              {t('common.edit')}
            </Button>
          ) : null
        }
        tabs={[
          {
            id: 'overview',
            label: t('overlay.overview'),
            content: selected ? (
              <DetailSection>
                <DetailRow label={t('common.name')} value={selected.name} />
                <DetailRow
                  label={t('companies.registration')}
                  value={selected.registrationNumber}
                />
                <DetailRow label={t('companies.license')} value={selected.licenseNumber} />
                <DetailRow label={t('common.phone')} value={selected.phone || t('common.none')} />
                <DetailRow label={t('common.email')} value={selected.email || t('common.none')} />
                <DetailRow
                  label={t('companies.address')}
                  value={selected.address || t('common.none')}
                />
                <DetailRow
                  label={t('common.status')}
                  value={<StatusBadge status={selected.status} />}
                />
              </DetailSection>
            ) : null,
          },
          {
            id: 'drivers',
            label: t('overlay.drivers'),
            content: (
              <p className="text-sm text-(--text-muted)">{t('common.noData')}</p>
            ),
          },
          {
            id: 'vehicles',
            label: t('overlay.vehicles'),
            content: (
              <p className="text-sm text-(--text-muted)">{t('common.noData')}</p>
            ),
          },
          {
            id: 'cases',
            label: t('overlay.cases'),
            content: (
              <p className="text-sm text-(--text-muted)">{t('common.noData')}</p>
            ),
          },
          {
            id: 'permits',
            label: t('overlay.permits'),
            content: (
              <p className="text-sm text-(--text-muted)">{t('common.noData')}</p>
            ),
          },
          {
            id: 'documents',
            label: t('overlay.documents'),
            content: (
              <p className="text-sm text-(--text-muted)">{t('common.noData')}</p>
            ),
          },
          {
            id: 'history',
            label: t('overlay.history'),
            content: (
              <p className="text-sm text-(--text-muted)">{t('common.noData')}</p>
            ),
          },
        ]}
      />
    </div>
  );
}
