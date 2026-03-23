import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { clsx } from 'clsx';
import { createMonitor, deleteMonitor, getDashboard, getVapidPublicKey, savePushSubscription, scanMonitor } from './api';
import type { DashboardResponse, HotspotEvent, MonitorKeyword, NotificationEvent } from './types';

const initialForm = {
  keyword: 'GPT-5',
  category: 'foundation-model',
  enabled: true,
};

type ToastState = {
  id: number;
  tone: 'info' | 'success' | 'error';
  title: string;
  detail?: string;
};

export default function App() {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [selected, setSelected] = useState<HotspotEvent | null>(null);
  const [form, setForm] = useState(initialForm);
  const [isSaving, setIsSaving] = useState(false);
  const [notice, setNotice] = useState('等待第一次扫描。');
  const [toast, setToast] = useState<ToastState | null>(null);

  function pushToast(payload: Omit<ToastState, 'id'>) {
    setToast(pushToastPayload(payload));
  }

  useEffect(() => {
    if (!toast) {
      return;
    }

    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 3200);

    return () => {
      window.clearTimeout(timer);
    };
  }, [toast]);

  useEffect(() => {
    void refreshDashboard();
    void registerServiceWorker();

    if (typeof WebSocket === 'undefined') {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${window.location.host}/ws`);

    socket.addEventListener('message', (event) => {
      const payload = JSON.parse(event.data) as { type: string; data?: HotspotEvent };

      if (payload.type === 'hotspot.created' && payload.data) {
        const incoming = payload.data;
        setDashboard((current) => {
          if (!current) {
            return current;
          }

          return {
            ...current,
            hotspots: [incoming, ...current.hotspots],
            stats: {
              ...current.stats,
              totalHotspots: current.stats.totalHotspots + 1,
            },
          };
        });
        setSelected(incoming);
        setNotice(`收到新热点：${incoming.title}`);
        pushToast({
          tone: 'success',
          title: '收到新热点',
          detail: incoming.title,
        });
      }
    });

    return () => {
      socket.close();
    };
  }, []);

  const trendData = useMemo(() => {
    const source = dashboard?.hotspots.slice(0, 10).reverse() ?? [];
    return source.map((item) => ({
      time: new Date(item.createdAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }),
      heat: item.score,
      relevance: item.relevanceScore,
    }));
  }, [dashboard?.hotspots]);

  async function refreshDashboard() {
    const data = await getDashboard();
    setDashboard(data);
    setSelected((current) => {
      if (!current) {
        return data.hotspots[0] ?? null;
      }

      return data.hotspots.find((item) => item.id === current.id) ?? data.hotspots[0] ?? null;
    });
  }

  async function handleCreateMonitor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);

    try {
      await createMonitor(form);
      setForm(initialForm);
      setNotice(`已新增监控词：${form.keyword}`);
      pushToast({ tone: 'success', title: '监控词已创建', detail: form.keyword });
      await refreshDashboard();
    } catch (error) {
      setNotice(`新增监控词失败：${toErrorMessage(error)}`);
      pushToast({ tone: 'error', title: '创建监控词失败', detail: toErrorMessage(error) });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleScan(monitor: MonitorKeyword) {
    try {
      setNotice(`正在扫描：${monitor.keyword}`);
      pushToast({ tone: 'info', title: '开始扫描', detail: monitor.keyword });
      await scanMonitor(monitor.id);
      await refreshDashboard();
      setNotice(`扫描完成：${monitor.keyword}`);
      pushToast({ tone: 'success', title: '扫描完成', detail: monitor.keyword });
    } catch (error) {
      setNotice(`扫描失败：${toErrorMessage(error)}`);
      pushToast({ tone: 'error', title: '扫描失败', detail: toErrorMessage(error) });
    }
  }

  async function handleDelete(monitor: MonitorKeyword) {
    const confirmed = window.confirm(`确认删除监控词“${monitor.keyword}”及其历史热点吗？`);

    if (!confirmed) {
      return;
    }

    try {
      await deleteMonitor(monitor.id);
      setSelected((current) => (current?.monitorId === monitor.id ? null : current));
      setNotice(`已删除监控词：${monitor.keyword}`);
      pushToast({ tone: 'success', title: '监控词已删除', detail: monitor.keyword });
      await refreshDashboard();
    } catch (error) {
      setNotice(`删除失败：${toErrorMessage(error)}`);
      pushToast({ tone: 'error', title: '删除失败', detail: toErrorMessage(error) });
    }
  }

  async function enableBrowserPush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      setNotice('当前浏览器不支持推送。');
      pushToast({ tone: 'error', title: '浏览器推送不可用', detail: '当前浏览器不支持推送能力。' });
      return;
    }

    const { publicKey } = await getVapidPublicKey();

    if (!publicKey) {
      setNotice('服务端尚未配置 VAPID 密钥。');
      pushToast({ tone: 'error', title: '推送配置缺失', detail: '服务端尚未配置 VAPID 密钥。' });
      return;
    }

    const registration = await navigator.serviceWorker.ready;
    const permission = await Notification.requestPermission();

    if (permission !== 'granted') {
      setNotice('浏览器推送权限未授予。');
      pushToast({ tone: 'error', title: '推送权限未授予', detail: '浏览器拒绝了通知权限。' });
      return;
    }

    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });

    await savePushSubscription({
      ...subscription.toJSON(),
      userAgent: navigator.userAgent,
    });

    setNotice('浏览器推送已启用。');
    pushToast({ tone: 'success', title: '浏览器推送已启用' });
  }

  return (
    <main className="grid-glow min-h-screen overflow-hidden px-4 py-6 text-white md:px-8">
      {toast ? <ToastBanner toast={toast} onClose={() => setToast(null)} /> : null}
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <section className="panel relative overflow-hidden rounded-[32px] p-6 pulse-in">
          <div className="absolute -right-16 top-0 h-48 w-48 rounded-full bg-[radial-gradient(circle,rgba(255,138,61,0.22),transparent_70%)]" />
          <div className="absolute bottom-0 right-24 h-56 w-56 rounded-full bg-[radial-gradient(circle,rgba(139,199,255,0.18),transparent_70%)]" />
          <div className="relative grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
            <div className="space-y-6">
              <div className="flex items-center gap-3 text-sm uppercase tracking-[0.3em] text-[var(--signal)]">
                <span className="signal-dot" />
                Hot Monitor Intelligence Deck
              </div>
              <div className="max-w-3xl space-y-4">
                <h1 className="text-4xl font-semibold leading-tight md:text-6xl">
                  多源热点信号台，专盯 AI 世界的新爆点。
                </h1>
                <p className="max-w-2xl text-base leading-7 text-[var(--muted)] md:text-lg">
                  把 Twitter API、网页搜索抓取、Hacker News、GitHub 与 arXiv 折叠进一个实时情报面板，优先发现模型更新、产品动向和社区共振事件。
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-4">
                <StatCard label="激活监控词" value={dashboard?.stats.activeMonitors ?? 0} />
                <StatCard label="热点总数" value={dashboard?.stats.totalHotspots ?? 0} accent />
                <StatCard label="已发通知" value={dashboard?.stats.notificationsSent ?? 0} />
                <StatCard label="数据源覆盖" value={dashboard?.stats.sourceCoverage ?? 0} suffix="个" />
              </div>
            </div>

            <div className="panel rounded-[28px] bg-[var(--panel-strong)] p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)]">控制信道</p>
                  <h2 className="mt-2 text-2xl font-semibold">通知与状态</h2>
                </div>
                <button
                  className="rounded-full border border-[var(--line)] px-4 py-2 text-sm text-[var(--signal)] transition hover:bg-white/5"
                  onClick={() => void enableBrowserPush()}
                >
                  启用浏览器推送
                </button>
              </div>
              <div className="space-y-3 text-sm text-[var(--muted)]">
                <div className="rounded-2xl border border-[var(--line)] bg-black/15 p-4 text-white">{notice}</div>
                {dashboard?.sourceHealth.map((source) => (
                  <div key={source.source} className="flex items-center justify-between rounded-2xl border border-[var(--line)] px-4 py-3">
                    <div>
                      <div className="font-medium text-white">{source.source}</div>
                      <div>{source.detail}</div>
                    </div>
                    <span
                      className={clsx(
                        'rounded-full px-3 py-1 text-xs uppercase tracking-[0.2em]',
                        source.status === 'ready' && 'bg-emerald-400/15 text-emerald-300',
                        source.status === 'missing-config' && 'bg-amber-400/15 text-amber-200',
                        source.status === 'degraded' && 'bg-red-400/15 text-red-200',
                      )}
                    >
                      {source.status}
                    </span>
                  </div>
                ))}
                <div className="rounded-[24px] border border-[var(--line)] bg-black/15 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-xs uppercase tracking-[0.3em] text-[var(--muted)]">通知流水</div>
                      <div className="mt-2 text-base font-semibold text-white">最近通知</div>
                    </div>
                    <span className="rounded-full bg-white/6 px-3 py-1 text-xs text-[var(--signal)]">
                      {dashboard?.notifications.length ?? 0} 条
                    </span>
                  </div>
                  <div className="mt-4 space-y-3">
                    {dashboard?.notifications.length ? (
                      dashboard.notifications.map((notification) => (
                        <NotificationRow key={notification.id} notification={notification} />
                      ))
                    ) : (
                      <div className="rounded-2xl border border-dashed border-[var(--line)] px-4 py-3 text-sm text-[var(--muted)]">
                        还没有真正发出的通知。当前多数热点只是被记录，还没达到触发通知阈值。
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[0.86fr_1.14fr]">
          <div className="space-y-6">
            <section className="panel rounded-[28px] p-5">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)]">关键词引擎</p>
                  <h2 className="mt-2 text-2xl font-semibold">监控词管理</h2>
                </div>
              </div>
              <form className="grid gap-3" onSubmit={handleCreateMonitor}>
                <input
                  className="rounded-2xl border border-[var(--line)] bg-white/5 px-4 py-3 outline-none ring-0 placeholder:text-[var(--muted)]"
                  placeholder="例如 GPT-5、Anthropic、OpenAI release"
                  value={form.keyword}
                  onChange={(event) => setForm((current) => ({ ...current, keyword: event.target.value }))}
                />
                <input
                  className="rounded-2xl border border-[var(--line)] bg-white/5 px-4 py-3 outline-none ring-0 placeholder:text-[var(--muted)]"
                  placeholder="分类，例如 foundation-model"
                  value={form.category}
                  onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                />
                <button
                  className="rounded-2xl bg-[linear-gradient(135deg,#95f3d2,#52c9ff)] px-4 py-3 font-semibold text-slate-950 transition hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isSaving}
                  type="submit"
                >
                  {isSaving ? '保存中...' : '创建监控词'}
                </button>
              </form>
              <div className="mt-5 space-y-3">
                {dashboard?.monitors.map((monitor) => (
                  <div key={monitor.id} className="heat-ring rounded-[24px] border border-[var(--line)] bg-white/[0.03] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-lg font-semibold text-white">{monitor.keyword}</div>
                        <div className="mt-1 text-sm text-[var(--muted)]">{monitor.category}</div>
                      </div>
                      <span className="rounded-full bg-white/6 px-3 py-1 text-xs uppercase tracking-[0.2em] text-[var(--signal)]">
                        {monitor.enabled ? 'Active' : 'Paused'}
                      </span>
                    </div>
                    <div className="mt-4 flex gap-2">
                      <button
                        className="rounded-full border border-[var(--line)] px-4 py-2 text-sm transition hover:bg-white/5"
                        onClick={() => void handleScan(monitor)}
                        type="button"
                      >
                        立即扫描
                      </button>
                      <button
                        className="rounded-full border border-red-400/20 px-4 py-2 text-sm text-red-200 transition hover:bg-red-400/10"
                        onClick={() => void handleDelete(monitor)}
                        type="button"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="panel rounded-[28px] p-5">
              <div className="mb-4">
                <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)]">热度脉冲</p>
                <h2 className="mt-2 text-2xl font-semibold">趋势观察</h2>
              </div>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData}>
                    <defs>
                      <linearGradient id="heatFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="5%" stopColor="#95f3d2" stopOpacity={0.45} />
                        <stop offset="95%" stopColor="#95f3d2" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                    <XAxis dataKey="time" stroke="#8da3b7" tickLine={false} axisLine={false} />
                    <YAxis stroke="#8da3b7" tickLine={false} axisLine={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="heat" stroke="#95f3d2" fill="url(#heatFill)" strokeWidth={2.5} />
                    <Area type="monotone" dataKey="relevance" stroke="#ff8a3d" fill="transparent" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <div className="grid gap-6 lg:grid-rows-[0.9fr_1.1fr]">
            <section className="panel rounded-[28px] p-5">
              <div className="mb-4 flex items-end justify-between">
                <div>
                  <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)]">热点流</p>
                  <h2 className="mt-2 text-2xl font-semibold">实时事件面板</h2>
                </div>
              </div>
              <div className="grid gap-3 lg:grid-cols-2">
                {dashboard?.hotspots.map((hotspot) => (
                  <button
                    key={hotspot.id}
                    className={clsx(
                      'rounded-[24px] border p-4 text-left transition hover:-translate-y-0.5 hover:bg-white/[0.04]',
                      selected?.id === hotspot.id ? 'border-[var(--signal)] bg-white/[0.06]' : 'border-[var(--line)] bg-white/[0.02]',
                    )}
                    onClick={() => setSelected(hotspot)}
                    type="button"
                  >
                    <div className="mb-3 flex items-center justify-between text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
                      <span>{hotspot.keyword}</span>
                      <span>{hotspot.score}</span>
                    </div>
                    <div className="text-lg font-semibold text-white">{hotspot.title}</div>
                    <p className="mt-2 line-clamp-3 text-sm leading-6 text-[var(--muted)]">{hotspot.summary}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {hotspot.labels.map((label) => (
                        <span key={label} className="rounded-full bg-white/6 px-3 py-1 text-xs text-[var(--signal)]">
                          {label}
                        </span>
                      ))}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            <section className="panel rounded-[28px] p-5">
              <div className="mb-4">
                <p className="text-xs uppercase tracking-[0.3em] text-[var(--muted)]">研判详情</p>
                <h2 className="mt-2 text-2xl font-semibold">当前焦点</h2>
              </div>
              {selected ? (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="rounded-full bg-[var(--signal)]/15 px-4 py-2 text-sm text-[var(--signal)]">
                      热度 {selected.score}
                    </span>
                    <span className="rounded-full bg-[var(--ice)]/15 px-4 py-2 text-sm text-[var(--ice)]">
                      相关性 {selected.relevanceScore}
                    </span>
                    <span className="rounded-full bg-[var(--accent)]/15 px-4 py-2 text-sm text-[var(--accent)]">
                      可信度 {selected.credibilityScore}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-3xl font-semibold leading-tight">{selected.title}</h3>
                    <p className="mt-4 max-w-3xl text-base leading-7 text-[var(--muted)]">{selected.summary}</p>
                  </div>
                  <div className="grid gap-4 lg:grid-cols-[1fr_0.9fr]">
                    <div className="rounded-[24px] border border-[var(--line)] bg-black/15 p-4">
                      <div className="text-sm uppercase tracking-[0.2em] text-[var(--muted)]">AI 理由</div>
                      <p className="mt-3 leading-7 text-white/90">{selected.rationale}</p>
                    </div>
                    <div className="rounded-[24px] border border-[var(--line)] bg-black/15 p-4">
                      <div className="text-sm uppercase tracking-[0.2em] text-[var(--muted)]">来源交叉验证</div>
                      <div className="mt-3 space-y-3">
                        {selected.sources.map((source) => (
                          <a
                            key={`${source.source}-${source.sourceItemId}`}
                            className="block rounded-2xl border border-white/6 bg-white/[0.03] p-3 transition hover:border-[var(--signal)]"
                            href={source.url}
                            rel="noreferrer"
                            target="_blank"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-medium uppercase tracking-[0.2em] text-[var(--signal)]">{source.source}</span>
                              <span className="text-xs text-[var(--muted)]">{new Date(source.fetchedAt).toLocaleTimeString('zh-CN')}</span>
                            </div>
                            <div className="mt-2 text-sm leading-6 text-white/90">{source.title}</div>
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-[24px] border border-dashed border-[var(--line)] p-8 text-center text-[var(--muted)]">
                  先创建一个监控词并执行扫描。
                </div>
              )}
            </section>
          </div>
        </section>
      </div>
    </main>
  );
}

function ToastBanner(props: { toast: ToastState; onClose: () => void }) {
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[1100] w-[min(92vw,26rem)] opacity-100 transition duration-200 ease-out sm:right-6 sm:top-6">
      <div
        className={clsx(
          'pointer-events-auto rounded-[24px] border px-4 py-4 shadow-[0_20px_60px_rgba(0,0,0,0.35)] backdrop-blur-xl',
          props.toast.tone === 'info' && 'border-sky-300/30 bg-sky-400/12',
          props.toast.tone === 'success' && 'border-emerald-300/30 bg-emerald-400/12',
          props.toast.tone === 'error' && 'border-red-300/30 bg-red-400/12',
        )}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-sm uppercase tracking-[0.24em] text-white/70">即时提示</div>
            <div className="mt-2 text-lg font-semibold text-white">{props.toast.title}</div>
            {props.toast.detail ? <div className="mt-2 text-sm leading-6 text-white/80">{props.toast.detail}</div> : null}
          </div>
          <button
            className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/75 transition hover:bg-white/8"
            onClick={props.onClose}
            type="button"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard(props: { label: string; value: number; suffix?: string; accent?: boolean }) {
  return (
    <div className="rounded-[24px] border border-[var(--line)] bg-white/[0.03] p-4">
      <div className="text-xs uppercase tracking-[0.26em] text-[var(--muted)]">{props.label}</div>
      <div className={clsx('mt-3 text-3xl font-semibold', props.accent && 'text-[var(--accent)]')}>
        {props.value}
        {props.suffix ?? ''}
      </div>
    </div>
  );
}

function NotificationRow(props: { notification: NotificationEvent }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-white/[0.03] px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium text-white">{props.notification.title}</div>
          <div className="mt-1 text-xs uppercase tracking-[0.2em] text-[var(--muted)]">
            {props.notification.keyword} · {props.notification.channel}
          </div>
        </div>
        <span
          className={clsx(
            'rounded-full px-3 py-1 text-xs uppercase tracking-[0.2em]',
            props.notification.status === 'sent' && 'bg-emerald-400/15 text-emerald-300',
            props.notification.status === 'failed' && 'bg-red-400/15 text-red-200',
          )}
        >
          {props.notification.status === 'sent' ? '已发送' : '失败'}
        </span>
      </div>
      <div className="mt-2 text-sm text-[var(--muted)]">
        {new Date(props.notification.sentAt).toLocaleString('zh-CN')}
      </div>
      {props.notification.message ? <div className="mt-2 text-sm text-red-200">{props.notification.message}</div> : null}
    </div>
  );
}

async function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    await navigator.serviceWorker.register('/sw.js');
  }
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let index = 0; index < rawData.length; index += 1) {
    outputArray[index] = rawData.charCodeAt(index);
  }

  return outputArray;
}

function toErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : '未知错误';
}

function pushToastPayload(payload: Omit<ToastState, 'id'>): ToastState {
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    ...payload,
  };
}
