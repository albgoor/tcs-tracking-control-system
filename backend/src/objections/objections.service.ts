import { Injectable, NotFoundException } from '@nestjs/common';
import { ObjectionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateObjectionDto,
  ResolveObjectionDto,
} from './dto/objection.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../access/resource-access.service';

@Injectable()
export class ObjectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ResourceAccessService,
  ) {}

  async create(dto: CreateObjectionDto, actor: AuthUser) {
    if (dto.transportRequestId) {
      await this.access.assertCanViewCase(dto.transportRequestId, actor);
    }
    return this.prisma.objection.create({
      data: {
        transportRequestId: dto.transportRequestId,
        raisedById: actor.id,
        subject: dto.subject,
        description: dto.description,
        vehiclePlate: dto.vehiclePlate,
      },
    });
  }

  findAll() {
    return this.prisma.objection.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        raisedBy: { select: { id: true, fullName: true, role: true } },
        handledBy: { select: { id: true, fullName: true } },
        transportRequest: { select: { id: true, requestNumber: true } },
      },
    });
  }

  async resolve(id: string, dto: ResolveObjectionDto, actor: AuthUser) {
    const existing = await this.prisma.objection.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Objection not found');

    return this.prisma.objection.update({
      where: { id },
      data: {
        status:
          dto.status === 'RESOLVED'
            ? ObjectionStatus.RESOLVED
            : ObjectionStatus.REJECTED,
        resolutionNote: dto.resolutionNote,
        handledById: actor.id,
      },
    });
  }
}
