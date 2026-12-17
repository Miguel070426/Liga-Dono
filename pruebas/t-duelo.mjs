// El enfrentamiento por categorías.
//
// Es la pantalla a la que va la gente el lunes, y tiene que contestar tres
// preguntas sin abrir nada: si he ganado, en qué categorías sumo, y si fue
// ajustado o una paliza. Las dos primeras ya las contestaba; la tercera no,
// porque 865-854 y 14-7 se leían exactamente igual.
//
// La barra vuelve con una condición que esta batería vigila entera: **el
// punto no lo decide la barra**. Lo decide la cuenta, y el ancho solo
// cuenta cómo de apretado fue. Si algún día alguien hiciera que el ganador
// saliera del ancho redondeado, un 50,32 % se llevaría el punto al lado
// equivocado y nadie lo notaría hasta la jornada 6.
//
// Los datos de referencia son los de VERDAD: Real Paskdrid 4-4 Real
// Tabardillo, jornada 2 de esta liga. No son inventados.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
import { fichar } from './alta.mjs';
const URL = 'http://127.0.0.1:8791/prueba.html';
const errores = [];
const check = (q, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${q}${extra ? ' · ' + extra : ''}`);
  if(!ok) errores.push(q);
};

// Los ocho valores reales del cruce, con el ancho verde que les toca y a
// quién va el punto. Los porcentajes NO se enseñan en pantalla: están aquí
// para comprobar la cuenta.
const REF = [
  ['Goles',             5,   4,   55.5556, 'izquierda'],
  ['Asistencias',       1,   2,   33.3333, 'derecha'],
  ['Tarjetas',          3,   1,   75.0000, 'izquierda'],
  ['Puntos por equipo', 15,  18,  45.4545, 'derecha'],
  ['Portería a 0',      6,   7,   46.1538, 'derecha'],
  ['Faltas',            14,  7,   66.6667, 'izquierda'],
  ['Minutos jugados',   865, 854, 50.3202, 'izquierda'],
  ['Tiros a puerta',    8,   12,  40.0000, 'derecha']
];
const CAMPOS = [['hg','ag'],['ha','aa'],['ht','at2'],['hp','ap'],
                ['h0','a0'],['hf','af'],['hmi','ami'],['hs','as2']];

// Mete un cruce con los pares que se le den y entra en el juego.
async function montar(b, ancho, pares, extra = {}, segunda = null){
  const p = await b.newPage({ viewport: { width: ancho, height: 1000 } });
  p.on('pageerror', e => errores.push('JS: ' + e.message));
  await p.route('**://highlightly.net/**', r => r.abort());
  await p.goto(URL);
  await p.evaluate(({ pares, campos, extra, segunda }) => {
    const D = window.__LIGA_FAKE_DB__.__D;
    D.jornadaCerrada = true;
    D.managers[1].club_name = 'Real Tabardillo';
    D.managers[1].owner_name = 'Vallecillos';
    const fila = { jornada: 1, home_id: D.managers[0].id, away_id: D.managers[1].id,
                   has_data: true, played: true, sub_home: 4, sub_away: 4,
                   pts_home: 1, pts_away: 1 };
    pares.forEach(([a, b2], i) => { fila[campos[i][0]] = a; fila[campos[i][1]] = b2; });
    D.results.push(Object.assign(fila, extra));
    // Los mismos dos equipos en la jornada siguiente, con otros números: es
    // el camino de verdad por el que a esta pantalla le cambian los datos.
    if(segunda){
      const f2 = Object.assign({}, fila, { jornada: 2 }, segunda.marcador);
      segunda.pares.forEach(([a, b2], i) => { f2[campos[i][0]] = a; f2[campos[i][1]] = b2; });
      D.results.push(f2);
    }
  }, { pares, campos: CAMPOS, extra, segunda });
  await fichar(p, { slot: '1', owner: 'Pascual', club: 'Real Paskdrid',
                    user: 'pascual', pass: 'contrasena1', join: 'DONO-2026' });
  await p.click('nav.tabs button[data-view="jornada"]');
  await p.waitForSelector('.duelo-fila');
  await p.waitForTimeout(400);
  return p;
}

// Lo que se ve de cada fila, medido en el navegador.
const LEER = () => [...document.querySelectorAll('.duelo-fila')].map(f => {
  const barra = f.querySelector('.duelo-barra');
  const trozo = barra.firstElementChild;
  const num = s => f.querySelector(s + ' .duelo-num');
  const col = s => getComputedStyle(f.querySelector(s)).color;
  return {
    nom: f.querySelector('.duelo-cat').textContent.trim(),
    izq: num('.g-izq').textContent.trim(),
    der: num('.g-der').textContent.trim(),
    punto: f.classList.contains('gana-izq') ? 'izquierda'
         : f.classList.contains('gana-der') ? 'derecha'
         : f.classList.contains('empate') ? 'empate' : 'sin punto',
    ticIzq: !!f.querySelector('.g-izq svg'),
    ticDer: !!f.querySelector('.g-der svg'),
    anchoBarra: barra.getBoundingClientRect().width,
    anchoVerde: trozo.getBoundingClientRect().width,
    conValores: barra.classList.contains('con-valores'),
    conRaya: barra.classList.contains('con-raya'),
    ejeIzq: Math.round(num('.g-izq').getBoundingClientRect().left),
    ejeDer: Math.round(num('.g-der').getBoundingClientRect().right),
    alto: Math.round(f.getBoundingClientRect().height),
    colIzq: col('.g-izq .duelo-num'), colDer: col('.g-der .duelo-num'),
    dicho: f.querySelector('.duelo-dicho').textContent.replace(/\s+/g, ' ').trim()
  };
});

const b = await chromium.launch();

/* ══════════════════════════════════════════════════════════════════════
   1. LA JORNADA DE REFERENCIA, CON LOS DATOS DE VERDAD
   ══════════════════════════════════════════════════════════════════ */
const p = await montar(b, 390, REF.map(r => [r[1], r[2]]));
const filas = await p.evaluate(LEER);

check('salen las ocho categorías', filas.length === 8, filas.length + '');

REF.forEach(([nom, a, c, pct, lado], i) => {
  const f = filas[i] || {};
  check(`${nom}: ${a} contra ${c}`,
    f.nom === nom && f.izq === String(a) && f.der === String(c),
    `${f.izq}–${f.der} «${f.nom}»`);
  check(`${nom}: el punto va a la ${lado}`, f.punto === lado, f.punto);
  check(`${nom}: el check está en el lado que gana`,
    f.ticIzq === (lado === 'izquierda') && f.ticDer === (lado === 'derecha'),
    `izq ${f.ticIzq} · der ${f.ticDer}`);
  const esperado = f.anchoBarra * pct / 100;
  check(`${nom}: el verde ocupa el ${pct.toFixed(2)} %`,
    Math.abs(f.anchoVerde - esperado) <= 1,
    `${f.anchoVerde.toFixed(2)} px frente a ${esperado.toFixed(2)}`);
});

// La prueba que de verdad importa: el marcador oficial sale de la base, y
// los checks tienen que sumar exactamente eso. Si alguna vez el ancho
// decidiera el punto, aquí se vería.
const marcador = await p.evaluate(() => {
  const t = document.querySelector('.duelo-marcador').textContent.replace(/\s+/g, ' ');
  return t.match(/(\d+)\s*–\s*(\d+)\s*$/) || [];
});
const ganaIzq = filas.filter(f => f.punto === 'izquierda').length;
const ganaDer = filas.filter(f => f.punto === 'derecha').length;
const empates = filas.filter(f => f.punto === 'empate').length;
check('el marcador es el oficial, 4 – 4', marcador[1] === '4' && marcador[2] === '4',
  marcador.slice(1).join(' – '));
check('y los checks suman exactamente ese marcador',
  ganaIzq + empates === Number(marcador[1]) && ganaDer + empates === Number(marcador[2]),
  `${ganaIzq}+${empates} y ${ganaDer}+${empates}`);
check('cuatro checks a cada lado', ganaIzq === 4 && ganaDer === 4, `${ganaIzq} y ${ganaDer}`);

// «¿He ganado?» es la primera pregunta del lunes y durante un día la
// contestaba la letra más pequeña del bloque. Ahora va delante y en palabra.
check('el reparto dice primero si ganas, pierdes o empatas',
  (await p.textContent('.duelo-reparto')).trim() === 'Empate · 1 punto de liga para cada equipo',
  (await p.textContent('.duelo-reparto')).trim());
check('y en un empate la palabra no se pinta de ningún lado',
  await p.evaluate(() => {
    const v = document.querySelector('.duelo-veredicto');
    return !v.classList.contains('v-izq') && !v.classList.contains('v-der')
        && getComputedStyle(v).color === 'rgb(244, 248, 246)';
  }));
// No repite «Jornada 1»: eso lo dice el selector justo encima. Dice lo que
// el selector no dice, que es si el resultado todavía se mueve.
check('arriba dice si el resultado es definitivo o aún se mueve',
  (await p.textContent('.duelo-jornada')).trim() === 'Resultado definitivo',
  (await p.textContent('.duelo-jornada')).trim());

/* ── MINUTOS Y TARJETAS VALEN LO MISMO ──────────────────────────────── */
// La barra cuenta lo apretado que fue; el punto, no. 865-854 se lleva el
// mismo punto que 3-1, y el check es lo que lo dice.
const minutos = filas[6], tarjetas = filas[2];
check('en minutos el verde apenas pasa de la mitad',
  Math.abs(minutos.anchoVerde / minutos.anchoBarra - 0.5032) < 0.005,
  (100 * minutos.anchoVerde / minutos.anchoBarra).toFixed(2) + ' %');
check('en tarjetas el verde cubre tres cuartas partes',
  Math.abs(tarjetas.anchoVerde / tarjetas.anchoBarra - 0.75) < 0.005,
  (100 * tarjetas.anchoVerde / tarjetas.anchoBarra).toFixed(2) + ' %');
check('y las dos valen lo mismo: un check cada una',
  minutos.ticIzq && tarjetas.ticIzq && minutos.punto === tarjetas.punto);

/* ── EL EJE DE LAS CIFRAS NO SE MUEVE ───────────────────────────────── */
// El hueco del check mide 16 px esté o no el check. Si no, al cambiar de
// ganador los números bailarían de fila en fila.
const ejesIzq = new Set(filas.map(f => f.ejeIzq));
const ejesDer = new Set(filas.map(f => f.ejeDer));
check('las ocho cifras de la izquierda caen en el mismo eje',
  ejesIzq.size === 1, [...ejesIzq].join(' , '));
check('y las ocho de la derecha también',
  ejesDer.size === 1, [...ejesDer].join(' , '));
check('ninguna fila baja de 64 px', filas.every(f => f.alto >= 64),
  filas.map(f => f.alto).join(' '));

/* ── COLORES ────────────────────────────────────────────────────────── */
const VERDE = 'rgb(101, 223, 166)', AZUL = 'rgb(129, 182, 255)', GRIS = 'rgb(172, 187, 182)';
check('la cifra ganadora de la izquierda va en verde vivo',
  filas[0].colIzq === VERDE, filas[0].colIzq);
check('y la perdedora de la derecha, en gris', filas[0].colDer === GRIS, filas[0].colDer);
check('la cifra ganadora de la derecha va en azul vivo',
  filas[1].colDer === AZUL, filas[1].colDer);
check('y la perdedora de la izquierda, en gris', filas[1].colIzq === GRIS, filas[1].colIzq);

/* ── LO QUE SE OYE ──────────────────────────────────────────────────── */
check('cada fila se lee entera de una vez para quien no ve la pantalla',
  filas[0].dicho === 'Goles. Real Paskdrid, 5. Real Tabardillo, 4. Punto para Real Paskdrid.',
  '«' + filas[0].dicho + '»');
check('y lo de al lado no lo repite',
  await p.evaluate(() => !!document.querySelector('.duelo-top[aria-hidden="true"]')
                      && !!document.querySelector('.duelo-barra[aria-hidden="true"]')));

/* ── LOS LADOS NO SE CAMBIAN ────────────────────────────────────────── */
check('tú sales a la izquierda y el rival a la derecha, gane quien gane',
  await p.evaluate(() => {
    const c = [...document.querySelectorAll('.duelo-club')].map(n => n.textContent.trim());
    return /Real Paskdrid/.test(c[0]) && /Real Tabardillo/.test(c[1]);
  }));
check('la etiqueta «casa» dice quién es local, que en el playoff decide empates',
  await p.evaluate(() => !!document.querySelector('.duelo-izq .duelo-casa')));

/* ── NI TARJETAS, NI EMOJIS, NI LEYENDAS, NI PORCENTAJES ────────────── */
check('no hay emojis, leyendas ni porcentajes a la vista',
  await p.evaluate(() => {
    const t = document.querySelector('.duelo').textContent;
    return !/%/.test(t) && !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t);
  }));
check('las chapitas «+1 RP» y «+1 RT» ya no están',
  await p.evaluate(() => !document.querySelector('.cat-pt')
                      && !/\+1\s/.test(document.querySelector('.duelo').textContent)));

/* ── EL DESPLEGABLE DE CADA CATEGORÍA SIGUE AHÍ ─────────────────────── */
check('cada categoría se sigue pudiendo abrir',
  await p.evaluate(() => document.querySelectorAll('.duelo-det .apo').length === 8));
check('y la fila es un área de dedo de sobra',
  await p.evaluate(() => {
    const r = document.querySelector('.duelo-sum').getBoundingClientRect();
    return r.height >= 48 && r.width >= 48;
  }));
check('el acceso a las dos alineaciones no se ha perdido',
  await p.evaluate(() => !!document.querySelector('.lineupsBtn')));
// Sin el galón, el desplegable con los jugadores no hay manera de
// descubrirlo en un móvil: ahí no existe «pasar por encima».
check('las ocho filas enseñan que se pueden abrir',
  await p.evaluate(() => document.querySelectorAll('.duelo-cat .duelo-flecha').length === 8));
check('y el galón es el mismo en las ocho, así que no descoloca ninguna',
  await p.evaluate(() => new Set([...document.querySelectorAll('.duelo-cat')]
    .map(n => Math.round(n.getBoundingClientRect().width * 0 + n.firstElementChild.getBoundingClientRect().width))).size === 1));
check('el marcador del ganador va del color de su lado (aquí empate: ninguno)',
  await p.evaluate(() => {
    const m = document.querySelector('.duelo-marcador');
    return !m.querySelector('.m-izq') && !m.querySelector('.m-der');
  }));
await p.close();

/* ══════════════════════════════════════════════════════════════════════
   2. LOS CASOS RAROS
   ══════════════════════════════════════════════════════════════════ */
const RAROS = [[5,4],[4,5],[3,3],[0,0],[0,7],[7,0],[865,854],[null,5]];
const p2 = await montar(b, 390, RAROS);
const r = await p2.evaluate(LEER);

check('5–4 gana la izquierda', r[0].punto === 'izquierda' && r[0].ticIzq);
check('4–5 gana la derecha',   r[1].punto === 'derecha'   && r[1].ticDer);

check('3–3 es empate: mitades iguales, sin check',
  r[2].punto === 'empate' && !r[2].ticIzq && !r[2].ticDer
  && Math.abs(r[2].anchoVerde - r[2].anchoBarra / 2) <= 1,
  `${r[2].anchoVerde.toFixed(1)} de ${r[2].anchoBarra.toFixed(1)}`);
check('y en el empate las dos cifras van iguales, sin color de perdedor',
  r[2].colIzq === r[2].colDer && r[2].colIzq === 'rgb(244, 248, 246)', r[2].colIzq);

check('0–0 enseña los dos ceros y deja la pista vacía',
  r[3].izq === '0' && r[3].der === '0' && !r[3].conValores
  && !r[3].ticIzq && !r[3].ticDer,
  `${r[3].izq}–${r[3].der} · relleno ${r[3].conValores}`);

check('0–7: el lado con algo ocupa el ancho entero y el cero se sigue viendo',
  r[4].izq === '0' && Math.abs(r[4].anchoVerde) <= 1 && r[4].punto === 'derecha',
  `verde ${r[4].anchoVerde.toFixed(2)} px`);
check('y sin raya, que no hay nada que separar', !r[4].conRaya);
check('7–0 al revés: todo el ancho para la izquierda, sin raya',
  Math.abs(r[5].anchoVerde - r[5].anchoBarra) <= 1 && r[5].der === '0' && !r[5].conRaya,
  `verde ${r[5].anchoVerde.toFixed(2)} de ${r[5].anchoBarra.toFixed(2)}`);

check('865–854 reparte casi por la mitad y lleva su raya',
  Math.abs(r[6].anchoVerde / r[6].anchoBarra - 0.503202) < 0.002 && r[6].conRaya,
  (100 * r[6].anchoVerde / r[6].anchoBarra).toFixed(3) + ' %');

// Un dato que no ha llegado no es un cero. Dar la categoría por perdida
// porque falta un número sería inventarse un resultado.
check('si falta un valor sale «—» y no se adjudica nada',
  r[7].izq === '—' && r[7].der === '5' && r[7].punto === 'sin punto'
  && !r[7].ticIzq && !r[7].ticDer && !r[7].conValores,
  `${r[7].izq}–${r[7].der} · ${r[7].punto}`);
check('y quien no ve la pantalla se entera de que falta',
  /dato pendiente/.test(r[7].dicho) && /sin punto adjudicado/.test(r[7].dicho),
  '«' + r[7].dicho + '»');
await p2.close();

/* ══════════════════════════════════════════════════════════════════════
   3. UNA CATEGORÍA QUE CAMBIA DE GANADOR
   ══════════════════════════════════════════════════════════════════
   Se hace cambiando de jornada, que es como de verdad le llegan datos
   nuevos a esta pantalla: los mismos dos equipos, otros números. De paso
   comprueba que no se mezcla nada de una jornada con la otra.          */
const p3 = await montar(b, 390, REF.map(r2 => [r2[1], r2[2]]), {},
  { pares: [[2, 4], [1, 2], [3, 1], [15, 18], [6, 7], [14, 7], [865, 854], [8, 12]],
    marcador: { sub_home: 3, sub_away: 5, pts_home: 0, pts_away: 3, played: false } });
const antes = (await p3.evaluate(LEER))[0];
await p3.click('#jNext');
await p3.waitForFunction(() => /Jornada 2/.test(
  document.getElementById('jLabel')?.textContent || ''));
await p3.waitForTimeout(400);
const despues = (await p3.evaluate(LEER))[0];

check('al llegar datos nuevos, la categoría cambia de ganador entera',
  antes.punto === 'izquierda' && despues.punto === 'derecha'
  && antes.ticIzq && despues.ticDer && !despues.ticIzq,
  `${antes.izq}–${antes.der} → ${despues.izq}–${despues.der}`);
check('la cifra, el color y la barra se mueven con ella',
  despues.izq === '2' && despues.colIzq === GRIS && despues.colDer === AZUL
  && Math.abs(despues.anchoVerde / despues.anchoBarra - 2 / 6) < 0.01,
  (100 * despues.anchoVerde / despues.anchoBarra).toFixed(2) + ' %');
check('y el marcador y el reparto van con el mismo cambio',
  /3\s*–\s*5/.test(await p3.textContent('.duelo-marcador'))
  && (await p3.textContent('.duelo-reparto')).trim()
     === 'Pierdes · 3 puntos de liga para Real Tabardillo',
  (await p3.textContent('.duelo-reparto')).trim());
// Y el número del que gana se pinta de su lado, que es lo que deja ver
// quién ha ganado sin leer nada.
check('el marcador del ganador va del color de su lado',
  await p3.evaluate(() => {
    const m = document.querySelector('.duelo-marcador');
    return !m.querySelector('.m-izq') && !!m.querySelector('.m-der')
      && getComputedStyle(m.querySelector('.m-der')).color === 'rgb(129, 182, 255)';
  }));
check('las cifras siguen sin moverse de su eje al cambiar el check',
  antes.ejeIzq === despues.ejeIzq && antes.ejeDer === despues.ejeDer,
  `${antes.ejeIzq}→${despues.ejeIzq} · ${antes.ejeDer}→${despues.ejeDer}`);
// Con la jornada a medias el resultado todavía se mueve, y eso se dice.
check('y ahora avisa de que el resultado es provisional',
  (await p3.textContent('.duelo-jornada')).trim() === 'Resultado provisional',
  (await p3.textContent('.duelo-jornada')).trim());
// Las otras siete no se han tocado: si se mezclaran las dos jornadas, aquí
// saldría algo de la 1 colado en la 2.
const resto = (await p3.evaluate(LEER)).slice(1);
check('no repite «Jornada N», que ya lo dice el selector de encima',
  !/Jornada/.test(await p3.textContent('.duelo')));
check('las otras siete categorías son las de ESTA jornada, sin mezclas',
  resto.every((f, i) => f.izq === String(REF[i + 1][1]) && f.der === String(REF[i + 1][2])),
  resto.map(f => f.izq + '-' + f.der).join(' '));
// Y al volver, la jornada 1 sigue siendo la jornada 1.
await p3.click('#jPrev');
await p3.waitForFunction(() => /Jornada 1/.test(
  document.getElementById('jLabel')?.textContent || ''));
await p3.waitForTimeout(300);
check('y al volver atrás, la jornada 1 vuelve tal cual estaba',
  (await p3.evaluate(LEER))[0].izq === '5');
await p3.close();

/* ══════════════════════════════════════════════════════════════════════
   3 bis. ANCHO MÁXIMO
   ══════════════════════════════════════════════════════════════════
   En un portátil de 1440 quedaban 478 px de vacío entre el «5» y la
   palabra «Goles», y había que cruzar media pantalla con la vista para
   emparejar un número con su categoría.                               */
const pa = await montar(b, 1440, REF.map(r2 => [r2[1], r2[2]]));
const anchos = await pa.evaluate(() => {
  const d = document.querySelector('.duelo').getBoundingClientRect();
  const l = document.querySelector('.duelo-lista').getBoundingClientRect();
  const n = document.querySelector('.g-izq .duelo-num').getBoundingClientRect();
  const t = document.querySelector('.duelo-cat');
  const r = document.createRange(); r.selectNodeContents(t);
  return { bloque: Math.round(d.width), lista: Math.round(l.width),
           desvio: Math.round((l.left + l.right) / 2 - (d.left + d.right) / 2),
           hueco: Math.round(r.getBoundingClientRect().left - n.right) };
});
check('en pantalla ancha las filas no pasan de 760 px',
  anchos.bloque > 760 && anchos.lista === 760, `bloque ${anchos.bloque}, filas ${anchos.lista}`);
check('y van centradas en el bloque', anchos.desvio === 0, anchos.desvio + ' px');
check('el número ya no se queda solo en el extremo',
  anchos.hueco < 300, anchos.hueco + ' px hasta el nombre');
await pa.close();

/* ══════════════════════════════════════════════════════════════════════
   4. QUE ENTRE EN TODAS LAS PANTALLAS
   ══════════════════════════════════════════════════════════════════ */
for(const ancho of [320, 390, 768, 1440]){
  const pw = await montar(b, ancho, REF.map(r2 => [r2[1], r2[2]]));
  const m = await pw.evaluate(() => {
    const d = document.querySelector('.duelo');
    const marc = document.querySelector('.duelo-marcador').getBoundingClientRect();
    const caja = d.getBoundingClientRect();
    const filas = [...document.querySelectorAll('.duelo-fila')];
    return {
      desbordaH: document.documentElement.scrollWidth > window.innerWidth + 1,
      marcadorCentrado: Math.abs((marc.left + marc.right) / 2 - (caja.left + caja.right) / 2) <= 1,
      // ¿Se sale algo de la caja, o se pisan dos filas?
      fuera: filas.some(f => {
        const r2 = f.getBoundingClientRect();
        return r2.left < caja.left - 0.5 || r2.right > caja.right + 0.5;
      }),
      solapan: filas.slice(1).some((f, i) =>
        f.getBoundingClientRect().top < filas[i].getBoundingClientRect().bottom - 0.5),
      cortado: [...document.querySelectorAll('.duelo-num, .duelo-cat, .duelo-club')]
        .some(n => n.scrollWidth > n.clientWidth + 1)
    };
  });
  check(`a ${ancho} px no hay que arrastrar la pantalla de lado`, !m.desbordaH);
  check(`a ${ancho} px el marcador está centrado`, m.marcadorCentrado);
  check(`a ${ancho} px ninguna fila se sale ni se pisa con la de al lado`,
    !m.fuera && !m.solapan);
  check(`a ${ancho} px no se corta ningún nombre ni ninguna cifra`, !m.cortado);
  await pw.close();
}

/* ── NOMBRES LARGOS Y LETRA AL 200 % ────────────────────────────────── */
const pl = await montar(b, 390, REF.map(r2 => [r2[1], r2[2]]));
await pl.evaluate(() => {
  const D = window.__LIGA_FAKE_DB__.__D;
  D.managers[1].club_name = 'Sociedad Deportiva Recreativa de Villanueva del Arzobispo';
});
await pl.click('nav.tabs button[data-view="clasificacion"]');
await pl.click('nav.tabs button[data-view="jornada"]');
await pl.waitForSelector('.duelo-fila');
await pl.waitForTimeout(400);
check('un nombre larguísimo se parte en varias líneas y no se corta',
  await pl.evaluate(() => {
    const n = document.querySelector('.duelo-der .duelo-club');
    const caja = document.querySelector('.duelo').getBoundingClientRect();
    const r2 = n.getBoundingClientRect();
    return n.scrollWidth <= n.clientWidth + 1 && r2.right <= caja.right + 0.5;
  }));
check('y el marcador sigue centrado aunque ese lado mida el doble',
  await pl.evaluate(() => {
    const marc = document.querySelector('.duelo-marcador').getBoundingClientRect();
    const caja = document.querySelector('.duelo').getBoundingClientRect();
    return Math.abs((marc.left + marc.right) / 2 - (caja.left + caja.right) / 2) <= 1;
  }));

// Zoom al 200 %: el navegador lo hace con deviceScaleFactor, pero lo que
// de verdad rompe una retícula es la letra grande, así que se prueba así.
await pl.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
await pl.waitForTimeout(300);
check('con la letra al doble no se sale nada ni se pisan las filas',
  await pl.evaluate(() => {
    const caja = document.querySelector('.duelo').getBoundingClientRect();
    const filas = [...document.querySelectorAll('.duelo-fila')];
    return !filas.some(f => {
      const r2 = f.getBoundingClientRect();
      return r2.left < caja.left - 0.5 || r2.right > caja.right + 0.5;
    }) && document.documentElement.scrollWidth <= window.innerWidth + 1;
  }));
await pl.close();

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
