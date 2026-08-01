import { TransportCaseCapacityService } from './transport-case-capacity.service';
import { VehicleType } from '@prisma/client';

describe('TransportCaseCapacityService', () => {
  const service = new TransportCaseCapacityService();

  it('recommends ceil(weight / typical capacity)', () => {
    const result = service.recommendVehicleCount(90, VehicleType.TANKER);
    expect(result.recommended).toBe(3);
    expect(result.basisCapacityTons).toBe(30);
  });

  it('uses fleet capacity when provided', () => {
    const result = service.recommendVehicleCount(100, VehicleType.TRUCK, 25);
    expect(result.recommended).toBe(4);
    expect(result.basisCapacityTons).toBe(25);
  });

  it('never recommends less than 1', () => {
    const result = service.recommendVehicleCount(0.5, VehicleType.FLATBED);
    expect(result.recommended).toBe(1);
  });
});
