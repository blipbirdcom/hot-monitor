import type { DashboardResponse, MonitorKeyword } from './types';

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

export function getDashboard() {
  return request<DashboardResponse>('/api/dashboard');
}

export function createMonitor(input: Pick<MonitorKeyword, 'keyword' | 'category' | 'enabled'>) {
  return request<MonitorKeyword>('/api/monitors', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateMonitor(id: number, input: Pick<MonitorKeyword, 'keyword' | 'category' | 'enabled'>) {
  return request<MonitorKeyword>(`/api/monitors/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export function deleteMonitor(id: number) {
  return request<void>(`/api/monitors/${id}`, {
    method: 'DELETE',
  });
}

export function scanMonitor(id: number) {
  return request<{ hotspots: unknown[] }>(`/api/monitors/${id}/scan`, {
    method: 'POST',
  });
}

export function getVapidPublicKey() {
  return request<{ publicKey: string | null }>('/api/push/public-key');
}

export function savePushSubscription(input: unknown) {
  return request<{ ok: boolean }>('/api/push/subscribe', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}
