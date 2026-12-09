import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../..');
const build = (cfg) => spawnSync('node', ['scripts/build.mjs', '--config', cfg], { cwd: RAIZ, encoding: 'utf8' });

for (const ex of ['exemplo-a', 'exemplo-b']) {
  test(`build de ${ex} gera dist sem marcador e com JS valido`, () => {
    const r = build(`examples/${ex}/webinario.config.json`);
    assert.equal(r.status, 0, r.stderr);
    const cfg = JSON.parse(readFileSync(join(RAIZ, 'examples', ex, 'webinario.config.json'), 'utf8'));
    for (const n of ['captura', 'sala', 'obrigado', 'ficha']) {
      const dir = join(RAIZ, 'dist', cfg.paginas['slug_' + n]);
      const html = readFileSync(join(dir, 'index.html'), 'utf8');
      assert.ok(!html.includes('{{'), n);
      assert.ok(html.includes(cfg.marca.nome), n);
      const js = html.match(/<script>([\s\S]*?)<\/script>/g).map((s) => s.slice(8, -9)).join('\n');
      new Function(js); // sintaxe
    }
    JSON.parse(readFileSync(join(RAIZ, 'dist', cfg.paginas.slug_sala, 'chat.json'), 'utf8'));
  });
}

test('config sem campo obrigatorio falha com erro claro', () => {
  const d = mkdtempSync(join(tmpdir(), 'kw-'));
  const cfg = JSON.parse(readFileSync(join(RAIZ, 'examples/exemplo-a/webinario.config.json'), 'utf8'));
  delete cfg.evento.horario;
  cfg.player.tipo = 'dvd';
  copyFileSync(join(RAIZ, 'examples/exemplo-a/chat.json'), join(d, 'chat.json'));
  writeFileSync(join(d, 'c.json'), JSON.stringify(cfg));
  const r = build(join(d, 'c.json'));
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /evento\.horario/);
  assert.match(r.stderr, /player\.tipo/);
});
