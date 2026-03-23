import process from 'node:process';

const [keyword, category = 'general'] = process.argv.slice(2);

if (!keyword) {
  console.error('Usage: node .github/skills/hot-monitor-scout/scripts/scan.mjs <keyword> [category]');
  process.exit(1);
}

const baseUrl = process.env.HOT_MONITOR_BASE_URL || 'http://localhost:8787';

const headers = {
  'Content-Type': 'application/json',
};

const monitors = await fetchJson(`${baseUrl}/api/monitors`);
let monitor = monitors.find((item) => item.keyword.toLowerCase() === keyword.toLowerCase());

if (!monitor) {
  monitor = await fetchJson(`${baseUrl}/api/monitors`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      keyword,
      category,
      enabled: true,
    }),
  });
}

const scanResult = await fetchJson(`${baseUrl}/api/monitors/${monitor.id}/scan`, {
  method: 'POST',
  headers,
});

const dashboard = await fetchJson(`${baseUrl}/api/dashboard`);
const hotspots = dashboard.hotspots.filter((item) => item.keyword.toLowerCase() === keyword.toLowerCase());

console.log(
  JSON.stringify(
    {
      keyword,
      monitorId: monitor.id,
      newHotspots: scanResult.hotspots.length,
      totalKeywordHotspots: hotspots.length,
      hotspots: hotspots.slice(0, 10),
    },
    null,
    2,
  ),
);

async function fetchJson(url, init) {
  const response = await fetch(url, init);

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Request failed ${response.status}: ${text}`);
  }

  return response.json();
}
