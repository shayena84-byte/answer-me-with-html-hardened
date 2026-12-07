#!/usr/bin/env node
// Local-only entry point. The pinned upstream bundle is never exposed to arbitrary CLI arguments.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, constants, fstatSync, lstatSync, mkdtempSync, openSync, readFileSync, readSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

export const VERSION = '0.6.4-hardened.1-dev';
export const UPSTREAM_SHA256 = '2a290200ac883f941d3c1de7e2acfc9f382ce20fa7504f0af9ac6bbb0ea32fa1';
const MAX_DRAFT = 128 * 1024;
const MAX_ASSET = 5 * 1024 * 1024;
const MAX_ASSETS = 10 * 1024 * 1024;
const MAX_HTML = 20 * 1024 * 1024;
const MAX_TIME = 20_000;
const RESERVED = /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i;
const OUTPUT = /^[a-z0-9][a-z0-9_-]{0,78}\.html$/i;
const ASSET = /^[a-z0-9][a-z0-9_-]{0,78}\.(?:png|jpe?g|gif|webp|avif)$/i;
const HELP = 'Usage: node am.mjs render - -o report.html [--asset screenshot.png] [--include-source]\n' +
  'Run in a dedicated local output directory. Read Markdown from stdin. Existing output files are never overwritten.\n' +
  'Use approved images by exact basename. No raw HTML/SVG, file includes, automatic opening, server, cloud TTS or updates.';

function fail(message) { throw new Error(message); }
export function parseArgs(args) {
  if (args.length === 1 && ['--version', '-v'].includes(args[0])) return { version: true };
  if (!args.length || (args.length === 1 && ['--help', '-h', 'help'].includes(args[0]))) return { help: true };
  if (args[0] !== 'render' || args[1] !== '-') fail('Only render - is permitted in the hardened profile.');
  const result = { assets: [], includeSource: false };
  for (let i = 2; i < args.length; i++) {
    const arg = args[i];
    if (arg === '-o' || arg === '--out') {
      if (result.out) fail('Specify exactly one output name.');
      result.out = args[++i];
      if (!OUTPUT.test(result.out ?? '') || RESERVED.test(result.out)) fail('Output must be a new local HTML basename, e.g. report.html.');
    } else if (arg === '--asset') {
      const name = args[++i];
      if (!ASSET.test(name ?? '') || RESERVED.test(name)) fail('Asset must be a local raster-image basename.');
      if (result.assets.some(x => x.toLowerCase() === name.toLowerCase()) || result.assets.length >= 5) fail('Duplicate asset or too many assets (maximum 5).');
      result.assets.push(name);
    } else if (arg === '--include-source') {
      if (result.includeSource) fail('Duplicate --include-source.');
      result.includeSource = true;
    } else if (arg === '--no-open') {
      // Compatibility with upstream documentation; opening is always disabled.
    } else fail('Unsupported option in the hardened profile.');
  }
  if (!result.out) fail('Specify -o report.html.');
  return result;
}

