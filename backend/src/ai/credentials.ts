import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { AiConfig } from './adapter-agent';

function encryptionKey(): Buffer {
  const raw = process.env.ARCLINE_AI_ENCRYPTION_KEY ?? '';
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32 || key.toString('base64') !== raw) throw new Error('AI encryption key is not configured');
  return key;
}

function normalizeUrl(value: string): string {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))))
    throw new Error('Invalid AI endpoint');
  return url.toString().replace(/\/$/, '');
}

function validate(config: AiConfig): AiConfig {
  if (!config || typeof config.baseUrl !== 'string' || typeof config.apiKey !== 'string' ||
      typeof config.model !== 'string' || !config.apiKey.length || config.apiKey.length > 4096 ||
      !config.model.length || config.model.length > 200) throw new Error('Invalid AI configuration');
  const baseUrl = normalizeUrl(config.baseUrl);
  const allowed = (process.env.ARCLINE_AI_ALLOWED_URLS ?? 'http://127.0.0.1:8083/v1,http://localhost:8083/v1,https://api.openai.com/v1')
    .split(',').map(s => normalizeUrl(s.trim()));
  if (!allowed.includes(baseUrl)) throw new Error('AI endpoint is not allowed');
  return { baseUrl, apiKey: config.apiKey, model: config.model };
}

function aad(ownerId: string, projectId: string): Buffer {
  if (!ownerId || !projectId) throw new Error('AI credential scope required');
  return Buffer.from(JSON.stringify(['arcline-ai-v1', ownerId, projectId]));
}

// The sealed value can be stored in a job snapshot. Its key must remain outside the database.
export function sealAiConfig(config: AiConfig, ownerId: string, projectId: string): string {
  const clean = validate(config);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(aad(ownerId, projectId));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(clean), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function unsealAiConfig(sealed: string, ownerId: string, projectId: string): AiConfig {
  try {
    if (typeof sealed !== 'string' || sealed.length > 10000) throw new Error();
    const [version, iv, tag, data, extra] = sealed.split('.');
    if (version !== 'v1' || !iv || !tag || !data || extra) throw new Error();
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(iv, 'base64url'));
    decipher.setAAD(aad(ownerId, projectId));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    const json = Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
    return validate(JSON.parse(json) as AiConfig);
  } catch { throw new Error('Unable to open AI credentials'); }
}
