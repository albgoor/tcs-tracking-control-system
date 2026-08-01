import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import { DeliveryMethod, VehicleType } from '@prisma/client';
import { CreateTransportRequestDto } from './dto/transport-request.dto';

const validBase = {
  cargoName: 'Steel coils',
  cargoCategoryId: 'c1000000-0000-4000-8000-000000000004',
  weightTons: 20,
  pickupLocation: 'Aqaba',
  destination: 'Amman',
  loadingLocation: 'Port',
  unloadingLocation: 'Yard',
  numberOfTrucks: 1,
  vehicleType: VehicleType.FLATBED,
  deliveryMethod: DeliveryMethod.SINGLE_BATCH,
};

describe('CreateTransportRequestDto', () => {
  it('accepts valid cargoCategoryId UUID and VehicleType', async () => {
    const dto = plainToInstance(CreateTransportRequestDto, validBase);
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('rejects non-UUID cargoCategoryId', async () => {
    const dto = plainToInstance(CreateTransportRequestDto, {
      ...validBase,
      cargoCategoryId: 'FUEL',
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === 'cargoCategoryId')).toBe(true);
  });

  it('accepts optional case fields', async () => {
    const dto = plainToInstance(CreateTransportRequestDto, {
      ...validBase,
      packagingType: 'Pallets',
      priority: 'HIGH',
      requestedDeliveryDate: '2026-08-01T00:00:00.000Z',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });
});