export function validateDraft(source, assets = []) {
  if (!source.trim()) fail('Draft is empty.');
  if (Buffer.byteLength(source, 'utf8') > MAX_DRAFT || source.includes('\0')) fail('Draft exceeds 128 KiB or contains NUL.');
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 1500 || lines.some(line => line.length > 4096)) fail('Draft exceeds line limits.');
  if (lines.filter(line => /^##\s/.test(line)).length > 64) fail('At most 64 panels are permitted.');
  // Conservative lexical policy, including indented ask previews. This is intentionally more restrictive than Markdown.
  if (/<[!/?A-Za-z]/.test(source) || /^\s*(?:\x60{3,}|~{3,}|:{3,})\s*(?:html|svg)(?=\s|$)/im.test(source)) fail('Raw HTML/SVG is disabled; use a built-in component or escaped text.');
  if (/\b(?:src|lines|hl)\s*=/i.test(source)) fail('File includes and highlight ranges are disabled.');
  // Every image marker must use a simple inline reference to a caller-approved raster file.
  for (const marker of source.matchAll(/!\[/g)) {
    const match = /^!\[[^\[\]\r\n<>]*\]\(([a-z0-9][a-z0-9_-]{0,78}\.(?:png|jpe?g|gif|webp|avif))\)/i.exec(source.slice(marker.index));
    if (!match || !assets.includes(match[1])) fail('Image not explicitly approved via --asset; only exact basenames are allowed.');
  }
  return source;
}

function safeLocalPath(path) {
  if (!isAbsolute(path) || /^(?:\\\\|\/\/)/.test(path) || /[*,?\x00-\x1f]/.test(path)) fail('Unsafe, UNC or ambiguous permission path.');
  return path;
}

function localDirectory(path) {
  const resolved = safeLocalPath(resolve(path));
  const real = safeLocalPath(realpathSync(resolved));
  if (!lstatSync(real).isDirectory()) fail('Expected a local directory.');
  return real;
}

function insideFile(root, name) {
  const path = join(root, name);
  if (dirname(path) !== root || basename(path) !== name) fail('Path escapes the working directory.');
  return path;
}

// Explicit files only; check the opened object as well as the path. Do not copy links or growing files.
function readAsset(root, name) {
  const path = insideFile(root, name);
  const before = lstatSync(path);
  if (!before.isFile() || before.nlink !== 1 || realpathSync(path) !== path || before.size > MAX_ASSET || before.size === 0) fail('Asset is not a bounded regular local file.');
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== before.dev || stat.ino !== before.ino || stat.size !== before.size) fail('Asset changed before reading.');
    const data = Buffer.alloc(stat.size);
    let offset = 0;
    while (offset < data.length) {
      const count = readSync(fd, data, offset, data.length - offset, offset);
      if (!count) fail('Asset changed during reading.');
      offset += count;
    }
    const after = fstatSync(fd);
    if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs || after.ctimeMs !== stat.ctimeMs || after.nlink !== 1) fail('Asset changed during reading.');
    return data;
  } finally { closeSync(fd); }
}

async function readDraft(stream) {
  const chunks = [];
  let size = 0;
  for await (const chunk of stream) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > MAX_DRAFT) fail('Draft exceeds 128 KiB.');
    chunks.push(bytes);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
}

function checkCore(core) {
  safeLocalPath(core);
  if (!lstatSync(core).isFile()) fail('Pinned renderer is missing or not a regular file.');
  const digest = createHash('sha256').update(readFileSync(core)).digest('hex');
  if (digest !== UPSTREAM_SHA256) fail('Pinned renderer integrity check failed.');
}

