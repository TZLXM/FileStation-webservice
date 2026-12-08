import { useState, useEffect, useRef } from 'react';
import { api } from '../lib/api';
import AppLayout from '../components/AppLayout';
import ApiTokensSection from './settings/ApiTokensSection';
import AgentSection from './settings/AgentSection';
import TotpSection from './settings/TotpSection';
import RecoverySection from './settings/RecoverySection';
import UpdateSection from './settings/UpdateSection';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(digits)} ${units[exponent]}`;
}

interface Settings {
  site: { name: string; icon: string | null; theme_color: string; public_base_url: string };
  security: { totp_required: boolean; totp_active: boolean; max_login_attempts: number; lockout_minutes: number };
  transfer: { default_chunk_size: number; global_upload_limit_bps: number | null; global_download_limit_bps: number | null };
  storage: {
    path: string;
    max_size_gb: number;
    cleanup_grace_hours: number;
    default_expire_hours: number;
    /** 只读派生值：按未删除文件统计。旧服务端不返回时缺省按 0 处理。 */
    used_bytes?: number;
    file_count?: number;
  };
  agent: { mcp_enabled: boolean; mcp_max_upload_mb: number };
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const saveInFlight = useRef(false);
  const totpRefreshGeneration = useRef(0);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const response = await api.get<Settings>('/settings');
      const data = response.data!;
      setSettings({
        ...data,
        site: { ...data.site, public_base_url: data.site.public_base_url ?? '' },
        storage: { ...data.storage, used_bytes: data.storage.used_bytes ?? 0, file_count: data.storage.file_count ?? 0 },
      });
    } catch (err) {
      console.error('Failed to load settings:', err);
    } finally {
      setLoading(false);
    }
  };

  const refreshAgentSettings = async () => {
    const response = await api.get<Settings>('/settings');
    setSettings((current) => current
      ? { ...current, agent: response.data!.agent }
      : response.data!);
  };

  const refreshTotpStatus = async (active: boolean) => {
    const generation = ++totpRefreshGeneration.current;
    setSettings((current) => current
      ? {
        ...current,
        security: {
          ...current.security,
          totp_active: active,
        },
      }
      : current);
    try {
      const response = await api.get<Settings>('/settings');
      if (generation !== totpRefreshGeneration.current) return;
      const latest = response.data!;
      setSettings((current) => current
        ? {
          ...current,
          security: {
            ...current.security,
            totp_active: latest.security.totp_active,
          },
        }
        : latest);
    } catch (error) {
      // A stale failure is just as outdated as a stale success; only surface the newest refresh error.
      if (generation === totpRefreshGeneration.current) throw error;
    }
  };

  const handleSave = async () => {
    if (!settings || saveInFlight.current) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaveError('');
    setSaveNotice('');
    try {
      // v1.6：PUT 前剔除 storage 的只读字段（后端 DTO 会拒绝 path / used_bytes / file_count）
      const { path: _ignored, used_bytes: _usedBytes, file_count: _fileCount, ...storagePayload } = settings.storage;
      const { totp_active: _derived, ...securityPayload } = settings.security;
      await api.put('/settings', {
        site: settings.site,
        security: securityPayload,
        transfer: settings.transfer,
        storage: storagePayload,
      });
      setSaveNotice('设置已保存。');
    } catch (error) {
      setSaveError(error instanceof Error && error.message ? error.message : '保存失败，请重试。');
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <AppLayout>
        <div className="flex flex-1 items-center justify-center">加载中...</div>
      </AppLayout>
    );
  }

  if (!settings) {
    return (
      <AppLayout>
        <div className="flex flex-1 items-center justify-center">加载失败</div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-4 md:p-8">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-2xl font-bold mb-8">设置</h1>

          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-medium mb-4">站点设置</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">站点名称</label>
                <input
                  type="text"
                  value={settings.site.name}
                  onChange={(e) => setSettings({ ...settings, site: { ...settings.site, name: e.target.value } })}
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="public-base-url" className="block text-sm font-medium text-gray-700">
                  对外访问地址
                </label>
                <input
                  id="public-base-url"
                  type="url"
                  value={settings.site.public_base_url}
                  onChange={(e) => setSettings({ ...settings, site: { ...settings.site, public_base_url: e.target.value } })}
                  placeholder="https://files.example.com/fs"
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
                />
                <p className="mt-1 text-xs text-gray-500">
                  用于生成分享链接。留空时按请求的 X-Forwarded-Prefix、域名和协议自动识别；子路径部署且反向代理未转发前缀时，在这里填写完整地址，例如 https://files.example.com/fs。
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-medium mb-4">安全设置</h2>
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="totp-required" className="flex items-start gap-3 text-sm text-gray-700 min-h-8">
                  <input
                    id="totp-required"
                    type="checkbox"
                    checked={settings.security.totp_required}
                    onChange={(event) => setSettings({
                      ...settings,
                      security: { ...settings.security, totp_required: event.target.checked },
                    })}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>要求登录时使用 TOTP</span>
                </label>
                <p className="pl-7 text-xs text-gray-500">
                  绑定状态：{settings.security.totp_active ? '已启用' : '未启用'}。启用强制验证前，请先绑定验证器。
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">最大登录失败次数</label>
                <input
                  type="number"
                  value={settings.security.max_login_attempts}
                  onChange={(e) => setSettings({
                    ...settings,
                    security: { ...settings.security, max_login_attempts: parseInt(e.target.value) }
                  })}
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">锁定时长（分钟）</label>
                <input
                  type="number"
                  value={settings.security.lockout_minutes}
                  onChange={(e) => setSettings({
                    ...settings,
                    security: { ...settings.security, lockout_minutes: parseInt(e.target.value) }
                  })}
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
                />
              </div>
            </div>
          </div>

          <TotpSection totpActive={settings.security.totp_active} onChanged={refreshTotpStatus} />
          <RecoverySection totpActive={settings.security.totp_active} />
          <UpdateSection totpActive={settings.security.totp_active} />
          <ApiTokensSection />
          <AgentSection agent={settings.agent} onSaved={refreshAgentSettings} />

          <div className="bg-white shadow rounded-lg p-6 mb-6">
            <h2 className="text-lg font-medium mb-4">存储设置</h2>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">存储路径（只读，由环境变量控制）</label>
                <input
                  type="text"
                  value={settings.storage.path}
                  readOnly
                  disabled
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-100 text-gray-500"
                />
              </div>
              <div>
                <span className="block text-sm font-medium text-gray-700">已用空间</span>
                <p className="mt-1 text-sm text-gray-900" data-testid="storage-usage">
                  {formatBytes(settings.storage.used_bytes ?? 0)} / {settings.storage.max_size_gb} GB
                  <span className="text-gray-500">（{settings.storage.file_count ?? 0} 个文件）</span>
                </p>
                <progress
                  className="mt-2 h-2 w-full accent-blue-600"
                  max={100}
                  value={Math.min(100, Math.round(
                    ((settings.storage.used_bytes ?? 0) / (Math.max(1, settings.storage.max_size_gb) * 1024 ** 3)) * 100,
                  ))}
                  aria-label="存储空间占用"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700">默认过期时间（小时，0 = 永久）</label>
                <input
                  type="number"
                  value={settings.storage.default_expire_hours}
                  onChange={(e) => setSettings({
                    ...settings,
                    storage: { ...settings.storage, default_expire_hours: parseInt(e.target.value) }
                  })}
                  className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md"
                />
              </div>
            </div>
          </div>

          {saveError && <p role="alert" className="mb-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded p-3 break-words">{saveError}</p>}
          {saveNotice && <p role="status" className="mb-3 text-sm text-green-700">{saveNotice}</p>}
          <button
            onClick={handleSave}
            disabled={saving}
            className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? '保存中...' : '保存设置'}
          </button>
        </div>
      </div>
    </AppLayout>
  );
}
