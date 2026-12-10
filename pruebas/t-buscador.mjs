// Ordenar el buscador por categoría, y la fila a dos líneas.
//
// En un fantasy normal buscas al mejor futbolista. Aquí buscas **al que te
// gana una categoría**, que no es lo mismo: el que necesita cerrar la de
// faltas quiere al que más hace, y ese probablemente no sea bueno. Lo pidió
// Pascual, y es el mismo argumento con el que Miguel descartó el 4/12 poner
// un número resumen a la derecha — cuando el juego reparte ocho categorías,
// no existe un número que resuma a un jugador.
//
// Y la fila a tres líneas (la «opción A» de Miguel, 4/12): juntos en una, el
// club, el rival y los cinco números se cortaban —«Racing de Santander · 🏠
// Deportivo 11⚽ 4🟨 889′ e...»— y los minutos, que es el dato que más sirve,
// se quedaban fuera.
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
await p.evaluate(() => window.__LIGA_FAKE_DB__.__conTemporada());

await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                  user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
await p.click('nav.tabs button[data-view="plantilla"]');
await p.waitForSelector('.lineup-row');
await p.waitForTimeout(400);
await p.$$eval('.slotPick', ns => ns[1].click());   // un defensa
await p.waitForSelector('.pick-fila');
await p.waitForTimeout(300);

// ── SE PUEDE ORDENAR, Y POR LAS CATEGORÍAS DEL JUEGO ──────────────────────
const opciones = await p.$$eval('#pickOrden option',
  ns => ns.map(o => ({ v: o.value, t: o.textContent.trim() })));
check('hay selector de orden', opciones.length > 0, opciones.length + ' opciones');
for(const quiere of ['Goles', 'Asistencias', 'Tarjetas', 'Faltas', 'Tiros a puerta', 'Minutos jugados'])
  check(`se puede ordenar por ${quiere.toLowerCase()}`,
    opciones.some(o => o.t === quiere));

// ── Y ORDENA DE VERDAD ────────────────────────────────────────────────────
// Una lista que dice que ordena y no ordena es peor que no tener el selector.
const ordenado = async clave => {
  await p.selectOption('#pickOrden', clave);
  await p.waitForTimeout(250);
  return p.evaluate(() => [...document.querySelectorAll('.pick-fila:not([disabled])')]
    .slice(0, 6)
    .map(f => f.querySelector('.pick-foco')?.textContent.trim() || ''));
};
const porFaltas = await ordenado('fouls');
const num = t => parseInt(String(t).replace(/[^0-9]/g, ''), 10) || 0;
check('al ordenar por faltas, la lista baja de más a menos',
  porFaltas.every((x, i) => i === 0 || num(porFaltas[i - 1]) >= num(x)),
  porFaltas.join(' , '));
const porGoles = await ordenado('goals');
check('y al ordenar por goles, igual',
  porGoles.every((x, i) => i === 0 || num(porGoles[i - 1]) >= num(x)),
  porGoles.join(' , '));
check('las dos listas no salen en el mismo orden',
  porFaltas.join() !== porGoles.join());

// ── LA CATEGORÍA ELEGIDA SE DESTACA ───────────────────────────────────────
check('el número por el que ordenas va resaltado',
  porGoles.filter(Boolean).length > 0, porGoles.filter(Boolean).length + ' resaltados');

// ── LA FILA, A TRES LÍNEAS Y SIN CORTARSE ─────────────────────────────────
// Los nombres de club de la base falsa son los de verdad, así que el ancho
// se mide con el caso real.
await p.selectOption('#pickOrden', 'juegan');
await p.waitForTimeout(250);
const fila = await p.evaluate(() => {
  const f = document.querySelector('.pick-fila:not([disabled])');
  const nums = f.querySelector('.pick-nums');
  const sub = f.querySelector('.pick-sub');
  return {
    numsEnSuLinea: !!nums && getComputedStyle(nums).display === 'block',
    alto: Math.round(f.getBoundingClientRect().height),
    subCortada: sub ? sub.scrollWidth > sub.clientWidth + 1 : false,
    numsCortados: nums ? nums.scrollWidth > nums.clientWidth + 1 : false,
    tieneMinutos: /′ en /.test(nums?.textContent || '')
  };
});
check('los números van en su propia línea', fila.numsEnSuLinea);
check('la línea del club no se corta', !fila.subCortada);
check('ni la de los números', !fila.numsCortados);
check('y los minutos ya caben, que era lo que se perdía', fila.tieneMinutos);
check('la fila cabe en la altura prevista', fila.alto >= 56 && fila.alto <= 76, fila.alto + ' px');

// ── CON LA LETRA GRANDE TAMPOCO ───────────────────────────────────────────
const grande = await p.evaluate(() => {
  const st = document.createElement('style');
  st.textContent = '.pick-fila{font-size:16px !important;}'
                 + '.pick-sub,.pick-nums{font-size:15px !important;}';
  document.head.appendChild(st);
  const malas = [...document.querySelectorAll('.pick-fila:not([disabled])')].slice(0, 20)
    .filter(f => [...f.querySelectorAll('.pick-sub,.pick-nums')]
      .some(n => n.scrollWidth > n.clientWidth + 1)).length;
  const desb = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  st.remove();
  return { malas, desb };
});
check('con la letra grande no se corta ninguna fila', grande.malas === 0, grande.malas + ' cortadas');
check('ni se desborda el móvil', grande.desb <= 0, grande.desb + ' px');

await p.screenshot({ path: 'pruebas/salida/buscador.png', fullPage: false });
const desborde = await p.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('nada desborda el móvil', desborde <= 0, desborde + ' px');

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
