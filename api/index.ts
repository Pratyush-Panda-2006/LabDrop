import express, { Request, Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import crypto from 'crypto';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

dotenv.config();

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = express();

const SUPABASE_URL = (
  process.env.SUPABASE_URL ||
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  ''
).trim();
const SUPABASE_KEY = (
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();
const BUCKET_NAME = process.env.SUPABASE_BUCKET || 'lab-notebooks';
const METADATA_TABLE = 'files_metadata';

// Salted scrypt hash of the owner dashboard password (never stored in plaintext)
const DEFAULT_DASHBOARD_PASSWORD_HASH =
  'scrypt:69a81f7dea78981c333dc090b31465eb:1fe65ebb026cc2c35097fa25544a495e233918b9d24fac6959d763f76e82866d5c94bd5675d64753eaf18ad2170e590cd90ad85b96f77538f98ad53baa23da12';

// Encrypted user directory: HMAC-SHA256(pin) -> AES-256-GCM(iv:tag:ciphertext) of uploader name
const ENCRYPTED_USERS: Record<string, string> = {
  d16374a8b6e6555337695fed2c0273614b7493b8c127871ba64b232a57e8363b:
    'e2b4b3915fec3c3351f74921:7b3d056ac5a3fc211a800af200a7bd24:9ba8269b14314ef3dec2cb814385b06bd5b5c11f',
  '4767f0693ce9cc2694d0b721ba10d1ac33d4c0d75cbec2975f9eabd8c8418423':
    '956a902982af5088fb22edbe:632bf498d7e7b718a88d5b7d64a73196:ba1a845f908cdc74dbe14d2f9d00',
  '81a028298521b8ea91c30f8b9d27f1de43836ef681a9dd3208dd1beba272f67a':
    '800aa64b529cab96858bc707:c44e90f88ec6ab77a596ffe29393dd37:af5e8f28b3d70726fe2c95c0ae095769c1380284ee',
  a608726d8d54a4e95e36299fd1ce07759964afff82624c1dcb238cb27f406be6:
    'f880a53ca80d26ed260b1b03:741882166a77dd71a818d3c61b9958b4:d2145f34f8ef19cc2868c684d6b731a7d4a0bac0',
  '435abe4e53653481f637a777ea6699f1f1c8e5ed012e274c739762c00b0bab26':
    '6e891b7b2748121f49e08b4e:698553b446e137c02820195178364e33:e88198df3cc13c93781747ecdd',
  ad26461e23051d4bbe32368f6bc3902a17f4fa70a99bc89606c72548d632d4db:
    '7b0a286e1ac15e0cbd9acfb9:96cc8f99f47a3d1dcd53da2450e3c82f:0f7b1481e7457875ab2fb40246f8',
  c40f6af5061c540c364719650752af965e26bbd1e7c7443c18d9f92aa8f5362f:
    '14274d60d2e407437a7831d7:0a74512980c1a2b99172277934d558a6:3470ef06c880d798fba19678d938bfbe',
  '304cd8930ce36783f23ef6f8a5ef899de04d423aede5fabeab8bfe2a85079e68':
    'bb59d6fffef8696e0553d9d9:05f242acfd5081961ae7439b16f1e907:9b35ff12ad30b0045b6801c98840198381',
  af4ad3f92e800d644047776d0c9a99ca93062c320fe0de594195ff3849d9e82a:
    '38df58b30a00e791dec0fa67:ca4d011f978d66ec6be7127cdacee401:967462beff77198c725c7a',
  c4145d382f681ef44cbabafaa6a5dda361a1b8b5702957fdf287d537fa25314d:
    '39c9b3d51c9b4dbab2ddbc42:a7864ed59558099f70da5b8fce3a272c:9f7315855ada25421c',
  a646a5d3f71e3b0e69c828b65fcb20d340abc5b6871df586e7cb059fd5820c45:
    '5602d2f8b20db7d12902d715:f6052506e742079e368c33e6973ad6b7:cbd3bc0bd26cdba4dc7b4ef51450',
};

app.use(cors());
app.use(express.json());

// Memory storage for multer - accepts any file type (.py, .java, .ipynb, etc.)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
  },
});

