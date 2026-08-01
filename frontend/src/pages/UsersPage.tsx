import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { companiesApi, usersApi } from '@/services/endpoints';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LoadingState,
  PageHeader,
  SearchInput,
  Select,
  TableShell,
  Td,
  Th,
  Tr,
} from '@/components/ui';
import {
  ConfirmDialog,
  DetailRow,
  DetailSection,
  EntityDetailsDrawer,
  FormDialog,
  useOverlaySearchParams,
} from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { enumLabel } from '@/utils/enum-labels';
import { useEffect, useMemo, useState } from 'react';
import type { User } from '@/types';

type UserRole =
  | 'ADMIN'
  | 'CONTROLLER'
  | 'LOGISTICS_OPERATOR'
  | 'SUPERVISOR'
  | 'TRANSPORT_COMPANY'
  | 'DRIVER'
  | 'INDIVIDUAL_CARRIER';

type FormValues = {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  role: UserRole;
  status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  companyId?: string;
  licenseNumber?: string;
  licenseExpiryDate?: string;
  driverStatus?: string;
};

const COMPANY_REQUIRED_ROLES: UserRole[] = ['TRANSPORT_COMPANY', 'DRIVER'];
const LICENSE_REQUIRED_ROLES: UserRole[] = ['DRIVER', 'INDIVIDUAL_CARRIER'];

const defaults: FormValues = {
  fullName: '',
  email: '',
  phone: '',
  role: 'CONTROLLER',
  status: 'ACTIVE',
  password: 'ChangeMe@123',
  companyId: '',
  licenseNumber: '',
  licenseExpiryDate: '',
  driverStatus: 'ACTIVE',
};

