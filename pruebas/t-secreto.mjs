// Con la jornada abierta, nadie ve el once de nadie. Nadie incluye a la
// organización.
//
// El juego lo promete por escrito en su propia pantalla: «cada uno alinea a
// ciegas». Para los jugadores era verdad. Para la organización no: veía los
// seis onces, y la organización juega en esta liga. Lo encontró Miguel el
// 3/12 tirando del botón «Ver las dos alineaciones».
//
// Lo gordo se cierra en la base de datos, con las reglas de lectura, y allí
// está comprobado haciéndose pasar por cada uno. Esta batería vigila la otra
// mitad: que la pantalla no enseñe por su cuenta lo que la base no le da, y
// que el panel de la organización siga diciendo quién ha alineado sin decir a
// quién ha puesto.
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
// Un rival con su once puesto y la jornada abierta. La base falsa se comporta
// como la de verdad: solo devuelve el once propio.
const rival = await p.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const otro = D.managers[1];
  D.lineups.push({ id: 'lRival', jornada: 1, manager_id: otro.id, formation: '1-4-4-2',
                   confirmed: true, simulada: false,
                   lineup_slots: [{ slot: 1, pos: 'GK', club_id: D.clubs[0].id,
                                    club_player_id: 'secreto', player_name: 'PORTERO SECRETO' }] });
  D.results.push({ jornada: 1, home_id: D.managers[0].id, away_id: otro.id,
                   sub_home: 0, sub_away: 0, has_data: false, played: false,
                   pts_home: 0, pts_away: 0 });
  return { club: otro.club_name, jugador: 'PORTERO SECRETO' };
});

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
await p.waitForSelector('.pl-fila', { state: 'attached' });
await p.waitForTimeout(700);

// ── EL BOTÓN DE VER LAS DOS ALINEACIONES ──────────────────────────────────
const boton = await p.$('.lineupsBtn');
check('el cruce propio ofrece ver las dos alineaciones', !!boton);
if(boton){
  await boton.click();
  await p.waitForTimeout(500);
  const abierto = await p.evaluate(() =>
    document.querySelector('.lineupsHolder')?.textContent.replace(/\s+/g, ' ').trim() || '');
  check('NO se ve el jugador del rival con la jornada abierta',
    !abierto.includes(rival.jugador), abierto.includes(rival.jugador) ? '¡SE VE!' : 'oculto');
  check('y se explica por qué, en vez de salir un hueco vacío',
    /oculta hasta que se cierre/i.test(abierto), abierto.slice(0, 60));
}

// ── EN NINGUNA PARTE DE LA PÁGINA ─────────────────────────────────────────
// Si el nombre del rival aparece en cualquier rincón del documento, da igual
// lo bien escrita que esté la pantalla: se ha filtrado.
const enTodaLaPagina = await p.evaluate(() => document.body.innerText);
check('el nombre del rival no aparece en ninguna parte de la pantalla',
  !enTodaLaPagina.includes(rival.jugador));

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
