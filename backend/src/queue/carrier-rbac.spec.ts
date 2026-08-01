import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AllocationSource, Role } from '@prisma/client';

/**
 * Pure helpers mirroring production rules for carrier naming / RBAC.
 * Keeps unit tests free of Nest DI while documenting the locked contracts.
 */

export function classifyMigratedRole(input: {
  role: Role | 'DRIVER';
  companyId: string | null;
}): Role {
  if (input.role === Role.DRIVER && input.companyId === null) {
    return Role.INDIVIDUAL_CARRIER;
  }
  return input.role;
}

export function assertRoleCompanyRules(
  role: Role,
  companyId?: string | null,
): void {
  if ((role === Role.TRANSPORT_COMPANY || role === Role.DRIVER) && !companyId) {
    throw new BadRequestException(`companyId is required for ${role} users`);
  }
  if (role === Role.INDIVIDUAL_CARRIER && companyId) {
    throw new BadRequestException(
      'INDIVIDUAL_CARRIER users must not have a companyId',
    );
  }
}

export function computeAllocationSlots(
  numberOfTrucks: number,
  companyRatio: number,
  individualRatio: number,
): { companySlots: number; individualSlots: number } {
  const validInteger = (value: number) =>
    Number.isInteger(value) && value >= 0 && value <= 100;

  if (!validInteger(companyRatio) || !validInteger(individualRatio)) {
    throw new BadRequestException(
      'Allocation ratios must be integers between 0 and 100',
    );
  }
  if (companyRatio + individualRatio !== 100) {
    throw new BadRequestException(
      'ALLOCATION_COMPANY_RATIO and ALLOCATION_INDIVIDUAL_RATIO must sum to 100',
    );
  }

  const companySlots = Math.floor((numberOfTrucks * companyRatio) / 100);
  const individualSlots = numberOfTrucks - companySlots;
  return { companySlots, individualSlots };
}

export function assertCanJoinIndividualQueue(actor: {
  role: Role;
  companyId?: string | null;
}): void {
  if (actor.role !== Role.INDIVIDUAL_CARRIER && actor.role !== Role.ADMIN) {
    throw new ForbiddenException('Only individual carriers can join the queue');
  }
  if (actor.role === Role.INDIVIDUAL_CARRIER && actor.companyId) {
    throw new ForbiddenException(
      'Individual carriers must not be linked to a company',
    );
  }
}

export function assertCompanyAllocationDriver(driver: {
  role: Role;
  companyId: string | null;
  caseCompanyId: string;
}): void {
  if (driver.role !== Role.DRIVER) {
    throw new BadRequestException(
      driver.role === Role.INDIVIDUAL_CARRIER
        ? 'Individual carriers cannot be assigned to company allocation lines'
        : 'Driver user not found',
    );
  }
  if (driver.companyId !== driver.caseCompanyId) {
    throw new BadRequestException('Driver must belong to the case company');
  }
}

export function filterBoardForIndividualCarrier<
  T extends {
    allocationSource: AllocationSource;
    driverUserId: string | null;
    status: string;
  },
>(slots: T[], actorId: string): T[] {
  return slots.filter(
    (s) =>
      s.allocationSource === AllocationSource.INDIVIDUAL &&
      (!s.driverUserId ||
        s.driverUserId === actorId ||
        s.status === 'PENDING_ASSIGNMENT'),
  );
}

