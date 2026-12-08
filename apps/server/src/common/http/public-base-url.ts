import { BadRequestException } from '@nestjs/common';
import { Request } from 'express';

const SUPPORTED_PROTOCOLS = new Set(['http:', 'https:']);
const MAX_PUBLIC_BASE_URL_LENGTH = 512;

function invalid(message: string): never {
  throw new BadRequestException({ code: 'INVALID_PUBLIC_BASE_URL', message });
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== 'string') return undefined;
  const first = raw.split(',')[0].trim();
  return first === '' ? undefined : first;
}

/** 只在路径层做规范化：反斜杠、父目录、重复斜杠一律拒绝或折叠。 */
export function normalizeForwardedPrefix(value: string | undefined): string {
  if (!value) return '';
  const trimmed = value.trim();
  if (trimmed === '' || trimmed === '/') return '';
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) return '';

  const segments = trimmed.split('/').filter((segment) => segment !== '');
  if (segments.some((segment) => segment === '.' || segment === '..')) return '';
  return segments.length === 0 ? '' : `/${segments.join('/')}`;
}

/**
 * 校验并规范化管理员配置的公网基址。空字符串表示自动识别；
 * 返回值不带结尾斜杠，分享链接按 `${base}/s/<id>` 拼接。
 */
export function normalizePublicBaseUrl(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  if (raw === '') return null;
  if (raw.length > MAX_PUBLIC_BASE_URL_LENGTH) {
    invalid(`Public base URL must be at most ${MAX_PUBLIC_BASE_URL_LENGTH} characters`);
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    invalid('Public base URL must be an absolute http(s) URL, for example https://files.example.com/fs');
  }

  if (!SUPPORTED_PROTOCOLS.has(parsed.protocol)) {
    invalid('Public base URL must use http or https');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    invalid('Public base URL must not contain credentials');
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    invalid('Public base URL must not contain a query or fragment');
  }

  const segments = parsed.pathname.split('/').filter((segment) => segment !== '');
  const suffix = segments.length === 0 ? '' : `/${segments.join('/')}`;

  // 原始路径必须与规范化结果一致，除非只差结尾斜杠。反斜杠、父目录段
  // （包括 %2e%2e 这类编码形式）和重复斜杠会在这里被拒绝，而不是被
  // URL 解析器悄悄改写成另一个路径。
  const rawPath = /^[a-z][a-z\d+.-]*:\/\/[^/?#]*(\/[^?#]*)?/i.exec(raw)?.[1] ?? '';
  const rawPathWithoutTrailingSlash = rawPath.replace(/\/+$/, '');
  if (rawPathWithoutTrailingSlash !== suffix) {
    invalid('Public base URL must not contain backslashes, parent-directory segments or repeated slashes');
  }

  return `${parsed.protocol}//${parsed.host}${suffix}`;
}

/**
 * 计算对外分享链接的基址。优先级：设置项 → X-Forwarded-Prefix/Proto/Host → 请求自身。
 * 子路径部署时由反向代理提供 X-Forwarded-Prefix，否则由管理员显式配置。
 */
export function resolvePublicBaseUrl(req: Request, configured?: string | null): string {
  let configuredBase: string | null = null;
  try {
    configuredBase = normalizePublicBaseUrl(configured);
  } catch {
    // 历史数据损坏时退回自动识别，不让分享功能整体失败。
    configuredBase = null;
  }
  if (configuredBase) return configuredBase;

  const protocol = firstHeaderValue(req.headers['x-forwarded-proto']) ?? req.protocol ?? 'http';
  const host = firstHeaderValue(req.headers['x-forwarded-host']) ?? firstHeaderValue(req.headers.host) ?? '';
  const prefix = normalizeForwardedPrefix(firstHeaderValue(req.headers['x-forwarded-prefix']));
  return `${protocol}://${host}${prefix}`;
}

/** 分享页路径（相对站点根），不含基址。 */
export function sharePath(shareId: string): string {
  return `/s/${encodeURIComponent(shareId)}`;
}

export function absoluteShareUrl(req: Request, shareId: string, configured?: string | null): string {
  return `${resolvePublicBaseUrl(req, configured)}${sharePath(shareId)}`;
}
