import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { useState } from 'react';
import { AlertTriangle, Check, Plus, UserRound, XCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { objectionsApi } from '@/services/endpoints';
import {
  Button,
  EmptyState,
  ErrorState,
  Field,
  IconAvatar,
  Input,
  LoadingState,
  PageHeader,
  TableShell,
  Td,
  Textarea,
  Th,
  Tr,
} from '@/components/ui';
import { ConfirmDialog, FormDialog } from '@/components/overlays';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';

type FormValues = {
  subject: string;
  description: string;
  vehiclePlate?: string;
  transportRequestId?: string;
};

const emptyForm: FormValues = {
  subject: '',
  description: '',
  vehiclePlate: '',
  transportRequestId: '',
};

export function ObjectionsPage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<{
    id: string;
    status: 'RESOLVED' | 'REJECTED';
  } | null>(null);
  const [note, setNote] = useState('');
  const canList = hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR');

  const schema = z.object({
    subject: z.string().min(3, t('common.required')),
    description: z.string().min(5, t('common.required')),
    vehiclePlate: z.string().optional(),
    transportRequestId: z.string().uuid().optional().or(z.literal('')),
  });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['objections'],
    queryFn: () => objectionsApi.list(),
    enabled: canList,
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: emptyForm,
  });

  const createMutation = useMutation({
    mutationFn: (values: FormValues) =>
      objectionsApi.create({
        ...values,
        transportRequestId: values.transportRequestId || undefined,
      }),
    onSuccess: () => {
      toast.success(t('objections.submitted'));
      setShowForm(false);
      form.reset(emptyForm);
      qc.invalidateQueries({ queryKey: ['objections'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      id,
      status,
      resolutionNote,
    }: {
      id: string;
      status: 'RESOLVED' | 'REJECTED';
      resolutionNote: string;
    }) => objectionsApi.resolve(id, status, resolutionNote),
    onSuccess: () => {
      toast.success(t('objections.updated'));
      qc.invalidateQueries({ queryKey: ['objections'] });
      setResolveTarget(null);
      setNote('');
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div>
      <PageHeader
        title={t('objections.title')}
        description={t('objections.description')}
        actions={
          <Button onClick={() => setShowForm(true)}>
            <Plus size={17} />
            {t('objections.raise')}
          </Button>
        }
      />

      {!canList ? (
        <EmptyState message={t('objections.privateMessage')} />
      ) : isLoading ? (
        <LoadingState rows={4} />
      ) : isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : !data?.length ? (
        <EmptyState message={t('objections.noData')} />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>{t('objections.subject')}</Th>
              <Th>{t('objections.raisedBy')}</Th>
              <Th>{t('common.status')}</Th>
              <Th>{t('common.actions')}</Th>
            </tr>
          </thead>
          <tbody>
            {(
              data as Array<{
                id: string;
                subject: string;
                status: string;
                raisedBy?: { fullName: string };
              }>
            ).map((o) => (
              <Tr key={o.id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <IconAvatar tone="warning" size="sm">
                      <AlertTriangle size={18} />
                    </IconAvatar>
                    <span className="font-bold">{o.subject}</span>
                  </div>
                </Td>
                <Td>
                  <div className="flex items-center gap-2 text-(--text-muted)">
                    <UserRound size={16} aria-hidden="true" />
                    {o.raisedBy?.fullName || t('common.none')}
                  </div>
                </Td>
                <Td>
                  <StatusBadge status={o.status} />
                </Td>
                <Td>
                  {o.status === 'OPEN' || o.status === 'UNDER_REVIEW' ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={() =>
                          setResolveTarget({ id: o.id, status: 'RESOLVED' })
                        }
                      >
                        <Check size={16} />
                        {t('objections.resolve')}
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() =>
                          setResolveTarget({ id: o.id, status: 'REJECTED' })
                        }
                      >
                        <XCircle size={16} />
                        {t('objections.reject')}
                      </Button>
                    </div>
                  ) : (
                    t('common.none')
                  )}
                </Td>
              </Tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <FormDialog
        open={showForm}
        title={t('objections.raise')}
        onClose={() => {
          setShowForm(false);
          form.reset(emptyForm);
        }}
        onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
        loading={createMutation.isPending}
        dirty={form.formState.isDirty}
        submitLabel={t('objections.submit')}
        size="lg"
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Field label={t('objections.subject')} error={form.formState.errors.subject?.message}>
            <Input {...form.register('subject')} />
          </Field>
          <Field label={t('objections.vehiclePlate')}>
            <Input dir="ltr" {...form.register('vehiclePlate')} />
          </Field>
          <Field label={t('objections.requestId')}>
            <Input dir="ltr" {...form.register('transportRequestId')} />
          </Field>
          <div className="md:col-span-2">
            <Field
              label={t('objections.descriptionField')}
              error={form.formState.errors.description?.message}
            >
              <Textarea {...form.register('description')} rows={4} />
            </Field>
          </div>
        </div>
      </FormDialog>

      <ConfirmDialog
        open={!!resolveTarget}
        title={
          resolveTarget?.status === 'RESOLVED'
            ? t('objections.resolve')
            : t('objections.reject')
        }
        description={t('objections.resolutionNote')}
        confirmLabel={t('common.confirm')}
        danger={resolveTarget?.status === 'REJECTED'}
        loading={resolveMutation.isPending}
        onClose={() => {
          setResolveTarget(null);
          setNote('');
        }}
        onConfirm={() => {
          if (!resolveTarget || !note.trim()) {
            toast.error(t('common.reasonRequired'));
            return;
          }
          resolveMutation.mutate({
            id: resolveTarget.id,
            status: resolveTarget.status,
            resolutionNote: note.trim(),
          });
        }}
      >
        <Field label={t('common.reason')}>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={3}
            placeholder={t('objections.resolutionNote')}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
