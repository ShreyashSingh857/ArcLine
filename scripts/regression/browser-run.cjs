const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.ARCLINE_PLAYWRIGHT_CORE || 'playwright-core');
const repo = path.resolve(__dirname, '../..');
const fixtures = path.join(repo, '.local-modules/regression');
const suite = require(path.join(fixtures, 'suite.json'));
const args = process.argv.slice(2);
const only = args[0];
const compatibilityOnly = args.includes('--compatibility-only');
const fromIndex = only === '--from' ? suite.cases.findIndex(test => test.id === args[1]) : -1;
if (only === '--from') assert(fromIndex >= 0, 'Unknown starting case');
const origin = process.env.ARCLINE_ORIGIN || 'http://localhost:14300';
const run = randomUUID().slice(0, 8);
const output = path.join(fixtures, 'browser-runs', run);
const modelEndpoint = 'http://127.0.0.1:8083/v1';
const modelId = 'gemma-4-E4B-it-Q4_K_M.gguf';

const exact = (page, role, name) => page.getByRole(role, { name, exact: true });
const btn = (page, name) => exact(page, 'button', name);
const label = (page, name) => page.getByLabel(name, { exact: true });
const selectLabel = (page, name) => page.getByRole('combobox', { name: new RegExp('^' + name) });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function selectText(control, prefix) {
  const option = control.locator('option').filter({ hasText: prefix });
  await option.first().waitFor({ state: 'attached' });
  assert.equal(await option.count(), 1, 'Expected one selectable option for ' + prefix);
  await control.selectOption(await option.first().getAttribute('value') ?? { label: await option.first().textContent() });
}

async function signIn(page) {
  await page.goto(origin);
  const email = process.env.ARCLINE_UI_TEST_EMAIL;
  const password = process.env.ARCLINE_UI_TEST_PASSWORD;
  assert(email && password, 'Set ARCLINE_UI_TEST_EMAIL and ARCLINE_UI_TEST_PASSWORD for the fixture account.');
  await label(page, 'Email address').fill(email);
  await label(page, 'Password').fill(password);
  await btn(page, 'Sign in').click();
  await exact(page, 'heading', 'Projects').waitFor();
}

async function openProject(page, name) {
  await page.locator('article').filter({ has: exact(page, 'heading', name) }).getByRole('button', { name: 'Open blueprint' }).click();
  await label(page, 'Canvas blueprint name').waitFor();
}

async function addSchema(page, test) {
  await exact(page, 'tab', 'Data designer').click();
  await btn(page, 'Create first entity').click();
  await label(page, 'Entity name').fill('Item');
  await btn(page, 'Create entity').click();
  for (const [i, field] of test.model.entities[0].fields.entries()) {
    await btn(page, 'Add field').click();
    await label(page, 'Field name').nth(i).fill(field.name);
    if (field.unique) await label(page, 'unique').nth(i).check();
    if (field.type === 'enum') {
      await label(page, 'Type').nth(i).selectOption('enum');
      await page.getByPlaceholder('BOOKS, CLOTHING, ELECTRONICS').fill(field.values.join(', '));
    }
  }
  await btn(page, 'Save model').click();
  await page.getByText('Data model saved.', { exact: true }).waitFor();
  await exact(page, 'tab', 'Blueprint').click();
}

async function connect(page, from, to) {
  const node = name => page.locator('.react-flow__node').filter({ has: page.getByText(name, { exact: true }) });
  const handleBox = async (name, type) => node(name).locator('.react-flow__handle.' + type).boundingBox();
  const a = await handleBox(from, 'source'), b = await handleBox(to, 'target');
  assert(a && b, 'Canvas handles are missing from ' + from + ' to ' + to);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 15 });
  await page.mouse.up();
}

function docker(dir, env, ...args) {
  const command = spawnSync('docker', args, { cwd: dir, env, encoding: 'utf8', timeout: 180000, windowsHide: true });
  if (command.status !== 0) throw new Error(command.error?.message ?? command.stderr?.slice(-1600));
  return command.stdout.trim();
}

