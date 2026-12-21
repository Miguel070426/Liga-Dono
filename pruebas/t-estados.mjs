// Tres estados distintos para un jugador que no ha puntuado.
//
// Esta batería existe por lo que encontró Miguel el 5/12, a mitad de la
// jornada 1. El juego marcaba «no jugó» y apagaba la fila de todo jugador
// cuyo club tuviera `played = false`, y esa marca la lleva también el club
// que simplemente todavía no ha jugado: con tres de diez partidos disputados
// eran entre siete y nueve de los once jugadores de cada manager. Quien
// miraba el sábado por la noche veía medio equipo tachado y jugadores que en
// realidad salían el domingo.
//
// Lo que se vigila: que un partido por jugar NO se apague ni diga «no jugó»,
// que el que ya jugó y no salió SÍ lo diga, y que las cuentas no se muevan —
// esto era un cambio de pantalla, no de reglamento.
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

// Cuatro clubes, cada uno en una situación distinta, y el once de Miguel con
// un jugador en cada uno.
const sembrar = pg => pg.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0], otro = D.managers[1];

  // partidos[0] = clubs[0] vs clubs[1]  → jugado y cargado
  // partidos[1] = clubs[2] vs clubs[3]  → jugado y cargado (su hombre no salió)
  // partidos[2] = clubs[4] vs clubs[5]  → todavía por jugar
  // partidos[3] = clubs[6] vs clubs[7]  → fuera de la jornada
  Object.assign(D.partidos[0], { estado: 'Finished', cargado: true, goles_local: 2, goles_visitante: 0 });
  Object.assign(D.partidos[1], { estado: 'Finished', cargado: true, goles_local: 1, goles_visitante: 1 });
  Object.assign(D.partidos[3], { excluido: true, motivo: 'aplazado por la Supercopa' });
  // partidos[4] = clubs[8] vs clubs[9]  → empezó hace una hora: se está jugando
  // partidos[5] = clubs[10] vs clubs[11] → hoy, más tarde
  D.partidos[4].comienza = new Date(Date.now() - 3600000).toISOString();
  D.partidos[5].comienza = new Date(Date.now() + 3 * 3600000).toISOString();

  const jugo   = D.clubs[0];   // jugó y su hombre salió
  const banqui = D.clubs[2];   // jugó y su hombre no salió
  const porJugar = D.clubs[4];
  const fuera  = D.clubs[6];
  const enMarcha = D.clubs[8];
  const hoyTarde = D.clubs[10];

  D.clubStats.push(
    { jornada: 1, club_id: jugo.id,     team_points: 3, clean_sheet: true,  played: true },
    { jornada: 1, club_id: banqui.id,   team_points: 1, clean_sheet: false, played: true },
    { jornada: 1, club_id: porJugar.id, team_points: 0, clean_sheet: false, played: false },
    { jornada: 1, club_id: fuera.id,    team_points: 0, clean_sheet: false, played: false },
    { jornada: 1, club_id: enMarcha.id, team_points: 0, clean_sheet: false, played: false },
    { jornada: 1, club_id: hoyTarde.id, team_points: 0, clean_sheet: false, played: false });

  const de = (c, pos) => D.players.find(x => x.club_id === c.id && x.pos === pos);
  const pj = de(jugo, 'GK'), pb = de(banqui, 'DF'),
        pp = de(porJugar, 'DF'), pf = de(fuera, 'DF'),
        pm = de(enMarcha, 'MF'), ph = de(hoyTarde, 'MF');

  // Solo el que salió tiene números. Los demás no tienen fila, igual que en la
  // base de verdad: el box score solo trae a los que jugaron.
  D.playerStats.push({ jornada: 1, club_player_id: pj.id, goals: 1, assists: 0,
                       yellow: 0, red: 0, fouls: 2, shots: 3, minutes: 90 });

  const slots = [pj, pb, pp, pf, pm, ph].map((x, i) => ({
    slot: i + 1, pos: i === 0 ? 'GK' : (i < 4 ? 'DF' : 'MF'),
    club_id: x.club_id, club_player_id: x.id, player_name: x.name }));
  D.lineups.push({ id: 'lYo', jornada: 1, manager_id: yo.id, formation: '1-4-4-2',
                   confirmed: true, simulada: false, lineup_slots: slots });
  // El resultado falso trae las ocho categorías cuadrando con lo que suman
  // esos cuatro jugadores. Si no cuadrasen, el juego lo diría —y con razón—,
  // y la prueba no sabría si se queja del cambio o de la base falsa.
  D.results.push({ jornada: 1, home_id: yo.id, away_id: otro.id,
                   sub_home: 5, sub_away: 3, has_data: true, played: false,
                   pts_home: 3, pts_away: 0,
                   // hp baja de 4 a 3 desde que hay que jugar para cobrar los
                   // puntos del equipo: el del club de arriba no salió, así
                   // que su punto ya no cuenta.
                   hg: 2, ha: 0, ht: 0, hp: 3, h0: 3, hf: 2, hmi: 90, hs: 9,
                   ag: 0, aa: 0, at2: 0, ap: 0, a0: 0, af: 0, ami: 0, as2: 0 });

  return { jugo: pj.name, banquillo: pb.name, porJugar: pp.name, fuera: pf.name,
           enMarcha: pm.name, hoyTarde: ph.name };
});
const esperado = await sembrar(p);

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
// Las dos alineaciones se ven solas: ya no hay botón que abrir.
await p.waitForSelector('.jor-campo .jugador');
await p.waitForTimeout(600);

