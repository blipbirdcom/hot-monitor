import { createServer } from 'node:http';
import cron from 'node-cron';
import { WebSocket, WebSocketServer } from 'ws';
import { env } from './config.js';
import { createApp } from './app.js';
import { listMonitors } from './db.js';
import { scanMonitor } from './pipeline.js';
import type { HotspotEvent } from './types.js';

const sockets = new Set<WebSocket>();

function broadcast(hotspot: HotspotEvent) {
  const payload = JSON.stringify({ type: 'hotspot.created', data: hotspot });

  for (const socket of sockets) {
    if (socket.readyState === socket.OPEN) {
      socket.send(payload);
    }
  }
}

const app = createApp(broadcast);
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (socket) => {
  sockets.add(socket);
  socket.send(JSON.stringify({ type: 'connection.ready', data: { at: new Date().toISOString() } }));
  socket.on('close', () => {
    sockets.delete(socket);
  });
});

cron.schedule(`*/${env.SCAN_INTERVAL_MINUTES} * * * *`, async () => {
  const monitors = listMonitors().filter((monitor) => monitor.enabled);

  for (const monitor of monitors) {
    const hotspots = await scanMonitor(monitor);
    hotspots.forEach(broadcast);
  }
});

server.listen(env.PORT, () => {
  console.log(`Hot Monitor server listening on http://localhost:${env.PORT}`);
});
