import { Global, Module } from '@nestjs/common';
import { FleetCompatibilityService } from './fleet-compatibility.service';

@Global()
@Module({
  providers: [FleetCompatibilityService],
  exports: [FleetCompatibilityService],
})
export class FleetModule {}
