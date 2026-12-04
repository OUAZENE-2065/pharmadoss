import { Module } from '@nestjs/common';
import { ConfigController } from './config/config.controller';
import { AuditService } from './audit/audit.service';
import { StorageService } from './storage/storage.service';
import { AiBridgeService } from './ai-bridge/ai-bridge.service';
import { RunsController } from './runs/runs.controller';
import { RunsService } from './runs/runs.service';

@Module({
  imports: [],
  controllers: [ConfigController, RunsController],
  providers: [AuditService, StorageService, AiBridgeService, RunsService],
})
export class AppModule {}