export function hardenHtml(html, includeSource = false) {
  // The trusted upstream renderer has a fixed envelope, and input cannot introduce raw tags.
  // Change only generated HTML, never the hashed script or style bodies.
  if (!html.startsWith('<!doctype html>')) fail('Renderer returned an unexpected HTML envelope.');
  const csp = /<meta http-equiv="Content-Security-Policy" content="[^"]+">/;
  const policy = html.match(csp)?.[0];
  if (!policy || !policy.includes("default-src 'none'") || !policy.includes("connect-src 'self'") || !policy.includes("'sha256-") || !policy.includes("form-action 'none'")) fail('Expected upstream CSP not found.');
  let out = html.replace(csp, policy.replace("connect-src 'self'", "connect-src 'none'") + '\n<meta name="referrer" content="no-referrer">');
  const source = /<textarea id="am-source" hidden readonly aria-hidden="true">[\s\S]*?<\/textarea>/g;
  const sources = [...out.matchAll(source)];
  if (sources.length !== 1) fail('Unexpected source envelope.');
  if (!includeSource) {
    out = out.replace(source, '').replace(/<button class="am-btn" type="button" data-am="copy"[^>]*>[^<]*<\/button>/, '');
  }
  // Restrict generated anchors to HTTPS or local fragments. Reject all other navigation targets.
  out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<style\b[^>]*>[\s\S]*?<\/style\s*>|<a\b[^>]*>/gi, tag => {
    if (!/^<a\b/i.test(tag)) return tag;
    const attr = /\s(?:href|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
    const matches = [...tag.matchAll(attr)];
    const clean = tag.replace(attr, (full, a, b, c) => {
      const value = a ?? b ?? c;
      if (/^#[a-z0-9_.:-]*$/i.test(value)) return full;
      if (!/^https:\/\//i.test(value) || /[\x00-\x20\\]/.test(value)) return '';
      try {
        const url = new URL(value.replace(/&amp;/g, '&'));
        if (url.protocol !== 'https:' || url.username || url.password) return '';
      } catch { return ''; }
      return full;
    });
    if (!matches.length) return clean;
    return clean.replace(/\srel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/>$/, ' rel="noopener noreferrer">');
  });
  return out;
}

function publish(root, name, data) {
  const target = insideFile(root, name);
  // Exclusive creation refuses existing files, including links; no arbitrary output paths or overwrites.
  const fd = openSync(target, 'wx', 0o600);
  try { writeFileSync(fd, data); }
  catch (error) {
    closeSync(fd);
    rmSync(target, { force: true });
    throw error;
  }
  closeSync(fd);
  return target;
}

function childEnv(stage) {
  const env = {
    AM_HOME: join(stage, 'home'), AM_NO_UPDATE_CHECK: '1', AM_NO_OPEN: '1', CI: '1',
    TEMP: stage, TMP: stage, TMPDIR: stage,
  };
  if (process.platform === 'win32') {
    for (const key of ['SystemRoot', 'WINDIR']) if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

export async function renderLocal(args, { stdin = process.stdin, cwd = process.cwd(), core = fileURLToPath(new URL('./am-core.mjs', import.meta.url)) } = {}) {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 13)) fail('Node.js >=22.13 is required for the stable permission model.');
  const root = localDirectory(cwd);
  checkCore(core);
  const source = validateDraft(await readDraft(stdin), args.assets);
  const temp = localDirectory(tmpdir());
  const stage = mkdtempSync(join(temp, 'am-hardened-'));
  if (process.platform !== 'win32') chmodSync(stage, 0o700);
  try {
    let total = 0;
    for (const name of args.assets) {
      const data = readAsset(root, name);
      total += data.length;
      if (total > MAX_ASSETS) fail('Total assets exceed 10 MiB.');
      writeFileSync(join(stage, name), data, { flag: 'wx', mode: 0o600 });
    }
    const out = join(stage, 'render.html');
    const result = spawnSync(process.execPath, [
      '--permission', '--allow-fs-read=' + core, '--allow-fs-read=' + stage,
      '--allow-fs-write=' + stage, '--max-old-space-size=256', core,
      'render', '-', '--no-open', '-o', out,
    ], {
      cwd: stage, env: childEnv(stage), input: source, timeout: MAX_TIME,
      maxBuffer: 256 * 1024, windowsHide: true, shell: false,
    });
    if (result.error || result.status !== 0) fail('Renderer failed or reached a resource/permission limit. Check draft syntax. No report was published.');
    const info = lstatSync(out);
    if (!info.isFile() || info.nlink !== 1 || info.size > MAX_HTML) fail('Renderer output is missing or exceeds 20 MiB.');
    const html = hardenHtml(readFileSync(out, 'utf8'), args.includeSource);
    if (Buffer.byteLength(html) > MAX_HTML) fail('HTML exceeds 20 MiB.');
    return publish(root, args.out, html);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) return console.log(HELP);
  if (args.version) return console.log(VERSION);
  console.log('Created: ' + await renderLocal(args));
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // OS errors may include a private path; use a generic message for those.
    console.error('Error: ' + (error.code ? 'Local filesystem or runtime operation failed.' : error.message));
    process.exitCode = 1;
  });
}
