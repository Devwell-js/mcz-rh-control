<<<<<<< HEAD
import fs from 'node:fs';
=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ensureDatabase, dbPath, isRemoteDb, cleanupExpiredSessions, runDailyBackup } from './db.js';
<<<<<<< HEAD
import { csrfOriginGuard } from './auth.js';
import apiRouter from './routes/index.js';
=======
import apiRouter from './routes.js';
>>>>>>> e0aeadf59795789209355382c11d712530b6104f

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
<<<<<<< HEAD
const distDir = path.join(rootDir, 'dist');
=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
<<<<<<< HEAD
  app.disable('x-powered-by');

=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
<<<<<<< HEAD
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f
    next();
  });
  app.use(express.json({ limit: '10mb' }));

<<<<<<< HEAD
  app.use('/api', csrfOriginGuard);
=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f
  app.use('/api', async (req, res, next) => {
    try {
      await ensureDatabase();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', apiRouter);
<<<<<<< HEAD
=======
  app.use('/assets', express.static(path.join(rootDir, 'assets')));

  app.get('/', (req, res) => {
    res.sendFile(path.join(rootDir, 'index.html'));
  });
>>>>>>> e0aeadf59795789209355382c11d712530b6104f

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Rota não encontrada.' });
  });

<<<<<<< HEAD
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
  }
  app.use('/assets', express.static(path.join(rootDir, 'assets')));

  app.get('*', (req, res) => {
    const distIndex = path.join(distDir, 'index.html');
    if (fs.existsSync(distIndex)) {
      return res.sendFile(distIndex);
    }
    return res.sendFile(path.join(rootDir, 'index.html'));
  });

=======
>>>>>>> e0aeadf59795789209355382c11d712530b6104f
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