async function runtime(browser, test, folder) {
  const env = { ...process.env, APP_HOST_PORT: '0', APP_DB_PASSWORD: randomBytes(24).toString('hex') };
  const prefix = ['compose', '-p', 'arcline-ui-' + run + '-' + test.id];
  const view = await browser.newPage();
  try {
    docker(folder, env, ...prefix, 'up', '-d', '--build');
    const port = docker(folder, env, ...prefix, 'port', 'app', '4000').match(/:(\d+)$/)?.[1];
    assert(port, 'Could not find exported app port');
    const url = 'http://127.0.0.1:' + port;
    let error;
    for (let i = 0; i < 20; i++) {
      try {
        const home = await view.goto(url + '/', { timeout: 3500 });
        assert.equal(home.status(), 200);
        assert((await view.locator('body').innerText()).includes(test.expected.title));
        const all = await view.request.get(url + test.expected.route);
        const filtered = await view.request.get(url + test.expected.route + '?category=' + encodeURIComponent(test.expected.category));
        assert(all.ok() && filtered.ok());
        const data = await all.json();
        assert.equal(data.storage, test.expected.storage);
        assert.deepEqual(data.items.map(item => item.name), test.expected.items);
        assert.deepEqual((await filtered.json()).items.map(item => item.name), [test.expected.item]);
        return;
      } catch (failure) { error = failure; await pause(500); }
    }
    throw error;
  } finally {
    await view.close();
    docker(folder, env, ...prefix, 'down', '--volumes', '--rmi', 'local');
  }
}

