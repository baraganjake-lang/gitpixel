import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { attachUser, verifyCsrf } from './server/auth.ts';
import { initSchema } from './server/db.ts';
import { createApiRouter } from './server/routes.ts';
import { seedInitialData } from './server/seed.ts';
import { initWebSocketServer } from './server/ws.ts';

async function startServer() {
  initSchema();
  seedInitialData();

  const app = express();
  const server = http.createServer(app);

  app.set('trust proxy', true);
  app.use(express.json({ limit: '6mb' }));
  app.use('/api', verifyCsrf, attachUser, createApiRouter());

  initWebSocketServer(server);

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`gitpixel server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
