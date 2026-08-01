import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { vehiclesApi, companiesApi, queueApi } from '@/services/endpoints';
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
  DetailSection,
  EntityDetailsDrawer,
  FormDialog,
  useOverlaySearchParams,
} from '@/components/overlays';
import {
  useVehicleDetail,
  VehicleAllocationsPanel,
  VehicleDocumentsPanel,
  VehicleHistoryPanel,
  VehicleOverviewPanel,
  VehiclePermitsPanel,
  VehicleQueuePanel,
} from '@/components/vehicles/VehicleDetailContent';
import { StatusBadge } from '@/components/StatusBadge';
import { useAuth } from '@/contexts/useAuth';
import { enumLabel } from '@/utils/enum-labels';
import { Eye, ListOrdered, ListX, Pencil, Plus, Trash2, Truck } from 'lucide-react';

const VEHICLE_TYPES = [
  'TRACTOR_HEAD',
  'TRUCK',
  'FLATBED',
  'TANKER',
  'DUMP_TRUCK',
  'REFRIGERATED',
] as const;

const TRAILER_TYPES = ['TRAILER', 'SEMI_TRAILER'] as const;
const TRAILER_BODY_TYPES = [
  'FLATBED',
  'CLOSED_BOX',
  'REFRIGERATED',
  'TANKER',
  'CAR_CARRIER',
  'DUMP',
  'CONTAINER_CHASSIS',
] as const;

const CURRENT_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from(
  { length: CURRENT_YEAR - 1999 },
  (_, i) => CURRENT_YEAR - i,
);

type CapabilityDefaults = {
  supportsTrailer: boolean;
  supportsSemiTrailer: boolean;
  hazardousCargoAllowed: boolean;
  liquidCargoAllowed: boolean;
  refrigeratedCargoAllowed: boolean;
  oversizedCargoAllowed: boolean;
};

function defaultsForType(
  vehicleType: (typeof VEHICLE_TYPES)[number],
): CapabilityDefaults {
  switch (vehicleType) {
    case 'TRACTOR_HEAD':
      return {
        supportsTrailer: true,
        supportsSemiTrailer: true,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
    case 'TRUCK':
      return {
        supportsTrailer: true,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
    case 'TANKER':
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: true,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
    case 'REFRIGERATED':
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: true,
        oversizedCargoAllowed: false,
      };
    case 'FLATBED':
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: true,
      };
    default:
      return {
        supportsTrailer: false,
        supportsSemiTrailer: false,
        hazardousCargoAllowed: false,
        liquidCargoAllowed: false,
        refrigeratedCargoAllowed: false,
        oversizedCargoAllowed: false,
      };
  }
}

type VehicleRow = {
  id: string;
  plateNumber: string;
  vehicleType: (typeof VEHICLE_TYPES)[number];
  capacityTons?: number | string | null;
  manufactureYear: number;
  status: string;
  queuePositionAt?: string | null;
  queueCancelCount?: number;
  companyId?: string | null;
  company?: { name: string };
  ownerUser?: { fullName: string };
  supportsTrailer?: boolean;
  supportsSemiTrailer?: boolean;
  hazardousCargoAllowed?: boolean;
  liquidCargoAllowed?: boolean;
  refrigeratedCargoAllowed?: boolean;
  oversizedCargoAllowed?: boolean;
  trailer?: {
    id: string;
    trailerNumber: string;
    trailerType: (typeof TRAILER_TYPES)[number];
    bodyType: (typeof TRAILER_BODY_TYPES)[number];
    capacityTons?: number | string | null;
    manufactureYear: number;
    status: string;
  } | null;
};

