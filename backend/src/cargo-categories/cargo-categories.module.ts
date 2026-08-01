import { Module } from '@nestjs/common';
import { CargoCategoriesController } from './cargo-categories.controller';
import { CargoCategoriesService } from './cargo-categories.service';

@Module({
  controllers: [CargoCategoriesController],
  providers: [CargoCategoriesService],
  exports: [CargoCategoriesService],
})
export class CargoCategoriesModule {}
