import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module.js';
import { PipelineRunsAdminController } from './pipeline-runs-admin.controller.js';
import { PipelineRunsAdminService } from './pipeline-runs-admin.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [PipelineRunsAdminController],
  providers: [PipelineRunsAdminService],
})
export class PipelineRunsAdminModule {}