// Lee cada fila del once: su clase de estado y el texto del apunte.
const filas = await p.evaluate(() => {
  const out = {};
  document.querySelectorAll('.jor-campo .jugador').forEach(j => {
    const nombre = j.querySelector('.j-nom')?.textContent.trim() || '';
    if(!nombre) return;
    const pie = j.querySelector('.j-club');
    const sv = j.querySelector('.camiseta');
    out[nombre] = {
      clase: pie ? pie.className : '',
      apunte: pie ? pie.textContent.trim() : '',
      derecha: pie ? pie.textContent.trim() : '',
      titulo: j.getAttribute('title') || '',
      camiseta: sv ? parseFloat(getComputedStyle(sv).opacity) : 1,
      opacidad: parseFloat(getComputedStyle(j).opacity)
    };
  });
  return out;
});

const f = n => filas[n] || { clase: '(no está la fila)', apunte: '', opacidad: -1 };

// ── EL QUE TODAVÍA NO HA JUGADO ───────────────────────────────────────────
// Este es el fallo que se vino a arreglar: ni apagado ni «no jugó».
const pj = f(esperado.porJugar);
check('el que aún no ha jugado NO dice que no jugó',
  !/no jug/i.test(pj.apunte), '«' + pj.apunte + '»');
check('y dice cuándo juega', /\d{1,2}:\d{2}$/.test(pj.apunte), '«' + pj.apunte + '»');
check('y su fila no se apaga', pj.opacidad >= 0.95, 'opacidad ' + pj.opacidad);

// ── EL QUE JUGÓ SU CLUB Y ÉL NO SALIÓ ─────────────────────────────────────
const bq = f(esperado.banquillo);
check('el que no salió sí lo dice', /no jug/i.test(bq.apunte), '«' + bq.apunte + '»');
check('y se distingue del anterior', bq.clase !== pj.clase, bq.clase + ' / ' + pj.clase);
const rojo = await p.evaluate(() =>
  getComputedStyle(document.querySelector('.j-club.est-sin-minutos')).color);
