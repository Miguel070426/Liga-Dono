// En tu cruce sales tú a la izquierda, juegues en casa o fuera.
//
// Lo pidió Miguel el 9/12: leer siempre tu equipo en el mismo sitio es más
// cómodo, y en la liga regular ser local no da ninguna ventaja.
//
// Pero eso tiene una consecuencia que hay que vigilar: **la posición deja de
// significar «local»**. Y en el playoff el local se lleva un plus en cada
// categoría y además gana los empates a subpuntos. Si alguien dedujera del
// sitio quién juega en casa, se equivocaría justo en los partidos que más
// importan. Por eso quién es local se escribe, no se deduce.
//
// Y la otra mitad: al voltear el marcador hay que voltear TODO con él —los
// números, las ocho categorías, el veredicto y las alineaciones—, o el juego
// diría que has ganado una categoría que has perdido.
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

// Miguel juega FUERA: él es el visitante del cruce. Y pierde en goles 1-3
// pero gana en minutos, para poder comprobar que las categorías se voltean
// con el marcador y no se quedan al revés.
const esperado = await p.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  const yo = D.managers[0], local = D.managers[1];
  D.jornadaCerrada = true;
  D.results.push({ jornada: 1, home_id: local.id, away_id: yo.id,
                   sub_home: 3, sub_away: 5, has_data: true, played: true,
                   pts_home: 0, pts_away: 3,
                   hg: 3, ha: 0, ht: 0, hp: 4, h0: 0, hf: 1, hmi: 500, hs: 2,
                   ag: 1, aa: 2, at2: 2, ap: 6, a0: 1, af: 3, ami: 900, as2: 5 });
  return { yo: yo.club_name, local: local.club_name };
});

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="jornada"]');
await p.waitForSelector('.bigscore');
await p.waitForTimeout(600);

const v = await p.evaluate(() => {
  const lados = [...document.querySelectorAll('.bigscore .bs-side')];
  const nums = [...document.querySelectorAll('.bs-nums span')]
    .map(n => n.textContent.trim()).filter(t => /^\d+$/.test(t));
  const fila = [...document.querySelectorAll('.cat')].find(
    f => /Goles/.test(f.querySelector('.cat-name')?.textContent || ''));
  const minutos = [...document.querySelectorAll('.cat')].find(
    f => /Minutos/.test(f.querySelector('.cat-name')?.textContent || ''));
  const vals = n => [...n.querySelectorAll('.cat-val')].map(x => x.textContent.trim());
  return {
    izq: lados[0]?.querySelector('.bs-name')?.textContent.replace(/\s+/g, ' ').trim() || '',
    der: lados[1]?.querySelector('.bs-name')?.textContent.replace(/\s+/g, ' ').trim() || '',
    casaEnIzq: !!lados[0]?.querySelector('.bs-casa'),
    casaEnDer: !!lados[1]?.querySelector('.bs-casa'),
    nums,
    pts: document.querySelector('.bs-pts')?.textContent.trim() || '',
    goles: fila ? vals(fila) : [],
    minutos: minutos ? vals(minutos) : [],
    // Hijos directos: los de dentro llevan el cuadradito de color y
    // desplazarían los índices.
    leyenda: [...(document.querySelector('.cat-legend')?.children || [])]
      .map(n => n.textContent.replace(/\s+/g, ' ').trim())
  };
});

// ── TÚ A LA IZQUIERDA AUNQUE JUEGUES FUERA ────────────────────────────────
check('sales tú a la izquierda aunque seas el visitante',
  v.izq.startsWith(esperado.yo), '«' + v.izq + '»');
check('y el rival a la derecha', v.der.startsWith(esperado.local), '«' + v.der + '»');

// ── PERO QUIÉN ES LOCAL SE DICE, NO SE DEDUCE ─────────────────────────────
check('el local va marcado, y es el rival',
  v.casaEnDer && !v.casaEnIzq,
  'izquierda ' + (v.casaEnIzq ? 'marcada' : 'sin marcar') +
  ', derecha ' + (v.casaEnDer ? 'marcada' : 'sin marcar'));

// ── TODO SE VOLTEA CON EL MARCADOR ────────────────────────────────────────
check('los subpuntos se voltean con los nombres',
  v.nums.join('-') === '5-3', v.nums.join('-'));
check('y los puntos de liga también',
  v.pts.startsWith('3 — 0'), '«' + v.pts + '»');
check('la categoría que pierdes sale a tu lado con TU número',
  v.goles[0] === '1' && v.goles[1] === '3', v.goles.join(' / '));
check('y la que ganas, igual',
  v.minutos[0] === '900' && v.minutos[1] === '500', v.minutos.join(' / '));
check('la leyenda pone tu club a la izquierda',
  (v.leyenda[0] || '').includes(esperado.yo), '«' + v.leyenda[0] + '»');
check('y el veredicto dice que ganas tú',
  (v.leyenda[1] || '').includes(esperado.yo), '«' + v.leyenda[1] + '»');

// ── Y LAS ALINEACIONES EN EL MISMO ORDEN ──────────────────────────────────
// Si el marcador va volteado y las alineaciones no, acabas leyendo el once
// del rival creyendo que es el tuyo.
const boton = await p.$('.lineupsBtn');
if(boton){
  await boton.click();
  await p.waitForTimeout(600);
  const primero = await p.evaluate(() =>
    document.querySelector('.lineupsHolder h3')?.textContent.replace(/\s+/g, ' ').trim() || '');
  check('las alineaciones salen en el mismo orden que el marcador',
    primero.startsWith(esperado.yo), '«' + primero + '»');
}

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/lados.png', fullPage: false });

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
