import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditAction, CompanyStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateCompanyDto, UpdateCompanyDto } from './dto/company.dto';
import {
  paginate,
  paginatedResult,
  PaginationQueryDto,
} from '../common/dto/pagination.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ResourceAccessService } from '../access/resource-access.service';

@Injectable()
export class CompaniesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly access: ResourceAccessService,
  ) {}

  async create(dto: CreateCompanyDto, actor: AuthUser) {
    await this.assertUnique(dto.registrationNumber, dto.licenseNumber);

    const company = await this.prisma.company.create({
      data: {
        name: dto.name,
        registrationNumber: dto.registrationNumber,
        licenseNumber: dto.licenseNumber,
        phone: dto.phone,
        email: dto.email,
        address: dto.address,
        status: dto.status ?? CompanyStatus.ACTIVE,
      },
    });

    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'Company',
      entityId: company.id,
      userId: actor.id,
    });

    return company;
  }

  async findAll(query: PaginationQueryDto, actor: AuthUser) {
    const { skip, take, page, limit } = paginate(query.page, query.limit);
    const where: Prisma.CompanyWhereInput = {
      ...this.access.companyListWhere(actor),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: 'insensitive' } },
              {
                registrationNumber: {
                  contains: query.search,
                  mode: 'insensitive',
                },
              },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.company.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: query.sortOrder === 'asc' ? 'asc' : 'desc' },
      }),
      this.prisma.company.count({ where }),
    ]);

    return paginatedResult(items, total, page, limit);
  }

  async findOne(id: string, actor?: AuthUser) {
    const company = await this.prisma.company.findFirst({
      where: { id, deletedAt: null },
      include: { vehicles: { where: { deletedAt: null } } },
    });
    if (!company) throw new NotFoundException('Company not found');
    if (actor) await this.access.assertCanViewCompany(id, actor);
    return company;
  }

  async update(id: string, dto: UpdateCompanyDto, actor: AuthUser) {
    await this.findOne(id);
    if (dto.registrationNumber || dto.licenseNumber) {
      await this.assertUnique(
        dto.registrationNumber,
        dto.licenseNumber,
        id,
      );
    }

    const company = await this.prisma.company.update({
      where: { id },
      data: dto,
    });

    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'Company',
      entityId: id,
      userId: actor.id,
    });

    return company;
  }

  async remove(id: string, actor: AuthUser) {
    await this.findOne(id);
    await this.prisma.company.update({
      where: { id },
      data: { deletedAt: new Date(), status: CompanyStatus.INACTIVE },
    });
    await this.audit.log({
      action: AuditAction.DELETE,
      entityType: 'Company',
      entityId: id,
      userId: actor.id,
    });
    return { deleted: true };
  }

  private async assertUnique(
    registrationNumber?: string,
    licenseNumber?: string,
    excludeId?: string,
  ) {
    if (registrationNumber) {
      const found = await this.prisma.company.findFirst({
        where: {
          registrationNumber,
          deletedAt: null,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
      });
      if (found) {
        throw new ConflictException('Registration number already exists');
      }
    }
    if (licenseNumber) {
      const found = await this.prisma.company.findFirst({
        where: {
          licenseNumber,
          deletedAt: null,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
      });
      if (found) {
        throw new ConflictException('License number already exists');
      }
    }
  }
}
