// Abrir una categoría y ver de qué jugador sale.
//
// Antes, para saber por qué habías perdido los goles había que bajar hasta
// dos tablas de once filas y cruzarlas a ojo. Lo señaló Pascual: la pantalla
// tenía los datos, pero la interpretación la ponías tú.
//
// Y resuelve otra confusión que él señaló: el número de «Goles» no son goles,
// es el valor ponderado — el gol de un defensa cuenta 2. Quien ve un 2
// habiendo marcado uno piensa que hay un error. Al abrir la categoría se ve
// la cuenta entera, «1 gol × 2», sin ir al reglamento.
//
// La barra proporcional que se quitó entonces volvió el 16/12, pero el
// argumento que la quitó sigue en pie y lo vigila `t-duelo.mjs`: la barra
// cuenta lo apretado que fue y **no reparte el punto**. Quien quiera saber
// de dónde sale un número sigue teniendo que abrir la categoría, que es lo
// que prueba esta batería.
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

// ── CON LA JORNADA CERRADA ────────────────────────────────────────────────
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on('pageerror', e => errores.push('JS: ' + e.message));
await p.route('**://highlightly.net/**', r => r.abort());
await p.goto(URL);

const esperado = await p.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0], otro = D.managers[1];
  D.jornadaCerrada = true;
  D.partidos.forEach(x => { x.estado = 'Finished'; x.cargado = true;
                            x.goles_local = 1; x.goles_visitante = 0; });
  D.clubs.forEach(c => D.clubStats.push({ jornada: 1, club_id: c.id,
    team_points: 3, clean_sheet: false, played: true }));

  // Un DEFENSA que marca: vale 2. Y un DELANTERO que marca: vale 1. Esa es
  // justo la cuenta que nadie entiende mirando el total.
  const def = D.players.find(x => x.pos === 'DF');
  const del = D.players.find(x => x.pos === 'FW' && x.club_id !== def.club_id);
  D.playerStats.push(
    { jornada: 1, club_player_id: def.id, goals: 1, assists: 0, yellow: 0,
      red: 0, fouls: 0, shots: 0, minutes: 90 },
    { jornada: 1, club_player_id: del.id, goals: 1, assists: 0, yellow: 0,
      red: 0, fouls: 0, shots: 0, minutes: 90 });

  D.lineups.push({ id: 'lYo', jornada: 1, manager_id: yo.id, formation: '1-4-4-2',
    confirmed: true, simulada: false,
    lineup_slots: [{ slot: 1, pos: 'DF', club_id: def.club_id,
                     club_player_id: def.id, player_name: def.name }] });
  D.lineups.push({ id: 'lOtro', jornada: 1, manager_id: otro.id, formation: '1-4-4-2',
    confirmed: true, simulada: false,
    lineup_slots: [{ slot: 1, pos: 'FW', club_id: del.club_id,
                     club_player_id: del.id, player_name: del.name }] });
  // El defensa suma 2 en goles y el delantero 1: 2-1 para mí.
  D.results.push({ jornada: 1, home_id: yo.id, away_id: otro.id,
    sub_home: 5, sub_away: 3, has_data: true, played: true, pts_home: 3, pts_away: 0,
    hg: 2, ha: 0, ht: 0, hp: 3, h0: 0, hf: 0, hmi: 90, hs: 0,
    ag: 1, aa: 0, at2: 0, ap: 3, a0: 0, af: 0, ami: 90, as2: 0 });
  return { miDefensa: def.name, suDelantero: del.name };
});

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
await p.waitForSelector('.jor-cat');
await p.waitForTimeout(500);

// ── LA BARRA NO REPARTE EL PUNTO ──────────────────────────────────────────
// Ganar 18-17 vale lo mismo que ganar 18-0. La barra dice cómo de apretado
// fue; quién se lleva el punto lo dice el check, y sale de la cuenta.
const barra = await p.evaluate(() => {
  const f = [...document.querySelectorAll('.jor-cat')].find(
    x => /Goles/.test(x.querySelector('.jor-eti')?.textContent || ''));
  const b2 = f.querySelector('.jor-barra');
  return { hay: !!b2,
           ancho: b2.firstElementChild.getBoundingClientRect().width
                  / b2.getBoundingClientRect().width,
           tic: !!f.querySelector('.jor-val.izq .jor-tic') };
});
check('la barra está y reparte 2 contra 1', barra.hay
  && Math.abs(barra.ancho - 2 / 3) < 0.01, (100 * barra.ancho).toFixed(1) + ' %');
check('y el punto es del que más tiene, no del que más barra ocupa', barra.tic);

