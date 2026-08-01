import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FleetCompatibilityService } from '../fleet/fleet-compatibility.service';

@Injectable()
export class CargoCategoriesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly compatibility: FleetCompatibilityService,
  ) {}

  findAll(activeOnly = true) {
    return this.prisma.cargoCategoryMaster.findMany({
      where: activeOnly ? { isActive: true } : undefined,
      orderBy: { nameEn: 'asc' },
      include: {
        compatibilityRules: {
          where: { isActive: true },
          take: 1,
        },
      },
    });
  }

  async findOne(id: string) {
    const category = await this.prisma.cargoCategoryMaster.findUnique({
      where: { id },
      include: {
        compatibilityRules: { where: { isActive: true }, take: 1 },
      },
    });
    if (!category) throw new NotFoundException('Cargo category not found');
    return category;
  }

  recommendations(id: string) {
    return this.compatibility.getRecommendations(id);
  }
}
