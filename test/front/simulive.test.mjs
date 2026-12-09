import test from 'node:test';
import assert from 'node:assert/strict';
import { estado, proximaSessao, posicao, mensagensVisiveis, ofertaLiberada, encodeLid, decodeLid, linkCheckout, paramsDe, mmss, sessoes } from '../../src/simulive.js';

const diario = { horario: '20:00', fuso: 'America/Sao_Paulo', dias: [0, 1, 2, 3, 4, 5, 6], duracao_min: 60 };
const quarta = { horario: '19:30', fuso: 'America/Sao_Paulo', dias: [3], duracao_min: 60 };
const z = (iso) => Date.parse(iso); // Sao Paulo = UTC-3: 20:00 local = 23:00Z

test('antes: contagem ate as 20h do mesmo dia', () => {
  const e = estado(z('2026-12-09T22:00:00Z'), diario); // 19:00 local
  assert.equal(e.estado, 'antes');
  assert.equal(e.inicio, z('2026-12-09T23:00:00Z'));
});
test('ao vivo: posicao em segundos desde o inicio', () => {
  const e = estado(z('2026-12-09T23:10:30Z'), diario);
  assert.equal(e.estado, 'ao_vivo');
  assert.equal(e.posicao, 630);
});
test('entra na posicao do relogio, nao do zero', () => {
  const e = estado(z('2026-12-09T23:47:00Z'), diario);
  assert.equal(e.posicao, 47 * 60);
  assert.equal(posicao(z('2026-12-09T23:47:00Z'), { inicio: e.inicio, fim: e.fim }), 2820);
});
test('encerrado: depois do fim, no mesmo dia, aponta a proxima', () => {
  const e = estado(z('2026-12-10T00:30:00Z'), diario); // 21:30 local
  assert.equal(e.estado, 'encerrado');
  assert.equal(e.proxima.inicio, z('2026-12-10T23:00:00Z'));
});
test('dia fora da agenda: segunda de manha espera a quarta', () => {
  const seg = z('2026-12-07T13:00:00Z'); // segunda 10:00 local
  const e = estado(seg, quarta);
  assert.equal(e.estado, 'antes');
  assert.equal(e.inicio, z('2026-12-09T22:30:00Z'));
  assert.equal(proximaSessao(seg, quarta).inicio, e.inicio);
});
test('dia fora da agenda: quinta depois da aula de quarta nao e "encerrado de hoje"', () => {
  const e = estado(z('2026-12-10T15:00:00Z'), quarta);
  assert.equal(e.estado, 'antes');
  assert.equal(e.inicio, z('2026-12-16T22:30:00Z'));
});
test('virada de fuso: 20h em Nova York antes e depois do horario de verao', () => {
  const ny = { horario: '20:00', fuso: 'America/New_York', dias: [0, 1, 2, 3, 4, 5, 6], duracao_min: 60 };
  assert.equal(proximaSessao(z('2026-03-07T12:00:00Z'), ny).inicio, z('2026-03-08T01:00:00Z')); // EST (UTC-5)
  assert.equal(proximaSessao(z('2026-03-08T12:00:00Z'), ny).inicio, z('2026-03-09T00:00:00Z')); // EDT (UTC-4)
});
test('mesmo instante, fusos diferentes: 20h em Lisboa e 20h em Sao Paulo nao coincidem', () => {
  const lis = { ...diario, fuso: 'Europe/Lisbon' };
  assert.notEqual(sessoes(z('2026-12-09T12:00:00Z'), lis)[1].inicio, sessoes(z('2026-12-09T12:00:00Z'), diario)[1].inicio);
});

const chat = [{ t: 30, n: 'B', m: 'dois' }, { t: 10, n: 'A', m: 'um' }, { t: 90, n: 'C', m: 'tres' }];
test('chat: so mensagens ate a posicao, em ordem', () => {
  assert.deepEqual(mensagensVisiveis(chat, 5), []);
  assert.deepEqual(mensagensVisiveis(chat, 30).map((c) => c.m), ['um', 'dois']);
  assert.equal(mensagensVisiveis(chat, 9999).length, 3);
});
test('oferta liberada no minuto exato', () => {
  assert.equal(mmss('47:00'), 2820);
  assert.equal(ofertaLiberada(2819.9, '47:00'), false);
  assert.equal(ofertaLiberada(2820, '47:00'), true);
});
test('lid ida e volta com acentos e emoji', () => {
  const l = { nome: 'João Ação Çedilha 🙂', email: 'a@b.co', telefone: '+5511999990000' };
  const t = encodeLid(l);
  assert.match(t, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeLid(t), l);
  assert.equal(decodeLid('@@lixo@@'), null);
});
test('params e link do checkout com sck', () => {
  const p = paramsDe('?utm_source=fb&utm_medium=x&sck=orig&fbclid=F1&lid=XX&outro=1', ['utm_*', 'sck', 'fbclid']);
  assert.deepEqual(p, { utm_source: 'fb', utm_medium: 'x', sck: 'orig', fbclid: 'F1' });
  const fixo = new URL(linkCheckout('https://pay.exemplo.com/c?off=1', p, { modo: 'fixo', valor: 'sala-pitch' }));
  assert.equal(fixo.searchParams.get('sck'), 'sala-pitch');
  assert.equal(fixo.searchParams.get('utm_source'), 'fb');
  assert.equal(fixo.searchParams.get('off'), '1');
  assert.equal(new URL(linkCheckout('https://pay.exemplo.com/c', p, { modo: 'repassar', valor: 'sala-pitch' })).searchParams.get('sck'), 'orig');
  assert.equal(new URL(linkCheckout('https://pay.exemplo.com/c', {}, { modo: 'repassar', valor: 'sala-pitch' })).searchParams.get('sck'), 'sala-pitch');
});