async function runCase(browser, test) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  page.setDefaultTimeout(12000);
  const name = 'UI ' + test.title + ' ' + run;
  let stage = 'sign-in';
  const mark = next => { stage = next; console.log(test.id + ': ' + next); };
  const hasAi = test.edges.some(edge => edge.adapter);
  try {
    await signIn(page);
    mark('create project');
    await page.getByRole('button', { name: /new project/i }).click();
    await label(page, 'Project name').fill(name);
    await btn(page, 'Save project').click();
    await openProject(page, name);
    if (test.expected.storage === 'postgres') {
      mark('save schema in Data Designer');
      await addSchema(page, test);
    }
    mark('select real Hub versions');
    for (const [i, node] of test.nodes.entries()) {
      const manifest = require(path.join(fixtures, 'modules', node.module, 'arc-module.json'));
      const role = i === 2 ? 'Dashboard' : i === 1 ? 'Backend service' :
        test.expected.storage === 'postgres' ? 'PostgreSQL database' : 'Infrastructure';
      const display = ['Store', 'Publisher', 'View'][i];
      await page.getByRole('button', { name: new RegExp('^' + role + ' Choose') }).click();
      await label(page, 'Node name').fill(display);
      const publishedName = node.module === 'clinic-schedule' ? 'clinic schedule' : manifest.name;
      await selectText(selectLabel(page, i === 2 ? 'Dashboard type' : 'Implementation'), publishedName);
      if (role === 'PostgreSQL database') {
        await selectLabel(page, 'Connection mode').selectOption('pool');
        await selectText(selectLabel(page, 'Schema source'), 'Project data model (revision 1');
      }
    }
    mark('draw and save edges');
    await page.locator('.react-flow__controls-fitview:visible').click();
    await pause(400);
    await connect(page, 'Store', 'Publisher');
    await connect(page, 'Publisher', 'View');
    assert.equal(await page.locator('.react-flow__edge:visible').count(), 2, 'Expected two saved canvas connections');
    await btn(page, 'Save').click();
    await page.getByText('Connections (2)', { exact: true }).click();
    const verifyBindings = async () => {
      for (const edge of test.edges) {
        const source = ({ store: 'Store', publisher: 'Publisher' })[edge.source];
        const target = ({ publisher: 'Publisher', view: 'View' })[edge.target];
        await page.getByRole('button', { name: new RegExp('^' + source + ' → ' + target) }).click();
        assert.equal(await selectLabel(page, 'Port binding').inputValue(), JSON.stringify([edge.sourcePort, edge.targetPort]));
        const status = page.getByRole('status', { name: 'Connection compatibility' });
        await status.getByText(edge.adapter ? 'Needs an adapter.' : 'Compatible.', { exact: true }).waitFor();
      }
    };
    await verifyBindings();
    await page.reload();
    await openProject(page, name);
    await page.getByText('Connections (2)', { exact: true }).click();
    await verifyBindings();
    await btn(page, 'Check connections').click();
    mark('import profiles and verify bindings');
    await page.getByText('Build setup', { exact: true }).click();
    await btn(page, 'Import selected profiles').click();
    await page.getByText(/Profiles imported/).waitFor();
    const provided = page.getByLabel(/^Provided by /);
    const required = page.getByLabel(/^Required by /);
    for (const [i, edge] of test.edges.entries()) {
      const source = ({ store: 'Store', publisher: 'Publisher' })[edge.source];
      const target = ({ publisher: 'Publisher', view: 'View' })[edge.target];
      const p = selectLabel(page, 'Provided by ' + source), q = selectLabel(page, 'Required by ' + target);
      assert(await p.isDisabled(), 'Expected the provided port from Blueprint to be read-only');
      assert(await q.isDisabled(), 'Expected the required port from Blueprint to be read-only');
      assert.equal(await p.inputValue(), edge.sourcePort, 'Wrong source port for edge ' + i);
      assert.equal(await q.inputValue(), edge.targetPort, 'Wrong target port for edge ' + i);
    }
    assert.equal(await provided.count(), 2);
    assert.equal(await required.count(), 2);
    await btn(page, 'Save composition').click();
    await page.getByText('Composition saved.', { exact: true }).waitFor();
    await btn(page, 'Check compatibility').click();
    await page.getByText(hasAi ? 'Some connections need attention' : 'Connections passed the compatibility check', { exact: true }).waitFor();
    if (compatibilityOnly) return { id: test.id, project: name, status: 'passed', mode: 'compatibility-only' };
    if (hasAi) {
      await page.getByText('AI adapter settings', { exact: true }).click();
      await exact(page, 'checkbox', 'Publisher → View').check();
      await label(page, 'AI base URL').fill(modelEndpoint);
      await label(page, 'AI model').fill(modelId);
      await label(page, 'AI API key').fill('local');
    }
    mark('build through the UI');
    await btn(page, 'Build from ModuleHub').click();
    const status = page.getByText(/Build status · (completed|failed)/);
    await status.waitFor({ timeout: 300000 });
    assert.match(await status.textContent(), /completed/);
    mark('reopen and download through Builds');
    await page.reload();
    await openProject(page, name);
    await exact(page, 'tab', 'Builds').click();
    const [download] = await Promise.all([page.waitForEvent('download'), btn(page, 'Download files (JSON)').click()]);
    const downloaded = path.join(output, test.id + '.json');
    await download.saveAs(downloaded);
    const folder = path.join(output, test.id);
    const unpack = spawnSync(process.execPath, [path.join(repo, 'scripts/export-build-files.mjs'), downloaded, folder], { encoding: 'utf8', windowsHide: true });
    assert.equal(unpack.status, 0, unpack.stderr);
    const files = JSON.parse(await fs.readFile(downloaded, 'utf8'));
    if (hasAi) assert(files.some(file => file.path.startsWith('adapters/')));
    mark('start and verify exported application');
    await runtime(browser, test, folder);
    return { id: test.id, project: name, status: 'passed', mode: hasAi ? 'ai' : 'direct' };
  } catch (error) {
    const screenshot = path.join(output, test.id + '-failure.png');
    await page.screenshot({ path: screenshot, timeout: 4000 }).catch(() => {});
    return { id: test.id, project: name, status: 'failed', stage, error: error.message };
  } finally { await page.close(); }
}

(async () => {
  await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.ARCLINE_CHROME_EXECUTABLE || undefined, headless: true });
  const results = [];
  try {
    for (const test of suite.cases.filter((test, i) => !only || i >= fromIndex && fromIndex >= 0 || only === test.id ||
      only === '--direct' && !test.edges.some(edge => edge.adapter) || only === '--ai' && test.edges.some(edge => edge.adapter))) {
      const result = await runCase(browser, test);
      results.push(result);
      console.log(JSON.stringify(result));
      await fs.writeFile(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
      if (result.status !== 'passed') { process.exitCode = 1; break; }
    }
    assert(results.length, 'No matching browser scenarios');
  } finally {
    await browser.close();
    console.log('Browser receipts: ' + output);
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
