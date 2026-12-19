import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import {
  ACTION_TIERS,
  BUFF_IDS,
  NAME_FIELDS,
  NAMES,
  VALUE_FIELDS,
  WEAK_IDS,
} from '../src/constants.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = [];
function check(name, task) {
  try {
    task();
    checks.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    checks.push({ name, ok: false, error });
    console.error(`FAIL ${name}: ${error.message}`);
  }
}
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const manifest = JSON.parse(read('manifest.json'));
check('manifest required fields, JS/CSS paths, minimum 1.18.0, and hooks', () => {
  for (const field of ['display_name', 'js', 'author', 'version']) assert.equal(typeof manifest[field], 'string');
  assert.ok(manifest.display_name.trim() && manifest.author.trim());
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
  assert.equal(manifest.minimum_client_version, '1.18.0');
  assert.equal(manifest.js, 'index.js');
  assert.equal(manifest.css, 'style.css');
  assert.deepEqual(manifest.hooks, { activate: 'onActivate', disable: 'onDisable' });
  for (const relative of [manifest.js, manifest.css]) {
    assert.ok(fs.existsSync(path.join(root, relative)), `${relative} exists`);
    assert.equal(path.relative(root, path.resolve(root, relative)).startsWith('..'), false, `${relative} stays under root`);
  }
  assert.equal(Object.hasOwn(manifest, 'requires'), false);
  assert.equal(Object.hasOwn(manifest, 'optional'), false);
});

let entry;
try {
  entry = await import(pathToFileURL(path.join(root, manifest.js)).href);
} catch (error) {
  entry = { error };
}
check('entry imports cleanly in Node without a browser and exports both hook functions', () => {
  assert.equal(entry.error, undefined, entry.error?.message);
  assert.equal(typeof entry.onActivate, 'function');
  assert.equal(typeof entry.onDisable, 'function');
  assert.deepEqual(Object.keys(entry).sort(), ['onActivate', 'onDisable']);
});

check('README exists and documents installation, renaming, preset vocabulary sync, formulas, and unverified live gates', () => {
  const text = read('README.md');
  assert.ok(text.length > 4000);
  for (const required of ['安装', '改名', '预设词表', 'getvar', 'hasvar', 'BATTLE_END', 'ARTIFACT', 'SKILL', 'buff5', '真实', '未验证']) {
    assert.ok(text.includes(required), `README mentions ${required}`);
  }
});

check('style.css is scoped to the namespaced settings panel and covers inputs, errors, and reduced motion', () => {
  const css = read('style.css');
  assert.match(css, /#tw-nse-settings/);
  for (const className of ['.tw-nse-panel', '.tw-nse-input', '.tw-nse-error', '.tw-nse-preview', '.tw-nse-invalid']) {
    assert.ok(css.includes(className), `CSS includes ${className}`);
  }
  assert.match(css, /prefers-reduced-motion/);
  const cssWithoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...cssWithoutComments.matchAll(/(^|\})\s*([^\{\}@]+)\{/g)].map((match) => match[2].trim()).filter(Boolean);
  for (const selector of selectors) {
    if (selector.startsWith('@')) continue;
    for (const part of selector.split(',')) {
      assert.ok(part.trim().startsWith('#tw-nse-settings'), `selector is scoped: ${part.trim()}`);
    }
  }
});

check('production JS contains no dynamic code, network calls, floating parsing, or host DOM HTML injection', () => {
  const files = ['index.js', ...fs.readdirSync(path.join(root, 'src')).filter((name) => name.endsWith('.js')).map((name) => `src/${name}`)];
  const forbidden = [/\beval\s*\(/, /new\s+Function\b/, /\bMath\.random\b/, /\bparseFloat\b/, /\btoFixed\b/, /\bfetch\s*\(/, /\bXMLHttpRequest\b/, /\bWebSocket\b/, /\binnerHTML\b/, /\bouterHTML\b/, /\binsertAdjacentHTML\b/, /\bdocument\.write\b/, /\blocalStorage\b/, /\bsessionStorage\b/];
  for (const relative of files) {
    const source = read(relative);
    for (const pattern of forbidden) assert.equal(pattern.test(source), false, `${relative} must not match ${pattern}`);
    assert.equal(/https?:\/\//i.test(source), false, `${relative} has no network URL`);
  }
});

check('engine modules do not reference DOM, host storage, timers, or console directly', () => {
  for (const relative of ['src/engine.js', 'src/calc.js', 'src/prng.js', 'src/markers.js', 'src/variables.js', 'src/state-store.js']) {
    const source = read(relative);
    for (const pattern of [/\bdocument\b/, /\bwindow\b/, /\bSillyTavern\b/, /\bconsole\b/, /\bsetTimeout\b/, /\bsetInterval\b/, /\bglobalThis\b/]) {
      assert.equal(pattern.test(source), false, `${relative} must remain pure of ${pattern}`);
    }
  }
});

check('stable NAMES and numeric schema are complete and immutable at the export boundary', () => {
  assert.equal(NAME_FIELDS.length, 30);
  assert.equal(VALUE_FIELDS.length, 35);
  assert.deepEqual(Object.keys(NAMES).sort(), NAME_FIELDS.map((field) => field.key).sort());
  assert.deepEqual(ACTION_TIERS, { 1: 'weak', 2: 'normal', 3: 'strong' });
  assert.deepEqual(WEAK_IDS, ['A1', 'B2', 'C3', 'D4', 'E5', 'F6']);
  assert.deepEqual(BUFF_IDS, ['buff1', 'buff2', 'buff3', 'buff4', 'buff5', 'buff6']);
  assert.equal(Object.isFrozen(NAMES), true);
  assert.equal(Object.isFrozen(VALUE_FIELDS), true);
});

check('deliverable has no runtime npm dependencies and package scripts point at local test/validation files', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.type, 'module');
  assert.match(pkg.scripts.test, /node --test/);
  assert.match(pkg.scripts.validate, /scripts\/validate\.mjs/);
  assert.ok(fs.existsSync(path.join(root, 'package-lock.json')) === false, 'no install lockfile is needed for zero dependencies');
});

const failed = checks.filter((entry) => !entry.ok);
console.log(`\n${checks.length - failed.length}/${checks.length} validation checks passed.`);
if (failed.length > 0) process.exitCode = 1;