function buildSchema() {
  const trailerSchema = z.object({
    trailerNumber: z.string().min(1),
    trailerType: z.enum(TRAILER_TYPES),
    bodyType: z.enum(TRAILER_BODY_TYPES),
    capacityTons: z.number().min(0).optional(),
    manufactureYear: z.number().int().min(2000).max(CURRENT_YEAR),
  });

  return z
    .object({
      plateNumber: z.string().min(2),
      vehicleType: z.enum(VEHICLE_TYPES),
      capacityTons: z.number().min(0).optional(),
      manufactureYear: z.number().int().min(2000).max(CURRENT_YEAR),
      companyId: z.string().optional(),
      supportsTrailer: z.boolean(),
      supportsSemiTrailer: z.boolean(),
      hazardousCargoAllowed: z.boolean(),
      liquidCargoAllowed: z.boolean(),
      refrigeratedCargoAllowed: z.boolean(),
      oversizedCargoAllowed: z.boolean(),
      trailer: trailerSchema.optional(),
    })
    .superRefine((data, ctx) => {
      if (!data.supportsTrailer) return;

      if (!data.trailer?.trailerNumber?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['trailer', 'trailerNumber'],
          message: 'Required',
        });
      }

      if (
        data.trailer?.trailerType === 'SEMI_TRAILER' &&
        !data.supportsSemiTrailer
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['trailer', 'trailerType'],
          message: 'Semi-trailer not supported',
        });
      }
    });
}

const vehicleFormSchema = buildSchema();
type FormValues = z.infer<typeof vehicleFormSchema>;

const emptyTrailer = () => ({
  trailerNumber: '',
  trailerType: 'TRAILER' as const,
  bodyType: 'FLATBED' as const,
  capacityTons: undefined as number | undefined,
  manufactureYear: CURRENT_YEAR,
});

const defaultValues = (): FormValues => ({
  plateNumber: '',
  vehicleType: 'TRUCK',
  capacityTons: undefined,
  manufactureYear: CURRENT_YEAR,
  companyId: '',
  ...defaultsForType('TRUCK'),
  trailer: emptyTrailer(),
});

function CapabilityBadges({
  vehicle,
  t,
}: {
  vehicle: VehicleRow;
  t: (key: string) => string;
}) {
  const badges: string[] = [];
  if (vehicle.liquidCargoAllowed) badges.push(t('vehicles.capLiquid'));
  if (vehicle.refrigeratedCargoAllowed) badges.push(t('vehicles.capRefrigerated'));
  if (vehicle.hazardousCargoAllowed) badges.push(t('vehicles.capHazardous'));
  if (vehicle.oversizedCargoAllowed) badges.push(t('vehicles.capOversized'));
  if (vehicle.supportsTrailer) badges.push(t('vehicles.capTrailer'));
  if (!badges.length) return <span className="text-(--text-subtle)">—</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {badges.map((label) => (
        <span
          key={label}
          className="rounded-md bg-(--surface-muted) px-1.5 py-0.5 text-[10px] font-semibold text-(--text-muted)"
        >
          {label}
        </span>
      ))}
    </div>
  );
}

