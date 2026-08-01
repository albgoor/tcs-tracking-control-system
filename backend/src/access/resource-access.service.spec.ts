import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '@prisma/client';
import { ResourceAccessService } from './resource-access.service';
import {
  DOCUMENT_OPS_ROLES,
  PERMIT_OPS_ROLES,
  QUEUE_OPS_ROLES,
} from './role-groups';

describe('Phase 09 role groups', () => {
  it('keeps permit ops on authority roles only', () => {
    expect(PERMIT_OPS_ROLES).toEqual(
      expect.arrayContaining([
        Role.ADMIN,
        Role.SUPERVISOR,
        Role.CONTROLLER,
      ]),
    );
    expect(PERMIT_OPS_ROLES).not.toContain(Role.LOGISTICS_OPERATOR);
    expect(PERMIT_OPS_ROLES).not.toContain(Role.TRANSPORT_COMPANY);
  });

  it('gives document and queue ops to logistics, not CONTROLLER', () => {
    expect(DOCUMENT_OPS_ROLES).toContain(Role.LOGISTICS_OPERATOR);
    expect(DOCUMENT_OPS_ROLES).not.toContain(Role.CONTROLLER);
    expect(QUEUE_OPS_ROLES).toContain(Role.LOGISTICS_OPERATOR);
    expect(QUEUE_OPS_ROLES).not.toContain(Role.CONTROLLER);
    expect(QUEUE_OPS_ROLES).not.toContain(Role.TRANSPORT_COMPANY);
  });
});

