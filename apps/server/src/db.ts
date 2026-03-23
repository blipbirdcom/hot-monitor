import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { env } from './config.js';
import type { HotspotEvent, MonitorKeyword, NotificationEvent, SourceItem } from './types.js';

const dbDir = env.DB_PATH === ':memory:' ? null : path.dirname(env.DB_PATH);

if (dbDir) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(env.DB_PATH);

if (env.DB_PATH !== ':memory:') {
  db.pragma('journal_mode = WAL');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS monitor_keywords (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    keyword TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL DEFAULT 'general',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS hotspot_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    monitor_id INTEGER NOT NULL,
    keyword TEXT NOT NULL,
    canonical_hash TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    score INTEGER NOT NULL,
    credibility_score INTEGER NOT NULL,
    relevance_score INTEGER NOT NULL,
    labels TEXT NOT NULL,
    should_notify INTEGER NOT NULL,
    rationale TEXT NOT NULL,
    sources_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (monitor_id) REFERENCES monitor_keywords(id)
  );

  CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS notification_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hotspot_id INTEGER NOT NULL,
    channel TEXT NOT NULL,
    status TEXT NOT NULL,
    message TEXT,
    sent_at TEXT NOT NULL,
    FOREIGN KEY (hotspot_id) REFERENCES hotspot_events(id)
  );
`);

const selectMonitors = db.prepare(`
  SELECT id, keyword, category, enabled, created_at, updated_at
  FROM monitor_keywords
  ORDER BY updated_at DESC
`);

const insertMonitor = db.prepare(`
  INSERT INTO monitor_keywords (keyword, category, enabled, created_at, updated_at)
  VALUES (@keyword, @category, @enabled, @createdAt, @updatedAt)
`);

const updateMonitorStmt = db.prepare(`
  UPDATE monitor_keywords
  SET keyword = @keyword,
      category = @category,
      enabled = @enabled,
      updated_at = @updatedAt
  WHERE id = @id
`);

const deleteMonitorKeywordStmt = db.prepare('DELETE FROM monitor_keywords WHERE id = ?');
const deleteMonitorHotspotsStmt = db.prepare('DELETE FROM hotspot_events WHERE monitor_id = ?');
const deleteMonitorNotificationLogsStmt = db.prepare(`
  DELETE FROM notification_logs
  WHERE hotspot_id IN (
    SELECT id
    FROM hotspot_events
    WHERE monitor_id = ?
  )
`);

const getMonitorStmt = db.prepare(`
  SELECT id, keyword, category, enabled, created_at, updated_at
  FROM monitor_keywords
  WHERE id = ?
`);

const insertHotspotStmt = db.prepare(`
  INSERT OR IGNORE INTO hotspot_events (
    monitor_id,
    keyword,
    canonical_hash,
    title,
    summary,
    score,
    credibility_score,
    relevance_score,
    labels,
    should_notify,
    rationale,
    sources_json,
    created_at
  ) VALUES (
    @monitorId,
    @keyword,
    @canonicalHash,
    @title,
    @summary,
    @score,
    @credibilityScore,
    @relevanceScore,
    @labels,
    @shouldNotify,
    @rationale,
    @sourcesJson,
    @createdAt
  )
`);

const selectHotspotsStmt = db.prepare(`
  SELECT hotspot_events.*
  FROM hotspot_events
  INNER JOIN monitor_keywords ON monitor_keywords.id = hotspot_events.monitor_id
  ORDER BY created_at DESC
  LIMIT ?
`);

const insertPushSubscriptionStmt = db.prepare(`
  INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_agent, created_at)
  VALUES (@endpoint, @p256dh, @auth, @userAgent, @createdAt)
  ON CONFLICT(endpoint)
  DO UPDATE SET
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    user_agent = excluded.user_agent
`);

const selectPushSubscriptionsStmt = db.prepare('SELECT * FROM push_subscriptions');

const insertNotificationLogStmt = db.prepare(`
  INSERT INTO notification_logs (hotspot_id, channel, status, message, sent_at)
  VALUES (?, ?, ?, ?, ?)
`);

const countNotificationLogsStmt = db.prepare('SELECT COUNT(*) AS count FROM notification_logs');
const selectNotificationsStmt = db.prepare(`
  SELECT
    notification_logs.id,
    notification_logs.channel,
    notification_logs.status,
    notification_logs.message,
    notification_logs.sent_at,
    hotspot_events.keyword,
    hotspot_events.title
  FROM notification_logs
  INNER JOIN hotspot_events ON hotspot_events.id = notification_logs.hotspot_id
  INNER JOIN monitor_keywords ON monitor_keywords.id = hotspot_events.monitor_id
  ORDER BY notification_logs.sent_at DESC
  LIMIT ?
