export type SourceName = 'twitter' | 'bing' | 'hackernews' | 'github' | 'arxiv';

export interface MonitorKeyword {
  id: number;
  keyword: string;
  category: string;
  enabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SourceItem {
  source: SourceName;
  sourceItemId: string;
  title: string;
  content: string;
  author?: string;
  url: string;
  publishedAt?: string;
  fetchedAt: string;
}

export interface HotspotAnalysis {
  relevanceScore: number;
  heatScore: number;
  credibilityScore: number;
  labels: string[];
  summary: string;
  shouldNotify: boolean;
  rationale: string;
}

export interface HotspotEvent {
  id: number;
  monitorId: number;
  keyword: string;
  title: string;
  summary: string;
  score: number;
  credibilityScore: number;
  relevanceScore: number;
  labels: string[];
  shouldNotify: boolean;
  rationale: string;
  sources: SourceItem[];
  createdAt: string;
}

export interface NotificationEvent {
  id: number;
  keyword: string;
  title: string;
  channel: string;
  status: 'sent' | 'failed';
  message?: string;
  sentAt: string;
}

export interface DashboardResponse {
  monitors: MonitorKeyword[];
  hotspots: HotspotEvent[];
  notifications: NotificationEvent[];
  stats: {
    activeMonitors: number;
    totalHotspots: number;
    notificationsSent: number;
    sourceCoverage: number;
  };
  sourceHealth: Array<{
    source: SourceName;
    status: 'ready' | 'degraded' | 'missing-config';
    detail: string;
  }>;
}