describe('Carrier naming / RBAC contracts', () => {
  describe('migration classification', () => {
    it('migrates DRIVER + null companyId only', () => {
      expect(classifyMigratedRole({ role: Role.DRIVER, companyId: null })).toBe(
        Role.INDIVIDUAL_CARRIER,
      );
      expect(
        classifyMigratedRole({
          role: Role.DRIVER,
          companyId: 'company-1',
        }),
      ).toBe(Role.DRIVER);
      expect(
        classifyMigratedRole({
          role: Role.TRANSPORT_COMPANY,
          companyId: null,
        }),
      ).toBe(Role.TRANSPORT_COMPANY);
    });
  });

  describe('70/30 COMPANY/INDIVIDUAL slot creation', () => {
    it('creates remainder-safe integer slots for 10 trucks at 70/30', () => {
      expect(computeAllocationSlots(10, 70, 30)).toEqual({
        companySlots: 7,
        individualSlots: 3,
      });
    });

    it('handles edge cases that do not divide evenly', () => {
      expect(computeAllocationSlots(3, 70, 30)).toEqual({
        companySlots: 2,
        individualSlots: 1,
      });
      expect(computeAllocationSlots(1, 70, 30)).toEqual({
        companySlots: 0,
        individualSlots: 1,
      });
    });

    it('rejects invalid ratios', () => {
      expect(() => computeAllocationSlots(10, 70, 20)).toThrow(
        BadRequestException,
      );
      expect(() => computeAllocationSlots(10, 70.5, 29.5)).toThrow(
        BadRequestException,
      );
      expect(() => computeAllocationSlots(10, -10, 110)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('queue join RBAC', () => {
    it('allows INDIVIDUAL_CARRIER without companyId', () => {
      expect(() =>
        assertCanJoinIndividualQueue({
          role: Role.INDIVIDUAL_CARRIER,
          companyId: null,
        }),
      ).not.toThrow();
    });

    it('denies company DRIVER', () => {
      expect(() =>
        assertCanJoinIndividualQueue({
          role: Role.DRIVER,
          companyId: 'company-1',
        }),
      ).toThrow(ForbiddenException);
    });

    it('denies INDIVIDUAL_CARRIER that still has companyId', () => {
      expect(() =>
        assertCanJoinIndividualQueue({
          role: Role.INDIVIDUAL_CARRIER,
          companyId: 'company-1',
        }),
      ).toThrow(ForbiddenException);
    });
  });

  describe('company allocation eligibility', () => {
    it('accepts company DRIVER for matching company', () => {
      expect(() =>
        assertCompanyAllocationDriver({
          role: Role.DRIVER,
          companyId: 'c1',
          caseCompanyId: 'c1',
        }),
      ).not.toThrow();
    });

    it('rejects INDIVIDUAL_CARRIER on COMPANY lines', () => {
      expect(() =>
        assertCompanyAllocationDriver({
          role: Role.INDIVIDUAL_CARRIER,
          companyId: null,
          caseCompanyId: 'c1',
        }),
      ).toThrow(/Individual carriers cannot be assigned/);
    });
  });

  describe('user role/company validation', () => {
    it('requires companyId for DRIVER and forbids it for INDIVIDUAL_CARRIER', () => {
      expect(() => assertRoleCompanyRules(Role.DRIVER, null)).toThrow(
        BadRequestException,
      );
      expect(() =>
        assertRoleCompanyRules(Role.INDIVIDUAL_CARRIER, 'c1'),
      ).toThrow(BadRequestException);
      expect(() =>
        assertRoleCompanyRules(Role.INDIVIDUAL_CARRIER, null),
      ).not.toThrow();
      expect(() => assertRoleCompanyRules(Role.DRIVER, 'c1')).not.toThrow();
    });
  });

  describe('individual board isolation', () => {
    it('keeps only individual slots visible to the carrier', () => {
      const slots = [
        {
          allocationSource: AllocationSource.COMPANY,
          driverUserId: null,
          status: 'PENDING_ASSIGNMENT',
        },
        {
          allocationSource: AllocationSource.INDIVIDUAL,
          driverUserId: null,
          status: 'PENDING_ASSIGNMENT',
        },
        {
          allocationSource: AllocationSource.INDIVIDUAL,
          driverUserId: 'other',
          status: 'PRELIMINARY',
        },
        {
          allocationSource: AllocationSource.INDIVIDUAL,
          driverUserId: 'me',
          status: 'PRELIMINARY',
        },
      ];

      const filtered = filterBoardForIndividualCarrier(slots, 'me');
      expect(filtered).toHaveLength(2);
      expect(
        filtered.every(
          (s) => s.allocationSource === AllocationSource.INDIVIDUAL,
        ),
      ).toBe(true);
      expect(filtered.some((s) => s.driverUserId === 'other')).toBe(false);
    });
  });
});
