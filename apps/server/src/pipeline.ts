import type { HotspotEvent, MonitorKeyword, SourceItem } from './types.js';
import { analyzeHotspot } from './ai.js';
import { insertHotspot } from './db.js';
import { sendNotifications } from './notifications.js';
import { collectSourceItems } from './sources.js';
import { hashText } from './utils.js';

export async function scanMonitor(monitor: MonitorKeyword): Promise<HotspotEvent[]> {
  const sourceResults = await collectSourceItems(monitor);
  const flatItems = sourceResults.flatMap((result) => result.items);
  const groupedItems = groupItems(flatItems);
  const created: HotspotEvent[] = [];

  for (const group of groupedItems) {
    const analysis = await analyzeHotspot(monitor, group);
    const title = group[0]?.title ?? monitor.keyword;
    const saved = insertHotspot({
      monitorId: monitor.id,
      keyword: monitor.keyword,
      canonicalHash: hashText(`${monitor.keyword}:${title}`),
      title,
      summary: analysis.summary,
      score: analysis.heatScore,
      credibilityScore: analysis.credibilityScore,
      relevanceScore: analysis.relevanceScore,
      labels: analysis.labels,
      shouldNotify: analysis.shouldNotify,
      rationale: analysis.rationale,
      sources: group,
    });

    if (!saved) {
      continue;
    }

    created.push(saved);

    if (saved.shouldNotify) {
      await sendNotifications(saved);
    }
  }

  return created;
}

function groupItems(items: SourceItem[]) {
  const groups = new Map<string, SourceItem[]>();

  for (const item of items) {
    const key = normalizeTitle(item.title);
    const existing = groups.get(key) ?? [];
    existing.push(item);
    groups.set(key, existing);
  }

  return Array.from(groups.values()).sort((left, right) => right.length - left.length);
}

function normalizeTitle(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/gi, ' ').trim();
}
