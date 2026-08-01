import { VehicleHistoryService } from './vehicle-history.service';
import { VehicleHistoryEventType } from '@prisma/client';

describe('VehicleHistoryService', () => {
  const vehicleFindUnique = jest.fn();
  const historyCreate = jest.fn();
  const slotFindMany = jest.fn();

  const prisma = {
    vehicle: { findUnique: vehicleFindUnique },
    vehicleHistoryLog: { create: historyCreate },
    requestVehicleSlot: { findMany: slotFindMany },
  };

  const service = new VehicleHistoryService(prisma as never);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('snapshots current plate number on recordEvent', async () => {
    vehicleFindUnique.mockResolvedValue({
      id: 'v1',
      plateNumber: 'NEW-123',
      companyId: 'c1',
      ownerUserId: null,
    });
    historyCreate.mockResolvedValue({ id: 'h1' });

    await service.recordEvent({
      vehicleId: 'v1',
      eventType: VehicleHistoryEventType.UPDATED,
      eventTitle: 'Updated',
      plateNumberSnapshot: undefined,
    });

    expect(historyCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        plateNumberSnapshot: 'NEW-123',
        ownerTypeSnapshot: 'COMPANY',
        companyId: 'c1',
      }),
    });
  });

  it('fans out to case vehicles and skips when none assigned', async () => {
    slotFindMany.mockResolvedValue([]);
    const result = await service.recordForCaseVehicles('tr1', {
      eventType: VehicleHistoryEventType.PERMIT_ISSUED,
      eventTitle: 'Permit issued',
    });
    expect(result).toEqual([]);
    expect(vehicleFindUnique).not.toHaveBeenCalled();

    slotFindMany.mockResolvedValue([
      { vehicleId: 'v1' },
      { vehicleId: 'v1' },
      { vehicleId: 'v2' },
    ]);
    vehicleFindUnique
      .mockResolvedValueOnce({
        id: 'v1',
        plateNumber: 'A',
        companyId: null,
        ownerUserId: 'u1',
      })
      .mockResolvedValueOnce({
        id: 'v2',
        plateNumber: 'B',
        companyId: null,
        ownerUserId: 'u2',
      });
    historyCreate.mockResolvedValue({});

    await service.recordForCaseVehicles('tr1', {
      eventType: VehicleHistoryEventType.PERMIT_ACTIVATED,
      eventTitle: 'Permit activated',
    });
    expect(historyCreate).toHaveBeenCalledTimes(2);
  });
});
