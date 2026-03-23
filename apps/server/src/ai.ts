import { env } from './config.js';
import type { HotspotAnalysis, MonitorKeyword, SourceItem } from './types.js';
import { clamp } from './utils.js';

export async function analyzeHotspot(
  monitor: MonitorKeyword,
  items: SourceItem[],
): Promise<HotspotAnalysis> {
  if (!env.OPENROUTER_API_KEY) {
    return heuristicAnalysis(monitor, items);
  }

  const itemPreview = items.slice(0, 5).map((item) => ({
    source: item.source,
    title: item.title,
    content: item.content.slice(0, 500),
    url: item.url,
  }));

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      'HTTP-Referer': env.OPENROUTER_REFERER,
      'X-OpenRouter-Title': env.OPENROUTER_TITLE,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: env.OPENROUTER_MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a trend detection engine. Return compact JSON only with keys relevanceScore, heatScore, credibilityScore, labels, summary, shouldNotify, rationale.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            keyword: monitor.keyword,
            category: monitor.category,
            candidateItems: itemPreview,
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    return heuristicAnalysis(monitor, items);
  }

  const payload = (await response.json()) as any;
  const content = payload?.choices?.[0]?.message?.content;

  if (typeof content !== 'string') {
    return heuristicAnalysis(monitor, items);
  }

  try {
    const parsed = JSON.parse(content);
    return {
      relevanceScore: clamp(Number(parsed.relevanceScore ?? 70)),
      heatScore: clamp(Number(parsed.heatScore ?? 60)),
      credibilityScore: clamp(Number(parsed.credibilityScore ?? 65)),
      labels: Array.isArray(parsed.labels) ? parsed.labels.map(String).slice(0, 6) : ['ai-monitor'],
      summary: String(parsed.summary ?? items[0]?.title ?? monitor.keyword),
      shouldNotify: Boolean(parsed.shouldNotify),
      rationale: String(parsed.rationale ?? 'AI analysis completed.'),
    };
  } catch {
    return heuristicAnalysis(monitor, items);
  }
}

function heuristicAnalysis(monitor: MonitorKeyword, items: SourceItem[]): HotspotAnalysis {
  const sourceCount = new Set(items.map((item) => item.source)).size;
  const title = items[0]?.title ?? monitor.keyword;
  const summary = items
    .slice(0, 3)
    .map((item) => `${item.source}: ${item.title}`)
    .join(' | ');

  const relevanceScore = clamp(60 + sourceCount * 8);
  const heatScore = clamp(55 + items.length * 4 + sourceCount * 6);
  const credibilityScore = clamp(50 + sourceCount * 10);

  return {
    relevanceScore,
    heatScore,
    credibilityScore,
    labels: ['monitor', monitor.category, sourceCount >= 3 ? 'multi-source' : 'single-wave'],
    summary: summary || title,
    shouldNotify: heatScore >= 68 && relevanceScore >= 65,
    rationale: `Fallback heuristic used. Sources=${sourceCount}, items=${items.length}.`,
  };
}
