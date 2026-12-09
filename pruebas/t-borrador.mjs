// Partir del once anterior, pero como borrador.
//
// Abrir cada jornada con once huecos vacíos obliga a rehacer el equipo entero
// cuando el reglamento solo deja cambiar siete: cuatro van a repetir sí o sí.
// Y desde que hay que jugar para puntuar, el que no toca su once ya no cobra
// esa cuarta parte del juego que antes le caía igual.
//
// Lo pidió Miguel en noviembre, lo propuso Pascual por su cuenta en diciembre
// y la regla de minutos lo volvió urgente.
//
// La parte delicada no es precargar: es NO pasarse. Un once precargado y dado
// por confirmado dejaría alineado a quien no ha entrado a mirarlo, y ese no se
// entera de nada. Por eso va como borrador sin guardar, y por eso un jugador
// que ya no está en su club NO se arrastra: su hueco vacío es justo donde hay
// que mirar.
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

// Un once completo en la jornada 1 y la liga ya en la 2.
const puesto = await p.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0];
  const forma = { GK: 1, DF: 4, MF: 4, FW: 2 };
  const slots = [];
  let n = 0;
  for(const pos of ['GK', 'DF', 'MF', 'FW']){
    for(let k = 0; k < forma[pos]; k++){
      const club = D.clubs[n];
      const jug = D.players.find(x => x.club_id === club.id && x.pos === pos);
      slots.push({ slot: ++n, pos, club_id: club.id,
                   club_player_id: jug.id, player_name: jug.name });
    }
  }
  D.lineups.push({ id: 'l1', jornada: 1, manager_id: yo.id, formation: '1-4-4-2',
                   confirmed: true, simulada: false, lineup_slots: slots });
  // Uno de ellos se ha ido de su club: ese no se debe arrastrar.
  const baja = D.players.find(x => x.id === slots[5].club_player_id);
  baja.activo = false;
  D.league.current_jornada = 2;
  return { total: slots.length, baja: baja.name,
           nombres: slots.map(s => s.player_name) };
});

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="plantilla"]');
await p.waitForSelector('.lineup-row');
await p.waitForTimeout(500);

const v = await p.evaluate(() => {
  const filas = [...document.querySelectorAll('.lineup-row')];
  const pill = [...document.querySelectorAll('.pill')].map(n => n.textContent.trim());
  return {
    conJugador: filas.filter(f => f.querySelector('.slotClear')).length,
    nombres: filas.map(f => f.querySelector('.pick-nom')?.textContent.trim() || ''),
    contador: pill.find(t => /jugadores/.test(t)) || '',
    cambios: pill.find(t => /cambios/.test(t)) || '',
    aviso: document.querySelector('.banner.infob')?.textContent.replace(/\s+/g, ' ').trim() || '',
    insignia: document.querySelector('.badge')?.textContent.trim() || '',
    formacion: document.getElementById('formSel')?.value || ''
  };
});

// ── SE PARTE DEL ONCE ANTERIOR ────────────────────────────────────────────
check('la jornada nueva no empieza vacía', v.conJugador > 0, v.conJugador + ' puestos');
check('se arrastran los diez que siguen en su club',
  v.conJugador === 10, v.conJugador + ' de 11');
check('y se respeta la formación del once anterior',
  v.formacion === '1-4-4-2', v.formacion);
check('el contador cuadra con lo que se ve',
  v.contador.startsWith('10 '), '«' + v.contador + '»');

// ── EL QUE YA NO ESTÁ EN SU CLUB NO SE ARRASTRA ───────────────────────────
// Si se arrastrase, te alinearías con un jugador que no puede puntuar sin
// enterarte. El hueco vacío es el aviso.
check('el que ya no está en su club NO se arrastra',
  !v.nombres.includes(puesto.baja), 'se buscaba que no estuviera «' + puesto.baja + '»');
check('y el aviso dice cuántos faltan',
  /[Ff]alta 1 por rellenar/.test(v.aviso), '«' + v.aviso.slice(0, 80) + '»');

// ── PERO NO SE DA POR BUENO ───────────────────────────────────────────────
// Esta es la parte que no se puede relajar: nadie queda alineado por la
// espalda.
check('el aviso dice de qué jornada sale',
  /jornada 1/.test(v.aviso), '«' + v.aviso.slice(0, 60) + '»');
check('y avisa de que todavía no está guardado',
  /no está guardado/i.test(v.aviso));
check('la alineación NO figura como confirmada',
  !/confirmada/i.test(v.insignia), '«' + v.insignia + '»');
const enLaBase = await p.evaluate(() =>
  window.__LIGA_FAKE_DB__.__D.lineups.filter(l => l.jornada === 2).length);
check('y no se ha guardado nada en la base sin pedirlo',
  enLaBase === 0, enLaBase + ' alineaciones de la jornada 2');

// ── LOS CAMBIOS EMPIEZAN A CERO ───────────────────────────────────────────
check('partir del once anterior no gasta cambios',
  /^0 de 7/.test(v.cambios), '«' + v.cambios + '»');

// ── Y NO SE MIENTE SOBRE EL PASADO ────────────────────────────────────────
// En una jornada ya pasada en la que no alineaste, no se precarga nada: eso
// sería inventarse un once que nunca pusiste. Va en una pestaña nueva porque
// la liga tiene que arrancar ya en la jornada 3.
const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
p2.on('pageerror', e => errores.push('JS (jornada pasada): ' + e.message));
await p2.route('**://highlightly.net/**', r => r.abort());
await p2.goto(URL);
await p2.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0];
  const jug = D.players.find(x => x.pos === 'GK');
  D.lineups.push({ id: 'l1', jornada: 1, manager_id: yo.id, formation: '1-4-4-2',
                   confirmed: true, simulada: false,
                   lineup_slots: [{ slot: 1, pos: 'GK', club_id: jug.club_id,
                                    club_player_id: jug.id, player_name: jug.name }] });
  D.league.current_jornada = 3;   // la 2 queda atrás y sin alineación
});
await fichar(p2, { slot: '1', owner: 'Miguel', club: 'Null City',
                   user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p2.click('nav.tabs button[data-view="plantilla"]');
await p2.waitForTimeout(600);
await p2.$$eval('.jnav button', ns => ns[0].click());   // atrás, a la jornada 2
await p2.waitForTimeout(800);
const pasada = await p2.evaluate(() => ({
  jornada: document.querySelector('.jnav .lbl')?.textContent.trim() || '',
  texto: document.body.innerText,
  aviso: !!document.querySelector('.banner.infob')
}));
check('en una jornada pasada sin alinear no se precarga nada',
  !pasada.aviso && /No alineaste en esta jornada/i.test(pasada.texto),
  pasada.jornada + ' · ' + (pasada.aviso ? 'sale el aviso de precarga' : 'no se precarga'));

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
