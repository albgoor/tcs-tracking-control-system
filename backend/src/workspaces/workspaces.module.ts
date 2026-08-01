import { Module } from '@nestjs/common';
import {
  CompanyWorkspaceController,
  DriverWorkspaceController,
  IndividualWorkspaceController,
} from './workspaces.controller';
import {
  CompanyWorkspaceService,
  DriverWorkspaceService,
  IndividualWorkspaceService,
} from './workspaces.service';

@Module({
  controllers: [
    CompanyWorkspaceController,
    DriverWorkspaceController,
    IndividualWorkspaceController,
  ],
  providers: [
    CompanyWorkspaceService,
    DriverWorkspaceService,
    IndividualWorkspaceService,
  ],
})
export class WorkspacesModule {}
