import request from 'supertest';
import { describe, expect, it } from 'vitest';

describe('server health', () => {
  it('returns health payload', async () => {
    process.env.DB_PATH = ':memory:';
    const { createApp } = await import('../src/app.js');
    const app = createApp();
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
  });

  it('deletes monitor with related hotspots and notifications', async () => {
    process.env.DB_PATH = ':memory:';

    const [{ createApp }, dbModule] = await Promise.all([
      import('../src/app.js'),
      import('../src/db.js'),
    ]);

    const monitor = dbModule.createMonitor({
      keyword: 'Delete Cascade',
      category: 'test',
      enabled: true,
    });

    const hotspot = dbModule.insertHotspot({
      monitorId: monitor!.id,
      keyword: monitor!.keyword,
      canonicalHash: 'delete-cascade-hotspot',
      title: 'Delete Cascade Hotspot',
      summary: 'summary',
      score: 72,
      credibilityScore: 70,
      relevanceScore: 74,
      labels: ['test'],
      shouldNotify: true,
      rationale: 'test rationale',
      sources: [
        {
          source: 'bing',
          sourceItemId: 'delete-cascade-source',
          title: 'Delete Cascade Hotspot',
          content: 'summary',
          url: 'https://example.com/delete-cascade',
          fetchedAt: new Date().toISOString(),
        },
      ],
    });

    dbModule.logNotification(hotspot!.id, 'email', 'sent');

    const app = createApp();
    const response = await request(app).delete(`/api/monitors/${monitor!.id}`);

    expect(response.status).toBe(204);
    expect(dbModule.getMonitor(monitor!.id)).toBeUndefined();
    expect(dbModule.listHotspots().some((item) => item.monitorId === monitor!.id)).toBe(false);
    expect(dbModule.getNotificationCount()).toBe(0);
  });
});
