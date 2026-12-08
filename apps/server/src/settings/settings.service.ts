import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { Setting } from './entities/setting.entity';
import { Authenticator } from '../auth/entities/authenticator.entity';
import { SqliteImmediateTransactionService } from '../common/database/sqlite-immediate-transaction.service';
import { FileStatus } from '../files/entities/file.entity';

export interface SiteSettings {
  name: string;
  icon: string | null;
  theme_color: string;
  /** 对外分享链接使用的公网基址；空字符串表示按请求头自动识别。 */
  public_base_url: string;
}

export interface SecuritySettings {
  totp_required: boolean;
  /** Derived at read time; never persisted. */
  totp_active?: boolean;
  max_login_attempts: number;
  lockout_minutes: number;
}

export interface TransferSettings {
  default_chunk_size: number;
  global_upload_limit_bps: number | null;
  global_download_limit_bps: number | null;
}

export interface StorageSettings {
  path: string;
  max_size_gb: number;
  cleanup_grace_hours: number;
  default_expire_hours: number;
  /** 以下为只读派生值：按未删除的文件统计，不参与写回。 */
  used_bytes: number;
  file_count: number;
}

export interface AgentSettings {
  mcp_enabled: boolean;
  mcp_max_upload_mb: number;
}

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(Setting)
    private settingsRepository: Repository<Setting>,
    private configService: ConfigService,
    @InjectRepository(Authenticator)
    private authenticatorsRepository: Repository<Authenticator>,
    private sqliteTransactions: SqliteImmediateTransactionService,
    private dataSource: DataSource,
  ) {}

  async get<T>(key: string, defaultValue: T): Promise<T> {
    const setting = await this.settingsRepository.findOne({ where: { key } });
    if (!setting) return defaultValue;
    return JSON.parse(setting.value) as T;
  }

  async set<T>(key: string, value: T, updatedBy?: string): Promise<void> {
    await this.settingsRepository.save({
      key,
      value: JSON.stringify(value),
      updatedAt: Date.now(),
      updatedBy: updatedBy || null,
    });
  }

  async getSiteSettings(): Promise<SiteSettings> {
    const stored = await this.get<Partial<SiteSettings>>('site', {});
    return {
      name: stored.name ?? 'FileStation',
      icon: stored.icon ?? null,
      theme_color: stored.theme_color ?? '#3b82f6',
      public_base_url: stored.public_base_url ?? '',
    };
  }

  async getSecuritySettings(): Promise<SecuritySettings> {
    const stored = await this.get<SecuritySettings>('security', {
      totp_required: false,
      max_login_attempts: 5,
      lockout_minutes: 15,
    });
    const active = await this.authenticatorsRepository.count({ where: { type: 'totp', isActive: 1 } });
    return { ...stored, totp_active: active > 0 };
  }

  async setSecuritySettings(value: SecuritySettings, updatedBy?: string): Promise<void> {
    const { totp_active: _derived, ...toStore } = value;
    await this.sqliteTransactions.run(async (connection) => {
      if (toStore.totp_required === true) {
        const row = await connection.get<{ count: number }>(
          'SELECT COUNT(1) AS count FROM authenticators WHERE type = ? AND is_active = ?',
          ['totp', 1],
        );
        const active = Number(row?.count ?? 0);
        if (active === 0) {
          throw new BadRequestException({
            code: 'TOTP_NOT_ENABLED',
            message: 'Enable TOTP for your account before requiring it',
          });
        }
      }
      await connection.run(
        'INSERT INTO settings (key, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by',
        ['security', JSON.stringify(toStore), Date.now(), updatedBy || null],
      );
    });
  }

  async getTransferSettings(): Promise<TransferSettings> {
    return this.get<TransferSettings>('transfer', {
      default_chunk_size: 8 * 1024 * 1024,
      global_upload_limit_bps: null,
      global_download_limit_bps: null,
    });
  }

  async getStorageSettings(): Promise<StorageSettings> {
    const stored = await this.get<Omit<StorageSettings, 'path' | 'used_bytes' | 'file_count'>>('storage', {
      max_size_gb: 100,
      cleanup_grace_hours: 24,
      default_expire_hours: 24,
    });
    const usage = await this.storageUsage();
    return {
      ...stored,
      // 负值归一（兼容旧库 -1 "永久" 语义 → 0）
      default_expire_hours: Math.max(0, stored.default_expire_hours),
      // path 只读展示：始终返回环境变量/配置的实际值，不读库、不可写
      path: this.configService.get<string>('app.storagePath') || './data/storage',
      ...usage,
    };
  }

  /** 未删除文件占用的逻辑空间；正在删除的文件仍占磁盘，一并计入。 */
  private async storageUsage(): Promise<{ used_bytes: number; file_count: number }> {
    const rows = await this.dataSource.query(
      'SELECT COALESCE(SUM(size), 0) AS used_bytes, COUNT(*) AS file_count FROM files WHERE status != ?',
      [FileStatus.DELETED],
    );
    const row = Array.isArray(rows) ? rows[0] : undefined;
    return {
      used_bytes: Number(row?.used_bytes ?? 0),
      file_count: Number(row?.file_count ?? 0),
    };
  }

  async getAgentSettings(): Promise<AgentSettings> {
    return this.get<AgentSettings>('agent', { mcp_enabled: false, mcp_max_upload_mb: 32 });
  }
}
