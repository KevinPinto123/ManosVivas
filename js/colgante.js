/* SenIA · La etiqueta que cuelga en la portada.
 * Está quieta hasta que alguien la agarra y la arrastra. Al soltarla cae, se
 * balancea del ojal y vuelve a quedar quieta; entonces deja de calcular.
 * Es un cuerpo rígido (posición y giro) sujeto a una cuerda. Medidas en píxeles
 * desde el clavo, con la y hacia abajo.
 */
window.MV = window.MV || {};

(function (MV) {
  'use strict';

  var PASO = 1 / 480, GRAVEDAD = 2600, VMAX = 2600, GMAX = 14;

  /** medidas: { largo: de la cuerda, ancho, alto: de la tarjeta, ojal: del borde superior al agujero } */
  function cuerpo(m, calmado) {
    var brazo = m.alto / 2 - m.ojal;                    // del ojal al centro de la tarjeta
    var inercia = (m.ancho * m.ancho + m.alto * m.alto) / 12;
    var c = { x: 0, y: m.largo + brazo, g: 0, vx: 0, vy: 0, vg: 0, largo: m.largo, recoge: false, mano: null };

    function fuera(px, py) {                            // punto de la tarjeta → punto de la pantalla
      var s = Math.sin(c.g), k = Math.cos(c.g);
      return { x: c.x + k * px - s * py, y: c.y + s * px + k * py, rx: k * px - s * py, ry: s * px + k * py };
    }
    c.ojal = function () { return fuera(0, -brazo); };

    function corrige(p, nx, ny, error, blando) {
      var giro = p.rx * ny - p.ry * nx;
      var l = -error / (1 + giro * giro / inercia + blando / (PASO * PASO));
      c.x += l * nx; c.y += l * ny; c.g += l * giro / inercia;
    }

    c.agarrar = function (x, y) {
      var s = Math.sin(-c.g), k = Math.cos(-c.g), dx = x - c.x, dy = y - c.y;
      c.mano = { px: k * dx - s * dy, py: s * dx + k * dy, x: x, y: y, ax: x, ay: y };
      c.recoge = false;
    };
    c.llevar = function (x, y) { if (c.mano) { c.mano.x = x; c.mano.y = y; } };
    c.soltar = function () {
      if (!c.mano) return;
      c.mano = null;
      var o = c.ojal(), d = Math.hypot(o.x, o.y);
      c.largo = Math.max(m.largo, d); c.recoge = d > m.largo;
      var v = Math.hypot(c.vx, c.vy); if (v > VMAX) { c.vx *= VMAX / v; c.vy *= VMAX / v; }
    };

    c.paso = function () {
      var x0 = c.x, y0 = c.y, g0 = c.g, h = PASO, p, d;
      c.vy += GRAVEDAD * h;
      c.x += c.vx * h; c.y += c.vy * h; c.g += c.vg * h;

      p = c.ojal(); d = Math.hypot(p.x, p.y) || 1e-6;
      if (c.mano) {
        // en la mano la cuerda cede, pero tira de la tarjeta y la endereza
        if (d > m.largo) corrige(p, p.x / d, p.y / d, d - m.largo, 1 / 45);
        var a = c.mano, sigue = 1 - Math.exp(-45 * h);
        a.ax += (a.x - a.ax) * sigue; a.ay += (a.y - a.ay) * sigue;
        p = fuera(a.px, a.py);
        var ex = p.x - a.ax, ey = p.y - a.ay, e = Math.hypot(ex, ey);
        if (e > 1e-6) corrige(p, ex / e, ey / e, e, 0);
      } else {
        if (c.recoge) {                                 // la cuerda estirada se recoge sin latigazo
          c.largo -= Math.min(1500, (c.largo - m.largo) * 6 + 12) * h;
          if (c.largo <= m.largo) { c.largo = m.largo; c.recoge = false; }
        }
        if (c.recoge || d > c.largo) corrige(p, p.x / d, p.y / d, d - c.largo, 0);
      }

      var lin = Math.exp(-(calmado ? 4 : 1.9) * h), gir = Math.exp(-(calmado ? 5 : c.mano ? 6 : 2.4) * h);
      c.vx = (c.x - x0) / h * lin; c.vy = (c.y - y0) / h * lin;
      c.vg = Math.max(-GMAX, Math.min(GMAX, (c.g - g0) / h * gir));
    };

    c.quieta = function () {
      return !c.mano && !c.recoge && Math.abs(Math.sin(c.g)) < .004 && Math.cos(c.g) > 0 &&
        Math.abs(c.x) < .8 && Math.abs(c.y - m.largo - brazo) < .8 &&
        Math.hypot(c.vx, c.vy) < 7 && Math.abs(c.vg) < .03;
    };
    return c;
  }

  /* La cuerda se dibuja aparte: puntos entre el clavo y el ojal que caen si está floja. */
  function cordel(largo) {
    var N = 12, ps = [];
    for (var i = 0; i <= N; i++) ps.push({ x: 0, y: largo * i / N, ax: 0, ay: largo * i / N });
    return {
      paso: function (fin, h) {
        var i, v, tramo = Math.max(largo, Math.hypot(fin.x, fin.y)) / N;
        for (i = 1; i < N; i++) {
          v = ps[i]; var x = v.x, y = v.y;
          v.x += (x - v.ax) * .975; v.y += (y - v.ay) * .975 + GRAVEDAD * h * h;
          v.ax = x; v.ay = y;
        }
        ps[N].x = fin.x; ps[N].y = fin.y;
        for (var k = 0; k < 14; k++) for (i = 0; i < N; i++) {
          var a = ps[i], b = ps[i + 1], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1e-6;
          var wa = i === 0 ? 0 : 1, wb = i + 1 === N ? 0 : 1, f = (d - tramo) / d / (wa + wb);
          a.x += dx * f * wa; a.y += dy * f * wa; b.x -= dx * f * wb; b.y -= dy * f * wb;
        }
      },
      trazo: function () {
        var t = 'M0 0', n = function (v) { return v.toFixed(1); };
        for (var i = 1; i < N; i++) t += 'Q' + n(ps[i].x) + ' ' + n(ps[i].y) + ' ' + n((ps[i].x + ps[i + 1].x) / 2) + ' ' + n((ps[i].y + ps[i + 1].y) / 2);
        return t + 'L' + n(ps[N].x) + ' ' + n(ps[N].y);
      },
    };
  }

  function montar(caja, marco, calmado) {
    var tarjeta = caja.querySelector('.colgante__tarjeta'), agujero = caja.querySelector('.colgante__ojal');
    var trazos = caja.querySelectorAll('.colgante__cuerda path');
    var m, c = null, cuerda, puntero = null, arrastro = false, anterior = 0, resto = 0, cuadro = 0;

    function reposo() {
      cancelAnimationFrame(cuadro); cuadro = 0; c = null;
      var ojal = agujero.offsetTop + agujero.offsetHeight / 2;
      m = { largo: tarjeta.offsetTop + ojal, ancho: tarjeta.offsetWidth, alto: tarjeta.offsetHeight, ojal: ojal };
      tarjeta.style.transformOrigin = '50% ' + ojal + 'px';
      tarjeta.style.transform = '';
      caja.classList.remove('viva');
      dibuja('M0 0V' + m.largo);
    }
    function dibuja(d) { trazos.forEach(function (t) { t.setAttribute('d', d); }); }

    // el puntero, medido desde el clavo y sin salir de la portada
    function punto(e) {
      var r = caja.getBoundingClientRect(), p = marco.getBoundingClientRect();
      return {
        x: Math.max(p.left + 8, Math.min(p.right - 8, e.clientX)) - r.left - r.width / 2,
        y: Math.max(p.top + 8, Math.min(p.bottom - 8, e.clientY)) - r.top,
      };
    }

    function anima(t) {
      resto += Math.min(.034, Math.max(0, (t - anterior) / 1000)); anterior = t;
      if (puntero && arrastro) { var q = punto(puntero); c.llevar(q.x, q.y); }
      while (resto >= PASO * 4) {
        for (var i = 0; i < 4; i++) c.paso();
        cuerda.paso(c.ojal(), PASO * 4); resto -= PASO * 4;
      }
      if (c.quieta()) return reposo();
      var o = c.ojal();
      tarjeta.style.transform = 'translate(' + o.x.toFixed(2) + 'px,' + (o.y - m.largo).toFixed(2) + 'px) rotate(' + c.g.toFixed(4) + 'rad)';
      dibuja(cuerda.trazo());
      cuadro = requestAnimationFrame(anima);
    }

    function empieza(x, y) {
      if (!c) { reposo(); c = cuerpo(m, calmado); cuerda = cordel(m.largo); }
      var p = punto({ clientX: x, clientY: y });
      c.agarrar(p.x, p.y);
      arrastro = true;
      caja.classList.add('viva', 'agarrada');
      if (!cuadro) { anterior = performance.now(); resto = 0; cuadro = requestAnimationFrame(anima); }
    }
    function suelta() {
      if (!puntero) return;
      puntero = null;
      caja.classList.remove('agarrada');
      if (c) c.soltar();
    }

    tarjeta.addEventListener('pointerdown', function (e) {
      if (puntero || e.button !== 0 || !e.isPrimary) return;
      arrastro = false;
      puntero = { id: e.pointerId, x0: e.clientX, y0: e.clientY, clientX: e.clientX, clientY: e.clientY, tacto: e.pointerType === 'touch' };
      tarjeta.setPointerCapture(e.pointerId);
      if (c) empieza(e.clientX, e.clientY);             // en pleno balanceo se atrapa al instante
    });
    tarjeta.addEventListener('pointermove', function (e) {
      if (!puntero || e.pointerId !== puntero.id) return;
      puntero.clientX = e.clientX; puntero.clientY = e.clientY;
      // un clic con pulso no es un arrastre
      if (!arrastro && Math.hypot(e.clientX - puntero.x0, e.clientY - puntero.y0) > (puntero.tacto ? 8 : 4)) empieza(puntero.x0, puntero.y0);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) {
      tarjeta.addEventListener(n, function (e) { if (puntero && e.pointerId === puntero.id) suelta(); });
    });
    window.addEventListener('blur', suelta);
    // arrastrar no abre la historia; un clic o la tecla Enter sí
    tarjeta.addEventListener('click', function (e) { if (arrastro && e.detail !== 0) e.preventDefault(); arrastro = false; });
    tarjeta.addEventListener('dragstart', function (e) { e.preventDefault(); });
    tarjeta.addEventListener('contextmenu', function (e) { if (puntero && puntero.tacto) e.preventDefault(); });

    reposo();
    if ('ResizeObserver' in window) new ResizeObserver(function () { if (!puntero) reposo(); }).observe(caja);
    else window.addEventListener('resize', function () { if (!puntero) reposo(); });
  }

  MV.colgante = { cuerpo: cuerpo, montar: montar };
})(window.MV);
