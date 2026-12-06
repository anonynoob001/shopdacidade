// Shop da Cidade - Full-Stack Express Server (Port 3000, Security Headers, Cookie Auth & Vite Middlewares)
import express, { Request, Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { createNodeSqliteAdapter, setGlobalDb } from './src/worker/db.ts';
import { dispatchApiRequest } from './src/worker/router.ts';
import { setMasterSecretKey } from './src/worker/services/secrets.ts';
import { seedDatabase } from './src/worker/services/seed.ts';
import { getCorsHeaders, getSecurityHeaders, isBlockedSensitivePath, isEmbeddedPreviewHost } from './src/worker/utils/httpSecurity.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const args = process.argv.slice(2);
const portIndex = args.indexOf('--port');
const cliPort = portIndex !== -1 && args[portIndex + 1] ? parseInt(args[portIndex + 1]) : null;
const isProduction = process.env.NODE_ENV === 'production';
const PORT = cliPort || (isProduction && process.env.PORT ? Number(process.env.PORT) : 3000);

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Global security middleware: block sensitive files & apply baseline security headers
  app.use((req: Request, res: Response, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const host = typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host']
      : typeof req.headers.host === 'string'
      ? req.headers.host
      : undefined;
    const isHttps =
      req.headers['x-forwarded-proto'] === 'https' ||
      req.secure ||
      String(origin || '').startsWith('https://') ||
      String(referer || '').startsWith('https://') ||
      isEmbeddedPreviewHost(host, origin);
    const isApi = req.path.startsWith('/api/');

    // Allow Vite dev modules in development while always blocking dotfiles, configs, SQL, backups, .data
    const blocked = isBlockedSensitivePath(req.path);
    const allowViteDevSrc =
      !isProduction &&
      req.path.startsWith('/src/') &&
      !req.path.startsWith('/src/worker/') &&
      /\.(tsx?|css|png|jpg|webp)(\?.*)?$/i.test(req.path);
    if (blocked && !allowViteDevSrc) {
      res.status(404).send('Not Found');
      return;
    }

    const secHeaders = getSecurityHeaders({ isHttps, isProduction, isApi });
    for (const [k, v] of Object.entries(secHeaders)) {
      res.setHeader(k, v);
    }

    if (isApi) {
      const cors = getCorsHeaders(origin, host);
      for (const [k, v] of Object.entries(cors)) {
        res.setHeader(k, v);
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }

    next();
  });

  // Ensure data directory exists
  const dataDir = path.resolve(__dirname, '.data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  // Initialize or load persistent server-side encryption key for API secrets
  const masterKeyPath = path.resolve(dataDir, '.master_secret');
  try {
    if (!process.env.SECRETS_ENCRYPTION_KEY && !process.env.ASAAS_ENCRYPTION_KEY) {
      if (fs.existsSync(masterKeyPath)) {
        const storedKey = fs.readFileSync(masterKeyPath, 'utf-8').trim();
        if (storedKey) setMasterSecretKey(storedKey);
      } else {
        const generatedKey = crypto.randomBytes(32).toString('hex');
        fs.writeFileSync(masterKeyPath, generatedKey, { mode: 0o600 });
        setMasterSecretKey(generatedKey);
      }
    }
  } catch (secErr) {
    console.warn('[Shop da Cidade] Master secret setup note:', secErr);
  }

  // Initialize SQLite database
  const dbPath = path.resolve(dataDir, 'shop_carajas.db');
  const sqliteInstance = new DatabaseSync(dbPath);
  sqliteInstance.exec('PRAGMA foreign_keys = ON;');

  const dbAdapter = createNodeSqliteAdapter(sqliteInstance);
  setGlobalDb(dbAdapter);

  // Apply schema migrations cleanly
  try {
    const migrationPath = path.resolve(__dirname, 'migrations', '0001_initial_schema.sql');
    if (fs.existsSync(migrationPath)) {
      const migrationSql = fs.readFileSync(migrationPath, 'utf-8');
      sqliteInstance.exec(migrationSql);
    }

    const ensureColumns = (table: string, cols: [string, string][]) => {
      const existing = (sqliteInstance.prepare(`PRAGMA table_info(${table})`).all() as any[]).map(c => c.name);
      for (const [col, def] of cols) {
        if (!existing.includes(col)) {
          try {
            sqliteInstance.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
          } catch {}
        }
      }
    };

    ensureColumns('stores', [
      ['theme_color_primary', "TEXT DEFAULT '#fdca04'"],
      ['theme_color_secondary', "TEXT DEFAULT '#0f172a'"],
      ['custom_announcement', 'TEXT'],
      ['instagram', 'TEXT'],
      ['neighborhood_fees_json', 'TEXT'],
      ['asaas_wallet_id', 'TEXT']
    ]);

    ensureColumns('service_providers', [['asaas_wallet_id', 'TEXT']]);

    ensureColumns('orders', [
      ['customer_cpf_cnpj', 'TEXT'],
      ['asaas_charge_id', 'TEXT'],
      ['asaas_invoice_url', 'TEXT'],
      ['access_token', 'TEXT'],
      ['access_token_expires_at', 'DATETIME']
    ]);

    ensureColumns('service_schedules', [['total_price', 'REAL']]);

    ensureColumns('users', [
      ['cpf_cnpj', 'TEXT'],
      ['email_verified', 'INTEGER DEFAULT 0'],
      ['two_factor_enabled', 'INTEGER DEFAULT 0'],
      ['two_factor_secret', 'TEXT'],
      ['two_factor_backup_codes', 'TEXT'],
      ['terms_accepted_at', 'DATETIME'],
      ['terms_version', 'TEXT'],
      ['privacy_version', 'TEXT']
    ]);

    // Upgrade legacy auth_state table (value_json -> value) if present
    try {
      const authStateCols = (sqliteInstance.prepare('PRAGMA table_info(auth_state)').all() as any[]).map(c => c.name);
      if (authStateCols.length > 0 && !authStateCols.includes('value')) {
        sqliteInstance.exec('DROP TABLE IF EXISTS auth_state;');
      }
    } catch {}

    sqliteInstance.exec(`
      CREATE TABLE IF NOT EXISTS password_resets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        code TEXT NOT NULL,
        expires_at DATETIME NOT NULL,
        used INTEGER NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS auth_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER NOT NULL
      );
    `);

    // Clear legacy synthetic placeholders if still untouched from old seeds
    try {
      sqliteInstance.exec(`
        UPDATE platform_settings SET value = '' WHERE key = 'official_whatsapp' AND value = '(94) 99123-4567';
        UPDATE platform_settings SET value = '' WHERE key = 'pix_key' AND value IN ('financeiro@shopdacidade.com.br', 'financeiro@shopcarajas.com.br');
        UPDATE platform_settings SET value = '' WHERE key = 'pix_beneficiary' AND value IN ('SHOP DA CIDADE LTDA', 'SHOP CARAJAS LTDA');
      `);
    } catch {}
  } catch (migErr) {
    console.warn('[Shop da Cidade] Migration execution note:', migErr);
  }

  try {
    await seedDatabase(dbAdapter);
  } catch (seedErr) {
    console.warn('[Shop da Cidade] Database seed note:', seedErr);
  }

  const uploadsDir = path.resolve(dataDir, 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  // Serve locally uploaded media files (disallow SVG or path traversal)
  app.get('/api/media/*', (req: Request, res: Response) => {
    const relKey = req.path.replace(/^\/api\/media\//, '');
    if (!relKey || /\.svg$/i.test(relKey)) {
      res.status(404).send('Media not found');
      return;
    }
    const resolved = path.resolve(uploadsDir, relKey);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).send('Media not found');
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  // Mount API router on /api/*
  app.all('/api/*', async (req: Request, res: Response) => {
    try {
      const headersObj: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headersObj[k.toLowerCase()] = v;
      }

      const queryObj: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.query)) {
        if (typeof v === 'string') queryObj[k] = v;
      }

      const saveLocalMedia = async (objectKey: string, bytes: Uint8Array) => {
        const target = path.resolve(uploadsDir, objectKey);
        if (!target.startsWith(uploadsDir + path.sep)) {
          throw new Error('Caminho inválido');
        }
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, bytes);
        return `/api/media/${objectKey}`;
      };

      const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const reqReferer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
      const reqHost = typeof req.headers['x-forwarded-host'] === 'string'
        ? req.headers['x-forwarded-host']
        : typeof req.headers.host === 'string'
        ? req.headers.host
        : undefined;
      const isHttpsReq =
        req.headers['x-forwarded-proto'] === 'https' ||
        req.secure ||
        String(reqOrigin || '').startsWith('https://') ||
        String(reqReferer || '').startsWith('https://') ||
        isEmbeddedPreviewHost(reqHost, reqOrigin);

      const apiRes = await dispatchApiRequest(
        {
          method: req.method,
          path: req.path,
          query: queryObj,
          headers: headersObj,
          body: req.body,
          isHttps: isHttpsReq,
          origin: reqOrigin,
          host: reqHost,
          saveLocalMedia
        },
        dbAdapter
      );

      if (apiRes.headers) {
        for (const [k, v] of Object.entries(apiRes.headers)) {
          res.setHeader(k, v);
        }
      }

      if (Array.isArray(apiRes.setCookies) && apiRes.setCookies.length > 0) {
        res.setHeader('Set-Cookie', apiRes.setCookies);
      }

      res.status(apiRes.status).json(apiRes.data);
    } catch (err: any) {
      console.error('Server API error:', err);
      res.status(500).json({ error: 'Erro interno no servidor.' });
    }
  });

  // Mount Vite or production static files (real 404 for unknown non-HTML extensions)
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false
      },
      appType: 'spa'
    });
    app.use((req: Request, res: Response, next) => {
      const lastSeg = req.path.split('/').pop() || '';
      const hasUnknownExt = /\.[a-zA-Z0-9]{1,8}$/.test(lastSeg) && !/\.(html?|js|ts|tsx|jsx|css|png|jpg|jpeg|webp|svg|ico|woff2?|json|txt|xml|webmanifest)$/i.test(lastSeg);
      if (hasUnknownExt && !req.path.startsWith('/@')) {
        res.status(404).send('Not Found');
        return;
      }
      next();
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      const lastSeg = req.path.split('/').pop() || '';
      if (/\.[a-zA-Z0-9]{1,8}$/.test(lastSeg) && !/\.html?$/i.test(lastSeg)) {
        res.status(404).send('Not Found');
        return;
      }
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Shop da Cidade] Server online on http://0.0.0.0:${PORT} (Canaã dos Carajás - PA)`);
  });
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
