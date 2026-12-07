import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs, validateDraft, hardenHtml, UPSTREAM_SHA256 } from '../skills/answer-me-with-html-hardened/scripts/am.mjs';

const script = fileURLToPath(new URL('../skills/answer-me-with-html-hardened/scripts/am.mjs', import.meta.url));
const core = fileURLToPath(new URL('../skills/answer-me-with-html-hardened/scripts/am-core.mjs', import.meta.url));
test('only explicit local rendering is accepted', () => {
  for (const args of [['serve'], ['video','-'], ['export','a.html'], ['render','file.md'], ['render','-','-o','../x.html'], ['render','-','-o','CON.html'], ['render','-','-o','x.html','--open'], ['render','-','-o','x.html','--asset','\\\\server\\share\\x.png']]) assert.throws(() => parseArgs(args));
  assert.deepEqual(parseArgs(['render','-','-o','report.html','--asset','pic.png']), {out:'report.html',assets:['pic.png'],includeSource:false});
});
test('draft rejects raw markup, nested raw previews, implicit files and unbounded highlight ranges', () => {
  for (const draft of ['<meta http-equiv="refresh">', '\x60\x60\x60html\ntext\n\x60\x60\x60', '  :::svg\nx\n  :::', '\x60\x60\x60js src=x.js\n\x60\x60\x60', '\x60\x60\x60js hl=1-999999999\nx\n\x60\x60\x60', '![x](../pic.png)', '![x][ref]\n[ref]: pic.png', '![x](file:///a.png)', '![x](https://example.test/a.png)', 'x'.repeat(131073)]) assert.throws(() => validateDraft(draft));
  assert.equal(validateDraft('![x](pic.png)', ['pic.png']), '![x](pic.png)');
  assert.equal(validateDraft('A -> B\nx <= 2'), 'A -> B\nx <= 2');
});
test('HTML envelope is tightened without modifying script text', () => {
  const js = 'const markup = "<a href=\\"file:///x\\">";';
  const page = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'sha256-test\'; connect-src \'self\'; form-action \'none\'"><a href="file:///secret">file</a><a href="https://example.org/">web</a><textarea id="am-source" hidden readonly aria-hidden="true">secret comment</textarea><script>'+js+'</script>';
  const safe = hardenHtml(page);
  assert.match(safe, /connect-src 'none'/);
  assert.doesNotMatch(safe, /secret comment|href="file:\/\/\/secret"/);
  assert.match(safe, /href="https:\/\/example.org\/" rel="noopener noreferrer"/);
  assert.ok(safe.includes('<script>'+js+'</script>'));
  assert.match(hardenHtml(page,true), /secret comment/);
  assert.throws(() => hardenHtml('<html>bad</html>'));
});
test('bundled renderer is exactly the reviewed upstream artifact', () => {
  assert.equal(createHash('sha256').update(readFileSync(core)).digest('hex'), UPSTREAM_SHA256);
});
test('real pinned renderer: Russian diagram, table, privacy, exclusive output', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'am-hardened-test-'));
  try {
    const draft = '---\nlang: ru\ntitle: Проверка\nstyle: off\n---\n## A Схема\n\x60\x60\x60flow\nClient -> Server: request\n\x60\x60\x60\n## B Таблица\n| Name | Value |\n| --- | --- |\n| A | 1 |\n\n{table sort}\n\n<!-- private comment -->';
    // Raw comments are intentionally prohibited. Use a valid draft, then test source removal by marker.
    const input = draft.replace('<!-- private comment -->','');
    const run = (args, text) => spawnSync(process.execPath, [script, ...args], {cwd,input:text,encoding:'utf8',timeout:30000});
    const result = run(['render','-','-o','report.html'],input);
    assert.equal(result.status,0,result.stderr);
    const html = readFileSync(join(cwd,'report.html'),'utf8');
    assert.match(html,/Проверка/);
    assert.match(html,/<svg\b/);
    assert.match(html,/<table\b/);
    assert.match(html,/connect-src 'none'/);
    assert.doesNotMatch(html,/<textarea id="am-source"/);
    const duplicate = run(['render','-','-o','report.html'],input);
    assert.notEqual(duplicate.status,0);
    assert.equal(readFileSync(join(cwd,'report.html'),'utf8'),html);
    assert.notEqual(run(['render','-','-o','bad.html'],'![x](../secret.png)').status,0);
    assert.equal(existsSync(join(cwd,'bad.html')),false);
    writeFileSync(join(cwd,'pic.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/l8AAAAASUVORK5CYII=','base64'));
    const image = run(['render','-','-o','pic.html','--asset','pic.png'],'## A Picture\n![x](pic.png)');
    assert.equal(image.status,0,image.stderr);
    assert.match(readFileSync(join(cwd,'pic.html'),'utf8'),/data:image\/png;base64,/);
  } finally { rmSync(cwd,{recursive:true,force:true}); }
});