// Cache for companion metadata fallback to avoid repeated downloads
const metaCache: Map<
  string,
  {
    comment?: string;
    uploaderName?: string;
    pinHash?: string;
    originalName?: string;
    created_at?: string | null;
  }
> = new Map();

// Initialize Supabase Client
let supabase: SupabaseClient | null = null;
if (SUPABASE_URL && SUPABASE_KEY) {
  try {
    supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: false },
    });
    console.log('[Supabase] Initialized client for:', SUPABASE_URL);
  } catch (err) {
    console.error('[Supabase] Failed to initialize Supabase client:', err);
  }
}

function getUsersKey(): Buffer | null {
  const hex = (process.env.USERS_ENCRYPTION_KEY || '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(hex)) {
    return Buffer.from(hex, 'hex');
  }
  return null;
}

function getPinHmacKey(): Buffer {
  const usersKey = getUsersKey();
  if (usersKey) return usersKey;
  return crypto
    .createHash('sha256')
    .update(SUPABASE_KEY || process.env.APP_PIN || 'labdrop-pin-hmac')
    .digest();
}

function hashPin(pin: string): string {
  return crypto.createHmac('sha256', getPinHmacKey()).update(pin).digest('hex');
}

function decryptKnownUser(pin: string): string | null {
  const key = getUsersKey();
  if (!key) return null;

  const pinHash = crypto.createHmac('sha256', key).update(pin).digest('hex');
  const packed = ENCRYPTED_USERS[pinHash];
  if (!packed) return null;

  try {
    const [ivHex, tagHex, cipherHex] = packed.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

// Helper to determine uploader name without exposing any plaintext user table
function resolveUploaderName(pin: string, customName?: string): string {
  if (customName && customName.trim()) {
    return customName.trim();
  }
  const known = decryptKnownUser(pin);
  if (known) {
    return known;
  }
  return 'Lab Student';
}

function verifyDashboardPassword(candidate: string): boolean {
  if (!candidate) return false;

  const envPlain = (process.env.DASHBOARD_PASSWORD || '').trim();
  if (envPlain) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPlain).digest();
    return crypto.timingSafeEqual(a, b);
  }

  const stored = (
    process.env.DASHBOARD_PASSWORD_HASH || DEFAULT_DASHBOARD_PASSWORD_HASH
  ).trim();
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

  try {
    const [, saltHex, hashHex] = parts;
    const derived = crypto.scryptSync(candidate, saltHex, 64);
    const expected = Buffer.from(hashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function extractDashboardPassword(req: Request): string {
  const headerVal = req.headers['x-dashboard-password'];
  if (typeof headerVal === 'string' && headerVal.trim()) {
    return headerVal.trim();
  }
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

function isMissingTableError(error: any): boolean {
  const msg = String(error?.message || '').toLowerCase();
  const code = String(error?.code || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('does not exist')
  );
}

const router = express.Router();

/**
 * Health check endpoint
 */
router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    supabaseConnected: !!supabase,
    bucket: BUCKET_NAME,
  });
});

/**
 * Public runtime config for Supabase Realtime in Playground (never exposes service_role key)
 */
router.get('/playground/config', (_req: Request, res: Response) => {
  const url = (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    ''
  ).trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url || !key) {
    return res.status(503).json({
      success: false,
      error: 'Supabase Realtime public credentials are not configured on the server.',
    });
  }

  return res.json({
    success: true,
    supabaseUrl: url,
    supabaseKey: key,
  });
});

/**
 * Root test endpoint
 */
router.get('/', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'LabDrop API',
    supabaseConnected: !!supabase,
    timestamp: new Date().toISOString(),
  });
});

/**
 * POST /dashboard/auth
 * Verifies dashboard password on every visit
 */
router.post('/dashboard/auth', (req: Request, res: Response) => {
  const password = String(
    req.body?.password || extractDashboardPassword(req) || ''
  ).trim();

  if (!verifyDashboardPassword(password)) {
    return res.status(401).json({
      success: false,
      error: 'Incorrect dashboard password.',
    });
  }

  return res.status(200).json({
    success: true,
    message: 'Dashboard unlocked.',
  });
});