export function VehiclesPage() {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [liquidFilter, setLiquidFilter] = useState('');
  const [refrigeratedFilter, setRefrigeratedFilter] = useState('');
  const [hazardousFilter, setHazardousFilter] = useState('');
  const [oversizedFilter, setOversizedFilter] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const overlay = useOverlaySearchParams();
  const isCreate = overlay.mode === 'create';
  const isEdit = overlay.mode === 'edit';
  const isView = overlay.mode === 'view';
  const formOpen = isCreate || isEdit;
  const editingId = isEdit ? overlay.id : null;
  const canWrite = hasRole(
    'ADMIN',
    'SUPERVISOR',
    'TRANSPORT_COMPANY',
    'INDIVIDUAL_CARRIER',
  );
  const canDelete = hasRole('ADMIN', 'SUPERVISOR');
  const canQueue = hasRole('INDIVIDUAL_CARRIER');

  const listParams = useMemo(() => {
    const params: Record<string, string | number | boolean> = {
      search,
      page: 1,
      limit: 50,
    };
    if (vehicleTypeFilter) params.vehicleType = vehicleTypeFilter;
    if (statusFilter) params.status = statusFilter;
    if (availabilityFilter) params.availability = availabilityFilter;
    if (liquidFilter) params.liquidCargoAllowed = liquidFilter === 'true';
    if (refrigeratedFilter)
      params.refrigeratedCargoAllowed = refrigeratedFilter === 'true';
    if (hazardousFilter) params.hazardousCargoAllowed = hazardousFilter === 'true';
    if (oversizedFilter) params.oversizedCargoAllowed = oversizedFilter === 'true';
    return params;
  }, [
    search,
    vehicleTypeFilter,
    statusFilter,
    availabilityFilter,
    liquidFilter,
    refrigeratedFilter,
    hazardousFilter,
    oversizedFilter,
  ]);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['vehicles', listParams],
    queryFn: () => vehiclesApi.list(listParams),
  });
  const companies = useQuery({
    queryKey: ['companies-options'],
    queryFn: () => companiesApi.list({ page: 1, limit: 100 }),
    enabled: hasRole('ADMIN', 'SUPERVISOR'),
  });

  const form = useForm<FormValues>({
    resolver: zodResolver(vehicleFormSchema),
    defaultValues: defaultValues(),
  });

  const vehicleType = useWatch({ control: form.control, name: 'vehicleType' });
  const supportsTrailer = useWatch({
    control: form.control,
    name: 'supportsTrailer',
  });
  const supportsSemiTrailer = useWatch({
    control: form.control,
    name: 'supportsSemiTrailer',
  });

  useEffect(() => {
    if (editingId) return;
    const caps = defaultsForType(vehicleType);
    form.setValue('supportsTrailer', caps.supportsTrailer);
    form.setValue('supportsSemiTrailer', caps.supportsSemiTrailer);
    form.setValue('hazardousCargoAllowed', caps.hazardousCargoAllowed);
    form.setValue('liquidCargoAllowed', caps.liquidCargoAllowed);
    form.setValue('refrigeratedCargoAllowed', caps.refrigeratedCargoAllowed);
    form.setValue('oversizedCargoAllowed', caps.oversizedCargoAllowed);
  }, [vehicleType, editingId, form]);

  useEffect(() => {
    if (!supportsSemiTrailer) {
      const trailerType = form.getValues('trailer.trailerType');
      if (trailerType === 'SEMI_TRAILER') {
        form.setValue('trailer.trailerType', 'TRAILER');
      }
    }
  }, [supportsSemiTrailer, form]);

  const closeForm = () => {
    overlay.close();
    form.reset(defaultValues());
  };

  const openCreate = () => {
    form.reset(defaultValues());
    overlay.openCreate();
  };

  const openEdit = (vehicle: VehicleRow) => {
    const caps = defaultsForType(vehicle.vehicleType);
    form.reset({
      plateNumber: vehicle.plateNumber,
      vehicleType: vehicle.vehicleType,
      capacityTons:
        vehicle.capacityTons === null || vehicle.capacityTons === undefined
          ? undefined
          : Number(vehicle.capacityTons),
      manufactureYear: vehicle.manufactureYear || CURRENT_YEAR,
      companyId: vehicle.companyId || '',
      supportsTrailer: vehicle.supportsTrailer ?? caps.supportsTrailer,
      supportsSemiTrailer:
        vehicle.supportsSemiTrailer ?? caps.supportsSemiTrailer,
      hazardousCargoAllowed:
        vehicle.hazardousCargoAllowed ?? caps.hazardousCargoAllowed,
      liquidCargoAllowed: vehicle.liquidCargoAllowed ?? caps.liquidCargoAllowed,
      refrigeratedCargoAllowed:
        vehicle.refrigeratedCargoAllowed ?? caps.refrigeratedCargoAllowed,
      oversizedCargoAllowed:
        vehicle.oversizedCargoAllowed ?? caps.oversizedCargoAllowed,
      trailer: vehicle.trailer
        ? {
            trailerNumber: vehicle.trailer.trailerNumber,
            trailerType: vehicle.trailer.trailerType,
            bodyType: vehicle.trailer.bodyType,
            capacityTons:
              vehicle.trailer.capacityTons === null ||
              vehicle.trailer.capacityTons === undefined
                ? undefined
                : Number(vehicle.trailer.capacityTons),
            manufactureYear: vehicle.trailer.manufactureYear || CURRENT_YEAR,
          }
        : emptyTrailer(),
    });
    overlay.openEdit(vehicle.id);
  };

  const toPayload = (values: FormValues) => {
    const base = {
      plateNumber: values.plateNumber,
      vehicleType: values.vehicleType,
      capacityTons: values.capacityTons,
      manufactureYear: values.manufactureYear,
      supportsTrailer: values.supportsTrailer,
      supportsSemiTrailer: values.supportsSemiTrailer,
      hazardousCargoAllowed: values.hazardousCargoAllowed,
      liquidCargoAllowed: values.liquidCargoAllowed,
      refrigeratedCargoAllowed: values.refrigeratedCargoAllowed,
      oversizedCargoAllowed: values.oversizedCargoAllowed,
      ...(values.companyId ? { companyId: values.companyId } : {}),
    };

    if (values.supportsTrailer && values.trailer?.trailerNumber) {
      return {
        ...base,
        trailer: {
          trailerNumber: values.trailer.trailerNumber,
          trailerType: values.trailer.trailerType,
          bodyType: values.trailer.bodyType,
          capacityTons: values.trailer.capacityTons,
          manufactureYear: values.trailer.manufactureYear,
        },
      };
    }

    return editingId ? { ...base, trailer: null } : base;
  };

  const saveMutation = useMutation({
    mutationFn: (values: FormValues) => {
      const payload = toPayload(values);
      return editingId
        ? vehiclesApi.update(editingId, payload)
        : vehiclesApi.create(payload);
    },
    onSuccess: () => {
      toast.success(
        editingId ? t('vehicles.updated') : t('vehicles.created'),
      );
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      closeForm();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => vehiclesApi.remove(id),
    onSuccess: () => {
      toast.success(t('vehicles.deleted'));
      qc.invalidateQueries({ queryKey: ['vehicles'] });
      setDeleteId(null);
      if (editingId) closeForm();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const enrollMutation = useMutation({
    mutationFn: (vehicleId: string) => queueApi.enroll(vehicleId),
    onSuccess: () => {
      toast.success(t('queue.enrolled'));
      qc.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const leaveMutation = useMutation({
    mutationFn: (vehicleId: string) => queueApi.leave(vehicleId),
    onSuccess: () => {
      toast.success(t('queue.leftQueue'));
      qc.invalidateQueries({ queryKey: ['vehicles'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const items = (data?.items as VehicleRow[] | undefined) || [];

  useEffect(() => {
    if (!isEdit || !overlay.id || !items.length) return;
    const match = items.find((i) => i.id === overlay.id);
    if (!match) return;
    const currentPlate = form.getValues('plateNumber');
    if (currentPlate === match.plateNumber) return;
    openEdit(match);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hydrate once from URL
  }, [isEdit, overlay.id, items]);

  const allowedTrailerTypes = supportsSemiTrailer
    ? TRAILER_TYPES
    : (['TRAILER'] as const);

  return (
    <div>
      <PageHeader
        title={t('vehicles.title')}
        description={t('vehicles.description')}
        actions={
          canWrite ? (
            <Button onClick={openCreate}>
              <Plus size={17} />
              {t('vehicles.new')}
            </Button>
          ) : null
        }
      />

      <div className="mb-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <SearchInput
          className="mb-0 md:col-span-2"
          value={search}
          onChange={setSearch}
          placeholder={t('vehicles.search')}
        />
        <Select
          value={vehicleTypeFilter}
          onChange={(e) => setVehicleTypeFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterAllTypes')}</option>
          {VEHICLE_TYPES.map((type) => (
            <option key={type} value={type}>
              {enumLabel(t, 'vehicleTypes', type)}
            </option>
          ))}
        </Select>
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterAllStatuses')}</option>
          <option value="ACTIVE">{t('statuses.ACTIVE')}</option>
          <option value="INACTIVE">{t('statuses.INACTIVE')}</option>
          <option value="MAINTENANCE">{t('statuses.MAINTENANCE')}</option>
        </Select>
        <Select
          value={availabilityFilter}
          onChange={(e) => setAvailabilityFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterAnyAvailability')}</option>
          <option value="AVAILABLE">{t('vehicles.available')}</option>
          <option value="ASSIGNED">{t('vehicles.assigned')}</option>
        </Select>
        <Select
          value={liquidFilter}
          onChange={(e) => setLiquidFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterLiquidAny')}</option>
          <option value="true">{t('vehicles.capLiquid')}</option>
        </Select>
        <Select
          value={refrigeratedFilter}
          onChange={(e) => setRefrigeratedFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterFridgeAny')}</option>
          <option value="true">{t('vehicles.capRefrigerated')}</option>
        </Select>
        <Select
          value={hazardousFilter}
          onChange={(e) => setHazardousFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterHazardAny')}</option>
          <option value="true">{t('vehicles.capHazardous')}</option>
        </Select>
        <Select
          value={oversizedFilter}
          onChange={(e) => setOversizedFilter(e.target.value)}
        >
          <option value="">{t('vehicles.filterOversizeAny')}</option>
          <option value="true">{t('vehicles.capOversized')}</option>
        </Select>
      </div>

      <FormDialog
        open={formOpen && canWrite}
        title={editingId ? t('vehicles.edit') : t('vehicles.new')}
        onClose={closeForm}
        onSubmit={form.handleSubmit((v) => saveMutation.mutate(v))}
        loading={saveMutation.isPending}
        dirty={form.formState.isDirty}
        submitLabel={editingId ? t('common.save') : t('vehicles.create')}
        size="xl"
      >
        <div className="grid gap-5 md:grid-cols-2">
            <Field label={t('vehicles.plateNumber')}>
              <Input {...form.register('plateNumber')} dir="ltr" />
            </Field>
            <Field label={t('vehicles.vehicleType')}>
              <Select {...form.register('vehicleType')}>
                {VEHICLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {enumLabel(t, 'vehicleTypes', type)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('vehicles.capacity')}>
              <Input
                type="number"
                step="0.01"
                {...form.register('capacityTons', {
                  setValueAs: (v) =>
                    v === '' || v === null || v === undefined
                      ? undefined
                      : Number(v),
                })}
              />
            </Field>
            <Field label={t('vehicles.manufactureYear')}>
              <Select
                {...form.register('manufactureYear', { valueAsNumber: true })}
              >
                {YEAR_OPTIONS.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </Select>
            </Field>
            {hasRole('ADMIN', 'SUPERVISOR') ? (
              <Field label={t('common.company')}>
                <Select {...form.register('companyId')}>
                  <option value="">—</option>
                  {(
                    (companies.data?.items as Array<{
                      id: string;
                      name: string;
                    }>) || []
                  ).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}

            <div className="md:col-span-2 grid gap-3 rounded-2xl border border-(--border) bg-(--surface-muted) p-4 md:grid-cols-3">
              <p className="md:col-span-3 text-sm font-bold text-(--text)">
                {t('vehicles.capabilities')}
              </p>
              {(
                [
                  ['supportsTrailer', t('vehicles.supportsTrailer')],
                  ['supportsSemiTrailer', t('vehicles.supportsSemiTrailer')],
                  ['liquidCargoAllowed', t('vehicles.capLiquid')],
                  ['refrigeratedCargoAllowed', t('vehicles.capRefrigerated')],
                  ['hazardousCargoAllowed', t('vehicles.capHazardous')],
                  ['oversizedCargoAllowed', t('vehicles.capOversized')],
                ] as const
              ).map(([name, label]) => (
                <label
                  key={name}
                  className="flex items-center gap-2 text-sm font-medium text-(--text)"
                >
                  <input type="checkbox" {...form.register(name)} />
                  {label}
                </label>
              ))}
            </div>

            {supportsTrailer ? (
              <div className="md:col-span-2 grid gap-5 rounded-2xl border border-(--border) bg-(--surface-muted) p-4 md:grid-cols-2">
                <p className="md:col-span-2 text-sm font-bold text-(--text)">
                  {t('vehicles.trailerSection')}
                </p>
                <Field label={t('vehicles.trailerNumber')}>
                  <Input
                    {...form.register('trailer.trailerNumber')}
                    dir="ltr"
                  />
                </Field>
                <Field label={t('vehicles.trailerType')}>
                  <Select {...form.register('trailer.trailerType')}>
                    {allowedTrailerTypes.map((type) => (
                      <option key={type} value={type}>
                        {enumLabel(t, 'trailerTypes', type)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('vehicles.bodyType')}>
                  <Select {...form.register('trailer.bodyType')}>
                    {TRAILER_BODY_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {enumLabel(t, 'trailerBodyTypes', type)}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('vehicles.trailerCapacity')}>
                  <Input
                    type="number"
                    step="0.01"
                    {...form.register('trailer.capacityTons', {
                      setValueAs: (v) =>
                        v === '' || v === null || v === undefined
                          ? undefined
                          : Number(v),
                    })}
                  />
                </Field>
                <Field label={t('vehicles.trailerManufactureYear')}>
                  <Select
                    {...form.register('trailer.manufactureYear', {
                      valueAsNumber: true,
                    })}
                  >
                    {YEAR_OPTIONS.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            ) : null}
        </div>
      </FormDialog>

      {isLoading ? (
        <LoadingState rows={6} />
      ) : isError ? (
        <ErrorState
          message={t('common.loadError')}
          onRetry={() => refetch()}
          retryLabel={t('common.retry')}
        />
      ) : !items.length ? (
        <EmptyState message={t('vehicles.noData')} />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>{t('vehicles.plate')}</Th>
              <Th>{t('common.type')}</Th>
              <Th>{t('vehicles.capabilities')}</Th>
              <Th>{t('vehicles.trailer')}</Th>
              <Th>{t('vehicles.manufactureYear')}</Th>
              <Th>{t('common.owner')}</Th>
              <Th>{t('common.status')}</Th>
              {canWrite || canDelete || canQueue ? (
                <Th>{t('common.actions')}</Th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {items.map((v) => (
              <Tr key={v.id}>
                <Td>
                  <div className="flex items-center gap-3">
                    <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-(--success-soft) text-(--success)">
                      <Truck size={20} />
                    </div>
                    <div>
                      <button
                        type="button"
                        className="font-black tracking-wide text-(--text) hover:text-(--accent) hover:underline"
                        dir="ltr"
                        onClick={() => overlay.openView(v.id)}
                      >
                        {v.plateNumber}
                      </button>
                      {canQueue && v.queuePositionAt ? (
                        <div className="text-xs text-(--text-muted)">
                          {t('queue.inStandingQueue')}
                          {typeof v.queueCancelCount === 'number' &&
                          v.queueCancelCount > 0
                            ? ` · ${t('queue.cancels')}: ${v.queueCancelCount}`
                            : ''}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </Td>
                <Td>{enumLabel(t, 'vehicleTypes', v.vehicleType)}</Td>
                <Td>
                  <CapabilityBadges vehicle={v} t={t} />
                </Td>
                <Td>
                  {v.trailer ? (
                    <div className="space-y-0.5">
                      <div className="font-semibold" dir="ltr">
                        {v.trailer.trailerNumber}
                      </div>
                      <div className="text-xs text-(--text-muted)">
                        {enumLabel(t, 'trailerTypes', v.trailer.trailerType)} ·{' '}
                        {enumLabel(t, 'trailerBodyTypes', v.trailer.bodyType)}
                      </div>
                    </div>
                  ) : (
                    '—'
                  )}
                </Td>
                <Td>{v.manufactureYear || '—'}</Td>
                <Td>{v.company?.name || v.ownerUser?.fullName || '—'}</Td>
                <Td>
                  <StatusBadge status={v.status} />
                </Td>
                {canWrite || canDelete || canQueue ? (
                  <Td>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => overlay.openView(v.id)}
                      >
                        <Eye size={16} />
                        {t('common.view')}
                      </Button>
                      {canWrite ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => openEdit(v)}
                        >
                          <Pencil size={16} />
                          {t('common.edit')}
                        </Button>
                      ) : null}
                      {canQueue && !v.queuePositionAt ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => enrollMutation.mutate(v.id)}
                        >
                          <ListOrdered size={16} />
                          {t('queue.enroll')}
                        </Button>
                      ) : null}
                      {canQueue && v.queuePositionAt ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => leaveMutation.mutate(v.id)}
                        >
                          <ListX size={16} />
                          {t('queue.leave')}
                        </Button>
                      ) : null}
                      {canDelete ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => setDeleteId(v.id)}
                        >
                          <Trash2 size={16} />
                          {t('common.delete')}
                        </Button>
                      ) : null}
                    </div>
                  </Td>
                ) : null}
              </Tr>
            ))}
          </tbody>
        </TableShell>
      )}

      <ConfirmDialog
        open={!!deleteId}
        title={t('common.confirmDelete')}
        description={t('vehicles.confirmDelete')}
        confirmLabel={t('common.delete')}
        danger
        loading={deleteMutation.isPending}
        onClose={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deleteMutation.mutate(deleteId);
        }}
      />

      <VehicleDetailsOverlay
        open={isView && !!overlay.id}
        vehicleId={overlay.id}
        tab={overlay.tab}
        onTabChange={overlay.setTab}
        onClose={overlay.close}
        onEdit={(row) => {
          const match = items.find((i) => i.id === row);
          if (match) openEdit(match);
          else overlay.openEdit(row);
        }}
        canWrite={canWrite}
      />
    </div>
  );
}

function VehicleDetailsOverlay({
  open,
  vehicleId,
  tab,
  onTabChange,
  onClose,
  onEdit,
  canWrite,
}: {
  open: boolean;
  vehicleId: string | null;
  tab?: string;
  onTabChange: (tab: string) => void;
  onClose: () => void;
  onEdit: (id: string) => void;
  canWrite: boolean;
}) {
  const { t } = useTranslation();
  const id = vehicleId ?? '';
  const {
    vehicleQuery,
    summaryQuery,
    historyQuery,
    permitsQuery,
    documentsQuery,
    queueQuery,
    allocationsQuery,
  } = useVehicleDetail(id, open && Boolean(id));

  const vehicle = vehicleQuery.data;
  const events =
    (historyQuery.data?.items as Array<{
      id: string;
      eventType: string;
      eventTitle?: string;
      title?: string;
      occurredAt: string;
    }> | undefined) ?? [];

  return (
    <EntityDetailsDrawer
      open={open}
      title={vehicle?.plateNumber ?? t('vehicles.title')}
      description={t('vehicleHistory.description')}
      onClose={onClose}
      activeTab={tab ?? 'overview'}
      onTabChange={onTabChange}
      size="xl"
      footer={
        canWrite && vehicle ? (
          <Button variant="secondary" onClick={() => onEdit(vehicle.id)}>
            <Pencil size={16} />
            {t('common.edit')}
          </Button>
        ) : null
      }
      tabs={[
        {
          id: 'overview',
          label: t('overlay.overview'),
          content: vehicle ? (
            <VehicleOverviewPanel vehicle={vehicle} summary={summaryQuery.data} />
          ) : (
            <LoadingState rows={4} />
          ),
        },
        {
          id: 'history',
          label: t('overlay.history'),
          content: (
            <DetailSection title={t('vehicleHistory.timeline')}>
              <VehicleHistoryPanel
                events={events}
                loading={historyQuery.isLoading}
              />
            </DetailSection>
          ),
        },
        {
          id: 'permits',
          label: t('overlay.permits'),
          content: (
            <VehiclePermitsPanel
              permits={permitsQuery.data?.items ?? []}
              loading={permitsQuery.isLoading}
            />
          ),
        },
        {
          id: 'documents',
          label: t('overlay.documents'),
          content: (
            <VehicleDocumentsPanel
              documents={documentsQuery.data?.items ?? []}
              loading={documentsQuery.isLoading}
            />
          ),
        },
        {
          id: 'queue',
          label: t('vehicleHistory.queueHistory'),
          content: (
            <VehicleQueuePanel
              entries={queueQuery.data?.entries ?? []}
              offers={queueQuery.data?.offers ?? []}
              loading={queueQuery.isLoading}
            />
          ),
        },
        {
          id: 'allocations',
          label: t('vehicleHistory.allocations'),
          content: (
            <VehicleAllocationsPanel
              allocations={allocationsQuery.data?.allocations ?? []}
              loading={allocationsQuery.isLoading}
            />
          ),
        },
      ]}
    />
  );
}
