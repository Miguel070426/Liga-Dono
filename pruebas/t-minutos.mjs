// Hay que jugar para puntuar.
//
// De las ocho categorías, seis salen del box score del jugador y se quedan a
// cero solas si no juega. Las otras dos —puntos por equipo y portería a
// cero— salen de su club, así que un lesionado en la grada las daba enteras:
// dos de ocho, una cuarta parte del juego cobrada sin pisar el campo. Lo vio
// Miguel el 5/12 y en la jornada 1 había dos managers cobrando los 3 puntos
// del Barcelona por Lamine Yamal, que no juega desde el 8 de noviembre.
//
// La regla tiene dos umbrales a propósito: los puntos del equipo son el
// resultado del partido —estuviste o no estuviste— y la portería a cero es
// algo que se sostiene durante el partido, y el que entra en el 88 no ha
// sostenido nada.
//
// Lo que se vigila aquí es la cuenta del juego. La de la base de datos se
// comprueba con app.comprobar_jornada, que tiene su propia prueba hermana.
// Las dos tienen que dar lo mismo: si no, el desglose no cuadraría con el
// resultado oficial y el juego lo canta.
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

// Cuatro jugadores del mismo tipo —todos defensas, todos de clubes que
// ganaron y dejaron la portería a cero— y lo único que los distingue son los
// minutos. Así cualquier diferencia en la cuenta es por la regla y no por
// otra cosa.
const sembrar = pg => pg.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0], otro = D.managers[1];
  const cl = [0, 2, 4, 6].map(i => D.clubs[i]);

  cl.forEach((c, k) => {
    Object.assign(D.partidos[k], { estado: 'Finished', cargado: true,
                                   goles_local: 1, goles_visitante: 0 });
    D.clubStats.push({ jornada: 1, club_id: c.id, team_points: 3,
                       clean_sheet: true, played: true });
  });

  const de = c => D.players.find(x => x.club_id === c.id && x.pos === 'DF');
  const js = cl.map(de);
  // Sin fila (ni convocado), 0 minutos (convocado y no sale), 19 y 20.
  const minutos = [null, 0, 19, 20];
  js.forEach((x, k) => {
    if(minutos[k] === null) return;
    D.playerStats.push({ jornada: 1, club_player_id: x.id, goals: 0, assists: 0,
                         yellow: 0, red: 0, fouls: 0, shots: 0, minutes: minutos[k] });
  });

  D.lineups.push({ id: 'lYo', jornada: 1, manager_id: yo.id, formation: '1-4-4-2',
                   confirmed: true, simulada: false,
                   lineup_slots: js.map((x, i) => ({ slot: i + 1, pos: 'DF',
                     club_id: x.club_id, club_player_id: x.id, player_name: x.name })) });
  // Los totales oficiales cuadran con la regla puesta: puntos de equipo solo
  // de los dos que jugaron (3+3=6) y portería a cero solo del de 20 minutos
  // (×2 por ser defensa). Si el juego contara de más, no cuadraría y lo diría.
  D.results.push({ jornada: 1, home_id: yo.id, away_id: otro.id,
                   sub_home: 5, sub_away: 3, has_data: true, played: true,
                   pts_home: 3, pts_away: 0,
                   hg: 0, ha: 0, ht: 0, hp: 6, h0: 2, hf: 0, hmi: 39, hs: 0,
                   ag: 0, aa: 0, at2: 0, ap: 0, a0: 0, af: 0, ami: 0, as2: 0 });
  return { sinFila: js[0].name, cero: js[1].name, diecinueve: js[2].name, veinte: js[3].name };
});
const esperado = await sembrar(p);

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
await p.waitForSelector('.lineupsBtn');
await p.click('.lineupsBtn');
await p.waitForTimeout(600);
await p.evaluate(() => document.querySelector('.desglose')?.setAttribute('open', ''));
await p.waitForTimeout(300);

// Lee del desglose la fila de cada jugador: puntos por equipo y portería a 0.
const filas = await p.evaluate(() => {
  const out = {};
  const cabeceras = [...document.querySelectorAll('table.dg th')].map(t => t.textContent.trim());
  const iEq = cabeceras.findIndex(t => /Puntos/i.test(t));
  const iP0 = cabeceras.findIndex(t => /Porter/i.test(t));
  document.querySelectorAll('table.dg tr').forEach(tr => {
    const jug = tr.querySelector('.dg-jug');
    if(!jug) return;
    // El nombre es el texto que va justo detrás de la etiqueta de posición.
    // Detrás puede venir un <br> con el apunte («no jugó»), que no es nombre.
    const nombre = (jug.childNodes[1]?.textContent || '').replace(/\s+/g, ' ').trim();
    const tds = tr.querySelectorAll('td');
    const val = i => (tds[i]?.textContent.trim() || '').replace('·', '0');
    out[nombre] = { equipo: val(iEq), porteria: val(iP0) };
  });
  return out;
});
const f = n => filas[n] || { equipo: '(no está)', porteria: '(no está)' };

// ── EL QUE NO JUGÓ ────────────────────────────────────────────────────────
for(const [quien, nombre] of [['sin estar convocado', esperado.sinFila],
                              ['convocado pero sin salir', esperado.cero]]){
  const r = f(nombre);
  check(`el que no jugó (${quien}) no cobra los puntos de su equipo`,
    r.equipo === '0', '«' + r.equipo + '»');
  check(`ni la portería a cero (${quien})`,
    r.porteria === '0', '«' + r.porteria + '»');
}

