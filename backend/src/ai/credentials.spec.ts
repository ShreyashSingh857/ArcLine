import { randomBytes } from 'node:crypto';
import { sealAiConfig, unsealAiConfig } from './credentials';

describe('sealed AI credentials', () => {
  const original = process.env.ARCLINE_AI_ENCRYPTION_KEY;
  const urls = process.env.ARCLINE_AI_ALLOWED_URLS;
  const config = { baseUrl: 'http://127.0.0.1:8083/v1', apiKey: 'private-key', model: 'gemma' };
  beforeEach(() => {
    process.env.ARCLINE_AI_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    delete process.env.ARCLINE_AI_ALLOWED_URLS;
  });
  afterAll(() => {
    if (original === undefined) delete process.env.ARCLINE_AI_ENCRYPTION_KEY;
    else process.env.ARCLINE_AI_ENCRYPTION_KEY = original;
    if (urls === undefined) delete process.env.ARCLINE_AI_ALLOWED_URLS;
    else process.env.ARCLINE_AI_ALLOWED_URLS = urls;
  });
  it('seals credentials to the owner and project', () => {
    const sealed = sealAiConfig(config, 'user', 'project');
    expect(sealed).not.toContain(config.apiKey);
    expect(unsealAiConfig(sealed, 'user', 'project')).toEqual(config);
    expect(() => unsealAiConfig(sealed, 'other', 'project')).toThrow();
    expect(() => unsealAiConfig(sealed + 'x', 'user', 'project')).toThrow();
  });
  it('rejects unlisted endpoints and missing keys', () => {
    expect(() => sealAiConfig({ ...config, baseUrl: 'http://127.0.0.1:1234/v1' }, 'u', 'p')).toThrow();
    delete process.env.ARCLINE_AI_ENCRYPTION_KEY;
    expect(() => sealAiConfig(config, 'u', 'p')).toThrow();
  });
});
