import type { TFunction } from 'i18next';

export function enumLabel(
  t: TFunction,
  group:
    | 'roles'
    | 'statuses'
    | 'vehicleTypes'
    | 'trailerTypes'
    | 'trailerBodyTypes'
    | 'cargoCategories'
    | 'deliveryMethods'
    | 'allocationSources'
    | 'casePriorities'
    | 'caseAttachmentTypes'
    | 'allocationStatuses'
    | 'permitStatuses'
    | 'documentStatuses'
    | 'documentPrintTypes'
    | 'auditActions',
  value?: string | null,
) {
  if (!value) return '—';
  if (group === 'allocationStatuses') {
    return t(`allocationStatuses.${value}`, {
      defaultValue: value.replace(/_/g, ' '),
    });
  }
  if (group === 'permitStatuses') {
    return t(`permitStatuses.${value}`, {
      defaultValue: t(`statuses.${value}`, {
        defaultValue: value.replace(/_/g, ' '),
      }),
    });
  }
  if (group === 'documentStatuses' || group === 'documentPrintTypes') {
    return t(`${group}.${value}`, {
      defaultValue: value.replace(/_/g, ' '),
    });
  }
  return t(`${group}.${value}`, { defaultValue: value.replace(/_/g, ' ') });
}
