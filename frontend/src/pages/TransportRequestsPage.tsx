import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import {
  Check,
  ListOrdered,
  Plus,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  cargoCategoriesApi,
  filesApi,
  requestsApi,
} from '@/services/endpoints';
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
  Textarea,
} from '@/components/ui';
import {
  ConfirmDialog,
  FormDialog,
  useOverlaySearchParams,
} from '@/components/overlays';
import { useAuth } from '@/contexts/useAuth';
import { ShipmentCard } from '@/components/ShipmentCard';
import { enumLabel } from '@/utils/enum-labels';

const VEHICLE_TYPES = [
  'TRACTOR_HEAD',
  'TRUCK',
  'FLATBED',
  'TANKER',
  'DUMP_TRUCK',
  'REFRIGERATED',
] as const;

const PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
const ATTACHMENT_TYPES = [
  'CUSTOMS_DECLARATION',
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'IMPORT_PERMIT',
  'EXPORT_PERMIT',
  'HAZARD_CERTIFICATE',
  'PHOTO',
  'OTHER',
] as const;

const schema = z.object({
  cargoName: z.string().min(1),
  cargoCategoryId: z.string().uuid(),
  weightTons: z.coerce.number().positive(),
  hazardType: z.string().optional(),
  hazardClassification: z.string().optional(),
  cargoDescription: z.string().optional(),
  packagingType: z.string().optional(),
  temperatureRequirement: z.string().optional(),
  specialHandlingInstructions: z.string().optional(),
  pickupLocation: z.string().min(1),
  destination: z.string().min(1),
  loadingLocation: z.string().min(1),
  unloadingLocation: z.string().min(1),
  locationNotes: z.string().optional(),
  requestedDeliveryDate: z.string().optional(),
  estimatedArrivalDate: z.string().optional(),
  clearanceCompanyName: z.string().optional(),
  clearanceCompanyNumber: z.string().optional(),
  numberOfTrucks: z.coerce.number().int().min(1),
  vehicleCountOverridden: z.boolean().optional(),
  vehicleType: z.enum(VEHICLE_TYPES),
  deliveryMethod: z.enum(['SINGLE_BATCH', 'PHASED']),
  priority: z.enum(PRIORITIES),
});

type FormValues = z.infer<typeof schema>;

