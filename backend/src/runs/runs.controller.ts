import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { AnyFilesInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { ActorIdentity, RunsService } from './runs.service';
import { PdfFontFamily, PdfStyleConfig } from '../storage/storage.service';

@Controller('api')
export class RunsController {
  constructor(private readonly runsService: RunsService) {}

  @Get('storage/config')
  getStorageConfig() {
    return this.runsService.getStorageConfig();
  }

  @Post('storage/config')
  updateStorageConfig(@Body() body: { saveDir?: string }) {
    return this.runsService.updateStorageConfig(body.saveDir || '');
  }

  @Get('ai/config')
  getAiConfig() {
    return this.runsService.getAiConfig();
  }

  @Post('ai/config')
  updateAiConfig(@Body() body: { mode?: string; baseUrl?: string }) {
    return this.runsService.updateAiConfig(body.mode, body.baseUrl);
  }

  @Get('ai/health')
  checkAiHealth(@Query('baseUrl') baseUrl?: string) {
    return this.runsService.checkAiHealth(baseUrl);
  }

  @Get('samples/:moduleId')
  getSample(@Param('moduleId') moduleId: string) {
    return this.runsService.getSampleFile(moduleId);
  }

  @Get('runs')
  listRuns(@Query('includeArchived') includeArchived?: string) {
    return this.runsService.listRuns(includeArchived === 'true' || includeArchived === '1');
  }

  @Post('runs/:moduleId')
  @UseInterceptors(AnyFilesInterceptor())
  async createRun(
    @Param('moduleId') moduleId: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Body('inputs') inputsRaw?: string,
    @Body('user') userRaw?: string,
  ) {
    let inputs: Record<string, string> = {};
    let user: ActorIdentity = { id: 'usr_qa_01', name: 'Dr. Amine B.', role: 'QA_PHARMACIST' };

    try {
      if (inputsRaw) inputs = typeof inputsRaw === 'string' ? JSON.parse(inputsRaw) : inputsRaw;
    } catch {
      throw new BadRequestException('Invalid JSON in inputs field.');
    }
    try {
      if (userRaw) user = typeof userRaw === 'string' ? JSON.parse(userRaw) : userRaw;
    } catch {
      throw new BadRequestException('Invalid JSON in user field.');
    }

    return this.runsService.createRun({
      moduleId,
      uploadedFiles: files || [],
      inputs,
      user,
    });
  }

  @Get('runs/:runId')
  getRun(@Param('runId') runId: string) {
    return this.runsService.getRun(runId);
  }

  @Get('runs/:runId/files/:fileId')
  getRunFile(@Param('runId') runId: string, @Param('fileId') fileId: string, @Res() res: Response) {
    const preview = this.runsService.getFileContent(runId, fileId);
    if (preview.kind === 'pdf') {
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${preview.file_name}"`);
      return res.send(preview.buffer);
    }
    return res.json(preview);
  }

  @Patch('runs/:runId/inputs')
  updateInputs(
    @Param('runId') runId: string,
    @Body() body: { inputs?: Record<string, string>; reason?: string; user?: ActorIdentity },
  ) {
    return this.runsService.updateRunInputs(runId, body);
  }

  @Patch('runs/:runId/pdf-style')
  updatePdfStyle(
    @Param('runId') runId: string,
    @Body() body: { style?: Partial<PdfStyleConfig>; user?: ActorIdentity },
  ) {
    return this.runsService.updatePdfStyle(runId, body);
  }

  @Get('runs/:runId/pdf-preview')
  async previewPdf(
    @Param('runId') runId: string,
    @Query('primaryColor') primaryColor?: string,
    @Query('accentColor') accentColor?: string,
    @Query('textColor') textColor?: string,
    @Query('fontFamily') fontFamily?: string,
    @Query('fontSize') fontSize?: string,
    @Query('headerTitle') headerTitle?: string,
    @Query('footerText') footerText?: string,
    @Query('tableDensity') tableDensity?: string,
    @Query('showSyntheticWatermark') showSyntheticWatermark?: string,
    @Query('includeAuditTrail') includeAuditTrail?: string,
    @Res() res?: Response,
  ) {
    const override: Partial<PdfStyleConfig> = {};
    if (primaryColor) override.primaryColor = primaryColor;
    if (accentColor) override.accentColor = accentColor;
    if (textColor) override.textColor = textColor;
    if (fontFamily === 'Helvetica' || fontFamily === 'Times-Roman' || fontFamily === 'Courier') {
      override.fontFamily = fontFamily as PdfFontFamily;
    }
    const parsedSize = Number(fontSize);
    if (parsedSize === 9 || parsedSize === 10 || parsedSize === 11) {
      override.fontSize = parsedSize;
    }
    if (headerTitle !== undefined) override.headerTitle = headerTitle;
    if (footerText !== undefined) override.footerText = footerText;
    if (tableDensity === 'comfortable' || tableDensity === 'compact') {
      override.tableDensity = tableDensity;
    }
    if (showSyntheticWatermark !== undefined) {
      override.showSyntheticWatermark = showSyntheticWatermark !== 'false' && showSyntheticWatermark !== '0';
    }
    if (includeAuditTrail !== undefined) {
      override.includeAuditTrail = includeAuditTrail !== 'false' && includeAuditTrail !== '0';
    }

    const pdfBuffer = await this.runsService.generatePdfPreview(runId, override);
    res!.setHeader('Content-Type', 'application/pdf');
    res!.setHeader('Content-Disposition', `inline; filename="${runId}_preview.pdf"`);
    res!.setHeader('Cache-Control', 'no-store');
    return res!.send(pdfBuffer);
  }

  @Post('runs/:runId/save')
  saveRunToFolder(
    @Param('runId') runId: string,
    @Body() body: { user?: ActorIdentity },
  ) {
    return this.runsService.saveDossierToFolder(runId, body?.user);
  }

  @Post('runs/:runId/sections')
  addSection(
    @Param('runId') runId: string,
    @Body() body: { title?: string; content?: string; user?: ActorIdentity },
  ) {
    return this.runsService.addSection(runId, body);
  }

  @Patch('runs/:runId/sections/:sectionId')
  editSection(
    @Param('runId') runId: string,
    @Param('sectionId') sectionId: string,
    @Body()
    body: {
      title?: string;
      content?: string;
      tables?: Array<{ headers: string[]; rows: string[][] }>;
      reason?: string;
      user?: ActorIdentity;
    },
  ) {
    return this.runsService.editSection(runId, sectionId, body);
  }

  @Delete('runs/:runId/sections/:sectionId')
  removeSection(
    @Param('runId') runId: string,
    @Param('sectionId') sectionId: string,
    @Body() body: { reason?: string; user?: ActorIdentity },
  ) {
    return this.runsService.removeSection(runId, sectionId, body || {});
  }

  @Post('runs/:runId/sections/:sectionId/restore')
  restoreSection(
    @Param('runId') runId: string,
    @Param('sectionId') sectionId: string,
    @Body() body: { user?: ActorIdentity },
  ) {
    return this.runsService.restoreSection(runId, sectionId, body || {});
  }

  @Delete('runs/:runId')
  removeOrArchiveRun(
    @Param('runId') runId: string,
    @Body() body: { mode?: 'archive' | 'delete'; reason?: string; user?: ActorIdentity },
  ) {
    return this.runsService.removeOrArchiveRun(runId, body || {});
  }

  @Post('runs/:runId/restore')
  restoreRun(
    @Param('runId') runId: string,
    @Body() body: { user?: ActorIdentity },
  ) {
    return this.runsService.restoreRun(runId, body || {});
  }

  @Patch('runs/:runId/exceptions/:exceptionId')
  resolveException(
    @Param('runId') runId: string,
    @Param('exceptionId') exceptionId: string,
    @Body()
    body: {
      decision?: 'CONFIRMED' | 'DISMISSED';
      reason?: string;
      comment?: string;
      user?: ActorIdentity;
    },
  ) {
    return this.runsService.resolveException(runId, exceptionId, body);
  }

  @Post('runs/:runId/sign-off')
  confirmSignOff(
    @Param('runId') runId: string,
    @Body() body: { user?: ActorIdentity; confirmation_note?: string },
  ) {
    return this.runsService.confirmSignOff(runId, body);
  }

  @Get('runs/:runId/audit')
  getAudit(@Param('runId') runId: string) {
    return this.runsService.getAudit(runId);
  }

  @Get('runs/:runId/export')
  async exportRun(
    @Param('runId') runId: string,
    @Query('format') format: string = 'pdf',
    @Query('userId') userId?: string,
    @Query('userName') userName?: string,
    @Query('userRole') userRole?: string,
    @Res() res?: Response,
  ) {
    const normalized = format === 'csv' ? 'csv' : 'pdf';
    const actor =
      userName && userRole
        ? { id: userId || 'usr_qa_01', name: userName, role: userRole }
        : undefined;
    const result = await this.runsService.generateExport(runId, normalized, actor);
    res!.setHeader('Content-Type', result.mimeType);
    res!.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res!.send(result.buffer);
  }
}