// ── EL QUE JUGÓ 19 MINUTOS ────────────────────────────────────────────────
// Jugó, así que los puntos del equipo son suyos. Pero entró en el 71 y la
// portería a cero pide veinte.
const d19 = f(esperado.diecinueve);
check('el que jugó 19 minutos SÍ cobra los puntos de su equipo',
  d19.equipo === '3', '«' + d19.equipo + '»');
check('pero NO la portería a cero',
  d19.porteria === '0', '«' + d19.porteria + '»');

// ── EL QUE JUGÓ 20 ────────────────────────────────────────────────────────
const d20 = f(esperado.veinte);
check('el que jugó 20 minutos cobra los puntos de su equipo',
  d20.equipo === '3', '«' + d20.equipo + '»');
check('y también la portería a cero', d20.porteria === '2', '«' + d20.porteria + '»');

// ── Y LA FILA NO DICE LO QUE LA CUENTA NIEGA ──────────────────────────────
// El de 19 minutos no cobra la portería a cero. Si su fila dijera «portería
// a 0» mientras la categoría le pone un cero, estaríamos diciendo una cosa
// y contando otra, que es peor que no decir nada.
const filasOnce = await p.evaluate(() => {
  const out = {};
  document.querySelectorAll('.lineupsHolder table:not(.dg) tr').forEach(tr => {
    const td = tr.querySelector('td:nth-child(2)');
    if(!td) return;
    // En la tabla del once el nombre es el primer nodo del td; en la del
    // desglose va detrás de la etiqueta de posición. No es la misma tabla.
    const nombre = (td.childNodes[0]?.textContent || '').replace(/\s+/g, ' ').trim();
    if(nombre) out[nombre] = td.querySelector('.lu-hizo')?.textContent.trim() || '';
  });
  return out;
});
check('el de 19 minutos NO presume de portería a cero',
  !/porter/i.test(filasOnce[esperado.diecinueve] || ''),
  '«' + (filasOnce[esperado.diecinueve] || '(nada)') + '»');
check('y el de 20 sí la lleva',
  /porter/i.test(filasOnce[esperado.veinte] || ''),
  '«' + (filasOnce[esperado.veinte] || '(nada)') + '»');

// ── Y LA CUENTA DEL JUEGO CUADRA CON LA OFICIAL ───────────────────────────
// Esto es lo que ata las dos mitades: el desglose del juego suma lo mismo que
// el resultado que viene de la base. Si la regla se aplicara en un sitio y no
// en el otro, saldría aquí.
const desglose = await p.evaluate(() =>
  document.querySelector('.desglose')?.textContent.replace(/\s+/g, ' ').trim() || '');
check('el desglose cuadra con el resultado oficial',
  !/no cuadra|descuadr/i.test(desglose), desglose.slice(0, 70));

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/minutos.png', fullPage: false });

// ── Y LA MITAD QUE PROTEGE EL PASADO ──────────────────────────────────────
// La regla entró con la jornada 1 ya jugada, así que la liga guarda desde
// cuándo vale. Si esa puerta no fuera condicional, cambiar la regla
// reescribiría las jornadas viejas —los resultados son vistas, no hay nada
// guardado— y alguien perdería un cruce que ya había ganado.
const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
p2.on('pageerror', e => errores.push('JS (antes de la regla): ' + e.message));
await p2.route('**://highlightly.net/**', r => r.abort());
await p2.goto(URL);
await p2.evaluate(() => { window.__LIGA_FAKE_DB__.__D.league.minutos_desde = 2; });
const esp2 = await sembrar(p2);
// Con la regla empezando en la 2, la jornada 1 se cuenta como siempre: los
// cuatro cobran, jugaran o no. Los totales oficiales van acordes.
await p2.evaluate(() => {
  const r = window.__LIGA_FAKE_DB__.__D.results.find(x => x.jornada === 1);
  r.hp = 12; r.h0 = 8;
});
await fichar(p2, { slot: '1', owner: 'Miguel', club: 'Null City',
                   user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p2.click('nav.tabs button[data-view="jornada"]');
await p2.waitForSelector('.lineupsBtn');
await p2.click('.lineupsBtn');
await p2.waitForTimeout(600);
await p2.evaluate(() => document.querySelector('.desglose')?.setAttribute('open', ''));
await p2.waitForTimeout(300);
const antes = await p2.evaluate(nombre => {
  const cab = [...document.querySelectorAll('table.dg th')].map(t => t.textContent.trim());
  const iEq = cab.findIndex(t => /Puntos/i.test(t));
  const iP0 = cab.findIndex(t => /Porter/i.test(t));
  for(const tr of document.querySelectorAll('table.dg tr')){
    const jug = tr.querySelector('.dg-jug');
    if(!jug) continue;
    if((jug.childNodes[1]?.textContent || '').replace(/\s+/g, ' ').trim() !== nombre) continue;
    const tds = tr.querySelectorAll('td');
    return { equipo: (tds[iEq]?.textContent.trim() || '').replace('·', '0'),
             porteria: (tds[iP0]?.textContent.trim() || '').replace('·', '0') };
  }
  return { equipo: '(no está)', porteria: '(no está)' };
}, esp2.cero);
check('antes de su jornada, la regla NO se aplica: el que no jugó sigue cobrando',
  antes.equipo === '3' && antes.porteria === '2',
  'equipo ' + antes.equipo + ', portería ' + antes.porteria);
const desglose2 = await p2.evaluate(() =>
  document.querySelector('.desglose')?.textContent.replace(/\s+/g, ' ').trim() || '');
check('y la cuenta vieja también cuadra con su resultado oficial',
  !/no cuadra|descuadr/i.test(desglose2), desglose2.slice(0, 60));

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
