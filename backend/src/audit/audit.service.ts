import { Injectable, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as crypto from 'crypto';

export interface AuditEventRecord {
  event_id: string;
  run_id: string;
  timestamp: string;
  user_id: string;
  user_name: string;
  user_role: string;
  action: string;
  details: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService implements OnModuleInit {
  private readonly dataDir = process.env.PHARMADOSS_DATA_DIR
    ? path.resolve(process.env.PHARMADOSS_DATA_DIR)
    : path.resolve(process.cwd(), 'data');
  private readonly auditFilePath = path.join(this.dataDir, 'audit.json');
  private events: AuditEventRecord[] = [];

  onModuleInit() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    if (fs.existsSync(this.auditFilePath)) {
      try {
        const raw = fs.readFileSync(this.auditFilePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.events = parsed;
        }
      } catch {
        this.events = [];
      }
    } else {
      this.persist();
    }
  }

  private persist() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(this.auditFilePath, JSON.stringify(this.events, null, 2), 'utf-8');
  }

  append(params: {
    run_id: string;
    user: { id: string; name: string; role: string };
    action: string;
    details: string;
    timestamp?: string;
    metadata?: Record<string, unknown>;
  }): AuditEventRecord {
    const record: AuditEventRecord = {
      event_id: `evt_${crypto.randomBytes(4).toString('hex')}`,
      run_id: params.run_id,
      timestamp: params.timestamp || new Date().toISOString(),
      user_id: params.user.id,
      user_name: params.user.name,
      user_role: params.user.role,
      action: params.action,
      details: params.details,
      metadata: params.metadata,
    };
    this.events.push(record);
    this.persist();
    return record;
  }

  listForRun(runId: string): AuditEventRecord[] {
    return this.events.filter((e) => e.run_id === runId);
  }
}
