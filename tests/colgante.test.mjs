import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { console }; ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(new URL('../js/colgante.js', import.meta.url), 'utf8'), ctx);
const M = { largo: 90, ancho: 280, alto: 520, ojal: 18 };
const pasa = (c, s, cada) => { for (let i = 0; i < s * 480; i++) { c.paso(); if (cada) cada(i); } };
const hastaQuieta = (c, tope = 12) => { for (let i = 0; i < tope * 480; i++) { c.paso(); if (c.quieta()) return i / 480; } return null; };

test('colgada y sin tocar, no se mueve', () => {
  const c = ctx.MV.colgante.cuerpo(M);
  pasa(c, 5, () => assert.ok(Math.abs(c.x) < .01 && Math.abs(c.g) < .001 && Math.abs(c.ojal().y - 90) < .1));
});
test('el punto agarrado sigue a la mano, también lejos de la cuerda', () => {
  for (const [px, py] of [[0, 100], [120, 560], [-130, 80]]) for (const [x, y] of [[-900, 400], [100, 60], [-200, 900]]) {
    const c = ctx.MV.colgante.cuerpo(M); c.agarrar(px, py); c.llevar(x, y); pasa(c, 2);
    const s = Math.sin(c.g), k = Math.cos(c.g), a = c.mano;
    assert.ok(Math.hypot(c.x + k * a.px - s * a.py - x, c.y + s * a.px + k * a.py - y) < 2, [px, py, x, y].join());
  }
});
test('al soltarla vuelve a quedar quieta desde cualquier sitio', () => {
  for (const calmado of [false, true]) for (const [x, y] of [[-900, 400], [300, 300], [0, 1000], [-60, 30], [0, 120]]) {
    const c = ctx.MV.colgante.cuerpo(M, calmado); c.agarrar(60, 500); c.llevar(x, y); pasa(c, 1); c.soltar();
    const t = hastaQuieta(c);
    assert.ok(t !== null && t < 9, `${x},${y} calmado=${calmado} tarda ${t}`);
  }
});
test('la cuerda floja no estira y un tirón brusco no rompe nada', () => {
  const c = ctx.MV.colgante.cuerpo(M); c.agarrar(0, 300);
  for (let i = 0; i < 60; i++) { c.llevar(i % 2 ? 1500 : -1500, i % 3 ? 900 : 10); pasa(c, .02); }
  c.soltar(); pasa(c, 2.5);
  pasa(c, 2, () => { const o = c.ojal(); assert.ok(Number.isFinite(c.g) && Math.hypot(o.x, o.y) < 91.5); });
});
