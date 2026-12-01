import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ensureDatabase, dbPath, isRemoteDb, cleanupExpiredSessions, runDailyBackup } from './db.js';
import apiRouter from './routes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  app.use('/api', async (req, res, next) => {
    try {
      await ensureDatabase();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', apiRouter);
  app.use('/assets', express.static(path.join(rootDir, 'assets')));

  app.get('/', (req, res) => {
    res.sendFile(path.join(rootDir, 'index.html'));
  });

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Rota não encontrada.' });
  });

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'Erro interno do servidor.' });
  });

  return app;
}

function getLocalNetworkUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const entries of Object.values(nets)) {
    for (const net of entries || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';

  await ensureDatabase();
  await cleanupExpiredSessions();
  if (!isRemoteDb && !process.env.DB_PATH) {
    await runDailyBackup();
  }

  setInterval(() => {
    cleanupExpiredSessions()
      .then(() => {
        if (!isRemoteDb && !process.env.DB_PATH) return runDailyBackup();
      })
      .catch((err) => console.error('Erro na manutenção automática:', err));
  }, 6 * 60 * 60 * 1000).unref();

  const app = createApp();
  app.listen(PORT, HOST, () => {
    console.log('\n========================================');
    console.log('  MCZ RH Control - Servidor iniciado');
    console.log('========================================');
    console.log(`Banco de dados: ${isRemoteDb ? 'Turso (' + dbPath + ')' : dbPath}`);
    console.log(`Acesso local:   http://localhost:${PORT}`);
    const lanUrls = getLocalNetworkUrls(PORT);
    if (lanUrls.length > 0) {
      for (const url of lanUrls) {
        console.log(`Rede local:     ${url}`);
      }
    }
    console.log('========================================\n');
  });
}
