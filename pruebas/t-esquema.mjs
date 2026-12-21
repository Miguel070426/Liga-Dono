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
await p.waitForSelector('.jugador');
await p.waitForTimeout(400);

// Lo que se ve en pantalla, para contrastarlo con el contador.
const mirar = () => p.evaluate(() => {
  const filas = [...document.querySelectorAll('.jugador')];
  const puestos = filas.filter(f => !f.classList.contains('vacante'));
  return {
    contador: parseInt(document.querySelector('.cambios-progreso')?.textContent || '', 10),
    conJugador: puestos.length,
    nombres: puestos.map(f => f.querySelector('.j-nom').textContent.trim())
  };
});

// ── MEDIO ONCE PUESTO ─────────────────────────────────────────────────────
for(let i = 0; i < 5; i++){
  await p.$$eval('.jugador', (ns, k) => ns[k].click(), i);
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
const antes = (await mirar()).nombres;
// Una formación que de verdad mueva los puestos, no la de al lado.
const otra = formas.find(f => f !== actual && f.split('-')[1] !== actual.split('-')[1]) 
          || formas.find(f => f !== actual);
await p.selectOption('#formSel', otra);
await p.waitForTimeout(500);
v = await mirar();
const caidos = antes.filter(n => !v.nombres.includes(n));
check('al cambiar de esquema se conservan los que caben',
  v.conJugador === 5 - caidos.length,
  `quedan ${v.conJugador} de ${antes.length}, se cae${caidos.length === 1 ? '' : 'n'} ${
    caidos.length}`);
check('y el contador sigue cuadrando con lo que se ve',
  v.contador === v.conJugador, `${v.conJugador} en pantalla, ${v.contador} en el contador`);

/* ── EL CLUB DEL QUE SE CAE TIENE QUE QUEDAR LIBRE ──────────────────────
   Aquí estuvo el fallo del club fantasma: al cambiar de esquema se llevaba
   el club pero se dejaba el identificador del jugador, así que el club
   seguía contando como usado por alguien que ya no estaba, y no había
   manera de quitarlo desde el juego. Si vuelve, se queda sin poder rellenar
   el hueco para el resto de la tarde. */
const hueco = await p.evaluate(() => [...document.querySelectorAll('.jugador')]
  .findIndex(f => f.classList.contains('vacante')));
if(hueco >= 0){
  await p.$$eval('.jugador', (ns, k) => ns[k].click(), hueco);
  await p.waitForSelector('.pick-fila');
  await p.waitForTimeout(250);
  const libres = await p.evaluate(() => ({
    total: document.querySelectorAll('.pick-fila').length,
    elegibles: document.querySelectorAll('.pick-fila:not([disabled])').length
  }));
  check('queda sitio libre para rellenar el hueco que deja el esquema',
    libres.elegibles > 0, `${libres.elegibles} elegibles de ${libres.total}`);
  await p.$$eval('.pick-fila:not([disabled])', ns => ns[0].click());
  await p.waitForTimeout(400);
}else{
  check('el cambio de esquema deja algún hueco que rellenar', false, 'no quedó ninguno');
}
const despues = await mirar();
check('y se puede volver a fichar en ese hueco',
  despues.conJugador === v.conJugador + 1 && despues.contador === despues.conJugador,
  `de ${v.conJugador} a ${despues.conJugador}, contador ${despues.contador}`);

const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');
await p.screenshot({ path: 'pruebas/salida/esquema.png', fullPage: false });

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
