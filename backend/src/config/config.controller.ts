import { Controller, Get } from '@nestjs/common';
import { APP_CONFIG, SYNTHETIC_PERSONAS, getAiConfig } from './app.config';
import { GMP_MODULES } from './modules.config';

@Controller('api')
export class ConfigController {
  @Get('config')
  getConfig() {
    const ai = getAiConfig();
    return {
      app: APP_CONFIG,
      ai_mode: ai.mode,
      is_synthetic_demo: true,
      personas: SYNTHETIC_PERSONAS,
    };
  }

  @Get('modules')
  getModules() {
    return GMP_MODULES;
  }
}
