/** Express 的 `trust proxy` 取值。 */
export type TrustProxySetting = boolean | string | string[];

const DISABLED = new Set(['false', 'off', 'none', 'no']);
const ENABLED = new Set(['true', 'on', 'yes']);
const PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

/**
 * 解析 FILESTATION_TRUST_PROXY。
 *
 * 默认 `loopback`：只有对端是本机（Nginx 反代到 127.0.0.1）时才采信
 * X-Forwarded-For，外部直连客户端伪造的该头会被忽略。可以填逗号分隔的
 * 地址/网段，例如 `loopback,10.0.0.0/8`；`true` 表示无条件信任任意来源，
 * 只在代理本身也会改写该头时使用，否则客户端可以伪造自己的 IP。
 */
export function parseTrustProxy(raw: string | undefined | null): TrustProxySetting {
  const value = (raw ?? '').trim();
  if (value === '') return 'loopback';

  const lower = value.toLowerCase();
  if (DISABLED.has(lower)) return false;
  if (ENABLED.has(lower)) return true;

  const parts = value
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length === 0) return false;
  if (parts.length === 1) return parts[0];

  return parts;
}

/** 判断某个取值是否只信任本机/内网预设，用于日志与文档说明。 */
export function isLoopbackOnly(setting: TrustProxySetting): boolean {
  if (setting === false) return false;
  if (Array.isArray(setting)) {
    return setting.length === 1 && setting[0].toLowerCase() === 'loopback';
  }
  if (typeof setting === 'string') {
    const lower = setting.toLowerCase();
    return PRESETS.has(lower) ? lower === 'loopback' : false;
  }
  return false;
}