export function UsersPage() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const overlay = useOverlaySearchParams();
  const isCreate = overlay.mode === 'create';
  const isEdit = overlay.mode === 'edit';
  const isView = overlay.mode === 'view';
  const formOpen = isCreate || isEdit;

  const schema = useMemo(
    () =>
      z
        .object({
          fullName: z.string().min(2, t('common.required')),
          email: z.string().email(t('auth.validationEmail')),
          password: z.string(),
          phone: z.string().optional(),
          role: z.enum([
            'ADMIN',
            'CONTROLLER',
            'LOGISTICS_OPERATOR',
            'SUPERVISOR',
            'TRANSPORT_COMPANY',
            'DRIVER',
            'INDIVIDUAL_CARRIER',
          ]),
          status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']),
          companyId: z.string().optional(),
          licenseNumber: z.string().optional(),
          licenseExpiryDate: z.string().optional(),
          driverStatus: z.string().optional(),
        })
        .superRefine((values, ctx) => {
          if (isCreate && values.password.length < 8) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['password'],
              message: t('auth.validationPassword'),
            });
          }
          if (values.password && values.password.length > 0 && values.password.length < 8) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['password'],
              message: t('auth.validationPassword'),
            });
          }
          if (COMPANY_REQUIRED_ROLES.includes(values.role) && !values.companyId) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['companyId'],
              message: t('users.companyRequired'),
            });
          }
          if (LICENSE_REQUIRED_ROLES.includes(values.role) && !values.licenseNumber) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ['licenseNumber'],
              message: t('common.required'),
            });
          }
        }),
    [isCreate, t],
  );

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['users', search],
    queryFn: () => usersApi.list({ search, page: 1, limit: 50 }),
  });

  const companies = useQuery({
    queryKey: ['companies', 'user-form'],
    queryFn: () => companiesApi.list({ page: 1, limit: 100 }),
    enabled: formOpen,
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });

  const selectedRole = form.watch('role');
  const showCompany = COMPANY_REQUIRED_ROLES.includes(selectedRole);
  const showLicense = LICENSE_REQUIRED_ROLES.includes(selectedRole);

  const editingUser = useMemo(
    () => data?.items.find((u) => u.id === overlay.id) as User | undefined,
    [data?.items, overlay.id],
  );

  const viewingUser = useMemo(
    () => data?.items.find((u) => u.id === overlay.id) as User | undefined,
    [data?.items, overlay.id],
  );

  useEffect(() => {
    if (isCreate) {
      form.reset({ ...defaults, password: 'ChangeMe@123' });
      return;
    }
    if (isEdit && editingUser) {
      form.reset({
        fullName: editingUser.fullName,
        email: editingUser.email,
        phone: editingUser.phone ?? '',
        role: editingUser.role,
        status: (editingUser.status as FormValues['status']) || 'ACTIVE',
        password: '',
        companyId: editingUser.companyId ?? '',
        licenseNumber: '',
        licenseExpiryDate: '',
        driverStatus: 'ACTIVE',
      });
    }
  }, [editingUser, form, isCreate, isEdit]);

  const buildPayload = (values: FormValues) => {
    const payload: Record<string, unknown> = {
      fullName: values.fullName,
      email: values.email,
      role: values.role,
      status: values.status,
    };
    if (values.phone) payload.phone = values.phone;
    if (values.password) payload.password = values.password;
    if (showCompany && values.companyId) payload.companyId = values.companyId;
    if (showLicense && values.licenseNumber) payload.licenseNumber = values.licenseNumber;
    if (showLicense && values.licenseExpiryDate) {
      payload.licenseExpiryDate = values.licenseExpiryDate;
    }
    if (showLicense && values.driverStatus) payload.driverStatus = values.driverStatus;
    return payload;
  };

  const createMutation = useMutation({
    mutationFn: (values: FormValues) => usersApi.create(buildPayload(values)),
    onSuccess: () => {
      toast.success(t('users.created'));
      qc.invalidateQueries({ queryKey: ['users'] });
      overlay.close();
      form.reset(defaults);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateMutation = useMutation({
    mutationFn: (values: FormValues) =>
      usersApi.update(overlay.id!, buildPayload(values)),
    onSuccess: () => {
      toast.success(t('users.updated'));
      qc.invalidateQueries({ queryKey: ['users'] });
      overlay.close();
      form.reset(defaults);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: () => {
      toast.success(t('users.deleted'));
      qc.invalidateQueries({ queryKey: ['users'] });
      setDeleteId(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div>
      <PageHeader
        title={t('users.title')}
        description={t('users.description')}
        actions={
          <Button onClick={() => overlay.openCreate()}>
            <Plus size={17} />
            {t('users.new')}
          </Button>
        }
      />

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder={t('users.search')}
      />

      {isLoading ? (
        <LoadingState rows={5} />
      ) : isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : !data?.items.length ? (
        <EmptyState message={t('users.noData')} />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>{t('common.name')}</Th>
              <Th>{t('common.email')}</Th>
              <Th>{t('users.role')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('common.actions')}</Th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((u) => (
              <Tr key={u.id}>
                <Td>
                  <div className="font-bold">{u.fullName}</div>
                  <div className="mt-0.5 text-xs text-(--text-muted)">
                    {u.phone || t('common.none')}
                  </div>
                </Td>
                <Td>
                  <span dir="ltr">{u.email}</span>
                </Td>
                <Td>
                  <span className="font-semibold text-(--text-muted)">
                    {enumLabel(t, 'roles', u.role)}
                  </span>
                </Td>
                <Td>
                  <StatusBadge status={u.status} />
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="ghost" onClick={() => overlay.openView(u.id)}>
                      <Eye size={16} />
                      {t('common.view')}
                    </Button>
                    <Button variant="secondary" onClick={() => overlay.openEdit(u.id)}>
                      <Pencil size={16} />
                      {t('common.edit')}
                    </Button>
                    <Button variant="danger" onClick={() => setDeleteId(u.id)}>
                      <Trash2 size={16} />
                      {t('common.delete')}
                    </Button>
                  </div>
                </Td>
              </Tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <FormDialog
        open={formOpen}
        title={isEdit ? t('users.edit') : t('users.new')}
        onClose={() => {
          overlay.close();
          form.reset(defaults);
        }}
        onSubmit={form.handleSubmit((v) =>
          isEdit ? updateMutation.mutate(v) : createMutation.mutate(v),
        )}
        loading={saving}
        dirty={form.formState.isDirty}
        submitLabel={isEdit ? t('users.save') : t('users.create')}
        size="lg"
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={t('users.fullName')} error={form.formState.errors.fullName?.message}>
            <Input {...form.register('fullName')} />
          </Field>
          <Field label={t('common.email')} error={form.formState.errors.email?.message}>
            <Input type="email" dir="ltr" {...form.register('email')} />
          </Field>
          <Field
            label={t('users.password')}
            error={form.formState.errors.password?.message}
          >
            <Input
              type="password"
              placeholder={isEdit ? t('users.passwordOptional') : undefined}
              {...form.register('password')}
            />
          </Field>
          <Field label={t('common.phone')}>
            <Input dir="ltr" {...form.register('phone')} />
          </Field>
          <Field label={t('users.role')}>
            <Select {...form.register('role')}>
              {[
                'ADMIN',
                'CONTROLLER',
                'LOGISTICS_OPERATOR',
                'SUPERVISOR',
                'TRANSPORT_COMPANY',
                'DRIVER',
                'INDIVIDUAL_CARRIER',
              ].map((role) => (
                <option key={role} value={role}>
                  {enumLabel(t, 'roles', role)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('common.status')}>
            <Select {...form.register('status')}>
              {['ACTIVE', 'INACTIVE', 'SUSPENDED'].map((status) => (
                <option key={status} value={status}>
                  {enumLabel(t, 'statuses', status)}
                </option>
              ))}
            </Select>
          </Field>
          {showCompany ? (
            <Field
              label={`${t('common.company')} *`}
              error={form.formState.errors.companyId?.message}
            >
              <Select {...form.register('companyId')}>
                <option value="">{t('users.selectCompany')}</option>
                {(
                  (companies.data?.items as
                    | Array<{ id: string; name: string }>
                    | undefined) ?? []
                ).map((company) => (
                  <option key={company.id} value={company.id}>
                    {company.name}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {showLicense ? (
            <>
              <Field
                label={`${t('users.licenseNumber')} *`}
                error={form.formState.errors.licenseNumber?.message}
              >
                <Input dir="ltr" {...form.register('licenseNumber')} />
              </Field>
              <Field label={t('users.licenseExpiry')}>
                <Input type="date" {...form.register('licenseExpiryDate')} />
              </Field>
              <Field label={t('users.driverStatus')}>
                <Select {...form.register('driverStatus')}>
                  {['ACTIVE', 'INACTIVE', 'SUSPENDED'].map((status) => (
                    <option key={status} value={status}>
                      {enumLabel(t, 'statuses', status)}
                    </option>
                  ))}
                </Select>
              </Field>
            </>
          ) : null}
        </div>
      </FormDialog>

      <EntityDetailsDrawer
        open={isView && !!viewingUser}
        title={viewingUser?.fullName ?? t('overlay.profile')}
        description={viewingUser?.email}
        onClose={overlay.close}
        footer={
          viewingUser ? (
            <>
              <Button variant="secondary" onClick={() => overlay.openEdit(viewingUser.id)}>
                <Pencil size={16} />
                {t('common.edit')}
              </Button>
              <Button variant="danger" onClick={() => setDeleteId(viewingUser.id)}>
                <Trash2 size={16} />
                {t('common.delete')}
              </Button>
            </>
          ) : null
        }
      >
        {viewingUser ? (
          <DetailSection title={t('overlay.overview')}>
            <DetailRow label={t('common.name')} value={viewingUser.fullName} />
            <DetailRow label={t('common.email')} value={viewingUser.email} />
            <DetailRow label={t('common.phone')} value={viewingUser.phone || t('common.none')} />
            <DetailRow
              label={t('users.role')}
              value={enumLabel(t, 'roles', viewingUser.role)}
            />
            <DetailRow
              label={t('common.status')}
              value={<StatusBadge status={viewingUser.status} />}
            />
            <DetailRow
              label={t('common.company')}
              value={viewingUser.company?.name || t('common.none')}
            />
          </DetailSection>
        ) : null}
      </EntityDetailsDrawer>

      <ConfirmDialog
        open={!!deleteId}
        title={t('common.confirmDelete')}
        description={t('common.confirmDeleteBody')}
        confirmLabel={t('common.delete')}
        danger
        loading={removeMutation.isPending}
        onClose={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) removeMutation.mutate(deleteId);
        }}
      />
    </div>
  );
}
