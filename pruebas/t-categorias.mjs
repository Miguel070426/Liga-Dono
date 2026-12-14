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
// Por eso esto salió a la vez que quitar la barra proporcional: dejar los
// números solos sin poder abrirlos los habría hecho parecer todavía más
// goles de verdad.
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
await p.waitForSelector('.cat-det');
await p.waitForTimeout(500);

// ── LA BARRA YA NO ESTÁ ───────────────────────────────────────────────────
// Ganar 18-17 vale lo mismo que ganar 18-0: la barra daba peso a una
// diferencia que no cuenta para nada.
check('las barras proporcionales ya no están',
  await p.evaluate(() => document.querySelectorAll('.cat-bar').length === 0));

// ── LAS CHAPITAS, EN COLUMNA RECTA ────────────────────────────────────────
// Con `space-between` y tres hijos —nombre, chapita y flecha— la chapita se
// quedaba en medio y su sitio dependía de lo largo que fuera el nombre de la
// categoría: salía cada una desplazada respecto a la de arriba. Lo vio
// Miguel el 14/12.
const chapas = await p.evaluate(() => {
  const xs = [...document.querySelectorAll('.cat-pt')]
    .map(n => Math.round(n.getBoundingClientRect().left));
  return { xs, distintas: new Set(xs).size };
});
check('las ocho chapitas del subpunto arrancan en la misma columna',
  chapas.distintas === 1, chapas.xs.join(' , '));

// ── SE PUEDE ABRIR UNA CATEGORÍA ──────────────────────────────────────────
const abierto = await p.evaluate(async () => {
  const d = [...document.querySelectorAll('.cat-det')].find(
    x => /Goles/.test(x.querySelector('.cat-name')?.textContent || ''));
  if(!d) return null;
  d.open = true;
  await new Promise(r => setTimeout(r, 200));
  const lados = [...d.querySelectorAll('.apo-lado')].map(l => ({
    club: l.querySelector('.apo-club')?.textContent.trim() || '',
    filas: [...l.querySelectorAll('.apo-fila')].map(f => ({
      nom: f.querySelector('.apo-nom')?.textContent.trim() || '',
      sub: f.querySelector('.apo-sub')?.textContent.replace(/\s+/g, ' ').trim() || '',
      val: f.querySelector('.apo-val')?.textContent.trim() || ''
    }))
  }));
  return { lados, totales: [...d.querySelectorAll('.cat-val')].map(n => n.textContent.trim()) };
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
await p2.waitForSelector('.cat-det');
await p2.evaluate(() => document.querySelectorAll('.cat-det').forEach(d => { d.open = true; }));
await p2.waitForTimeout(400);
const fuga = await p2.evaluate(() => document.body.innerText);
check('con la jornada abierta no se filtra el jugador del rival',
  !fuga.includes(sec.suJugador), sec.suJugador);
check('y se dice por qué, en vez de salir un hueco vacío',
  /se verá al cerrarse la jornada/i.test(fuga));

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
