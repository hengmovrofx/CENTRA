import crypto from 'node:crypto';
import express from 'express';
import type { Request, Response } from 'express';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { validateCentraExportPayload } from '../../src/shared/contracts.ts';
import type { UserPreferences } from '../../src/types/lifeos.ts';

const DEFAULT_FALLBACK_PREFS: UserPreferences = {
  displayName: 'Alex Mercer',
  email: 'alex@centra.app',
  roleLabel: 'Product & Systems Design',
  theme: 'light',
  currency: 'USD',
  weekStartsOnMonday: true,
};

function isDatabaseConfigured(): boolean {
  return Boolean(process.env.SQL_HOST && process.env.SQL_DB_NAME && process.env.SQL_USER);
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Public health & readiness metadata (no secrets or internal connection details)
  router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'centra-api',
      storageMode: isDatabaseConfigured() ? 'postgres' : 'local-first',
      databaseConfigured: isDatabaseConfigured(),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      telegramConfigured: Boolean(process.env.TELEGRAM_WEBHOOK_SECRET?.trim()),
    });
  });

  // Auth status probe
  router.get('/auth/status', (_req: Request, res: Response) => {
    res.json({
      authenticated: false,
      providerConfigured: isDatabaseConfigured(),
      mode: 'local-workspace',
    });
  });

  // Protected backup verification & deduplication dry-run endpoint
  router.post(
    '/migration/verify',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const report = validateCentraExportPayload(req.body, DEFAULT_FALLBACK_PREFS);
      if (!report.valid || !report.normalizedState) {
        res.status(400).json({
          valid: false,
          errors: report.errors,
        });
        return;
      }

      const checksum = crypto
        .createHash('sha256')
        .update(JSON.stringify(report.normalizedState))
        .digest('hex');

      res.json({
        valid: true,
        userId: req.authUser?.userId,
        checksum,
        duplicatesSkipped: report.duplicatesSkipped,
        counts: report.counts,
      });
    }
  );

  // Protected Telegram account-link code endpoint (ready for DB integration)
  router.post(
    '/integrations/telegram/link-code',
    requireAuth,
    (_req: AuthenticatedRequest, res: Response) => {
      if (!isDatabaseConfigured()) {
        res.status(503).json({
          error: 'Database must be provisioned before linking a Telegram account.',
        });
        return;
      }
      res.status(501).json({ error: 'Telegram account linking not yet enabled.' });
    }
  );

  // Telegram webhook endpoint (timing-safe secret verification)
  router.post('/webhooks/telegram', (req: Request, res: Response) => {
    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (!expectedSecret) {
      res.status(503).json({ error: 'Telegram webhook is not configured.' });
      return;
    }

    const provided = req.header('X-Telegram-Bot-Api-Secret-Token') ?? '';
    const providedBuf = Buffer.from(provided);
    const expectedBuf = Buffer.from(expectedSecret);

    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      res.status(401).json({ error: 'Invalid webhook secret' });
      return;
    }

    res.status(202).json({ accepted: true });
  });

  // Protected AI Assistant server-side proxy boundary
  router.post(
    '/assistant/query',
    requireAuth,
    (req: AuthenticatedRequest, res: Response) => {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt || prompt.length > 2000) {
        res.status(400).json({ error: 'Prompt must be between 1 and 2000 characters.' });
        return;
      }

      if (!process.env.GEMINI_API_KEY?.trim() || !isDatabaseConfigured()) {
        res.status(503).json({
          error: 'AI Assistant backend is in standby until server configuration is completed.',
        });
        return;
      }

      res.status(501).json({ error: 'AI query execution is reserved for the next phase.' });
    }
  );

  // Clean JSON 404 for unknown API paths
  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found' });
  });

  return router;
}
