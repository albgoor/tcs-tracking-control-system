import { PrismaClient, Role, UserStatus, CompanyStatus } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('Admin@12345', 12);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@tcs.local' },
    update: {},
    create: {
      fullName: 'System Admin',
      email: 'admin@tcs.local',
      passwordHash,
      phone: '+962700000001',
      role: Role.ADMIN,
      status: UserStatus.ACTIVE,
    },
  });

  const controllerHash = await bcrypt.hash('Controller@123', 12);
  await prisma.user.upsert({
    where: { email: 'controller@tcs.local' },
    update: {
      fullName: 'Authority Controller',
      role: Role.CONTROLLER,
    },
    create: {
      fullName: 'Authority Controller',
      email: 'controller@tcs.local',
      passwordHash: controllerHash,
      phone: '+962700000002',
      role: Role.CONTROLLER,
      status: UserStatus.ACTIVE,
    },
  });

  const logisticsHash = await bcrypt.hash('Logistics@123', 12);
  await prisma.user.upsert({
    where: { email: 'logistics@tcs.local' },
    update: {
      fullName: 'Logistics Operator',
      role: Role.LOGISTICS_OPERATOR,
    },
    create: {
      fullName: 'Logistics Operator',
      email: 'logistics@tcs.local',
      passwordHash: logisticsHash,
      phone: '+962700000006',
      role: Role.LOGISTICS_OPERATOR,
      status: UserStatus.ACTIVE,
    },
  });

  const company = await prisma.company.upsert({
    where: { registrationNumber: 'REG-DEMO-001' },
    update: {},
    create: {
      name: 'Demo Transport Co',
      registrationNumber: 'REG-DEMO-001',
      licenseNumber: 'LIC-DEMO-001',
      phone: '+962600000001',
      email: 'ops@demo-transport.jo',
      address: 'Amman, Jordan',
      status: CompanyStatus.ACTIVE,
    },
  });

  const companyUserHash = await bcrypt.hash('Company@123', 12);
  await prisma.user.upsert({
    where: { email: 'company@demo.local' },
    update: {},
    create: {
      fullName: 'Demo Company User',
      email: 'company@demo.local',
      passwordHash: companyUserHash,
      phone: '+962700000003',
      role: Role.TRANSPORT_COMPANY,
      status: UserStatus.ACTIVE,
      companyId: company.id,
    },
  });

  const individualCarrierHash = await bcrypt.hash('Driver@123', 12);
  await prisma.user.upsert({
    where: { email: 'driver@demo.local' },
    update: {
      fullName: 'Demo Individual Carrier',
      role: Role.INDIVIDUAL_CARRIER,
      status: UserStatus.ACTIVE,
      companyId: null,
      licenseNumber: 'IC-DEMO-001',
      driverStatus: 'ACTIVE',
    },
    create: {
      fullName: 'Demo Individual Carrier',
      email: 'driver@demo.local',
      passwordHash: individualCarrierHash,
      phone: '+962700000004',
      role: Role.INDIVIDUAL_CARRIER,
      status: UserStatus.ACTIVE,
      licenseNumber: 'IC-DEMO-001',
      driverStatus: 'ACTIVE',
    },
  });

  const companyDriverHash = await bcrypt.hash('CompanyDriver@123', 12);
  await prisma.user.upsert({
    where: { email: 'company-driver@demo.local' },
    update: {
      fullName: 'Demo Company Driver',
      role: Role.DRIVER,
      status: UserStatus.ACTIVE,
      companyId: company.id,
      licenseNumber: 'DRV-DEMO-001',
      driverStatus: 'ACTIVE',
    },
    create: {
      fullName: 'Demo Company Driver',
      email: 'company-driver@demo.local',
      passwordHash: companyDriverHash,
      phone: '+962700000005',
      role: Role.DRIVER,
      status: UserStatus.ACTIVE,
      companyId: company.id,
      licenseNumber: 'DRV-DEMO-001',
      driverStatus: 'ACTIVE',
    },
  });

  await prisma.systemConfig.upsert({
    where: { key: 'ALLOCATION_COMPANY_RATIO' },
    update: { value: '70' },
    create: { key: 'ALLOCATION_COMPANY_RATIO', value: '70' },
  });
  await prisma.systemConfig.upsert({
    where: { key: 'ALLOCATION_INDIVIDUAL_RATIO' },
    update: { value: '30' },
    create: { key: 'ALLOCATION_INDIVIDUAL_RATIO', value: '30' },
  });
  await prisma.systemConfig.upsert({
    where: { key: 'QUEUE_OFFER_TTL_MINUTES' },
    update: { value: '30' },
    create: { key: 'QUEUE_OFFER_TTL_MINUTES', value: '30' },
  });
  await prisma.systemConfig.upsert({
    where: { key: 'INDIVIDUAL_FILL_DEADLINE_HOURS' },
    update: { value: '24' },
    create: { key: 'INDIVIDUAL_FILL_DEADLINE_HOURS', value: '24' },
  });
  await prisma.systemConfig.upsert({
    where: { key: 'QUEUE_BOARD_POLL_SECONDS' },
    update: { value: '15' },
    create: { key: 'QUEUE_BOARD_POLL_SECONDS', value: '15' },
  });
  await prisma.systemConfig.upsert({
    where: { key: 'QUEUE_LONG_WAIT_MINUTES' },
    update: { value: '60' },
    create: { key: 'QUEUE_LONG_WAIT_MINUTES', value: '60' },
  });
  await prisma.systemConfig.upsert({
    where: { key: 'QUEUE_STUCK_MINUTES' },
    update: { value: '120' },
    create: { key: 'QUEUE_STUCK_MINUTES', value: '120' },
  });
  // Clean up legacy key if present from older seeds
  await prisma.systemConfig.deleteMany({
    where: { key: 'ALLOCATION_QUEUE_RATIO' },
  });

  const carrier = await prisma.user.findUnique({
    where: { email: 'driver@demo.local' },
  });
  if (carrier) {
    await prisma.vehicle.upsert({
      where: { plateNumber: 'IC-DEMO-001' },
      update: {
        ownerUserId: carrier.id,
        vehicleType: 'TRUCK',
        status: 'ACTIVE',
        queuePositionAt: new Date(),
        companyId: null,
      },
      create: {
        plateNumber: 'IC-DEMO-001',
        vehicleType: 'TRUCK',
        manufactureYear: 2020,
        status: 'ACTIVE',
        ownerUserId: carrier.id,
        capacityTons: 20,
        queuePositionAt: new Date(),
      },
    });
  }
  await prisma.systemConfig.upsert({
    where: { key: 'PERMIT_EXPIRY_DAYS' },
    update: { value: '7' },
    create: { key: 'PERMIT_EXPIRY_DAYS', value: '7' },
  });

  const cargoCategories: Array<{
    id: string;
    code: string;
    nameEn: string;
    nameAr: string;
    description: string;
    allowedVehicleTypes: string[];
    allowedTrailerBodyTypes: string[];
    requireHazardous?: boolean;
    requireLiquid?: boolean;
    requireRefrigerated?: boolean;
    requireOversized?: boolean;
    requireTrailerBody?: boolean;
  }> = [
    {
      id: 'c1000000-0000-4000-8000-000000000001',
      code: 'GENERAL_CARGO',
      nameEn: 'General Cargo',
      nameAr: 'بضائع عامة',
      description: 'General mixed cargo',
      allowedVehicleTypes: [
        'TRACTOR_HEAD',
        'TRUCK',
        'FLATBED',
        'DUMP_TRUCK',
        'REFRIGERATED',
        'TANKER',
      ],
      allowedTrailerBodyTypes: [
        'FLATBED',
        'CLOSED_BOX',
        'DUMP',
        'REFRIGERATED',
        'TANKER',
        'CAR_CARRIER',
        'CONTAINER_CHASSIS',
      ],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000002',
      code: 'CONSTRUCTION_MATERIALS',
      nameEn: 'Construction Materials',
      nameAr: 'مواد بناء',
      description: 'General construction materials',
      allowedVehicleTypes: ['TRACTOR_HEAD', 'TRUCK', 'FLATBED', 'DUMP_TRUCK'],
      allowedTrailerBodyTypes: ['FLATBED', 'DUMP', 'CLOSED_BOX'],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000003',
      code: 'CEMENT',
      nameEn: 'Cement',
      nameAr: 'إسمنت',
      description: 'Bulk or bagged cement',
      allowedVehicleTypes: ['TRUCK', 'DUMP_TRUCK', 'FLATBED', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['DUMP', 'CLOSED_BOX', 'FLATBED'],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000004',
      code: 'STEEL',
      nameEn: 'Steel',
      nameAr: 'حديد وصلب',
      description: 'Steel products',
      allowedVehicleTypes: ['TRACTOR_HEAD', 'TRUCK', 'FLATBED'],
      allowedTrailerBodyTypes: ['FLATBED', 'CLOSED_BOX'],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000005',
      code: 'SAND',
      nameEn: 'Sand',
      nameAr: 'رمل',
      description: 'Sand and aggregates',
      allowedVehicleTypes: ['DUMP_TRUCK', 'TRUCK', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['DUMP'],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000006',
      code: 'GRAVEL',
      nameEn: 'Gravel',
      nameAr: 'حصى',
      description: 'Gravel and crushed stone',
      allowedVehicleTypes: ['DUMP_TRUCK', 'TRUCK', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['DUMP'],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000007',
      code: 'FUEL',
      nameEn: 'Fuel',
      nameAr: 'وقود',
      description: 'Liquid fuel products',
      allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['TANKER'],
      requireLiquid: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000008',
      code: 'PETROLEUM',
      nameEn: 'Petroleum',
      nameAr: 'نفط ومشتقاته',
      description: 'Petroleum products',
      allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['TANKER'],
      requireHazardous: true,
      requireLiquid: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000009',
      code: 'CHEMICALS',
      nameEn: 'Chemicals',
      nameAr: 'كيماويات',
      description: 'Industrial chemicals',
      allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD', 'TRUCK'],
      allowedTrailerBodyTypes: ['TANKER', 'CLOSED_BOX'],
      requireHazardous: true,
    },
    {
      id: 'c1000000-0000-4000-8000-00000000000a',
      code: 'LPG',
      nameEn: 'LPG',
      nameAr: 'غاز البترول المسال',
      description: 'Liquefied petroleum gas',
      allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['TANKER'],
      requireHazardous: true,
      requireLiquid: true,
    },
    {
      id: 'c1000000-0000-4000-8000-00000000000b',
      code: 'WATER',
      nameEn: 'Water',
      nameAr: 'مياه',
      description: 'Potable or industrial water',
      allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD', 'TRUCK'],
      allowedTrailerBodyTypes: ['TANKER'],
      requireLiquid: true,
    },
    {
      id: 'c1000000-0000-4000-8000-00000000000c',
      code: 'FOOD',
      nameEn: 'Food',
      nameAr: 'مواد غذائية',
      description: 'Non-refrigerated food products',
      allowedVehicleTypes: ['TRUCK', 'TRACTOR_HEAD', 'REFRIGERATED', 'FLATBED'],
      allowedTrailerBodyTypes: ['CLOSED_BOX', 'REFRIGERATED', 'FLATBED'],
    },
    {
      id: 'c1000000-0000-4000-8000-00000000000d',
      code: 'REFRIGERATED_FOOD',
      nameEn: 'Refrigerated Food',
      nameAr: 'مواد غذائية مبردة',
      description: 'Temperature-controlled food',
      allowedVehicleTypes: ['REFRIGERATED', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['REFRIGERATED'],
      requireRefrigerated: true,
    },
    {
      id: 'c1000000-0000-4000-8000-00000000000e',
      code: 'AGRICULTURAL_PRODUCTS',
      nameEn: 'Agricultural Products',
      nameAr: 'منتجات زراعية',
      description: 'Farm produce',
      allowedVehicleTypes: ['TRUCK', 'TRACTOR_HEAD', 'FLATBED', 'DUMP_TRUCK'],
      allowedTrailerBodyTypes: ['FLATBED', 'CLOSED_BOX', 'DUMP'],
    },
    {
      id: 'c1000000-0000-4000-8000-00000000000f',
      code: 'VEHICLES',
      nameEn: 'Vehicles',
      nameAr: 'مركبات',
      description: 'Cars and light vehicles',
      allowedVehicleTypes: ['TRACTOR_HEAD', 'TRUCK'],
      allowedTrailerBodyTypes: ['CAR_CARRIER'],
      requireTrailerBody: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000010',
      code: 'HEAVY_EQUIPMENT',
      nameEn: 'Heavy Equipment',
      nameAr: 'معدات ثقيلة',
      description: 'Construction and industrial equipment',
      allowedVehicleTypes: ['FLATBED', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['FLATBED'],
      requireOversized: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000011',
      code: 'CONTAINERS',
      nameEn: 'Containers',
      nameAr: 'حاويات',
      description: 'ISO containers',
      allowedVehicleTypes: ['TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['CONTAINER_CHASSIS'],
      requireTrailerBody: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000012',
      code: 'INDUSTRIAL_EQUIPMENT',
      nameEn: 'Industrial Equipment',
      nameAr: 'معدات صناعية',
      description: 'Industrial machinery',
      allowedVehicleTypes: ['FLATBED', 'TRACTOR_HEAD', 'TRUCK'],
      allowedTrailerBodyTypes: ['FLATBED', 'CLOSED_BOX'],
    },
    {
      id: 'c1000000-0000-4000-8000-000000000013',
      code: 'HAZARDOUS_MATERIALS',
      nameEn: 'Hazardous Materials',
      nameAr: 'مواد خطرة',
      description: 'Approved hazardous cargo',
      allowedVehicleTypes: ['TANKER', 'TRACTOR_HEAD', 'TRUCK'],
      allowedTrailerBodyTypes: ['TANKER', 'CLOSED_BOX'],
      requireHazardous: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000014',
      code: 'OVERSIZED_CARGO',
      nameEn: 'Oversized Cargo',
      nameAr: 'حمولة كبيرة الحجم',
      description: 'Oversize / abnormal loads',
      allowedVehicleTypes: ['FLATBED', 'TRACTOR_HEAD'],
      allowedTrailerBodyTypes: ['FLATBED'],
      requireOversized: true,
    },
    {
      id: 'c1000000-0000-4000-8000-000000000015',
      code: 'OTHER',
      nameEn: 'Other',
      nameAr: 'أخرى',
      description: 'Uncategorized cargo',
      allowedVehicleTypes: [
        'TRACTOR_HEAD',
        'TRUCK',
        'FLATBED',
        'DUMP_TRUCK',
        'REFRIGERATED',
        'TANKER',
      ],
      allowedTrailerBodyTypes: [
        'FLATBED',
        'CLOSED_BOX',
        'DUMP',
        'REFRIGERATED',
        'TANKER',
        'CAR_CARRIER',
        'CONTAINER_CHASSIS',
      ],
    },
  ];

  for (let i = 0; i < cargoCategories.length; i++) {
    const cat = cargoCategories[i];
    await prisma.cargoCategoryMaster.upsert({
      where: { code: cat.code },
      update: {
        nameEn: cat.nameEn,
        nameAr: cat.nameAr,
        description: cat.description,
        isActive: true,
      },
      create: {
        id: cat.id,
        code: cat.code,
        nameEn: cat.nameEn,
        nameAr: cat.nameAr,
        description: cat.description,
        isActive: true,
      },
    });

    const ruleId = `r1000000-0000-4000-8000-0000000000${(i + 1)
      .toString(16)
      .padStart(2, '0')}`;
    const existing = await prisma.cargoCategoryMaster.findUnique({
      where: { code: cat.code },
      include: { compatibilityRules: true },
    });
    if (!existing) continue;

    if (existing.compatibilityRules.length === 0) {
      await prisma.cargoCompatibilityRule.create({
        data: {
          id: ruleId,
          cargoCategoryId: existing.id,
          allowedVehicleTypes: cat.allowedVehicleTypes,
          allowedTrailerBodyTypes: cat.allowedTrailerBodyTypes,
          requireHazardous: cat.requireHazardous ?? false,
          requireLiquid: cat.requireLiquid ?? false,
          requireRefrigerated: cat.requireRefrigerated ?? false,
          requireOversized: cat.requireOversized ?? false,
          requireTrailerBody: cat.requireTrailerBody ?? false,
          isActive: true,
        },
      });
    } else {
      await prisma.cargoCompatibilityRule.update({
        where: { id: existing.compatibilityRules[0].id },
        data: {
          allowedVehicleTypes: cat.allowedVehicleTypes,
          allowedTrailerBodyTypes: cat.allowedTrailerBodyTypes,
          requireHazardous: cat.requireHazardous ?? false,
          requireLiquid: cat.requireLiquid ?? false,
          requireRefrigerated: cat.requireRefrigerated ?? false,
          requireOversized: cat.requireOversized ?? false,
          requireTrailerBody: cat.requireTrailerBody ?? false,
          isActive: true,
        },
      });
    }
  }

  console.log('Seed complete. Admin:', admin.email);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
