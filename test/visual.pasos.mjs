// Recorrido del juego en un móvil simulado, con los datos de prueba (test/fixture.mjs).
export default async ({ ir, js, captura, clic, escribir, esperar }) => {
  await ir('');
  await js("localStorage.clear(); true");
  await ir('');
  await esperar(500);
  await captura('01-ayuda');
  await js("document.querySelector('#dlg-ayuda').close()");
  await captura('02-inicio');
  // El pueblo de hoy, calculado igual que la app (no siempre es el primero de la lista).
  const objetivo = await js(`Promise.all([import(new URL('juego.js', location.href).href), fetch('datos/partidas.json').then(r => r.json())])
    .then(([j, p]) => { const a = new Date(), d = (n) => String(n).padStart(2, '0');
      return j.codigoDelDia(j.numeroDelDia(a.getFullYear() + '-' + d(a.getMonth() + 1) + '-' + d(a.getDate())), p.orden); })`);
  const mun = await js("fetch('datos/municipios.json').then(r => r.json()).then(d => d.m)");
  const nombre = (c) => mun.find((m) => m[0] === c)[1];
  // Escribe el pueblo de hoy y lo elige en las sugerencias. Hay nombres repetidos en varias provincias
  // (y la primera sugerencia puede ser el de otra provincia), así que no basta con pulsar Intro.
  const acertar = async () => {
    const texto = nombre(objetivo).split('/')[0].replace(/, (El|La|A|Las)$/, '');
    await escribir('#entrada', texto);
    await esperar(200);
    const i = await js(`Promise.all([import(new URL('juego.js', location.href).href), fetch('datos/municipios.json').then(r => r.json())])
      .then(([j, d]) => j.buscar(${JSON.stringify(texto)}, d.m, 7).findIndex((m) => m[0] === ${JSON.stringify(objetivo)}))`);
    if (i < 0) throw new Error('El pueblo de hoy no sale en las sugerencias al escribir ' + texto);
    await js(`document.querySelector('#sugerencias li[data-i="${i}"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); true`);
  };
  const fallos = ['Barcelona', 'Sevilla', 'Palma', 'Toledo'].filter((n) => n !== nombre(objetivo)).slice(0, 3);
  for (const f of fallos) {
    await escribir('#entrada', f);
    await esperar(200);
    await js("document.querySelector('#form-adivinar').requestSubmit()");
    await esperar(400);
  }
  await escribir('#entrada', 'coru');
  await esperar(200);
  await captura('03-jugando');
  const n = await js("document.querySelectorAll('#intentos li:not(.vacia)').length");
  if (n !== 3) throw new Error('Esperaba 3 intentos y hay ' + n);
  const pistas = await js("document.querySelectorAll('#pistas li').length");
  if (pistas < 2) throw new Error('Deberían verse pistas tras 3 fallos');
  await acertar();
  await esperar(1500);
  await captura('04-final', true);
  if (await js("document.querySelector('#final').hidden")) throw new Error('No aparece la pantalla final');
  // El nombre grande del final solo puede pasar de línea en un espacio, un guion o una barra
  // (nombres dobles como «Peníscola/Peñíscola»), nunca a mitad de palabra.
  const corte = await js(`(() => {
    const h = document.querySelector('.nombre-pueblo'), r = document.createRange();
    const tw = document.createTreeWalker(h, NodeFilter.SHOW_TEXT);
    let prev = null, top = null, n;
    while ((n = tw.nextNode())) for (let i = 0; i < n.length; i++) {
      const ch = n.data[i];
      if (ch === ' ') { prev = ch; continue; }
      r.setStart(n, i); r.setEnd(n, i + 1);
      const t = r.getBoundingClientRect().top;
      if (top !== null && t > top + 5 && prev !== ' ' && prev !== '/' && prev !== '-') return prev + ' | ' + ch;
      top = t; prev = ch;
    }
    return '';
  })()`);
  if (corte) throw new Error('El nombre del pueblo se parte a mitad de palabra: ' + corte);
  await clic('#btn-estadisticas');
  await captura('05-estadisticas');
  const racha = await js("JSON.parse(localStorage.getItem('pd.est')).racha");
  if (racha !== 1) throw new Error('La racha debería ser 1');
  // Al volver a abrir, la partida terminada se mantiene
  await ir('');
  if (await js("document.querySelector('#final').hidden")) throw new Error('Al recargar se pierde la partida terminada');
  // La racha de las estadísticas sigue viva si jugaste ayer, pero vuelve a 0 si te saltaste algún día
  // (aunque todavía no hayas terminado la partida de hoy).
  const hoy = Number((await js("document.querySelector('#numero').textContent")).slice(1));
  for (const [ultima, esperada] of [[hoy - 1, '3'], [hoy - 2, '0']]) {
    await js(`localStorage.setItem('pd.est', JSON.stringify({ jugadas: 3, ganadas: 3, racha: 3, mejor: 3, ultima: ${ultima}, reparto: [0, 3, 0, 0, 0, 0] })); true`);
    await clic('#btn-estadisticas');
    const vista = await js("document.querySelectorAll('.cifras dd')[2].textContent");
    if (vista !== esperada) throw new Error(`La racha mostrada es ${vista} y debería ser ${esperada} (último día jugado: ${ultima}, hoy: ${hoy})`);
    await js("document.querySelector('#dlg-estadisticas').close(); true");
  }
  // En el último segundo antes de medianoche la cuenta atrás marca 00:00:00, pero no recarga la página
  // (si recargara, volvería a salir el pueblo de hoy y se recargaría en bucle hasta las 00:00).
  await js(`(() => { window.__sinRecargar = true; window.__D = Date; const D = Date, m = new D(); m.setHours(23, 59, 59, 700);
    const fijo = m.getTime();
    window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [fijo])); } static now() { return fijo; } }; return true; })()`);
  await esperar(2500);
  if (await js('window.__sinRecargar !== true')) throw new Error('La página se recarga antes de medianoche, cuando aún es el mismo día');
  if (await js("document.querySelector('#cuenta').textContent") !== '00:00:00') throw new Error('La cuenta atrás debería marcar 00:00:00');
  await js('window.Date = window.__D; true');
  // Si cambia el día con la app abierta en segundo plano, al volver a ella se carga el pueblo nuevo.
  await js(`window.__sinRecargar = true; const D = Date;
    window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + 864e5])); } static now() { return D.now() + 864e5; } };
    document.dispatchEvent(new Event('visibilitychange')); true`);
  await esperar(1500);
  if (await js('window.__sinRecargar === true')) throw new Error('Al cambiar de día no se carga el pueblo nuevo');
  // Partida empezada antes de medianoche y terminada después: el resultado se queda en pantalla (no se recarga
  // al instante), la cuenta atrás marca 00:00:00 y el pueblo nuevo se carga al volver a la app.
  await js("localStorage.removeItem('pd.partida'); true");
  await ir('');
  await escribir('#entrada', fallos[0]);
  await esperar(200);
  await js("document.querySelector('#form-adivinar').requestSubmit()");
  await esperar(400);
  await js(`window.__sinRecargar = true; const D = Date;
    window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + 864e5])); } static now() { return D.now() + 864e5; } }; true`);
  await acertar();
  await esperar(2500);
  if (await js('window.__sinRecargar !== true')) throw new Error('Al terminar la partida después de medianoche la página se recarga y el resultado desaparece');
  if (await js("document.querySelector('#final').hidden")) throw new Error('Al terminar después de medianoche no aparece la pantalla final');
  if (await js("document.querySelector('#cuenta').textContent") !== '00:00:00') throw new Error('Tras medianoche la cuenta atrás debería marcar 00:00:00');
  await js("document.dispatchEvent(new Event('visibilitychange')); true");
  await esperar(1500);
  if (await js('window.__sinRecargar === true')) throw new Error('Al volver a la app después de medianoche no se carga el pueblo nuevo');
};
