// Horarios de relleno: no inventarse una hora que no existe.
//
// La Liga publica los horarios de una jornada unos días antes. Hasta
// entonces la API devuelve los diez partidos **a la misma hora**, una fecha
// de relleno. El juego se la creía y hacía dos cosas malas con ella: se la
// enseñaba a los jugadores como si fuera buena, y sacaba de ahí la hora de
// cierre de la jornada.
//
// El 8/12 eso significaba que la jornada 2 iba a cerrarse el domingo a las
// 17:00 cuando su primer partido era el VIERNES a las 21:00. Entre medias,
// cualquiera podía cambiar su once sabiendo cómo había acabado el
// Elche–Sevilla. Lo cazó Miguel mirando el calendario de verdad, y eso es
// justo lo que el juego tiene que cazar solo.
//
// Diez partidos al mismo minuto no existe en La Liga: es una firma
// inequívoca y se detecta sin preguntarle a nadie.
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

// ── CON HORARIOS DE RELLENO ───────────────────────────────────────────────
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on('pageerror', e => errores.push('JS: ' + e.message));
await p.route('**://highlightly.net/**', r => r.abort());
await p.goto(URL);
await p.evaluate(() => {
  // Los diez a la misma hora, que es lo que devuelve la API de verdad
  // mientras no hay horarios. La de la jornada 2 decía domingo 17:00.
  const D = window.__LIGA_FAKE_DB__.__D;
  const misma = D.partidos[0].comienza;
  D.partidos.forEach(x => { x.comienza = misma; x.fecha = misma.slice(0, 10); });
});
await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
await p.waitForSelector('.pl-fila', { state: 'attached' });
await p.waitForTimeout(700);

const conRelleno = await p.evaluate(() => ({
  horas: [...document.querySelectorAll('.pl-hora')].map(n => n.textContent.trim()),
  sinHorario: document.querySelectorAll('.pl-fila .pl-motivo').length,
  aviso: document.querySelector('.aviso-relleno')?.textContent.replace(/\s+/g, ' ').trim() || ''
}));
check('con los diez a la misma hora, NO se enseña ninguna hora',
  conRelleno.horas.length === 0, conRelleno.horas.slice(0, 3).join(' , ') || 'ninguna');
check('las filas dicen que no hay horario',
  conRelleno.sinHorario >= 10, conRelleno.sinHorario + ' filas');
check('y se explica por qué, sin letra pequeña',
  /no ha publicado los horarios/i.test(conRelleno.aviso), '«' + conRelleno.aviso.slice(0, 60) + '»');

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/horarios.png', fullPage: false });

// ── Y CON HORARIOS DE VERDAD, TODO COMO SIEMPRE ───────────────────────────
// La otra mitad: el aviso no puede salir cuando los horarios son buenos, o
// se convierte en ruido permanente que nadie lee.
const p2 = await b.newPage({ viewport: { width: 390, height: 844 } });
p2.on('pageerror', e => errores.push('JS (horarios buenos): ' + e.message));
await p2.route('**://highlightly.net/**', r => r.abort());
await p2.goto(URL);
await fichar(p2, { slot: '1', owner: 'Miguel', club: 'Null City',
                   user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p2.click('nav.tabs button[data-view="jornada"]');
await p2.waitForSelector('.pl-fila', { state: 'attached' });
await p2.waitForTimeout(700);
const conHorarios = await p2.evaluate(() => ({
  horas: [...document.querySelectorAll('.pl-hora')].map(n => n.textContent.trim()),
  aviso: !!document.querySelector('.aviso-relleno')
}));
check('con horarios de verdad sí se enseñan',
  conHorarios.horas.length >= 10, conHorarios.horas.length + ' horas');
check('y no sale el aviso', !conHorarios.aviso);

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
