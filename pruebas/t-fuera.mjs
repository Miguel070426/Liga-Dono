// Un partido fuera de la jornada tiene que verse, y decir por qué.
//
// Es la regla que más le importa a Miguel: que todos jueguen con la misma
// información. Cuando un partido se aplaza, o se adelanta por la Supercopa o
// por Europa, sale de la jornada y sus jugadores no puntúan. Si eso no se ve,
// alguien alinea a un jugador que no va a puntuar sin saberlo, y otro se
// entera a tiempo. Eso es jugar con distintas condiciones.
//
// Se vigila que el motivo salga en la lista de partidos, que es el único
// sitio donde queda para siempre: el aviso amarillo desaparece al cambiar de
// jornada, y dos semanas después nadie recuerda por qué su delantero no
// puntuó aquel domingo.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
import { fichar } from './alta.mjs';
const URL = 'http://127.0.0.1:8791/prueba.html';
const errores = [];
const check = (q, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${q}${extra ? ' · ' + extra : ''}`);
  if(!ok) errores.push(q);
};

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on('pageerror', e => errores.push('JS: ' + e.message));
await p.route('**://highlightly.net/**', r => r.abort());

await p.goto(URL);
// Un partido de la jornada 1 se adelanta y sale fuera, con su motivo.
const sacado = await p.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const m = D.partidos.find(x => x.jornada === 1);
  m.excluido = true;
  m.motivo = 'se jugó antes de abrirse la jornada';
  D.clubesFuera = [{ club: m.local, motivo: m.motivo }];
  return { local: m.local, visitante: m.visitante, motivo: m.motivo };
});
await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
await p.waitForSelector('.pl-fila', { state: 'attached' });
await p.waitForTimeout(600);

const fila = await p.evaluate(() => {
  const f = document.querySelector('.pl-fila.pl-fuera');
  return f ? { texto: f.textContent.replace(/\s+/g, ' ').trim(),
               motivo: f.querySelector('.pl-motivo')?.textContent.trim() || '' } : null;
});
check('el partido que está fuera se marca como tal', !!fila);
check('y dice «fuera»', /fuera/i.test(fila?.texto || ''), fila?.texto.slice(0, 48));
check('y dice por qué, no solo que lo está',
  fila?.motivo === sacado.motivo, '«' + (fila?.motivo || '') + '»');

// El aviso de arriba lo tienen que ver todos, en cualquier pantalla.
const banner = await p.evaluate(() =>
  document.getElementById('globalBanner')?.textContent.replace(/\s+/g, ' ').trim() || '');
check('hay un aviso general con el club afectado',
  banner.includes(sacado.local), banner.slice(0, 70));
check('y dice que esos jugadores no puntúan',
  /no puntúan/i.test(banner));

await p.click('nav.tabs button[data-view="inicio"]');
await p.waitForTimeout(400);
check('el aviso sigue estando en otra pantalla, no solo en Jornada',
  await p.evaluate(() => /fuera de esta jornada/i.test(
    document.getElementById('globalBanner')?.textContent || '')));

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/fuera.png', fullPage: false });

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