// ── SE PUEDE ABRIR UNA CATEGORÍA ──────────────────────────────────────────
const abierto = await p.evaluate(async () => {
  const f = [...document.querySelectorAll('.jor-cat')].find(
    x => /Goles/.test(x.querySelector('.jor-eti')?.textContent || ''));
  if(!f) return null;
  f.querySelector('.jor-cat-fila').click();
  await new Promise(r => setTimeout(r, 400));
  const caja = document.querySelector('.jor-desglose:not([hidden])');
  if(!caja) return null;
  const lados = [...caja.querySelectorAll('.jor-dos')].map(l => ({
    filas: [...l.querySelectorAll('.jor-aporta')].map(x => ({
      nom: x.querySelector('span')?.textContent.trim() || '',
      // La cuenta explicada no cabe en la fila, así que viaja en el título.
      sub: x.getAttribute('title') || '',
      val: x.querySelector('b')?.textContent.trim() || ''
    }))
  }));
  const fila = [...document.querySelectorAll('.jor-cat')].find(
    x => /Goles/.test(x.querySelector('.jor-eti')?.textContent || ''));
  return { lados, totales: [...fila.querySelectorAll('.jor-val')]
    .map(n => n.textContent.trim()) };
});
check('la categoría de goles se puede abrir', !!abierto);

if(abierto){
  const mio = abierto.lados[0], suyo = abierto.lados[1];
  check('sale tu jugador con lo que hizo de verdad',
    mio.filas[0]?.nom === esperado.miDefensa, mio.filas[0]?.nom);
  check('y la cuenta explicada: un gol de defensa vale 2',
    /1 gol × 2/.test(mio.filas[0]?.sub || '') && mio.filas[0]?.val === '2',
    `«${mio.filas[0]?.sub}» → ${mio.filas[0]?.val}`);
  check('el del rival, que es delantero, vale 1',
    /1 gol$/.test(suyo.filas[0]?.sub || '') && suyo.filas[0]?.val === '1',
    `«${suyo.filas[0]?.sub}» → ${suyo.filas[0]?.val}`);
  // Lo que se enseña tiene que sumar lo que dice la fila, o el desplegable
  // estaría contando otra cosa que el resultado.
  const sumaMia = mio.filas.reduce((a, f) => a + Number(f.val || 0), 0);
  const sumaSuya = suyo.filas.reduce((a, f) => a + Number(f.val || 0), 0);
  check('lo que se enseña suma exactamente el número de la categoría',
    String(sumaMia) === abierto.totales[0] && String(sumaSuya) === abierto.totales[1],
    `${sumaMia}-${sumaSuya} frente a ${abierto.totales.join('-')}`);
}

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/categorias.png', fullPage: false });

// ── CON LA JORNADA ABIERTA NO SE FILTRA EL ONCE DEL RIVAL ─────────────────
// Esta pantalla no puede ser la puerta de atrás de lo que la base protege.
const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
p2.on('pageerror', e => errores.push('JS (jornada abierta): ' + e.message));
await p2.route('**://highlightly.net/**', r => r.abort());
await p2.goto(URL);
const sec = await p2.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0], otro = D.managers[1];
  const del = D.players.find(x => x.pos === 'FW');
  D.clubStats.push({ jornada: 1, club_id: del.club_id, team_points: 3,
                     clean_sheet: false, played: true });
  D.playerStats.push({ jornada: 1, club_player_id: del.id, goals: 2, assists: 0,
    yellow: 0, red: 0, fouls: 0, shots: 0, minutes: 90 });
  D.lineups.push({ id: 'lOtro', jornada: 1, manager_id: otro.id, formation: '1-4-4-2',
    confirmed: true, simulada: false,
    lineup_slots: [{ slot: 1, pos: 'FW', club_id: del.club_id,
                     club_player_id: del.id, player_name: del.name }] });
  D.results.push({ jornada: 1, home_id: yo.id, away_id: otro.id,
    sub_home: 3, sub_away: 5, has_data: true, played: false, pts_home: 0, pts_away: 3,
    hg: 0, ha: 0, ht: 0, hp: 0, h0: 0, hf: 0, hmi: 0, hs: 0,
    ag: 2, aa: 0, at2: 0, ap: 3, a0: 0, af: 0, ami: 90, as2: 0 });
  return { suJugador: del.name };
});
await fichar(p2, { slot: '1', owner: 'Miguel', club: 'Null City',
                   user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p2.click('nav.tabs button[data-view="jornada"]');
await p2.waitForSelector('.jor-cat');
// Se abre la primera categoría: con la jornada abierta, el lado del rival
// tiene que decir por qué no se ve, no quedarse en blanco.
await p2.evaluate(() => document.querySelector('.jor-cat-fila').click());
await p2.waitForTimeout(500);
const fuga = await p2.evaluate(() => document.body.innerText);
check('con la jornada abierta no se filtra el jugador del rival',
  !fuga.includes(sec.suJugador), sec.suJugador);
check('y se dice por qué, en vez de salir un hueco vacío',
  /se verá al cerrarse la jornada/i.test(fuga));

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
