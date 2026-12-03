// Cambiar de esquema y quitar jugadores, sin dejar clubes fantasma.
//
// Esta batería existe por un fallo que denunció Pascual probando el juego.
// Al cambiar de esquema, el arrastre de jugadores de una formación a otra se
// llevaba el club y el nombre pero se dejaba el identificador del jugador.
// El hueco quedaba vacío en pantalla y el club seguía contando como usado:
// un club bloqueado por un jugador que ya no estaba y que, por no estar, no
// se podía quitar. Quien cambiaba de esquema con medio once puesto se
// quedaba sin poder fichar a nadie de esos clubes.
//
// Lo que se vigila es que el contador de clubes y lo que se ve en pantalla
// digan siempre lo mismo. Mientras cuadren, no hay fantasmas.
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

// Lo que se ve en pantalla, para contrastarlo con el contador.
const mirar = () => p.evaluate(() => {
  const filas = [...document.querySelectorAll('.lineup-row')];
  const pill = [...document.querySelectorAll('.pill')]
    .map(n => n.textContent.trim()).find(t => /jugadores/.test(t)) || '';
  return {
    contador: parseInt(pill, 10),
    conJugador: filas.filter(f => f.querySelector('.slotClear')).length
  };
});

// ── MEDIO ONCE PUESTO ─────────────────────────────────────────────────────
for(let i = 0; i < 5; i++){
  await p.$$eval('.slotPick', (ns, k) => ns[k].click(), i);
  await p.waitForSelector('.pick-fila:not([disabled])');
  await p.waitForTimeout(100);
  await p.$$eval('.pick-fila:not([disabled])', ns => ns[0].click());
  await p.waitForTimeout(120);
}
let v = await mirar();
check('con cinco elegidos, el contador dice cinco',
  v.contador === 5 && v.conJugador === 5, `${v.conJugador} en pantalla, ${v.contador} en el contador`);

// ── CAMBIAR DE ESQUEMA ────────────────────────────────────────────────────
const formas = await p.$$eval('#formSel option', ns => ns.map(o => o.value));
const actual = await p.$eval('#formSel', n => n.value);
const otra = formas.find(f => f !== actual);
await p.selectOption('#formSel', otra);
await p.waitForTimeout(500);
v = await mirar();
check('al cambiar de esquema no se pierden los jugadores que caben',
  v.conJugador === 5, v.conJugador + ' siguen puestos');
check('y el contador de clubes sigue cuadrando con lo que se ve',
  v.contador === v.conJugador, `${v.conJugador} en pantalla, ${v.contador} en el contador`);

// ── QUITAR UNO Y PODER VOLVER A SU CLUB ───────────────────────────────────
const clubQuitado = await p.evaluate(() => {
  const f = [...document.querySelectorAll('.lineup-row')].find(x => x.querySelector('.slotClear'));
  return f.querySelector('.slotPick')?.textContent.replace(/\s+/g, ' ').trim() || '';
});
await p.$$eval('.slotClear', ns => ns[0].click());
await p.waitForTimeout(400);
v = await mirar();
check('al quitar un jugador baja el contador',
  v.contador === 4 && v.conJugador === 4, `${v.conJugador} en pantalla, ${v.contador} en el contador`);

// Su club tiene que volver a estar disponible: si quedó bloqueado, el hueco
// se queda sin poder rellenar y no hay manera de arreglarlo desde el juego.
const hueco = await p.evaluate(() =>
  [...document.querySelectorAll('.lineup-row')].findIndex(f => !f.querySelector('.slotClear')));
await p.$$eval('.slotPick', (ns, k) => ns[k].click(), hueco);
await p.waitForSelector('.pick-fila');
await p.waitForTimeout(250);
const libres = await p.evaluate(() => ({
  total: document.querySelectorAll('.pick-fila').length,
  elegibles: document.querySelectorAll('.pick-fila:not([disabled])').length
}));
check('el club del que has quitado vuelve a estar disponible',
  libres.elegibles > 0, `${libres.elegibles} elegibles de ${libres.total}`);
await p.$$eval('.pick-fila:not([disabled])', ns => ns[0].click());
await p.waitForTimeout(400);
v = await mirar();
check('y se puede volver a fichar en ese hueco',
  v.contador === 5 && v.conJugador === 5, `${v.conJugador} en pantalla, ${v.contador} en el contador`);

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/esquema.png', fullPage: false });

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
