import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import App from '../src/App';

vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({
  ok: true,
  json: () => Promise.resolve({
    monitors: [],
    hotspots: [],
    notifications: [],
    stats: {
      activeMonitors: 0,
      totalHotspots: 0,
      notificationsSent: 0,
      sourceCoverage: 5,
    },
    sourceHealth: [],
  }),
} as Response)));

describe('App', () => {
  it('renders the main heading', async () => {
    render(<App />);
    expect(await screen.findByText('多源热点信号台，专盯 AI 世界的新爆点。')).toBeInTheDocument();
  });
});
