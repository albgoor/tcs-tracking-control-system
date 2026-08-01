import { Role } from '@prisma/client';

/** Authority roles: case approval + official permits. */
export const AUTHORITY_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.CONTROLLER,
] as const;

/** Intermediary logistics: allocation, queue field ops, document lifecycle. */
export const LOGISTICS_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.LOGISTICS_OPERATOR,
] as const;

/** Ops readers: authority + logistics (broad operational visibility). */
export const OPS_READER_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.CONTROLLER,
  Role.LOGISTICS_OPERATOR,
] as const;

/** Permit mutate (official issuance). */
export const PERMIT_OPS_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.CONTROLLER,
] as const;

/** Document mutate (generate/print/issue/cancel/verify). */
export const DOCUMENT_OPS_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.LOGISTICS_OPERATOR,
] as const;

/** Queue operations board / call-next / suspend. */
export const QUEUE_OPS_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.LOGISTICS_OPERATOR,
] as const;

/** Allocation mutate. */
export const ALLOCATION_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.LOGISTICS_OPERATOR,
  Role.TRANSPORT_COMPANY,
] as const;

/** Queue ops center viewers: ops roles + scoped tenant carriers (board/dashboard/detail/audit). */
export const QUEUE_OPS_VIEW_ROLES = [
  Role.ADMIN,
  Role.SUPERVISOR,
  Role.LOGISTICS_OPERATOR,
  Role.TRANSPORT_COMPANY,
  Role.INDIVIDUAL_CARRIER,
] as const;
