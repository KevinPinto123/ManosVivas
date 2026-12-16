// node --test "tests/*.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function nuevo() {
  const mem = {};
  const ctx = {
    console, TextEncoder, TextDecoder, URL, location: new URL('https://ejemplo.pe/demo.html'),
    setTimeout: (fn) => setImmediate(fn), // sin la latencia simulada
    localStorage: { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ['semilla', 'historia', 'almacen', 'agente']) vm.runInContext(fs.readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8'), ctx);
  ctx.MV.almacen.iniciar(true);
  return ctx.MV;
}
const di = (MV, quien, texto) => MV.agente.responder(quien, { tipo: 'texto', texto });
const toca = (MV, quien, idBoton) => MV.agente.responder(quien, { tipo: 'boton', idBoton });

for (const [frase, cantidad, monto] of [
  ['vendí dos collares por 80 soles', 2, 80],
  ['hola, hoy vendí dos collares por 80 soles', 2, 80],
  ['buenas tardes vendi 3 pares de aretes por ochenta', 3, 80],
  ['vendí 2 collares a 40 cada uno', 2, 80],
  ['vendí 2 collares por S/ 75', 2, 75],
  ['vendí un collar', 1, 40],
]) {
  test(`venta: ${frase}`, async () => {
    const MV = nuevo();
    const r = await di(MV, 'a2', frase);
    assert.equal(r[0].tipo, 'venta');
    assert.deepEqual([r[0].cantidad, r[0].monto], [cantidad, monto]);
  });
}

test('resumen: 80 − 22 − 13 − 20 = 25 y la compra para después va aparte', async () => {
  const MV = nuevo();
  await di(MV, 'a2', 'vendí dos collares por 80 soles');
  await di(MV, 'a2', 'compré mostacilla por 60 soles');
  await toca(MV, 'a2', 'gasto-despues');
  const { resumen } = (await di(MV, 'a2', 'cuánto gané hoy'))[0];
  assert.deepEqual([resumen.ventas, resumen.materiales, resumen.empaque, resumen.trabajo, resumen.ganancia, resumen.compras], [80, 22, 13, 20, 25, 60]);
});

test('tocar un botón viejo no ensucia las cuentas', async () => {
  const MV = nuevo();
  const antes = MV.almacen.estado.movimientos.length;
  for (const b of ['gasto-hoy', 'gasto-despues', 'precio-otro', 'precio-50']) assert.ok((await toca(MV, 'a2', b)).length);
  assert.equal(MV.almacen.estado.movimientos.length, antes);
});

test('“terminé 3” mueve el pedido y al completarlo queda listo', async () => {
  const MV = nuevo();
  const p = MV.almacen.estado.pedidos.find((x) => x.id === 'PED-0143');
  assert.match((await di(MV, 'a5', 'terminé 3 fajas'))[0].texto, /3 de 3/);
  assert.equal(p.estado, 'en produccion');
  await di(MV, 'a1', 'terminé todos');
  assert.deepEqual([p.avance.p2, p.estado], [6, 'listo']);
  assert.match((await di(MV, 'a5', 'terminé 1'))[0].texto, /No tienes un pedido/);
});

test('publicar con foto propia conserva la foto y entrega el QR', async () => {
  const MV = nuevo();
  const url = 'data:image/jpeg;base64,AAAA';
  await MV.agente.responder('a4', { tipo: 'imagen-propia', url });
  await toca(MV, 'a4', 'propia-foto-canasta');
  const ficha = (await toca(MV, 'a4', 'precio-115'))[0];
  const r = await toca(MV, 'a4', 'publicar-' + ficha.fichaId);
  assert.equal(r.at(-1).tipo, 'qr');
  const p = MV.almacen.producto(r.at(-1).productoId);
  assert.equal(p.url, url);
  const enlace = MV.historia.enlaceProducto(p, MV.almacen.artesana('a4'));
  const h = MV.historia.decodificar(enlace.split('#h=')[1]);
  assert.deepEqual([h.nombre, h.autora, h.precio], [p.nombre, 'Esther Pujupat Kayap', 115]);
});

test('pedir el QR por su nombre o eligiendo', async () => {
  const MV = nuevo();
  assert.equal((await di(MV, 'a2', 'quiero el qr del collar'))[0].productoId, 'p1');
  assert.equal((await di(MV, 'a2', 'qr'))[0].botones.length, 2);
});

test('confirmar un pedido avisa una sola vez a quien lo hace', async () => {
  const MV = nuevo();
  const n = () => MV.almacen.estado.chats.a3.mensajes.length;
  const antes = n();
  await toca(MV, 'a1', 'pedido-aceptar-PED-0144');
  await toca(MV, 'a1', 'pedido-aceptar-PED-0144');
  assert.equal(n(), antes + 1);
});

test('el código de acceso vence y no acepta vacío', async () => {
  const MV = nuevo();
  assert.equal(await MV.almacen.api.validarCodigo('a1', 'null'), false);
  const c = await MV.almacen.api.pedirCodigo('a1');
  MV.almacen.estado.acceso.vence = Date.now() - 1;
  assert.equal(await MV.almacen.api.validarCodigo('a1', c), false);
  const c2 = await MV.almacen.api.pedirCodigo('a1');
  assert.equal(await MV.almacen.api.validarCodigo('a1', c2), true);
});
