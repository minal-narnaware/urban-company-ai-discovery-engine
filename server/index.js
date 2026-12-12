import express from 'express';
import cors from 'cors';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getConfig } from './config.js';
import apiRouter from './routes/api.js';
import { repository } from './storage/repository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

export function createApp() {
  const app = express();
  const allowedOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map(u => u.trim())
    : ['*'];

  app.use(cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (
        allowedOrigins.includes('*') ||
        allowedOrigins.includes(origin) ||
        origin.endsWith('.onrender.com') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1')
      ) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }));

  app.use(express.json({ limit: '15mb' }));
  app.use(express.urlencoded({ extended: true, limit: '15mb' }));

  const handleHealth = (req, res) => {
    try {
      const records = repository.getAllRecords();
      const evidenceLog = repository.getEvidenceLog();
      res.json({
        status: 'healthy',
        time: new Date().toISOString(),
        service: 'Urban Company AI Customer Discovery Engine',
        environment: process.env.NODE_ENV || 'development',
        storage: {
          data_dir: repository.getDataDir(),
          records_count: records.length,
          genuine_count: records.filter(r => r.data_classification === 'GENUINE').length,
          unverified_count: records.filter(r => r.data_classification === 'UNVERIFIED').length,
          first_party_survey_count: repository.getSurveyResponses().length,
          evidence_log_count: evidenceLog.length,
        },
      });
    } catch (err) {
      res.status(500).json({ status: 'degraded', error: err.message });
    }
  };

  app.get('/health', handleHealth);
  app.get('/api/health', handleHealth);

  app.use('/api', apiRouter);

  // Serve built frontend in production (Render single-service or local preview)
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/health).*/, (req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    app.get('/', (req, res) => {
      res.json({
        service: 'Urban Company AI Customer Discovery Engine API',
        status: 'online',
        health: '/health',
        api_base: '/api',
      });
    });
  }

  app.use((err, req, res, _next) => {
    console.error('[Server Error]', err);
    res.status(500).json({ error: 'Internal server error occurred' });
  });

  return app;
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const cfg = getConfig();
  const app = createApp();
  app.listen(cfg.port, () => {
    console.log(`[UC Discovery Engine API] Running on http://127.0.0.1:${cfg.port}`);
  });
}