describe('ResourceAccessService tenant builders', () => {
  const prisma = {
    vehicle: { findFirst: jest.fn() },
    requestVehicleSlot: { findFirst: jest.fn() },
    transportRequest: { findFirst: jest.fn() },
    queueEntry: { findFirst: jest.fn() },
    permit: { findUnique: jest.fn() },
    transportDocument: { findUnique: jest.fn() },
    user: { findFirst: jest.fn() },
  };
  const access = new ResourceAccessService(prisma as never);

  it('locks vehicle list to company for TRANSPORT_COMPANY and ignores foreign companyId', () => {
    const where = access.vehicleListWhere(
      {
        id: 'u1',
        email: 'c@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: 'co-a',
      },
      { companyId: 'co-b' },
    );
    expect(where).toEqual({ companyId: 'co-a', deletedAt: null });
  });

  it('locks IC vehicles to ownerUserId', () => {
    const where = access.vehicleListWhere({
      id: 'ic1',
      email: 'ic@t.com',
      role: Role.INDIVIDUAL_CARRIER,
      companyId: null,
    });
    expect(where).toEqual({ ownerUserId: 'ic1', deletedAt: null });
  });

  it('forbids DRIVER fleet listing', () => {
    expect(() =>
      access.vehicleListWhere({
        id: 'd1',
        email: 'd@t.com',
        role: Role.DRIVER,
        companyId: 'co-a',
      }),
    ).toThrow(ForbiddenException);
  });

  it('scopes IC cases by creator/involvement without companyId override', () => {
    const where = access.caseListWhere(
      {
        id: 'ic1',
        email: 'ic@t.com',
        role: Role.INDIVIDUAL_CARRIER,
      },
      { companyId: 'co-hack' },
    );
    expect(where).toMatchObject({
      deletedAt: null,
      OR: expect.any(Array),
    });
    expect(where).not.toMatchObject({ companyId: 'co-hack' });
  });

  it('scopes company list to own company for TRANSPORT_COMPANY', () => {
    expect(
      access.companyListWhere({
        id: 'u1',
        email: 'c@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: 'co-a',
      }),
    ).toEqual({ id: 'co-a', deletedAt: null });
  });

  it('assertCanManageQueueOps allows logistics only', () => {
    expect(() =>
      access.assertCanManageQueueOps({
        id: '1',
        email: 'a',
        role: Role.LOGISTICS_OPERATOR,
      }),
    ).not.toThrow();
    expect(() =>
      access.assertCanManageQueueOps({
        id: '1',
        email: 'a',
        role: Role.CONTROLLER,
      }),
    ).toThrow(ForbiddenException);
  });

  it('assertCanMutatePermit denies logistics operator', () => {
    expect(() =>
      access.assertCanMutatePermit({
        id: '1',
        email: 'a',
        role: Role.LOGISTICS_OPERATOR,
      }),
    ).toThrow(ForbiddenException);
    expect(() =>
      access.assertCanMutatePermit({
        id: '1',
        email: 'a',
        role: Role.CONTROLLER,
      }),
    ).not.toThrow();
  });

  it('assertCanViewCompany hides foreign companies from TC', async () => {
    await expect(
      access.assertCanViewCompany('co-b', {
        id: 'u1',
        email: 'c@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: 'co-a',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('Phase 10 queue ops center access', () => {
  const prisma = {
    vehicle: { findFirst: jest.fn() },
    requestVehicleSlot: { findFirst: jest.fn() },
    transportRequest: { findFirst: jest.fn() },
    queueEntry: { findFirst: jest.fn() },
    permit: { findUnique: jest.fn() },
    transportDocument: { findUnique: jest.fn() },
    user: { findFirst: jest.fn() },
  };
  const access = new ResourceAccessService(prisma as never);

  it('canViewQueueOpsCenter allows logistics roles, TC, and IC', () => {
    expect(
      access.canViewQueueOpsCenter({
        id: '1',
        email: 'a',
        role: Role.LOGISTICS_OPERATOR,
      }),
    ).toBe(true);
    expect(
      access.canViewQueueOpsCenter({
        id: '1',
        email: 'a',
        role: Role.TRANSPORT_COMPANY,
        companyId: 'co-a',
      }),
    ).toBe(true);
    expect(
      access.canViewQueueOpsCenter({
        id: '1',
        email: 'a',
        role: Role.INDIVIDUAL_CARRIER,
      }),
    ).toBe(true);
    expect(
      access.canViewQueueOpsCenter({ id: '1', email: 'a', role: Role.DRIVER }),
    ).toBe(false);
    expect(
      access.canViewQueueOpsCenter({
        id: '1',
        email: 'a',
        role: Role.CONTROLLER,
      }),
    ).toBe(false);
  });

  it('assertCanViewQueueOpsCenter throws for DRIVER/CONTROLLER', () => {
    expect(() =>
      access.assertCanViewQueueOpsCenter({
        id: '1',
        email: 'a',
        role: Role.DRIVER,
      }),
    ).toThrow(ForbiddenException);
    expect(() =>
      access.assertCanViewQueueOpsCenter({
        id: '1',
        email: 'a',
        role: Role.ADMIN,
      }),
    ).not.toThrow();
  });

  it('queueOpsListScope returns null (unscoped) for ADMIN/SUPERVISOR/LOGISTICS_OPERATOR', () => {
    expect(
      access.queueOpsListScope({ id: '1', email: 'a', role: Role.ADMIN }),
    ).toBeNull();
    expect(
      access.queueOpsListScope({ id: '1', email: 'a', role: Role.SUPERVISOR }),
    ).toBeNull();
    expect(
      access.queueOpsListScope({
        id: '1',
        email: 'a',
        role: Role.LOGISTICS_OPERATOR,
      }),
    ).toBeNull();
  });

  it('queueOpsListScope scopes TRANSPORT_COMPANY to own companyId', () => {
    expect(
      access.queueOpsListScope({
        id: 'u1',
        email: 'c@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: 'co-a',
      }),
    ).toEqual({ companyId: 'co-a' });
  });

  it('queueOpsListScope throws for TRANSPORT_COMPANY missing companyId', () => {
    expect(() =>
      access.queueOpsListScope({
        id: 'u1',
        email: 'c@t.com',
        role: Role.TRANSPORT_COMPANY,
        companyId: null,
      }),
    ).toThrow(ForbiddenException);
  });

  it('queueOpsListScope scopes INDIVIDUAL_CARRIER to own owner/driver id', () => {
    expect(
      access.queueOpsListScope({
        id: 'ic1',
        email: 'ic@t.com',
        role: Role.INDIVIDUAL_CARRIER,
      }),
    ).toEqual({ ownerUserId: 'ic1', driverUserId: 'ic1' });
  });

  it('queueOpsListScope forbids DRIVER and CONTROLLER', () => {
    expect(() =>
      access.queueOpsListScope({ id: 'd1', email: 'd@t.com', role: Role.DRIVER }),
    ).toThrow(ForbiddenException);
    expect(() =>
      access.queueOpsListScope({
        id: 'c1',
        email: 'c@t.com',
        role: Role.CONTROLLER,
      }),
    ).toThrow(ForbiddenException);
  });
});
