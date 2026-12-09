// Movimiento de la interfaz con GSAP y Lenis (cargados por CDN en index.html).
// Todo es decorativo: si las librerías no cargan o el usuario pide menos movimiento, la app funciona igual y quieta.
const { gsap, ScrollTrigger, SplitText, Lenis } = window;

if (gsap) arrancar();

function arrancar() {
  if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger);
  if (SplitText) gsap.registerPlugin(SplitText);

  const mm = gsap.matchMedia();
  const MOVER = '(prefers-reduced-motion: no-preference)';
  const ESCRITORIO = '(min-width: 1100px)';
  const puedeMover = () => window.matchMedia(MOVER).matches;

  mm.add({ mover: MOVER, escritorio: ESCRITORIO }, (ctx) => {
    const { mover, escritorio } = ctx.conditions;
    if (!mover) return; // movimiento reducido: todo quieto y visible

    // Entrada: la barra, el visor y los paneles caen en su sitio
    const tl = gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.7, clearProps: 'transform,opacity' } });
    tl.from('.barra > *', { y: -10, opacity: 0, stagger: 0.05 })
      .from('.visor', { y: 32, opacity: 0 }, '-=0.45');
    if (escritorio) tl.from('.puesto, .guardados, .armario', { y: 32, opacity: 0, stagger: 0.08 }, '-=0.7');

    // Móvil y tableta: los paneles aparecen al llegar a ellos con el scroll
    if (!escritorio && ScrollTrigger) {
      gsap.set('.puesto, .armario, .guardados', { y: 40, opacity: 0 });
      ScrollTrigger.batch('.puesto, .armario, .guardados', {
        start: 'top 92%', once: true,
        onEnter: (els) => gsap.to(els, { y: 0, opacity: 1, duration: 0.7, ease: 'power3.out', stagger: 0.08, clearProps: 'transform,opacity' }),
      });
    }
  });

  // Lenis solo donde la página hace scroll (móvil y tableta); en escritorio cada panel tiene su propio scroll
  if (Lenis) {
    mm.add('(max-width: 1099px)', () => {
      const lenis = new Lenis({ allowNestedScroll: true, anchors: true });
      if (ScrollTrigger) lenis.on('scroll', ScrollTrigger.update);
      const paso = (t) => lenis.raf(t * 1000);
      gsap.ticker.add(paso);
      gsap.ticker.lagSmoothing(0);
      // Quieto mientras hay un diálogo abierto o la vista a pantalla completa
      const pausar = () => {
        const bloqueo = document.body.classList.contains('vista-abierta') || !!document.querySelector('dialog[open]');
        if (bloqueo) lenis.stop(); else lenis.start();
      };
      const obs = new MutationObserver(pausar);
      obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      document.querySelectorAll('dialog').forEach((d) => obs.observe(d, { attributes: true, attributeFilter: ['open'] }));
      return () => { obs.disconnect(); gsap.ticker.remove(paso); lenis.destroy(); };
    });
  }

  // Nombre del look: las letras entran una a una cuando cambia (port de SplitText de React Bits)
  const nombre = document.getElementById('fichaNombre');
  if (SplitText && nombre) {
    let partido = null;
    const mirar = () => obs.observe(nombre, { childList: true, characterData: true, subtree: true });
    const obs = new MutationObserver(() => {
      if (!puedeMover()) return;
      obs.disconnect();
      partido?.revert();
      partido = new SplitText(nombre, { type: 'chars', aria: 'auto' });
      gsap.from(partido.chars, {
        yPercent: 70, opacity: 0, duration: 0.5, ease: 'power3.out', stagger: 0.025,
        onComplete: () => { obs.disconnect(); partido?.revert(); partido = null; mirar(); },
      });
      mirar();
    });
    mirar();
  }

  // Chispas al pulsar las acciones principales y al vestir el maniquí (port de ClickSpark de React Bits)
  const capa = document.createElement('div');
  capa.className = 'chispas';
  capa.setAttribute('aria-hidden', 'true');
  document.body.append(capa);
  function chispas(x, y) {
    if (!puedeMover()) return;
    for (let i = 0; i < 8; i++) {
      const c = document.createElement('span');
      c.className = `chispa chispa--${i % 3}`;
      capa.append(c);
      const ang = (i / 8) * 360;
      const rad = (ang * Math.PI) / 180;
      gsap.set(c, { x, y, rotation: ang + 90 });
      gsap.to(c, {
        x: x + Math.cos(rad) * 30, y: y + Math.sin(rad) * 30, scaleY: 0, opacity: 0,
        duration: 0.45, ease: 'power2.out', onComplete: () => c.remove(),
      });
    }
  }
  let ultimo = { x: 0, y: 0 };
  document.addEventListener('pointerup', (e) => { ultimo = { x: e.clientX, y: e.clientY }; }, true);
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.btn-primario, #conjGuardar');
    if (b && e.detail) chispas(e.clientX, e.clientY);
  });
  const visor = document.getElementById('visor');
  new MutationObserver(() => {
    if (visor.classList.contains('is-suelta')) chispas(ultimo.x, ultimo.y);
  }).observe(visor, { attributes: true, attributeFilter: ['class'] });

  // Botón de tema: el icono nuevo entra girando
  document.getElementById('btnTema')?.addEventListener('click', (e) => {
    if (!puedeMover()) return;
    const icono = [...e.currentTarget.querySelectorAll('svg')].find((s) => s.getClientRects().length);
    if (icono) gsap.fromTo(icono, { rotation: -120, scale: 0.4, opacity: 0 }, { rotation: 0, scale: 1, opacity: 1, duration: 0.5, ease: 'back.out(2)' });
  });
}
