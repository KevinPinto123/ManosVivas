// node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { console, TextEncoder, TextDecoder, URL, location: new URL('https://ejemplo.pe/pieza.html') };
ctx.window = ctx;
vm.createContext(ctx);
for (const f of ['js/vendor/qrcode.js', 'js/semilla.js', 'js/historia.js']) vm.runInContext(fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8') + (f.includes('vendor') ? '\nwindow.qrcode = qrcode;' : ''), ctx);
const H = ctx.MV.historia;
const plano = (x) => JSON.parse(JSON.stringify(x));
const base = { tipo: 'canasta', nombre: 'Canasta de tamshi', autora: 'Esther', comunidad: 'Puerto Galilea', historia: 'Aprendí de mi mamá. ¿La luna? ¡Menguante!', materiales: 'Tamshi', horas: 6.5, precio: 95 };

test('ida y vuelta conserva la historia', () => {
  assert.deepEqual(plano(H.decodificar(H.codificar(base))), { ...base, plantilla: 'selva' });
});
test('acepta emoji, saltos de línea y letras de otros alfabetos', () => {
  const h = { ...base, historia: 'Línea 1\nLínea 2 🌿 ñandú ʉ 手 "comillas" <b>' };
  assert.equal(H.decodificar(H.codificar(h)).historia, h.historia);
});
test('rechaza enlaces cortados, alterados o vacíos', () => {
  const c = H.codificar(base);
  for (let i = 3; i < c.length; i += 1) assert.equal(H.decodificar(c.slice(0, i)), null, 'corte en ' + i);
  for (const x of ['', null, undefined, '1.', '2.ABC', '1.<script>', '1.ZZZZ']) assert.equal(H.decodificar(x), null);
});
test('recorta campos largos y descarta números inválidos', () => {
  const h = H.decodificar(H.codificar({ ...base, historia: 'a'.repeat(999), horas: -3, precio: 'x' }));
  assert.equal(h.historia.length, H.MAX.historia);
  assert.equal(h.horas, 0); assert.equal(h.precio, 0);
});
test('un tipo desconocido no rompe la página', () => {
  assert.equal(H.normalizar({ ...base, tipo: '__proto__' }).tipo, 'otro');
});
test('formato congelado: una etiqueta ya impresa debe seguir abriendo', () => {
  assert.equal(H.codificar({ tipo: 'collar', nombre: 'Collar', autora: 'Rosa' }), '1.1CTQ60WB6O70MDPF08');
});
test('la plantilla viaja en el QR y los QR de antes abren con la de siempre', () => {
  for (const p of H.ORDEN_PLANTILLAS) assert.equal(H.decodificar(H.codificar({ ...base, plantilla: p })).plantilla, p);
  assert.equal(H.decodificar('1.1CTQ60WB6O70MDPF08').plantilla, 'selva');
  assert.equal(H.codificar({ ...base, plantilla: 'selva' }), H.codificar(base));
  assert.equal(H.normalizar({ ...base, plantilla: 'constructor' }).plantilla, 'selva');
});
test('las piezas de demostración usan el enlace corto', () => {
  const s = ctx.MV.crearSemilla();
  s.productos.forEach((p) => assert.equal(H.enlaceProducto(p, s.artesanas.find((a) => a.id === p.artesanaId)), 'https://ejemplo.pe/pieza.html?p=' + p.id));
});
test('el QR más largo posible sigue siendo imprimible', () => {
  const larga = 'Salgo con mis hijas después de las lluvias y recogemos el huayruro que ya cayó. '.repeat(4).slice(0, 280);
  const n = H.matriz(H.enlaceHistoria({ ...base, historia: larga })).length;
  assert.ok(n <= 73, n + ' módulos');
});