export function TransportRequestsPage() {
  const { t, i18n } = useTranslation();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const overlay = useOverlaySearchParams();
  const formOpen = overlay.mode === 'create';
  const [fileId, setFileId] = useState<string | undefined>();
  const [attachmentType, setAttachmentType] =
    useState<(typeof ATTACHMENT_TYPES)[number]>('CUSTOMS_DECLARATION');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [reasonDialog, setReasonDialog] = useState<{
    id: string;
    action: 'reject' | 'return';
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const canOverride = hasRole('ADMIN', 'SUPERVISOR', 'CONTROLLER', 'LOGISTICS_OPERATOR');

  const listParams = useMemo(() => {
    const params: Record<string, string | number> = { page: 1, limit: 50 };
    if (search) params.search = search;
    if (statusFilter) params.status = statusFilter;
    if (priorityFilter) params.priority = priorityFilter;
    if (vehicleFilter) params.vehicleType = vehicleFilter;
    return params;
  }, [search, statusFilter, priorityFilter, vehicleFilter]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['transport-requests', listParams],
    queryFn: () => requestsApi.list(listParams),
  });

  const categoriesQuery = useQuery({
    queryKey: ['cargo-categories'],
    queryFn: () => cargoCategoriesApi.list(),
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      vehicleType: 'TRUCK',
      deliveryMethod: 'SINGLE_BATCH',
      priority: 'NORMAL',
      numberOfTrucks: 1,
      cargoCategoryId: '',
      vehicleCountOverridden: false,
    },
  });

  const cargoCategoryId = useWatch({
    control: form.control,
    name: 'cargoCategoryId',
  });
  const vehicleType = useWatch({ control: form.control, name: 'vehicleType' });
  const weightTons = useWatch({ control: form.control, name: 'weightTons' });

  const recommendationsQuery = useQuery({
    queryKey: ['cargo-recommendations', cargoCategoryId],
    queryFn: () => cargoCategoriesApi.recommendations(cargoCategoryId),
    enabled: !!cargoCategoryId,
  });

  const categories = useMemo(
    () => categoriesQuery.data || [],
    [categoriesQuery.data],
  );
  const recommendations = recommendationsQuery.data;
  const allowedVehicleTypes = useMemo(
    () => recommendations?.allowedVehicleTypes || [],
    [recommendations],
  );

  const recommendedCount = useMemo(() => {
    const w = Number(weightTons) || 0;
    if (w <= 0) return 1;
    const basis: Record<string, number> = {
      TANKER: 30,
      TRUCK: 20,
      FLATBED: 25,
      DUMP_TRUCK: 20,
      REFRIGERATED: 18,
      TRACTOR_HEAD: 30,
    };
    return Math.max(1, Math.ceil(w / (basis[vehicleType] || 20)));
  }, [weightTons, vehicleType]);

  useEffect(() => {
    if (!categories.length) return;
    if (!form.getValues('cargoCategoryId')) {
      form.setValue('cargoCategoryId', categories[0].id);
    }
  }, [categories, form]);

  useEffect(() => {
    if (!allowedVehicleTypes.length) return;
    if (!allowedVehicleTypes.includes(vehicleType)) {
      form.setValue(
        'vehicleType',
        allowedVehicleTypes[0] as FormValues['vehicleType'],
      );
    }
  }, [allowedVehicleTypes, vehicleType, form]);

  useEffect(() => {
    if (!canOverride || !form.getValues('vehicleCountOverridden')) {
      form.setValue('numberOfTrucks', recommendedCount);
    }
  }, [recommendedCount, canOverride, form]);

  const categoryLabel = useMemo(() => {
    return (cat: { nameEn: string; nameAr: string }) =>
      i18n.language === 'ar' ? cat.nameAr : cat.nameEn;
  }, [i18n.language]);

  const incompatible =
    !!cargoCategoryId &&
    !!allowedVehicleTypes.length &&
    !allowedVehicleTypes.includes(vehicleType);

  const createMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const created = await requestsApi.create({
        ...values,
        customsDeclarationFileId: fileId,
        numberOfTrucks: canOverride
          ? values.numberOfTrucks
          : recommendedCount,
        vehicleCountOverridden: canOverride
          ? !!values.vehicleCountOverridden
          : false,
      });
      if (fileId && created.id) {
        try {
          await requestsApi.addAttachment(String(created.id), {
            fileId,
            documentType: attachmentType,
          });
        } catch {
          // create already linked customsDeclarationFileId
        }
      }
      return created;
    },
    onSuccess: () => {
      toast.success(t('requests.created'));
      qc.invalidateQueries({ queryKey: ['transport-requests'] });
      closeForm();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function closeForm() {
    overlay.close();
    setFileId(undefined);
    form.reset({
      vehicleType: 'TRUCK',
      deliveryMethod: 'SINGLE_BATCH',
      priority: 'NORMAL',
      numberOfTrucks: 1,
      cargoCategoryId: categories[0]?.id || '',
      vehicleCountOverridden: false,
    });
  }

  function openCreateForm() {
    setFileId(undefined);
    form.reset({
      vehicleType: 'TRUCK',
      deliveryMethod: 'SINGLE_BATCH',
      priority: 'NORMAL',
      numberOfTrucks: 1,
      cargoCategoryId: categories[0]?.id || '',
      vehicleCountOverridden: false,
    });
    overlay.openCreate();
  }

  const actionMutation = useMutation({
    mutationFn: async ({
      id,
      action,
      reason,
    }: {
      id: string;
      action:
        | 'submit'
        | 'approve'
        | 'reject'
        | 'cancel'
        | 'startReview'
        | 'return';
      reason?: string;
    }) => {
      if (action === 'submit') return requestsApi.submit(id);
      if (action === 'approve') return requestsApi.approve(id);
      if (action === 'startReview') return requestsApi.startReview(id);
      if (action === 'return')
        return requestsApi.returnForRevision(id, { note: reason });
      if (action === 'reject')
        return requestsApi.reject(id, reason || t('requests.reject'));
      return requestsApi.cancel(id);
    },
    onSuccess: () => {
      toast.success(t('requests.updated'));
      qc.invalidateQueries({ queryKey: ['transport-requests'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const vehicleOptions = allowedVehicleTypes.length
    ? VEHICLE_TYPES.filter((type) => allowedVehicleTypes.includes(type))
    : VEHICLE_TYPES;

  return (
    <div>
      <PageHeader
        title={t('requests.title')}
        description={t('requests.description')}
        actions={
          hasRole('ADMIN', 'TRANSPORT_COMPANY', 'INDIVIDUAL_CARRIER') ? (
            <Button onClick={openCreateForm}>
              <Plus size={17} />
              {t('requests.new')}
            </Button>
          ) : null
        }
      />

      <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SearchInput
          className="mb-0 md:col-span-2"
          value={search}
          onChange={setSearch}
          placeholder={t('requests.search')}
        />
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">{t('requests.filterAllStatuses')}</option>
          {[
            'DRAFT',
            'PENDING',
            'UNDER_REVIEW',
            'RETURNED_FOR_REVISION',
            'APPROVED',
            'REJECTED',
            'ASSIGNED',
            'COMPLETED',
            'CANCELLED',
          ].map((s) => (
            <option key={s} value={s}>
              {enumLabel(t, 'statuses', s)}
            </option>
          ))}
        </Select>
        <Select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
        >
          <option value="">{t('requests.filterAllPriorities')}</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {enumLabel(t, 'casePriorities', p)}
            </option>
          ))}
        </Select>
        <Select
          value={vehicleFilter}
          onChange={(e) => setVehicleFilter(e.target.value)}
        >
          <option value="">{t('requests.filterAllVehicles')}</option>
          {VEHICLE_TYPES.map((type) => (
            <option key={type} value={type}>
              {enumLabel(t, 'vehicleTypes', type)}
            </option>
          ))}
        </Select>
      </div>

      <FormDialog
        open={formOpen}
        title={t('requests.new')}
        onClose={closeForm}
        onSubmit={form.handleSubmit((v) => {
          if (incompatible) {
            toast.error(t('requests.incompatibleVehicle'));
            return;
          }
          createMutation.mutate(v);
        })}
        loading={createMutation.isPending}
        dirty={form.formState.isDirty}
        submitLabel={t('requests.saveDraft')}
        size="xl"
      >
        <div className="grid gap-5 md:grid-cols-2">
            <p className="md:col-span-2 text-sm font-bold">{t('requests.sectionCargo')}</p>
            <Field label={t('requests.cargoName')}>
              <Input {...form.register('cargoName')} />
            </Field>
            <Field label={t('requests.cargoCategory')}>
              <Select {...form.register('cargoCategoryId')}>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('requests.weight')}>
              <Input type="number" step="0.01" {...form.register('weightTons')} />
            </Field>
            <Field label={t('requests.packagingType')}>
              <Input {...form.register('packagingType')} />
            </Field>
            <Field label={t('requests.hazardClassification')}>
              <Input {...form.register('hazardClassification')} />
            </Field>
            <Field label={t('requests.temperatureRequirement')}>
              <Input {...form.register('temperatureRequirement')} />
            </Field>
            <Field label={t('requests.specialHandling')}>
              <Input {...form.register('specialHandlingInstructions')} />
            </Field>
            <Field label={t('requests.cargoDescription')}>
              <Input {...form.register('cargoDescription')} />
            </Field>

            {recommendations ? (
              <div className="md:col-span-2 rounded-xl border border-(--border) bg-(--surface-muted) p-4 text-sm">
                <p className="font-bold">{t('requests.compatibilityHints')}</p>
                <p className="mt-1 text-(--text-muted)">
                  {t('requests.allowedVehicles')}:{' '}
                  {recommendations.allowedVehicleTypes
                    .map((type) => enumLabel(t, 'vehicleTypes', type))
                    .join(', ')}
                </p>
                <p className="mt-1 text-(--text-muted)">
                  {t('requests.recommendedCount')}: {recommendedCount}
                </p>
              </div>
            ) : null}

            <p className="md:col-span-2 text-sm font-bold">{t('requests.sectionRoute')}</p>
            <Field label={t('requests.pickup')}>
              <Input {...form.register('pickupLocation')} />
            </Field>
            <Field label={t('requests.destination')}>
              <Input {...form.register('destination')} />
            </Field>
            <Field label={t('requests.loadingLocation')}>
              <Input {...form.register('loadingLocation')} />
            </Field>
            <Field label={t('requests.unloadingLocation')}>
              <Input {...form.register('unloadingLocation')} />
            </Field>
            <Field label={t('requests.requestedDeliveryDate')}>
              <Input type="datetime-local" {...form.register('requestedDeliveryDate')} />
            </Field>
            <Field label={t('requests.estimatedArrivalDate')}>
              <Input type="datetime-local" {...form.register('estimatedArrivalDate')} />
            </Field>
            <Field label={t('requests.locationNotes')}>
              <Input {...form.register('locationNotes')} />
            </Field>
            <Field label={t('requests.priority')}>
              <Select {...form.register('priority')}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {enumLabel(t, 'casePriorities', p)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('requests.numberOfTrucks')}>
              <Input
                type="number"
                {...form.register('numberOfTrucks')}
                disabled={!canOverride || !form.watch('vehicleCountOverridden')}
              />
            </Field>
            {canOverride ? (
              <label className="flex items-center gap-2 text-sm font-medium md:col-span-2">
                <input type="checkbox" {...form.register('vehicleCountOverridden')} />
                {t('requests.overrideVehicleCount')}
              </label>
            ) : null}
            <Field label={t('requests.vehicleType')}>
              <Select {...form.register('vehicleType')}>
                {vehicleOptions.map((type) => (
                  <option key={type} value={type}>
                    {enumLabel(t, 'vehicleTypes', type)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('requests.deliveryMethod')}>
              <Select {...form.register('deliveryMethod')}>
                <option value="SINGLE_BATCH">
                  {enumLabel(t, 'deliveryMethods', 'SINGLE_BATCH')}
                </option>
                <option value="PHASED">
                  {enumLabel(t, 'deliveryMethods', 'PHASED')}
                </option>
              </Select>
            </Field>

            <p className="md:col-span-2 text-sm font-bold">{t('requests.sectionAttachments')}</p>
            <Field label={t('requests.attachmentType')}>
              <Select
                value={attachmentType}
                onChange={(e) =>
                  setAttachmentType(
                    e.target.value as (typeof ATTACHMENT_TYPES)[number],
                  )
                }
              >
                {ATTACHMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {enumLabel(t, 'caseAttachmentTypes', type)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('requests.customsFile')}>
              <Input
                type="file"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const uploaded = await filesApi.upload(file);
                    setFileId(uploaded.id);
                    toast.success(t('requests.fileUploaded'));
                  } catch (err) {
                    toast.error(
                      err instanceof Error
                        ? err.message
                        : t('requests.uploadFailed'),
                    );
                  }
                }}
              />
            </Field>
        </div>
      </FormDialog>

      {isLoading ? (
        <LoadingState rows={4} />
      ) : isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : !data?.items?.length ? (
        <EmptyState message={t('requests.noData')} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {(
            data.items as Array<{
              id: string;
              requestNumber: string;
              caseNumber?: string;
              cargoName: string;
              numberOfTrucks: number;
              status: string;
              priority?: string;
              vehicleType?: string;
              pickupLocation?: string;
              destination?: string;
              loadingLocation?: string;
              unloadingLocation?: string;
              cargoCategory?: { nameEn: string; nameAr: string };
            }>
          ).map((request) => (
            <ShipmentCard
              key={request.id}
              id={request.id}
              requestNumber={request.requestNumber}
              caseNumber={request.caseNumber}
              cargoName={
                request.cargoCategory
                  ? `${request.cargoName} · ${categoryLabel(request.cargoCategory)}`
                  : request.cargoName
              }
              numberOfTrucks={request.numberOfTrucks}
              status={request.status}
              priority={request.priority}
              vehicleType={request.vehicleType}
              origin={request.loadingLocation || request.pickupLocation}
              destination={request.unloadingLocation || request.destination}
              actions={
                <>
                  {(request.status === 'DRAFT' ||
                    request.status === 'RETURNED_FOR_REVISION') &&
                  hasRole('ADMIN', 'TRANSPORT_COMPANY', 'INDIVIDUAL_CARRIER') ? (
                    <Button
                      onClick={() =>
                        actionMutation.mutate({
                          id: request.id,
                          action: 'submit',
                        })
                      }
                    >
                      <Send size={16} />
                      {t('requests.submit')}
                    </Button>
                  ) : null}
                  {request.status === 'PENDING' &&
                  hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR') ? (
                    <Button
                      variant="secondary"
                      onClick={() =>
                        actionMutation.mutate({
                          id: request.id,
                          action: 'startReview',
                        })
                      }
                    >
                      {t('requests.startReview')}
                    </Button>
                  ) : null}
                  {(request.status === 'PENDING' ||
                    request.status === 'UNDER_REVIEW') &&
                  hasRole('ADMIN', 'CONTROLLER', 'SUPERVISOR', 'LOGISTICS_OPERATOR') ? (
                    <>
                      <Button
                        onClick={() =>
                          actionMutation.mutate({
                            id: request.id,
                            action: 'approve',
                          })
                        }
                      >
                        <Check size={16} />
                        {t('requests.approve')}
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() =>
                          setReasonDialog({ id: request.id, action: 'reject' })
                        }
                      >
                        <XCircle size={16} />
                        {t('requests.reject')}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setReasonDialog({ id: request.id, action: 'return' })
                        }
                      >
                        <RotateCcw size={16} />
                        {t('requests.return')}
                      </Button>
                    </>
                  ) : null}
                  <Link to={`/queue/${request.id}`}>
                    <Button variant="secondary">
                      <ListOrdered size={16} />
                      {t('requests.queue')}
                    </Button>
                  </Link>
                </>
              }
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!reasonDialog}
        title={
          reasonDialog?.action === 'reject'
            ? t('requests.reject')
            : t('requests.return')
        }
        description={
          reasonDialog?.action === 'reject'
            ? t('requests.rejectionReason')
            : t('requests.returnNote')
        }
        confirmLabel={t('common.confirm')}
        danger={reasonDialog?.action === 'reject'}
        loading={actionMutation.isPending}
        onClose={() => {
          setReasonDialog(null);
          setReasonText('');
        }}
        onConfirm={() => {
          if (!reasonDialog) return;
          if (reasonDialog.action === 'reject' && !reasonText.trim()) {
            toast.error(t('common.reasonRequired'));
            return;
          }
          actionMutation.mutate({
            id: reasonDialog.id,
            action: reasonDialog.action,
            reason: reasonText.trim() || undefined,
          });
          setReasonDialog(null);
          setReasonText('');
        }}
      >
        <Field label={t('common.reason')}>
          <Textarea
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            rows={3}
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