check('y va marcado en rojo', /^rgb\(2[0-9]{2}, 1[0-9]{2}, /.test(rojo), rojo);

// ── EL PARTIDO QUE SE ESTÁ JUGANDO AHORA ──────────────────────────────────
// Lo vio Miguel en el móvil con el Villarreal en marcha: su centrocampista
// salía anunciado «juega sáb 5 dic 18:30», una hora que ya había pasado.
const em = f(esperado.enMarcha);
check('un partido empezado dice que se está jugando',
  /jugando/i.test(em.apunte), '«' + em.apunte + '»');
check('y no anuncia una hora que ya ha pasado',
  !/\d{1,2}:\d{2}/.test(em.apunte), '«' + em.apunte + '»');

// ── LA HORA, EN CORTO ─────────────────────────────────────────────────────
// La fecha larga partía la línea en dos con los clubes de nombre largo.
// Dentro de una jornada todo cae en la misma semana, así que sobra.
const ht = f(esperado.hoyTarde);
check('el partido de hoy dice «hoy», no la fecha entera',
  /^hoy \d{1,2}:\d{2}$/.test(ht.apunte), '«' + ht.apunte + '»');
check('y el de otro día no repite el mes ni el número',
  !/\bdic\b/.test(pj.apunte), '«' + pj.apunte + '»');
check('el apunte está en la columna de la derecha, no pegado al club',
  ht.derecha === ht.apunte, 'derecha: «' + ht.derecha + '»');

// ── EL QUE JUGÓ DE VERDAD ─────────────────────────────────────────────────
const ju = f(esperado.jugo);
// En el campo el apunte de debajo son sus minutos, que es lo que se viene a
// mirar. Lo que no puede es decir «no jugó» quien sí jugó.
check('el que jugó enseña sus minutos y nada más',
  /^\d+′$/.test(ju.apunte), '«' + ju.apunte + '»');

// ── EL PARTIDO QUE NO CUENTA ──────────────────────────────────────────────
const fu = f(esperado.fuera);
// Debajo del nombre no cabe «aplazado a la Supercopa», así que ahí va «no
// cuenta» y el motivo entero se lee en el título y con lector de pantalla.
check('el fuera de la jornada dice que no cuenta', /no cuenta/i.test(fu.apunte),
  '«' + fu.apunte + '»');
check('y el motivo se puede leer entero', /supercopa/i.test(fu.titulo),
  '«' + fu.titulo + '»');
check('y su camiseta se apaga', fu.camiseta < 0.6, 'opacidad ' + fu.camiseta);

// ── LAS CUENTAS NO SE HAN MOVIDO ──────────────────────────────────────────
// Era un cambio de pantalla. Si el desglose dejara de cuadrar con el
// resultado oficial, el juego lo dice solo; aquí se comprueba que no lo dice.
await p.evaluate(() => document.querySelector('.desglose')?.setAttribute('open', ''));
await p.waitForTimeout(300);
const desglose = await p.evaluate(() =>
  document.querySelector('.desglose')?.textContent.replace(/\s+/g, ' ').trim() || '(no hay desglose)');
check('el desglose sigue cuadrando con el resultado oficial',
  !/no cuadra|descuadr/i.test(desglose), desglose.slice(0, 80));

// ── QUE LA LÍNEA NO SE PARTA ──────────────────────────────────────────────
// La primera versión escribía «Atlético de Madrid · juega dom 6 dic 21:00» y
// en el móvil de Miguel eso caía en dos líneas, dejando las filas desiguales.
// Los nombres de club de la base falsa son los de verdad, así que esto se mide
// con el caso real, no con nombres cortos inventados.
const partidas = await p.evaluate(() =>
  [...document.querySelectorAll('.lineupsHolder table:not(.dg) .club-tag')]
    .filter(n => n.getClientRects().length > 1)
    .map(n => n.textContent.replace(/\s+/g, ' ').trim()));
check('ninguna línea de club se parte en dos',
  partidas.length === 0, partidas.join(' | ') || 'todas en una línea');

// ── Y QUE AGUANTE LA LETRA GRANDE ─────────────────────────────────────────
// La captura de Miguel traía la letra bastante más grande que los 12 px del
// CSS —iOS agranda el texto pequeño por su cuenta— y ahí es donde se partía
// la línea. Así que se mide otra vez con la letra forzada a 16 px, que es más
// de lo que inflaba su móvil.
const conLetraGrande = await p.evaluate(() => {
  const st = document.createElement('style');
  st.textContent = '.lineups-grid table{font-size:16px !important;}'
                 + '.lineups-grid .club-tag,.est-col,.est-col .est-txt{font-size:15px !important;}';
  document.head.appendChild(st);
  const partidas = [...document.querySelectorAll('.lineupsHolder table:not(.dg) .club-tag')]
    .filter(n => n.getClientRects().length > 1)
    .map(n => n.textContent.replace(/\s+/g, ' ').trim());
  const col = [...document.querySelectorAll('.lineupsHolder .est-col')]
    .filter(n => n.getClientRects().length > 1).length;
  const desb = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  st.remove();
  return { partidas, col, desb };
});
check('con la letra grande tampoco se parte la línea del club',
  conLetraGrande.partidas.length === 0, conLetraGrande.partidas.join(' | ') || 'todas en una línea');
check('ni el apunte de la derecha', conLetraGrande.col === 0, conLetraGrande.col + ' partidos');
check('ni se desborda el móvil', conLetraGrande.desb <= 0, conLetraGrande.desb + ' px');

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/estados.png', fullPage: false });

// ── SI NO LLEGA LA LISTA DE PARTIDOS, NO SE INVENTA NADA ──────────────────
// Sin esta guarda, un fallo al pedir los partidos dejaría a los once marcados
// con «no juega esta jornada»: peor que el fallo que se vino a arreglar. Va en
// una pestaña nueva porque la lista se pide una sola vez por jornada.
const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
p2.on('pageerror', e => errores.push('JS (a ciegas): ' + e.message));
await p2.route('**://highlightly.net/**', r => r.abort());
await p2.goto(URL);
await p2.evaluate(() => {
  window.__LIGA_FAKE_DB__.matchesOfJornada = async () => { throw new Error('API caída'); };
});
await sembrar(p2);
await fichar(p2, { slot: '1', owner: 'Miguel', club: 'Null City',
                   user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p2.click('nav.tabs button[data-view="jornada"]');
await p2.waitForSelector('.jor-campo .jugador');
await p2.waitForTimeout(600);
const ciego = await p2.evaluate(() => [...document.querySelectorAll('.jor-campo .j-club')]
  .map(n => n.textContent.trim()).join(' '));
check('sin la lista de partidos no se marca a nadie',
  !!ciego && !/no jug|no juega|juega /i.test(ciego),
  ciego ? ciego.slice(0, 70) : '(no se pintó el once)');

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
