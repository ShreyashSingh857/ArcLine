import { checkAdapterFiles, generateAdapter, repairWithRetries } from './adapter-agent';

const file = { path: 'src/adapters/sql.mjs', content: 'export async function adapt(v) { return v; }' };
const config = { baseUrl: 'http://127.0.0.1:8083/v1', apiKey: 'local', model: 'gemma' };
describe('AI adapters', () => {
  it('uses the configured chat endpoint and accepts bounded adapter files', async () => {
    const fetcher = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ files: [file] }) } }] }) });
    const result = await generateAdapter(config, { sourcePort: {}, targetPort: {}, sourceContract: {}, targetContract: {}, runtime: 'node' }, fetcher);
    expect(result).toEqual([file]);
    expect(fetcher.mock.calls[0][0]).toBe('http://127.0.0.1:8083/v1/chat/completions');
  });
  it('rejects traversal, other source files and duplicate paths', () => {
    for (const files of [[{ ...file, path: '../secret' }], [{ ...file, path: 'src/main.ts' }], [file, file]])
      expect(() => checkAdapterFiles(files)).toThrow();
  });
  it('rejects insecure remote endpoints', async () => {
    await expect(generateAdapter({ ...config, baseUrl: 'http://example.com/v1' },
      { sourcePort: {}, targetPort: {}, sourceContract: {}, targetContract: {}, runtime: 'node' })).rejects.toThrow('HTTPS');
  });
  it('retries a malformed model response with a JSON instruction', async () => {
    const fetcher = jest.fn()
      .mockResolvedValueOnce({ ok:true, json:async () => ({ choices:[{ message:{ content:'incomplete' } }] }) })
      .mockResolvedValueOnce({ ok:true, json:async () => ({ choices:[{ message:{ content:JSON.stringify({files:[file]}) } }] }) });
    await expect(generateAdapter(config, {sourcePort:{},targetPort:{},sourceContract:{},targetContract:{},runtime:'node'}, fetcher)).resolves.toEqual([file]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetcher.mock.calls[1][1].body).response_format).toEqual({type:'json_object'});
  });
  it('passes diagnostics to repair and stops when the build succeeds', async () => {
    const build = jest.fn().mockResolvedValueOnce({ ok: false, error: 'type error' }).mockResolvedValueOnce({ ok: true });
    const repair = jest.fn().mockResolvedValue([file]);
    expect(await repairWithRetries([file], build, repair)).toEqual({ files: [file], attempts: 2 });
    expect(repair).toHaveBeenCalledWith([file], 'type error', 1);
  });
  it('requests a corrected path without accepting the invalid file', async () => {
    const response = (files: unknown) => ({ ok: true, json: async () => ({ choices: [
      { message: { content: JSON.stringify({ files }) } },
    ] }) });
    const invalid = response([{ ...file, path: 'adapter.mjs' }]);
    const fetcher = jest.fn().mockResolvedValueOnce(invalid).mockResolvedValueOnce(response([file]));
    const request = { sourcePort: {}, targetPort: {}, sourceContract: {}, targetContract: {}, runtime: 'node' };
    await expect(generateAdapter(config, request, fetcher)).resolves.toEqual([file]);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await expect(generateAdapter(config, request, jest.fn().mockResolvedValue(invalid))).rejects.toThrow('Invalid adapter file');
  });
  it('stops after five builds and four repairs', async () => {
    const build = jest.fn().mockResolvedValue({ ok: false, error: 'failure' });
    const repair = jest.fn().mockResolvedValue([file]);
    await expect(repairWithRetries([file], build, repair)).rejects.toThrow('5 attempt');
    expect(build).toHaveBeenCalledTimes(5);
    expect(repair).toHaveBeenCalledTimes(4);
  });
});
