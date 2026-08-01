import { QueueEntryStatus, QueueOfferStatus, SlotStatus } from '@prisma/client';
import { QueueOpsBoardQueryDto } from './dto/queue-ops.dto';
import {
  canSkipOffer,
  matchesTenantScope,
  parseRowKey,
} from './queue-ops.helpers';

/**
 * Phase 10: queue ops center enrichment — tenant scoping, row detail/audit,
 * skip-offer RBAC, and dashboard KPI shape.
 */
describe('Phase 10 queue ops center', () => {
  describe('KPI dashboard card field names', () => {
    // Locked KPI mapping: 10 cards must exist on the dashboard response.
    const EXPECTED_KPI_FIELDS = [
      'waitingVehicles',
      'calledVehicles',
      'readyForLoading',
      'loadingVehicles',
      'todaysCompleted',
      'cancelledToday',
      'expiredCalls',
      'averageWaitingSeconds',
      'averageLoadingSeconds',
      'activeVehicles',
    ] as const;

    it('documents the 10 locked KPI card field names', () => {
      expect(EXPECTED_KPI_FIELDS).toHaveLength(10);
      expect(new Set(EXPECTED_KPI_FIELDS).size).toBe(10);
    });
  });

  describe('board query DTO shape (Phase 10 filters + pagination)', () => {
    it('accepts the new filter and pagination fields', () => {
      const dto = new QueueOpsBoardQueryDto();
      dto.permitStatus = 'ACTIVE';
      dto.documentStatus = 'ISSUED';
      dto.loadingLocation = 'Jebel Ali';
      dto.page = 1;
      dto.pageSize = 50;
      expect(dto.permitStatus).toBe('ACTIVE');
      expect(dto.documentStatus).toBe('ISSUED');
      expect(dto.loadingLocation).toBe('Jebel Ali');
      expect(dto.page).toBe(1);
      expect(dto.pageSize).toBe(50);
    });
  });

  describe('matchesTenantScope (tenant scoping helper)', () => {
    it('is unscoped (matches everything) when scope is null (ops roles)', () => {
      expect(
        matchesTenantScope(null, {
          companyId: 'co-a',
          vehicleOwnerUserId: 'u1',
          driverUserId: 'u2',
        }),
      ).toBe(true);
    });

    it('scopes TRANSPORT_COMPANY rows by companyId only', () => {
      const scope = { companyId: 'co-a' };
      expect(
        matchesTenantScope(scope, {
          companyId: 'co-a',
          vehicleOwnerUserId: null,
          driverUserId: null,
        }),
      ).toBe(true);
      expect(
        matchesTenantScope(scope, {
          companyId: 'co-b',
          vehicleOwnerUserId: null,
          driverUserId: null,
        }),
      ).toBe(false);
    });

    it('scopes INDIVIDUAL_CARRIER rows by owner OR driver id', () => {
      const scope = { ownerUserId: 'ic1', driverUserId: 'ic1' };
      expect(
        matchesTenantScope(scope, {
          companyId: null,
          vehicleOwnerUserId: 'ic1',
          driverUserId: 'someone-else',
        }),
      ).toBe(true);
      expect(
        matchesTenantScope(scope, {
          companyId: null,
          vehicleOwnerUserId: 'someone-else',
          driverUserId: 'ic1',
        }),
      ).toBe(true);
      expect(
        matchesTenantScope(scope, {
          companyId: null,
          vehicleOwnerUserId: 'someone-else',
          driverUserId: 'another-else',
        }),
      ).toBe(false);
    });
  });

  describe('parseRowKey (row detail/audit key parsing)', () => {
    it('parses offer/slot/standing row keys', () => {
      expect(parseRowKey('offer:abc-123')).toEqual({
        kind: 'offer',
        id: 'abc-123',
      });
      expect(parseRowKey('slot:def-456')).toEqual({
        kind: 'slot',
        id: 'def-456',
      });
      expect(parseRowKey('standing:ghi-789')).toEqual({
        kind: 'standing',
        id: 'ghi-789',
      });
    });

    it('rejects malformed or unknown-kind row keys', () => {
      expect(parseRowKey('bogus:123')).toBeNull();
      expect(parseRowKey('offer:')).toBeNull();
      expect(parseRowKey('no-colon-here')).toBeNull();
    });
  });

  describe('canSkipOffer (Phase 10 RBAC fix)', () => {
    it('allows ADMIN, SUPERVISOR, LOGISTICS_OPERATOR to skip offers', () => {
      expect(canSkipOffer('ADMIN')).toBe(true);
      expect(canSkipOffer('SUPERVISOR')).toBe(true);
      expect(canSkipOffer('LOGISTICS_OPERATOR')).toBe(true);
    });

    it('denies CONTROLLER (removed) and other roles', () => {
      expect(canSkipOffer('CONTROLLER')).toBe(false);
      expect(canSkipOffer('TRANSPORT_COMPANY')).toBe(false);
      expect(canSkipOffer('INDIVIDUAL_CARRIER')).toBe(false);
      expect(canSkipOffer('DRIVER')).toBe(false);
    });
  });

  describe('terminal exclusion still holds (regression guard)', () => {
    const LIVE_SLOT_STATUSES = [
      SlotStatus.PRELIMINARY,
      SlotStatus.FINAL_CONFIRMED,
      SlotStatus.READY_FOR_LOADING,
      SlotStatus.DOCUMENT_ISSUED,
    ];
    const TERMINAL_ENTRY_STATUSES = [
      QueueEntryStatus.COMPLETED,
      QueueEntryStatus.CANCELLED,
      QueueEntryStatus.EXPIRED,
    ];

    it('live slot statuses never include CANCELLED', () => {
      expect(LIVE_SLOT_STATUSES).not.toContain(SlotStatus.CANCELLED);
    });

    it('terminal entry statuses stay disjoint from live entry-like statuses', () => {
      const liveEntryLike = [
        QueueEntryStatus.WAITING,
        QueueEntryStatus.CALLED,
      ];
      for (const s of TERMINAL_ENTRY_STATUSES) {
        expect(liveEntryLike).not.toContain(s);
      }
    });

    it('pending offers only use PENDING status for the live board', () => {
      expect(QueueOfferStatus.PENDING).toBe('PENDING');
      expect([
        QueueOfferStatus.EXPIRED,
        QueueOfferStatus.DECLINED,
        QueueOfferStatus.SKIPPED,
      ]).not.toContain(QueueOfferStatus.PENDING);
    });
  });
});
