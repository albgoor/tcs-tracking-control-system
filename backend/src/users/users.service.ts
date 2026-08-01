import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuditAction, Prisma, Role, UserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';
import {
  paginate,
  paginatedResult,
  PaginationQueryDto,
} from '../common/dto/pagination.dto';
import { AuthUser } from '../common/decorators/current-user.decorator';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(dto: CreateUserDto, actor: AuthUser) {
    this.assertRoleCompanyRules(dto.role, dto.companyId, dto.licenseNumber);

    const existing = await this.prisma.user.findFirst({
      where: { email: dto.email.toLowerCase(), deletedAt: null },
    });
    if (existing) {
      throw new ConflictException('Email already in use');
    }

    if (dto.companyId) {
      const company = await this.prisma.company.findFirst({
        where: { id: dto.companyId, deletedAt: null },
      });
      if (!company) throw new BadRequestException('Company not found');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        fullName: dto.fullName,
        email: dto.email.toLowerCase(),
        passwordHash,
        phone: dto.phone,
        role: dto.role,
        status: dto.status ?? UserStatus.ACTIVE,
        companyId: dto.companyId,
        licenseNumber: dto.licenseNumber,
        licenseExpiryDate: dto.licenseExpiryDate
          ? new Date(dto.licenseExpiryDate)
          : undefined,
        driverStatus: dto.driverStatus,
      },
    });

    await this.audit.log({
      action: AuditAction.CREATE,
      entityType: 'User',
      entityId: user.id,
      userId: actor.id,
      metadata: { email: user.email, role: user.role },
    });

    return this.sanitize(user);
  }

  async findAll(query: PaginationQueryDto) {
    const { skip, take, page, limit } = paginate(query.page, query.limit);
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.search
        ? {
            OR: [
              { fullName: { contains: query.search, mode: 'insensitive' } },
              { email: { contains: query.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: { createdAt: query.sortOrder === 'asc' ? 'asc' : 'desc' },
        include: { company: { select: { id: true, name: true } } },
      }),
      this.prisma.user.count({ where }),
    ]);

    return paginatedResult(
      items.map((u) => this.sanitize(u)),
      total,
      page,
      limit,
    );
  }

  async findOne(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      include: { company: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return this.sanitize(user);
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const existing = await this.findOne(id);

    const nextRole = dto.role ?? existing.role;
    const nextCompanyId =
      dto.companyId !== undefined ? dto.companyId : existing.companyId;
    this.assertRoleCompanyRules(
      nextRole,
      nextCompanyId ?? undefined,
      dto.licenseNumber ?? existing.licenseNumber,
    );

    if (dto.email) {
      const clash = await this.prisma.user.findFirst({
        where: {
          email: dto.email.toLowerCase(),
          deletedAt: null,
          NOT: { id },
        },
      });
      if (clash) throw new ConflictException('Email already in use');
    }

    const data: Prisma.UserUpdateInput = {
      fullName: dto.fullName,
      email: dto.email?.toLowerCase(),
      phone: dto.phone,
      role: dto.role,
      status: dto.status,
      licenseNumber: dto.licenseNumber,
      licenseExpiryDate: dto.licenseExpiryDate
        ? new Date(dto.licenseExpiryDate)
        : undefined,
      driverStatus: dto.driverStatus,
      ...(dto.companyId !== undefined
        ? dto.companyId
          ? { company: { connect: { id: dto.companyId } } }
          : { company: { disconnect: true } }
        : {}),
      ...(dto.password
        ? { passwordHash: await bcrypt.hash(dto.password, 12) }
        : {}),
    };

    const user = await this.prisma.user.update({ where: { id }, data });
    await this.audit.log({
      action: AuditAction.UPDATE,
      entityType: 'User',
      entityId: id,
      userId: actor.id,
    });
    return this.sanitize(user);
  }

  async remove(id: string, actor: AuthUser) {
    await this.findOne(id);
    // Soft delete preserves audit history and prevents hard-delete cascades.
    await this.prisma.user.update({
      where: { id },
      data: { deletedAt: new Date(), status: UserStatus.INACTIVE },
    });
    await this.audit.log({
      action: AuditAction.DELETE,
      entityType: 'User',
      entityId: id,
      userId: actor.id,
    });
    return { deleted: true };
  }

  private assertRoleCompanyRules(
    role: Role,
    companyId?: string | null,
    licenseNumber?: string | null,
  ) {
    if (role === Role.TRANSPORT_COMPANY && !companyId) {
      throw new BadRequestException(
        'companyId is required for TRANSPORT_COMPANY users',
      );
    }
    if (role === Role.DRIVER) {
      if (!companyId) {
        throw new BadRequestException('companyId is required for DRIVER users');
      }
      if (!licenseNumber?.trim()) {
        throw new BadRequestException(
          'licenseNumber is required for DRIVER users',
        );
      }
    }
    if (role === Role.INDIVIDUAL_CARRIER) {
      if (companyId) {
        throw new BadRequestException(
          'INDIVIDUAL_CARRIER users must not have a companyId',
        );
      }
      if (!licenseNumber?.trim()) {
        throw new BadRequestException(
          'licenseNumber is required for INDIVIDUAL_CARRIER users',
        );
      }
    }
    const rolesWithoutCompany: Role[] = [
      Role.LOGISTICS_OPERATOR,
      Role.CONTROLLER,
      Role.SUPERVISOR,
      Role.ADMIN,
    ];
    if (rolesWithoutCompany.includes(role) && companyId) {
      throw new BadRequestException(
        `${role} users must not have a companyId`,
      );
    }
  }

  private sanitize<T extends { passwordHash?: string }>(user: T) {
    const { passwordHash: _, ...rest } = user;
    return rest;
  }
}
