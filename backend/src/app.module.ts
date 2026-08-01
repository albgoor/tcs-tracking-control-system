import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import appConfig from './config/app.config';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { AuditModule } from './audit/audit.module';
import { CompaniesModule } from './companies/companies.module';
import { VehiclesModule } from './vehicles/vehicles.module';
import { TransportRequestsModule } from './transport-requests/transport-requests.module';
import { QueueModule } from './queue/queue.module';
import { NotificationsModule } from './notifications/notifications.module';
import { FilesModule } from './files/files.module';
import { ObjectionsModule } from './objections/objections.module';
import { FleetModule } from './fleet/fleet.module';
import { CargoCategoriesModule } from './cargo-categories/cargo-categories.module';
import { AllocationModule } from './allocation/allocation.module';
import { PermitsModule } from './permits/permits.module';
import { TransportDocumentsModule } from './transport-documents/transport-documents.module';
import { VehicleHistoryModule } from './vehicle-history/vehicle-history.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { AccessModule } from './access/access.module';
import { WorkspacesModule } from './workspaces/workspaces.module';
import { ReportsModule } from './reports/reports.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [appConfig] }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AccessModule,
    FleetModule,
    AuthModule,
    UsersModule,
    AuditModule,
    CompaniesModule,
    VehicleHistoryModule,
    VehiclesModule,
    CargoCategoriesModule,
    TransportRequestsModule,
    AllocationModule,
    QueueModule,
    PermitsModule,
    TransportDocumentsModule,
    DashboardModule,
    WorkspacesModule,
    NotificationsModule,
    FilesModule,
    ObjectionsModule,
    ReportsModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
