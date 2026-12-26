/* SelIA · La historia de una pieza: lo que ve quien escanea el QR.
 * Lee ?p=p1 (pieza de demostración), #h=1.… (creada en crear.html) o
 * ?w=CODIGO#h=1.… (creada por WhatsApp: la foto y las correcciones llegan del
 * servidor; si no responde, se muestra la historia que viaja en el QR).
 * Todo lo que llega en el enlace es texto ajeno: se escapa siempre antes de pintarlo.
 */
(function () {
  'use strict';

  const H = MV.historia;
  const raiz = document.getElementById('pieza');
  const esc = (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const soles = (n) => 'S/' + (n % 1 ? n.toFixed(2) : n);
  const semilla = MV.crearSemilla();
  const voz = 'speechSynthesis' in window ? window.speechSynthesis : null;
  let locutor = null;

  const IC = {
    oir: '<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M3 8.5h3.4L11 4.6v12.8L6.4 13.5H3z" fill="currentColor"/><path d="M14 7.6a4.8 4.8 0 010 6.8M16.6 5a8.4 8.4 0 010 12" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    parar: '<svg viewBox="0 0 22 22" aria-hidden="true"><rect x="5" y="5" width="12" height="12" rx="2" fill="currentColor"/></svg>',
  };

  function leer() {
    const pid = new URLSearchParams(location.search).get('p');
    if (pid) {
      const p = semilla.productos.find((x) => x.id === pid);
      if (!p) return null;
      const a = semilla.artesanas.find((x) => x.id === p.artesanaId);
      return { h: H.deProducto(p, a), demo: true, p, a, t: semilla.tecnicas[a.tecnica], lugar: semilla.comunidades[a.comunidad], enlace: H.enlaceProducto(p, a) };
    }
    const codigo = (/(?:^#|&)h=([^&]+)/.exec(location.hash) || [])[1];
    const h = H.decodificar(codigo);
    if (!h) return null;
    if (idGuardada()) return { h, demo: false, enlace: H.enlaceGuardada(idGuardada(), h) };
    const mia = H.misHistorias().find((x) => H.codificar(x.h) === codigo);
    return { h, demo: false, foto: mia && mia.foto, enlace: H.enlaceHistoria(h) };
  }

  function idGuardada() {
    const w = (new URLSearchParams(location.search).get('w') || '').toUpperCase();
    return /^[2-9A-HJ-NP-Z]{6}$/.test(w) ? w : null;
  }

  async function pedirGuardada(id) {
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), 6000);
    try {
      const r = await fetch('api/pieza?id=' + id, { signal: corte.signal });
      if (!r.ok) return null;
      const x = await r.json();
      const h = H.normalizar(x.h);
      if (!h.nombre || !h.autora) return null;
      return { h, demo: false, id, foto: x.foto ? 'api/pieza?id=' + id + '&foto=1' : null, numero: /^\d{8,15}$/.test(x.whatsapp || '') ? x.whatsapp : null, enlace: H.enlaceGuardada(id, h) };
    } catch (e) { return null; } finally { clearTimeout(reloj); }
  }

  function vacia() {
    document.title = 'Historia no encontrada · SelIA';
    raiz.innerHTML = `<section class="rota">
      <img src="img/web/tejido-hebra.webp" alt="">
      <div><h1>Este hilo se cortó.</h1>
      <p>El enlace llegó incompleto. Escanea otra vez el código, con buena luz y la etiqueta estirada.</p>
      <div class="acciones"><a class="btn btn--matcha" href="index.html#explorar">Ver otras piezas</a></div></div>
    </section>`;
  }

  function barraPrecio(p) {
    const trabajo = p.horas * semilla.config.tarifaHora;
    const partes = [
      ['Material', p.costoMaterial, '#BDD3A7'], ['Empaque', p.costoEmpaque, '#E8EDD6'],
      ['Su trabajo', trabajo, '#90AD2E'], ['Su ganancia', p.precio - p.costoMaterial - p.costoEmpaque - trabajo, '#FFCA39'],
    ];
    return `<ul class="reparte">${partes.map(([t, v, c]) => `<li style="--w:${v};--c:${c}"><b>${soles(v)}</b>${t}</li>`).join('')}</ul>`;
  }

  function pintar(d) {
    const h = d.h;
    const tipo = H.TIPOS[h.tipo];
    const alt = esc(d.foto ? 'Foto de ' + h.nombre : 'Imagen referencial: ' + tipo.t.toLowerCase());
    const corto = d.demo ? d.a.corto : h.autora.split(' ')[0];
    const titulo = h.nombre + ', de las manos de ' + h.autora;
    document.title = titulo + ' · SelIA';
    document.body.dataset.plantilla = h.plantilla || 'selva';

    const datos = [
      h.horas ? `<li><b>${h.horas} h</b>de trabajo</li>` : '',
      h.precio ? `<li><b>${soles(h.precio)}</b>${d.demo ? 'precio justo' : 'precio'}</li>` : '',
      d.demo ? `<li><b>${d.a.desde}</b>el año en que empezó</li>` : '',
    ].join('');

    const otras = d.demo ? semilla.productos.filter((x) => x.id !== d.p.id) : semilla.productos;

    raiz.innerHTML = `
    <section class="tapa${d.foto ? ' tapa--foto' : ''}">
      ${d.foto ? `<img class="tapa__img" src="${esc(d.foto)}" alt="${alt}">` : H.escena(d.demo ? d.p.img : tipo.img, `class="tapa__img" alt="${alt}"`)}
      <a class="tapa__marca" href="index.html"><img src="img/Logo_vector.svg" alt="" width="28" height="30">SelIA</a>
      <div class="tapa__in">
        <h1>${esc(h.nombre)}</h1>
        <p>De las manos de <b>${esc(h.autora)}</b>${h.comunidad ? '<br>en ' + esc(h.comunidad) : ''}</p>
        ${voz && h.historia ? `<button type="button" class="btn btn--matcha" id="oir">${IC.oir}<span>Escuchar la historia</span></button>` : ''}
      </div>
    </section>

    ${h.historia ? `<section class="relato"><p id="relato">${esc(h.historia).split(/(\s+)/).map((w) => (/\S/.test(w) ? `<span>${w}</span>` : ' ')).join('')}</p></section>` : ''}
    ${datos ? `<ul class="datos">${datos}</ul>` : ''}

    <section class="materia">
      ${H.escena(tipo.extra, 'alt="" loading="lazy"')}
      <div>
        <h2>${h.materiales ? esc(h.materiales) : 'Hecho a mano'}</h2>
        ${d.demo ? `<p>${esc(d.t.bioeconomia)}</p>` : ''}
      </div>
    </section>

    ${d.demo ? `<section class="lugar">
      <img src="img/web/rio-tarde.webp" alt="Ilustración de casas junto al río" loading="lazy">
      <div><h2>${esc(h.comunidad)}</h2><p>${esc(d.lugar.acceso)}</p></div>
    </section>
    <section class="justo"><h2>¿A dónde van tus ${soles(h.precio)}?</h2>${barraPrecio(d.p)}</section>` : ''}

    <section class="pasala">
      <div class="pasala__qr">${H.qrSvg(d.enlace, 'Código QR de ' + h.nombre)}</div>
      <div><h2>Pasa la historia.</h2>
        <div class="acciones">
          <button type="button" class="btn btn--selva" id="compartir">Compartir</button>
          ${d.demo ? `<a class="btn btn--linea" href="demo.html#pieza=${d.p.id}">Pedir esta pieza</a>` : ''}
          ${d.numero ? `<a class="btn btn--linea" href="https://wa.me/${d.numero}?text=${encodeURIComponent(`Hola, quiero la pieza #${d.id} (${h.nombre})`)}">Pedir esta pieza</a>` : ''}
          ${d.id ? '<button type="button" class="btn btn--linea" id="etiqueta">Descargar etiqueta</button>' : ''}
        </div>
        <p class="pasala__aviso" id="aviso" role="status"></p>
      </div>
    </section>

    <section class="otras"><h2>${d.demo ? 'Otras manos, otras piezas' : 'Más piezas con historia'}</h2>
      <ul>${otras.map((x) => `<li><a href="pieza.html?p=${x.id}"><img src="${H.ruta(x.img)}" alt="" loading="lazy"><b>${esc(x.nombre)}</b></a></li>`).join('')}</ul>
    </section>`;

    document.getElementById('pie').hidden = false;
    document.getElementById('pie-nota').textContent = d.demo
      ? 'Pieza de demostración: la persona y los datos son ficticios. Imágenes generadas con IA.'
      : (d.foto ? '' : 'Imagen referencial generada con IA. ') + 'Esta historia la escribió quien creó el QR; SelIA no la ha verificado.';

    cablear(d, titulo, corto);
  }

  function cablear(d, titulo, corto) {
    const oir = document.getElementById('oir');
    if (oir) {
      const palabras = Array.from(document.querySelectorAll('#relato span'));
      const inicios = [];
      let n = 0;
      palabras.forEach((s) => { inicios.push(n); n += s.textContent.length + 1; });
      const texto = palabras.map((s) => s.textContent).join(' ');
      const reposo = () => {
        oir.innerHTML = IC.oir + '<span>Escuchar la historia</span>';
        palabras.forEach((s) => s.classList.remove('dicha'));
        locutor = null;
      };
      oir.addEventListener('click', () => {
        if (locutor) { const l = locutor; locutor = null; l.onend = null; l.onerror = null; voz.cancel(); reposo(); return; }
        voz.cancel();
        const u = new SpeechSynthesisUtterance(texto);
        u.lang = 'es-PE'; u.rate = .92;
        const v = voz.getVoices().filter((x) => /^es/i.test(x.lang));
        u.voice = v.find((x) => /PE|MX|419|US/i.test(x.lang)) || v[0] || null;
        u.onboundary = (e) => { palabras.forEach((s, i) => s.classList.toggle('dicha', inicios[i] <= e.charIndex)); };
        u.onend = reposo;
        u.onerror = () => { reposo(); oir.querySelector('span').textContent = 'No se pudo reproducir. Reintentar'; };
        locutor = u;
        oir.innerHTML = IC.parar + '<span>Detener</span>';
        document.getElementById('relato').scrollIntoView({ block: 'center' });
        voz.speak(u);
      });
      window.addEventListener('pagehide', () => voz.cancel());
    }

    const aviso = document.getElementById('aviso');
    const etq = document.getElementById('etiqueta');
    if (etq) {
      etq.addEventListener('click', async () => {
        etq.disabled = true; aviso.textContent = 'Preparando la etiqueta…';
        try { await H.descargar(d.h, d.enlace, d.foto); aviso.textContent = 'Etiqueta descargada. Imprímela a 6 × 10 cm.'; } catch (e) { aviso.textContent = 'No se pudo crear la etiqueta. Inténtalo otra vez.'; }
        etq.disabled = false;
      });
      if (new URLSearchParams(location.search).has('etiqueta')) document.querySelector('.pasala').scrollIntoView();
    }
    document.getElementById('compartir').addEventListener('click', async () => {
      const dato = { title: titulo, text: `Conoce la historia de ${corto}`, url: d.enlace };
      if (navigator.share) {
        try { await navigator.share(dato); return; } catch (e) { if (e.name === 'AbortError') return; }
      }
      try { await navigator.clipboard.writeText(d.enlace); aviso.textContent = 'Enlace copiado.'; } catch (e) {
        window.open(H.enlaceWhatsApp(d.h, d.enlace), '_blank', 'noopener');
      }
    });

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('visto'); obs.unobserve(e.target); } }), { threshold: .2 });
      document.querySelectorAll('.relato, .materia, .lugar, .justo').forEach((s) => obs.observe(s));
    } else document.querySelectorAll('section').forEach((s) => s.classList.add('visto'));
  }

  async function iniciar() {
    if (voz) voz.cancel();
    locutor = null;
    const id = idGuardada();
    if (id) raiz.innerHTML = '<p class="espera" role="status">Abriendo la historia…</p>';
    const d = (id && await pedirGuardada(id)) || leer();
    if (d) pintar(d); else vacia();
  }
  window.addEventListener('hashchange', iniciar);
  iniciar();
}());