/**
 * POST /upload
 * Uploads file to Supabase Storage and persists metadata in files_metadata table (with .meta.json fallback)
 */
router.post('/upload', upload.single('file'), async (req: Request, res: Response) => {
  try {
    const rawPin = (req.body?.pin || req.headers['x-vault-pin']) as string;
    const pin = (rawPin || '').trim();
    const comment = (req.body?.comment || '').trim();
    const customUploader = (req.body?.uploaderName || '').trim();

    if (!pin || !/^\d{6}$/.test(pin)) {
      return res.status(400).json({
        success: false,
        error: 'A valid 6-digit master PIN is required.',
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'No file uploaded or file was rejected.',
      });
    }

    if (!supabase) {
      return res.status(500).json({
        success: false,
        error: 'Supabase storage is not configured. Please check your environment variables.',
      });
    }

    const uploaderName = resolveUploaderName(pin, customUploader);
    const pinHash = hashPin(pin);
    const originalName = req.file.originalname;
    const timestamp = Date.now();
    const safeFileName = `${timestamp}_${originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const createdAt = new Date().toISOString();

    // 1. Upload file buffer to Supabase Storage
    const { data: uploadData, error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(safeFileName, req.file.buffer, {
        contentType: req.file.mimetype || 'application/octet-stream',
        upsert: true,
      });

    if (uploadError) {
      console.error('[Supabase Upload Error]', uploadError);
      return res.status(400).json({
        success: false,
        error: `Supabase Storage error: ${uploadError.message}. Please make sure bucket "${BUCKET_NAME}" exists in your Supabase dashboard (Storage > New Bucket).`,
      });
    }

    metaCache.set(safeFileName, {
      comment,
      uploaderName,
      pinHash,
      originalName,
      created_at: createdAt,
    });

    // 2. Persist metadata to Supabase Postgres table (files_metadata)
    const { error: dbError } = await supabase.from(METADATA_TABLE).upsert(
      {
        file_key: safeFileName,
        name: originalName,
        size: req.file.size,
        pin_hash: pinHash,
        uploader_name: uploaderName,
        comment,
        created_at: createdAt,
        updated_at: createdAt,
      },
      { onConflict: 'file_key' }
    );

    if (dbError) {
      if (isMissingTableError(dbError)) {
        console.warn('[Metadata Fallback] files_metadata table missing; awaiting .meta.json upload.');
        const metaPayload = JSON.stringify({
          name: originalName,
          comment,
          uploaderName,
          pinHash,
          size: req.file.size,
          created_at: createdAt,
        });
        const { error: metaErr } = await supabase.storage
          .from(BUCKET_NAME)
          .upload(`${safeFileName}.meta.json`, Buffer.from(metaPayload, 'utf-8'), {
            contentType: 'application/json',
            upsert: true,
          });
        if (metaErr) {
          console.warn('[Metadata Save Warning]', metaErr);
        }
      } else {
        console.warn('[Metadata DB Warning]', dbError);
      }
    }

    return res.status(200).json({
      success: true,
      message: 'File successfully uploaded to Supabase Storage.',
      file: {
        key: safeFileName,
        name: originalName,
        size: req.file.size,
        created_at: createdAt,
        comment,
        uploaderName,
        path: uploadData?.path,
      },
    });
  } catch (err: any) {
    console.error('[Upload Exception]', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Internal server error during upload.',
    });
  }
});

/**
 * GET /files
 * - Dashboard mode: requires valid dashboard password
 * - Retrieve mode: requires valid 6-digit PIN and returns only matching files (never returns PINs)
 */
router.get('/files', async (req: Request, res: Response) => {
  try {
    const rawPin = (req.query.pin || req.headers['x-vault-pin']) as string;
    const pin = (rawPin || '').trim();
    const isDashboard = req.query.dashboard === 'true' || req.query.all === 'true' || !pin;

    if (isDashboard) {
      const dashPw = extractDashboardPassword(req);
      if (!verifyDashboardPassword(dashPw)) {
        return res.status(401).json({
          success: false,
          error: 'Dashboard password required.',
        });
      }
    } else if (!/^\d{6}$/.test(pin)) {
      return res.status(400).json({
        success: false,
        error: 'Please enter your 6-digit master PIN to retrieve files.',
      });
    }

    if (!supabase) {
      return res.status(200).json({
        success: true,
        files: [],
        storageType: 'supabase',
      });
    }

    const requestedPinHash = isDashboard ? null : hashPin(pin);

    // 1. Primary path: query files_metadata table
    let dbQuery = supabase
      .from(METADATA_TABLE)
      .select('file_key, name, size, uploader_name, comment, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (requestedPinHash) {
      dbQuery = dbQuery.eq('pin_hash', requestedPinHash);
    }

    const { data: dbRows, error: dbError } = await dbQuery;

    if (!dbError && dbRows) {
      const files = dbRows.map((row: any) => ({
        key: row.file_key,
        name: row.name,
        size: Number(row.size) || 0,
        created_at: row.created_at,
        updated_at: row.updated_at || row.created_at,
        comment: row.comment || '',
        uploaderName: row.uploader_name || 'Lab Student',
      }));

      return res.status(200).json({
        success: true,
        files,
        storageType: 'supabase',
      });
    }

    if (dbError && !isMissingTableError(dbError)) {
      console.warn('[DB Query Notice]', dbError.message);
    }

    // 2. Fallback path if files_metadata table has not been created yet
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .list('', {
        limit: 100,
        sortBy: { column: 'created_at', order: 'desc' },
      });

    if (error) {
      console.warn('[Supabase List Notice]', error.message);
      return res.status(200).json({
        success: true,
        files: [],
        storageType: 'supabase',
        notice: `Bucket "${BUCKET_NAME}" not found or empty.`,
      });
    }

    const fileEntries = (data || []).filter(
      (f) => f.name && !f.name.endsWith('.meta.json') && f.id !== null
    );

    const resolvedFiles = await Promise.all(
      fileEntries.map(async (f) => {
        const match = f.name.match(/^(\d+)_(.+)$/);
        const timestampPrefix = match ? parseInt(match[1], 10) : null;
        const displayName = match ? match[2] : f.name;

        let meta = metaCache.get(f.name);

        if (!meta) {
          try {
            const { data: metaBlob } = await supabase!.storage
              .from(BUCKET_NAME)
              .download(`${f.name}.meta.json`);

            if (metaBlob) {
              const text = await metaBlob.text();
              const parsed = JSON.parse(text);
              const resolvedHash =
                parsed.pinHash || (parsed.pin ? hashPin(String(parsed.pin)) : '');
              meta = {
                comment: parsed.comment || '',
                uploaderName: parsed.uploaderName || 'Lab Student',
                pinHash: resolvedHash,
                originalName: displayName,
                created_at: parsed.created_at || f.created_at || undefined,
              };
              metaCache.set(f.name, meta);
            }
          } catch {
            meta = {
              comment: '',
              uploaderName: 'Lab Student',
              pinHash: '',
              originalName: displayName,
              created_at: f.created_at || undefined,
            };
          }
        }

        let createdAt = meta?.created_at || f.created_at;
        if (!createdAt && timestampPrefix) {
          createdAt = new Date(timestampPrefix).toISOString();
        }

        return {
          key: f.name,
          name: displayName,
          size: f.metadata?.size || 0,
          created_at: createdAt || new Date().toISOString(),
          updated_at: f.updated_at || createdAt,
          comment: meta?.comment || '',
          uploaderName: meta?.uploaderName || 'Lab Student',
          _pinHash: meta?.pinHash || '',
        };
      })
    );

    const allFiles = resolvedFiles.sort((a, b) => {
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const filtered = isDashboard
      ? allFiles
      : allFiles.filter((f) => f._pinHash && f._pinHash === requestedPinHash);

    const finalFiles = filtered.map(({ _pinHash, ...rest }) => rest);

    return res.status(200).json({
      success: true,
      files: finalFiles,
      storageType: 'supabase',
    });
  } catch (err: any) {
    console.error('[List Files Exception]', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Internal server error while fetching files.',
    });
  }
});

/**
 * Helper: verify download authorization (either dashboard password or matching 6-digit PIN)
 */
async function authorizeFileDownload(req: Request, fileKey: string): Promise<boolean> {
  const dashPw = extractDashboardPassword(req);
  if (verifyDashboardPassword(dashPw)) {
    return true;
  }

  const rawPin = (req.query.pin || req.headers['x-vault-pin']) as string;
  const pin = (rawPin || '').trim();
  if (!/^\d{6}$/.test(pin)) {
    return false;
  }

  const candidateHash = hashPin(pin);

  // Check DB first
  if (supabase) {
    const { data, error } = await supabase
      .from(METADATA_TABLE)
      .select('pin_hash')
      .eq('file_key', fileKey)
      .maybeSingle();

    if (!error && data) {
      return data.pin_hash === candidateHash;
    }

    // Fallback to metaCache / .meta.json if table missing
    const cached = metaCache.get(fileKey);
    if (cached?.pinHash) {
      return cached.pinHash === candidateHash;
    }

    try {
      const { data: metaBlob } = await supabase.storage
        .from(BUCKET_NAME)
        .download(`${fileKey}.meta.json`);
      if (metaBlob) {
        const parsed = JSON.parse(await metaBlob.text());
        const storedHash =
          parsed.pinHash || (parsed.pin ? hashPin(String(parsed.pin)) : '');
        return storedHash === candidateHash;
      }
    } catch {
      return false;
    }
  }

  return false;
}

/**
 * GET /download/:fileKey
 * Requires valid dashboard password OR matching 6-digit PIN
 */
router.get('/download/:fileKey', async (req: Request, res: Response) => {
  try {
    const fileKey = req.params.fileKey;

    if (!fileKey) {
      return res.status(400).json({
        success: false,
        error: 'File key is required.',
      });
    }

    if (!supabase) {
      return res.status(500).json({
        success: false,
        error: 'Supabase storage not configured.',
      });
    }

    const authorized = await authorizeFileDownload(req, fileKey);
    if (!authorized) {
      return res.status(403).json({
        success: false,
        error: 'Unauthorized. Valid PIN or dashboard password is required to download this file.',
      });
    }

    const { data: fileBlob, error: downloadError } = await supabase.storage
      .from(BUCKET_NAME)
      .download(fileKey);

    if (downloadError || !fileBlob) {
      return res.status(404).json({
        success: false,
        error: downloadError?.message || 'File not found in Supabase Storage.',
      });
    }

    const arrayBuffer = await fileBlob.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const match = fileKey.match(/^\d+_(.+)$/);
    const displayName = match ? match[1] : fileKey;

    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(displayName)}"`);
    res.setHeader('Content-Type', 'application/octet-stream');
    return res.send(buffer);
  } catch (err: any) {
    console.error('[Download Exception]', err);
    return res.status(500).json({
      success: false,
      error: err.message || 'Internal server error during download.',
    });
  }
});

