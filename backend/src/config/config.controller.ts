import { Controller, Get } from '@nestjs/common';
import { APP_CONFIG, SYNTHETIC_PERSONAS } from './app.config';
import { GMP_MODULES } from './modules.config';
import { StorageService } from '../storage/storage.service';

@Controller('api')
export class ConfigController {
  constructor(private readonly storage: StorageService) {}

  @Get('config')
  getConfig() {
    const ai = this.storage.getAiRuntimeConfig();
    return {
      app: APP_CONFIG,
      ai_mode: ai.mode,
      ai_base_url: ai.baseUrl,
      is_synthetic_demo: true,
      personas: SYNTHETIC_PERSONAS,
    };
  }

  @Get('modules')
  getModules() {
    return GMP_MODULES;
  }
}
