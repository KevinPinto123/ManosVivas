/* SenIA · Landing
 * Escenas fijas guiadas por el scroll, el tejido que se vuelve QR, la etiqueta
 * que se mece y un teléfono que reproduce la aritmética real de la demo:
 * 80 − 22 − 13 − 20 = 25. Con prefers-reduced-motion todo se ve en su estado final.
 */
(function () {
  'use strict';

  var reducido = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var H = MV.historia;
  var semilla = MV.crearSemilla();
  var q = function (s) { return document.querySelector(s); };
  var todos = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var limita = function (v) { return Math.max(0, Math.min(1, v)); };
  var autora = function (p) { return semilla.artesanas.find(function (a) { return a.id === p.artesanaId; }); };

  MV.tema.montarBoton(q('#menu-tema'), 'boton-tema');

  /* --- QR reales ------------------------------------------------------------- */
  function enlaceDe(id) {
    var p = semilla.productos.find(function (x) { return x.id === id; });
    return H.enlaceProducto(p, autora(p));
  }
  todos('[data-qr]').forEach(function (el) { el.innerHTML = H.qrSvg(enlaceDe(el.getAttribute('data-qr'))); });

  /* --- galería ---------------------------------------------------------------- */
  var tira = q('#tira');
  tira.innerHTML = semilla.productos.map(function (p) {
    var a = autora(p);
    return '<li><a class="obra" href="pieza.html?p=' + p.id + '">' +
      '<img src="' + H.ruta(p.img) + '" alt="" loading="lazy">' +
      '<span class="obra__t"><b>' + p.nombre + '</b><span>' + a.corto + ', ' + a.comunidad + '</span></span>' +
      '<span class="obra__qr" aria-hidden="true">' + H.qrSvg(H.enlaceProducto(p, a)) + '</span></a></li>';
  }).join('');
  var ant = q('#gal-ant'), sig = q('#gal-sig');
  function flechas() {
    ant.disabled = tira.scrollLeft < 8;
    sig.disabled = tira.scrollLeft > tira.scrollWidth - tira.clientWidth - 8;
  }
  function mover(d) { tira.scrollBy({ left: d * (tira.firstElementChild.offsetWidth + 16), behavior: reducido ? 'auto' : 'smooth' }); }
  ant.addEventListener('click', function () { mover(-1); });
  sig.addEventListener('click', function () { mover(1); });
  tira.addEventListener('scroll', flechas, { passive: true });
  flechas();

  /* --- el tejido que se vuelve QR ----------------------------------------------- */
  var trama = q('#trama'), lienzo = q('#trama-lienzo'), ctx = lienzo.getContext('2d');
  var M = H.matriz(enlaceDe('p1')), N = M.length + 8, ultimo = -1;
  var FRASES = ['Un tejido guarda las respuestas.', 'Cada hilo, un dato.', 'Escanéalo. Es de verdad.'];
  var titulo = q('#trama-t');

  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  var CREMA = rgb('#E8E0C4'), VERDE = rgb('#5F8A2B'), MATCHA = rgb('#90AD2E'), SOMBRA = rgb('#B9B08C'), BLANCO = rgb('#FFFFFF'), TINTA = rgb('#0B2A12');
  function hebra(x, y) {
    var urdimbre = (x + y) % 2 === 0;
    var banda = Math.floor(x / 5) % 3;
    if (!urdimbre) return banda === 1 ? VERDE : SOMBRA;
    return banda === 1 ? MATCHA : CREMA;
  }
  function pintarTrama(p) {
    if (Math.abs(p - ultimo) < .002) return;
    ultimo = p;
    var L = lienzo.width, c = L / N;
    ctx.clearRect(0, 0, L, L);
    ctx.fillStyle = 'rgba(255,255,255,' + p.toFixed(3) + ')';
    ctx.fillRect(0, 0, L, L);
    for (var y = 0; y < N; y++) {
      for (var x = 0; x < N; x++) {
        var espera = (x + y) / (2 * N);
        var t = limita((p - espera * .6) / .4);
        t = t * t * (3 - 2 * t);
        var fila = M[y - 4], oscuro = !!(fila && fila[x - 4]);
        var de = hebra(x, y), a = oscuro ? TINTA : BLANCO;
        var vertical = (x + y) % 2 === 0;
        var ancho = c * (vertical ? .78 : 1.16), alto = c * (vertical ? 1.16 : .78);
        ancho += (c + .6 - ancho) * t; alto += (c + .6 - alto) * t;
        var salto = Math.sin(t * Math.PI) * c * .9;
        ctx.fillStyle = 'rgb(' + de.map(function (v, i) { return Math.round(v + (a[i] - v) * t); }).join(',') + ')';
        ctx.fillRect(x * c + (c - ancho) / 2, y * c + (c - alto) / 2 - salto, ancho, alto);
      }
    }
    var f = p < .3 ? 0 : p < .97 ? 1 : 2;
    if (titulo.textContent !== FRASES[f]) titulo.textContent = FRASES[f];
    trama.classList.toggle('lista', p >= .97);
  }

  /* --- scroll -------------------------------------------------------------------- */
  var preguntas = q('#preguntas'), fichas = todos('.pregunta'), bola = q('#semilla'), paralaje = todos('[data-par]');
  function avance(sec) {
    var r = sec.getBoundingClientRect(), recorrido = r.height - window.innerHeight;
    return recorrido > 0 ? limita(-(r.top - 71) / recorrido) : 1;
  }
  var pendiente = false;
  function cuadro() {
    pendiente = false;
    var alto = document.documentElement.scrollHeight - window.innerHeight;
    bola.style.transform = 'translateX(' + (alto > 0 ? limita(window.scrollY / alto) * document.documentElement.clientWidth : 0) + 'px)';
    if (reducido) return;
    var p = avance(preguntas) * fichas.length;
    fichas.forEach(function (f, i) { f.style.setProperty('--v', i === 0 ? 1 : limita((p - i + .35) / .6).toFixed(3)); });
    pintarTrama(limita((avance(trama) - .06) / .66));
    paralaje.forEach(function (el) {
      var r = el.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      var centro = (r.top + r.height / 2 - window.innerHeight / 2) * -Number(el.getAttribute('data-par'));
      el.style.transform = 'translate3d(0,' + Math.max(-r.height * .06, Math.min(r.height * .06, centro * .5)).toFixed(1) + 'px,0)';
    });
  }
  function pide() { if (!pendiente) { pendiente = true; requestAnimationFrame(cuadro); } }
  window.addEventListener('scroll', pide, { passive: true });
  window.addEventListener('resize', pide);
  if (reducido) pintarTrama(1);
  cuadro();

  /* --- la etiqueta se mece, y más si la mueves --------------------------------------- */
  var col = q('#colgante'), portada = q('.portada');
  if (!reducido) {
    var ang = 5, vel = 0, px = null, enVista = true;
    portada.addEventListener('pointermove', function (e) {
      if (px !== null) vel += Math.max(-1.2, Math.min(1.2, (e.clientX - px) * -.012));
      px = e.clientX;
    });
    portada.addEventListener('pointerleave', function () { px = null; });
    var mecer = function () {
      if (!enVista) return;
      vel += -ang * .0022; vel *= .993;
      ang = Math.max(-14, Math.min(14, ang + vel));
      if (Math.abs(ang) < .4 && Math.abs(vel) < .02) vel += .05; // nunca queda del todo quieta
      col.style.setProperty('--giro', ang.toFixed(2) + 'deg');
      requestAnimationFrame(mecer);
    };
    new IntersectionObserver(function (es) {
      var antes = enVista; enVista = es[es.length - 1].isIntersecting;
      if (enVista && !antes) requestAnimationFrame(mecer);
    }).observe(portada);
    requestAnimationFrame(mecer);
  }

  /* --- aparición --------------------------------------------------------------------- */
  var items = todos('.rev, .mosaico figure');
  function verTodo() { items.forEach(function (e) { e.classList.add('visto'); }); }
  if (reducido || !('IntersectionObserver' in window)) verTodo();
  else {
    var obs = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('visto'); obs.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .1 });
    items.forEach(function (e) { obs.observe(e); });
  }
  window.addEventListener('beforeprint', verTodo);

  /* --- teléfono animado ---------------------------------------------------- */
  var tel = document.getElementById('telefono');
  var hilo = document.getElementById('tm-hilo');
  var texto = document.getElementById('tm-texto');
  var estado = document.getElementById('tm-estado');
  var enviar = document.querySelector('.telefono-m__enviar');
  var fases = document.querySelectorAll('.fase');
  if (!tel || !hilo) return;

  var visible = false;
  var esperandoVisible = [];

  function hora() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  function espera(ms) {
    return new Promise(function (ok) { setTimeout(ok, ms); }).then(cuandoVisible);
  }
  function cuandoVisible() {
    if (visible) return Promise.resolve();
    return new Promise(function (ok) { esperandoVisible.push(ok); });
  }

  function fase(n) {
    fases.forEach(function (f) { f.classList.toggle('activa', Number(f.getAttribute('data-fase')) === n); });
  }

  function agregar(html) {
    var div = document.createElement('div');
    div.innerHTML = html.trim();
    var nodo = div.firstChild;
    hilo.appendChild(nodo);
    while (hilo.children.length > 6) hilo.removeChild(hilo.firstChild);
    return nodo;
  }

  function burbujaYo(t) {
    return agregar('<div class="tm-b tm-b--yo">' + t + '<small>' + hora() + '</small></div>');
  }

  function contar(raizNodo) {
    var nums = raizNodo.querySelectorAll('[data-hasta]');
    nums.forEach(function (el) {
      var hasta = Number(el.getAttribute('data-hasta'));
      var pre = el.getAttribute('data-pre') || '';
      if (reducido) { el.textContent = pre + hasta; return; }
      var inicio = null, dur = 900;
      function paso(t) {
        if (!inicio) inicio = t;
        var p = Math.min(1, (t - inicio) / dur);
        var suave = 1 - Math.pow(1 - p, 3);
        el.textContent = pre + Math.round(hasta * suave);
        if (p < 1) requestAnimationFrame(paso);
      }
      requestAnimationFrame(paso);
    });
  }

  var TARJETA_VENTA =
    '<div class="tm-t">' +
      '<div class="tm-t__cab">Registré tu venta</div>' +
      '<div class="tm-t__cuerpo"><div class="tm-cifras">' +
        '<div class="tm-cifra"><small>Ingreso</small><b data-hasta="80" data-pre="S/">S/0</b></div>' +
        '<div class="tm-cifra"><small>Piezas</small><b data-hasta="2">0</b></div>' +
      '</div></div>' +
    '</div>';

  var TARJETA_RESUMEN =
    '<div class="tm-t">' +
      '<div class="tm-t__cab">Resumen de hoy</div>' +
      '<div class="tm-t__cuerpo">' +
        '<div class="tm-fila"><span>Ventas del día</span><span data-hasta="80" data-pre="S/">S/0</span></div>' +
        '<div class="tm-fila"><span>Materiales usados</span><span data-hasta="22" data-pre="− S/">− S/0</span></div>' +
        '<div class="tm-fila"><span>Empaque y transporte</span><span data-hasta="13" data-pre="− S/">− S/0</span></div>' +
        '<div class="tm-fila"><span>Valor de tu trabajo</span><span data-hasta="20" data-pre="− S/">− S/0</span></div>' +
        '<div class="tm-fila tm-fila--total"><span>Ganancia estimada</span><span data-hasta="25" data-pre="S/">S/0</span></div>' +
      '</div>' +
    '</div>';

  async function escribir(t) {
    texto.textContent = '';
    for (var i = 0; i < t.length; i++) {
      texto.textContent += t.charAt(i);
      await espera(38 + Math.random() * 46);
    }
    await espera(350);
    if (enviar) { enviar.classList.add('pulsa'); setTimeout(function () { enviar.classList.remove('pulsa'); }, 180); }
    texto.textContent = '';
    burbujaYo(t);
  }

  async function responde(html, ms) {
    estado.textContent = 'escribiendo…';
    var puntos = agregar('<div class="tm-puntos"><i></i><i></i><i></i></div>');
    await espera(ms || 1000);
    puntos.remove();
    estado.textContent = 'en línea';
    var t = agregar(html);
    contar(t);
    return t;
  }

  async function ciclo() {
    hilo.innerHTML = '';
    fase(0);
    await espera(700);
    await escribir('vendí dos collares por 80 soles');
    await espera(300);
    fase(1);
    await responde(TARJETA_VENTA, 1100);
    await espera(2400);
    fase(2);
    await escribir('resumen');
    await responde(TARJETA_RESUMEN, 1000);
    await espera(6000);
  }

  function estadoFinal() {
    hilo.innerHTML = '';
    burbujaYo('vendí dos collares por 80 soles');
    contar(agregar(TARJETA_VENTA));
    burbujaYo('resumen');
    contar(agregar(TARJETA_RESUMEN));
    fases.forEach(function (f) { f.classList.add('activa'); });
  }

  if (reducido || !('IntersectionObserver' in window)) {
    estadoFinal();
    return;
  }

  // Estado inicial completo: si nadie llega a verlo animar, igual se lee.
  estadoFinal();
  fases.forEach(function (f) { f.classList.remove('activa'); });
  fase(2);

  var arrancado = false;
  new IntersectionObserver(function (entradas) {
    entradas.forEach(function (e) {
      visible = e.isIntersecting;
      if (visible) {
        var cola = esperandoVisible; esperandoVisible = [];
        cola.forEach(function (ok) { ok(); });
        if (!arrancado) {
          arrancado = true;
          (async function bucle() {
            for (;;) {
              try { await ciclo(); } catch (err) { console.error('[SenIA] animación', err); estadoFinal(); return; }
            }
          })();
        }
      }
    });
  }, { threshold: 0.35 }).observe(tel);
})();