/**
 * DELETE /files/:fileKey
 * Protected by dashboard password
 */
router.delete('/files/:fileKey', async (req: Request, res: Response) => {
  try {
    const dashPw = extractDashboardPassword(req);
    if (!verifyDashboardPassword(dashPw)) {
      return res.status(401).json({
        success: false,
        error: 'Dashboard password required to delete files.',
      });
    }

    const fileKey = req.params.fileKey;

    if (!fileKey) {
      return res.status(400).json({ success: false, error: 'File key is required.' });
    }

    metaCache.delete(fileKey);

    if (supabase) {
      await supabase.from(METADATA_TABLE).delete().eq('file_key', fileKey);
      const { error } = await supabase.storage
        .from(BUCKET_NAME)
        .remove([fileKey, `${fileKey}.meta.json`]);
      if (error) {
        return res.status(400).json({ success: false, error: error.message });
      }
    }

    return res.json({ success: true, message: 'File deleted from Supabase Storage.' });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message });
  }
});

// Mount router on BOTH /api and / to handle all rewrite scenarios seamlessly
app.use('/api', router);
app.use('/', router);

// Global error handler
app.use((err: any, _req: Request, res: Response, _next: any) => {
  console.error('[API Error Handler]', err);
  res.status(500).json({
    success: false,
    error: err?.message || 'Server error encountered in LabDrop API.',
  });
});

export { app };
export default app;
