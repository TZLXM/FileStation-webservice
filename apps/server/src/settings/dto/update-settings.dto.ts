import { IsString, Length, IsBoolean, IsInt, Min, Max, IsOptional, ValidateIf, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class SiteSettingsDto {
  @IsOptional() @IsString() @Length(1, 64)
  name?: string;

  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString() @Length(1, 256)
  icon?: string | null;

  @IsOptional() @IsString() @Length(4, 32)
  theme_color?: string;

  // 空字符串 = 自动识别；非空必须是 http(s) 基址，具体格式由服务层校验。
  @IsOptional() @IsString() @Length(0, 512)
  public_base_url?: string;
}

export class SecuritySettingsDto {
  @IsOptional() @IsBoolean()
  totp_required?: boolean;

  // 派生只读字段：回读回写时允许通过 DTO，控制器与服务都会剥离。
  @IsOptional() @IsBoolean()
  totp_active?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20)
  max_login_attempts?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(1440)
  lockout_minutes?: number;
}

export class TransferSettingsDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(64 * 1024) @Max(64 * 1024 * 1024)
  default_chunk_size?: number;

  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Type(() => Number) @IsInt() @Min(1024)
  global_upload_limit_bps?: number | null;

  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Type(() => Number) @IsInt() @Min(1024)
  global_download_limit_bps?: number | null;
}

export class StorageSettingsDto {
  // path 不可写：DTO 不声明 path 字段，whitelist+forbidNonWhitelisted 会在带 path 时直接 400
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10240)
  max_size_gb?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(720)
  cleanup_grace_hours?: number;

  // 语义：0 = 永久保留（存 null），>0 = 小时数
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(87600)
  default_expire_hours?: number;
}

export class AgentSettingsDto {
  @IsOptional() @IsBoolean()
  mcp_enabled?: boolean;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(512)
  mcp_max_upload_mb?: number;
}

export class UpdateSettingsDto {
  @IsOptional() @ValidateNested() @Type(() => SiteSettingsDto)
  site?: SiteSettingsDto;

  @IsOptional() @ValidateNested() @Type(() => SecuritySettingsDto)
  security?: SecuritySettingsDto;

  @IsOptional() @ValidateNested() @Type(() => TransferSettingsDto)
  transfer?: TransferSettingsDto;

  @IsOptional() @ValidateNested() @Type(() => StorageSettingsDto)
  storage?: StorageSettingsDto;

  @IsOptional() @ValidateNested() @Type(() => AgentSettingsDto)
  agent?: AgentSettingsDto;
}