`);

const deleteMonitorCascade = db.transaction((id: number) => {
  deleteMonitorNotificationLogsStmt.run(id);
  deleteMonitorHotspotsStmt.run(id);
  deleteMonitorKeywordStmt.run(id);
});

export function listMonitors(): MonitorKeyword[] {
  return (selectMonitors.all() as Record<string, unknown>[]).map(mapMonitor);
}

export function getMonitor(id: number): MonitorKeyword | undefined {
  const row = getMonitorStmt.get(id) as Record<string, unknown> | undefined;
  return row ? mapMonitor(row) : undefined;
}

export function createMonitor(input: { keyword: string; category: string; enabled: boolean }) {
  const timestamp = new Date().toISOString();
  const result = insertMonitor.run({
    keyword: input.keyword,
    category: input.category,
    enabled: input.enabled ? 1 : 0,
    createdAt: timestamp,
    updatedAt: timestamp,
  });
  return getMonitor(Number(result.lastInsertRowid));
}

export function updateMonitor(id: number, input: { keyword: string; category: string; enabled: boolean }) {
  updateMonitorStmt.run({
    id,
    keyword: input.keyword,
    category: input.category,
    enabled: input.enabled ? 1 : 0,
    updatedAt: new Date().toISOString(),
  });
  return getMonitor(id);
}

export function deleteMonitor(id: number) {
  deleteMonitorCascade(id);
}

export function insertHotspot(input: {
  monitorId: number;
  keyword: string;
  canonicalHash: string;
  title: string;
  summary: string;
  score: number;
  credibilityScore: number;
  relevanceScore: number;
  labels: string[];
  shouldNotify: boolean;
  rationale: string;
  sources: SourceItem[];
}) {
  const timestamp = new Date().toISOString();
  const result = insertHotspotStmt.run({
    ...input,
    labels: JSON.stringify(input.labels),
    shouldNotify: input.shouldNotify ? 1 : 0,
    sourcesJson: JSON.stringify(input.sources),
    createdAt: timestamp,
  });

  if (result.changes === 0) {
    return null;
  }

  const rows = selectHotspotsStmt.all(1) as Record<string, unknown>[];
  return rows.length > 0 ? mapHotspot(rows[0]) : null;
}

export function listHotspots(limit = 30): HotspotEvent[] {
  return (selectHotspotsStmt.all(limit) as Record<string, unknown>[]).map(mapHotspot);
}

export function savePushSubscription(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}) {
  insertPushSubscriptionStmt.run({
    ...input,
    userAgent: input.userAgent ?? null,
    createdAt: new Date().toISOString(),
  });
}

export function listPushSubscriptions() {
  return selectPushSubscriptionsStmt.all() as Array<{
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent?: string;
  }>;
}

export function logNotification(hotspotId: number, channel: string, status: string, message?: string) {
  insertNotificationLogStmt.run(hotspotId, channel, status, message ?? null, new Date().toISOString());
}

export function getNotificationCount() {
  const row = countNotificationLogsStmt.get() as { count: number };
  return row.count;
}

export function listNotifications(limit = 20): NotificationEvent[] {
  return (selectNotificationsStmt.all(limit) as Record<string, unknown>[]).map((row) => ({
    id: Number(row.id),
    keyword: String(row.keyword),
    title: String(row.title),
    channel: String(row.channel),
    status: String(row.status) === 'failed' ? 'failed' : 'sent',
    message: row.message ? String(row.message) : undefined,
    sentAt: String(row.sent_at),
  }));
}

function mapMonitor(row: Record<string, unknown>): MonitorKeyword {
  return {
    id: Number(row.id),
    keyword: String(row.keyword),
    category: String(row.category),
    enabled: Number(row.enabled) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapHotspot(row: Record<string, unknown>): HotspotEvent {
  return {
    id: Number(row.id),
    monitorId: Number(row.monitor_id),
    keyword: String(row.keyword),
    title: String(row.title),
    summary: String(row.summary),
    score: Number(row.score),
    credibilityScore: Number(row.credibility_score),
    relevanceScore: Number(row.relevance_score),
    labels: JSON.parse(String(row.labels)) as string[],
    shouldNotify: Number(row.should_notify) === 1,
    rationale: String(row.rationale),
    sources: JSON.parse(String(row.sources_json)) as SourceItem[],
    createdAt: String(row.created_at),
  };
}
