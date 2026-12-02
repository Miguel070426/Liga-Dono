// Guardar y confirmar el once, estrenando plaza.
//
// Esta batería existe por un fallo concreto. `guardar_alineacion` no devolvía
// el identificador del once, así que quien guardaba por primera vez se
// quedaba sin él: el juego solo lo conocía si ya existía un once al cargar la
// página. Confirmar respondía «guarda la alineación primero» y no volvía a
// funcionar hasta recargar. Lo sufrieron cuatro de los seis managers el día
// que entraron todos, y lo contaron como «el botón de confirmar no va».
//
// Ninguna de las cuatro baterías lo vio, porque la base falsa tampoco
// devolvía el identificador: imitaba el fallo en vez de delatarlo. De ahí la
// regla que deja esto escrito: lo que el juego lee de una respuesta, la base
// falsa tiene que devolverlo igual que la de verdad.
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
await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="plantilla"]');
await p.waitForSelector('.lineup-row');
await p.waitForTimeout(400);

// ── RELLENAR LOS ONCE, HUECO POR HUECO ────────────────────────────────────
for(let i = 0; i < 11; i++){
  await p.$$eval('.slotPick', (ns, k) => ns[k].click(), i);
  await p.waitForSelector('.pick-fila:not([disabled])');
  await p.waitForTimeout(100);
  await p.$$eval('.pick-fila:not([disabled])', ns => ns[0].click());
  await p.waitForTimeout(120);
}
const lleno = await p.evaluate(() =>
  [...document.querySelectorAll('.lineup-row')].filter(f => f.querySelector('.slotClear')).length);
check('se pueden elegir los once', lleno === 11, lleno + ' de 11');

// ── CONFIRMAR SIN HABER GUARDADO ANTES ────────────────────────────────────
// Es lo que hace cualquiera: rellenas y le das al botón de abajo. El botón
// avisa de que va a guardar, y guarda.
const boton = await p.$eval('#confirmLineup', n => ({ texto: n.textContent.trim(), apagado: n.disabled }));
check('el botón de confirmar está disponible con el once completo', !boton.apagado);
check('y avisa de que va a guardar', /guardar/i.test(boton.texto), '«' + boton.texto + '»');

await p.click('#confirmLineup');
await p.waitForTimeout(800);
const tras = await p.evaluate(() => ({
  aviso: document.querySelector('.toast')?.textContent.trim() || '(nada)',
  confirmada: !!document.querySelector('.badge.win'),
  boton: document.getElementById('confirmLineup')?.textContent.trim()
}));
check('confirma a la primera, sin pasar por Guardar',
  /confirmada/i.test(tras.aviso), '«' + tras.aviso + '»');
check('y la alineación queda marcada como confirmada', tras.confirmada);
check('el botón pasa a ofrecer quitar la confirmación',
  /quitar/i.test(tras.boton || ''), '«' + tras.boton + '»');

// ── Y SE PUEDE QUITAR ─────────────────────────────────────────────────────
await p.click('#confirmLineup');
await p.waitForTimeout(700);
check('la confirmación se puede retirar',
  await p.evaluate(() => !document.querySelector('.badge.win')));

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/confirmar.png', fullPage: false });

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
