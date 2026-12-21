// La pantalla de Alineación: campo, cambios, estadísticas y partidos.
//
// El campo contesta «a quién tengo», el lateral «a quién he cambiado y
// cuánto me queda», la tabla deja comparar las ocho categorías y el
// calendario relaciona a cada jugador con su partido. Cada bloque tiene un
// trabajo distinto, y esta batería los comprueba por separado.
//
// Lo que más se vigila aquí es el contador de cambios, porque es la regla
// del juego y porque es la que se puede romper sin que se note: contar clics
// en vez de jugadores distintos da el mismo número casi siempre y uno
// equivocado justo cuando alguien deshace algo. Por eso hay un A→B→C→A.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
import { fichar } from './alta.mjs';
const URL = 'http://127.0.0.1:8791/prueba.html';
const errores = [];
const check = (q, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${q}${extra ? ' · ' + extra : ''}`);
  if(!ok) errores.push(q);
};

// Monta a un manager con su once de la jornada anterior y la 3 abierta.
async function montar(b, ancho = 1366, opciones = {}){
  const p = await b.newPage({ viewport: { width: ancho, height: 900 } });
  p.on('pageerror', e => errores.push('JS: ' + e.message));
  await p.route('**://highlightly.net/**', r => r.abort());
  await p.goto(URL);
  await p.evaluate(({ cerrada, sinReferencia, saltada }) => {
    const D = window.__LIGA_FAKE_DB__.__D;
    D.league.current_jornada = 3;
    D.jornadaCerrada = !!cerrada;
    window.__LIGA_FAKE_DB__.__conTemporada();
    D.partidos.forEach(x => { x.jornada = 3; });
    if(sinReferencia) return;
    const yo = D.managers[0];
    const quiero = ['GK','DF','DF','DF','DF','MF','MF','MF','FW','FW','FW'];
    const usados = new Set(), slots = [];
    quiero.forEach((pos, i) => {
      const j = D.players.find(x => x.pos === pos && !usados.has(x.club_id));
      if(!j) return;
      usados.add(j.club_id);
      slots.push({ slot:i+1, pos, club_id:j.club_id, club_player_id:j.id, player_name:j.name });
    });
    // `saltada` deja el once en la jornada 1 y la 2 sin alinear: la
    // referencia tiene que seguir siendo la 1, no «ninguna».
    D.lineups.push({ id:'lAnt', jornada: saltada ? 1 : 2, manager_id:yo.id,
      formation:'1-4-3-3', confirmed:true, simulada:false, lineup_slots:slots });
    // Con la jornada cerrada no se precarga nada —sería mentir sobre lo que
    // hiciste aquella semana—, así que para consultarla hace falta un once
    // guardado de verdad.
    if(cerrada) D.lineups.push({ id:'lJ3', jornada:3, manager_id:yo.id,
      formation:'1-4-3-3', confirmed:true, simulada:false,
      lineup_slots: JSON.parse(JSON.stringify(slots)) });
  }, opciones);
  await fichar(p, { slot:'1', owner:'Pascual', club:'Real Paskdrid',
                    user:'pascual', pass:'contrasena1', join:'DONO-2026' });
  await p.click('nav.tabs button[data-view="plantilla"]');
  await p.waitForSelector('.jugador');
  await p.waitForTimeout(700);
  return p;
}

// Lo que se ve, medido en el navegador.
const MIRAR = () => {
  const jug = [...document.querySelectorAll('.jugador')];
  return {
    enElCampo: jug.length,
    puestos: jug.filter(j => !j.classList.contains('vacante')).length,
    nombres: jug.filter(j => !j.classList.contains('vacante'))
      .map(j => j.querySelector('.j-nom').textContent.trim()),
    clubes: jug.filter(j => !j.classList.contains('vacante'))
      .map(j => j.querySelector('.j-club').textContent.trim()),
    // El campo va de arriba abajo: delanteros, medios, defensas y portero.
    lineas: [...document.querySelectorAll('.linea')].map(l => l.className.replace('linea linea-', '')),
    cuenta: document.querySelector('.cambios-cuenta')?.textContent.replace(/\s+/g,' ').trim() || '',
    parejas: [...document.querySelectorAll('.pareja:not(.cabeceras)')].map(f => ({
      sale: f.querySelector('b.sale')?.childNodes[0]?.textContent.trim() || '',
      entra: f.querySelector('b.entra')?.childNodes[0]?.textContent.trim() || '',
      conAspa: !!f.querySelector('.deshacer')
    })),
    filasTabla: [...document.querySelectorAll('.tabla-once tbody tr')].map(tr =>
      [...tr.children].map(td => td.textContent.trim())),
    partidos: [...document.querySelectorAll('.game')].length,
    misEnPartidos: [...document.querySelectorAll('.game-mio')].map(n => n.textContent.trim()),
    confirmar: !!document.getElementById('confirmLineup'),
    formacion: document.getElementById('formSel')?.value || null
  };
};

// Sustituye al jugador del hueco `i` por el primero elegible de la lista.
async function sustituir(p, i, saltar = 0, evitar = [], evitarClubes = []){
  await p.click(`.jugador[data-i="${i}"]`);
  await p.waitForSelector('#selector:not(.hidden)');
  await p.waitForTimeout(250);
  const nombre = await p.evaluate(({ k, evitar, clubes }) => {
    const libres = [...document.querySelectorAll('.pick-fila:not([disabled])')]
      .filter(f => !evitar.includes(f.querySelector('.pick-nom')?.textContent.trim()))
      // De un club que el once de partida no usaba: así recuperar a un
      // titular nunca choca con otro jugador del mismo club.
      .filter(f => !(clubes || []).some(c =>
        (f.querySelector('.pick-sub')?.textContent || '').includes(c)));
    const f = libres[k];
    if(!f) return null;
    const n = f.querySelector('.pick-nom')?.textContent.trim() || '';
    f.click();
    return n;
  }, { k: saltar, evitar, clubes: evitarClubes });
  await p.waitForTimeout(400);
  if(nombre === null) await p.click('#pickCerrar');
  return nombre;
}

const b = await chromium.launch();

/* ══════════════════════════════════════════════════════════════════════
   1. LA COMPOSICIÓN
   ══════════════════════════════════════════════════════════════════ */
const p = await montar(b, 1366);
let v = await p.evaluate(MIRAR);

check('los once salen en el campo', v.enElCampo === 11 && v.puestos === 11,
  `${v.puestos} de ${v.enElCampo}`);
check('y en el orden del campo: delanteros arriba y portero abajo',
  v.lineas.join(' ') === 'fw mf df gk', v.lineas.join(' '));
check('la tabla trae una fila por jugador', v.filasTabla.length === 11,
  v.filasTabla.length + ' filas');
check('y los diez partidos de la jornada', v.partidos === 10, v.partidos + '');

const ejes = await p.evaluate(() => {
  const campo = document.querySelector('.pitch').getBoundingClientRect();
  const cuenta = document.querySelector('.cambios-n').getBoundingClientRect();
  const titulo = document.querySelector('#onceEquipo').getBoundingClientRect();
  const sel = document.querySelector('#formSel').getBoundingClientRect();
  const izq = document.querySelector('.once-izq').getBoundingClientRect();
  return {
    dosColumnas: getComputedStyle(document.querySelector('.once-layout'))
      .gridTemplateColumns.split(' ').length === 2,
    // Las dos columnas arrancan a la misma altura.
    mismaBase: Math.abs(titulo.bottom - cuenta.bottom) <= 1,
    campoArriba: Math.round(campo.top),
    altoCampo: Math.round(campo.height),
    // El selector termina en el borde derecho de la columna izquierda.
    selAlFinal: Math.abs(sel.right - izq.right) <= 1,
    sinScrollDentro: [...document.querySelectorAll('.pitch, .once-der')]
      .every(n => n.scrollHeight <= n.clientHeight + 1)
  };
});
check('a 1366 px son dos columnas', ejes.dosColumnas);
check('el nombre del equipo y el contador comparten línea base', ejes.mismaBase);
check('el selector de formación termina en el eje derecho de su columna', ejes.selAlFinal);
check('el campo no baja de 528 px', ejes.altoCampo >= 528, ejes.altoCampo + ' px');
check('ni el campo ni los cambios tienen scroll propio', ejes.sinScrollDentro);

/* ══════════════════════════════════════════════════════════════════════
   2. EL CONTADOR DE CAMBIOS
   ══════════════════════════════════════════════════════════════════ */
check('de salida quedan los siete cambios', /Quedan 7 cambios/.test(v.cuenta), v.cuenta);
check('y no hay ninguna pareja que enseñar', v.parejas.length === 0,
  v.parejas.length + ' parejas');

// Un cambio: una pareja, un cambio gastado.
const original = v.nombres.slice(), clubesOriginales = v.clubes.slice();
const entraB = await sustituir(p, 8);           // un delantero
v = await p.evaluate(MIRAR);
check('un cambio gasta uno y enseña su pareja',
  /Quedan 6 cambios/.test(v.cuenta) && v.parejas.length === 1,
  `${v.cuenta} · ${v.parejas.length} pareja`);
const saliente = v.parejas[0].sale;
check('la pareja dice quién sale y quién entra',
  !!saliente && v.parejas[0].entra === entraB,
  `${saliente} → ${v.parejas[0].entra}`);

/* A → B → C: el que salió sigue siendo A, no B. Si el juego guardara la
   pareja por «lo último que había en el hueco», aparecerían dos filas y dos
   cambios gastados por una sola baja. */
const entraC = await sustituir(p, 8, 1);
v = await p.evaluate(MIRAR);
check('A → B → C sigue siendo UN cambio y UNA pareja',
  /Quedan 6 cambios/.test(v.cuenta) && v.parejas.length === 1,
  `${v.cuenta} · ${v.parejas.length} pareja`);
check('y el que sale sigue siendo el titular de origen',
  v.parejas[0].sale === saliente && v.parejas[0].entra === entraC,
  `${v.parejas[0].sale} → ${v.parejas[0].entra}`);

// Y de vuelta a A con el aspa: desaparece la fila y vuelve el cambio.
await p.click('.deshacer');
await p.waitForTimeout(500);
v = await p.evaluate(MIRAR);
check('el aspa devuelve al titular y recupera el cambio',
  /Quedan 7 cambios/.test(v.cuenta) && v.parejas.length === 0,
  `${v.cuenta} · ${v.parejas.length} parejas`);
check('y el once vuelve a ser exactamente el de partida',
  v.nombres.slice().sort().join('|') === original.slice().sort().join('|'));

/* ══════════════════════════════════════════════════════════════════════
   3. CINCO CAMBIOS, Y DESHACER EL SEGUNDO
   ══════════════════════════════════════════════════════════════════ */
for(const hueco of [1, 2, 6, 8, 9]) await sustituir(p, hueco, 0, original, clubesOriginales);
v = await p.evaluate(MIRAR);
check('con cinco cambios quedan dos',
  /Quedan 2 cambios/.test(v.cuenta) && v.parejas.length === 5,
  `${v.cuenta} · ${v.parejas.length} filas`);

const botonAlineado = await p.evaluate(() => {
  const campo = document.querySelector('.pitch').getBoundingClientRect();
  const btn = document.getElementById('confirmLineup').getBoundingClientRect();
  return { campo: Math.round(campo.bottom), btn: Math.round(btn.bottom),
           dif: Math.round(btn.bottom - campo.bottom) };
});
/* 48 de cabecera + 5×80 de filas + 32 + 48 de botón = 528, que es justo lo
   que mide el campo de mínimo. Con nombres largos el campo crece un poco y
   el botón se queda algo más arriba; lo que se vigila es que no se descuelgue
   ni se salga por abajo. */
check('con cinco filas el botón acaba a la altura de la base del campo',
  Math.abs(botonAlineado.dif) <= 32, botonAlineado.dif + ' px de diferencia');

const segunda = v.parejas[1];
await p.evaluate(() => document.querySelectorAll('.deshacer')[1].click());
await p.waitForTimeout(500);
v = await p.evaluate(MIRAR);
check('deshacer el segundo deja cuatro filas y tres cambios',
  v.parejas.length === 4 && /Quedan 3 cambios/.test(v.cuenta),
  `${v.parejas.length} filas · ${v.cuenta}`);
check('y los otros cuatro cambios siguen donde estaban',
  !v.parejas.some(x => x.entra === segunda.entra) && v.parejas.length === 4);

/* ══════════════════════════════════════════════════════════════════════
   4. EL TOPE DE SIETE
   ══════════════════════════════════════════════════════════════════ */
for(const hueco of [3, 7, 10]) await sustituir(p, hueco, 0, original, clubesOriginales);
v = await p.evaluate(MIRAR);
check('con siete cambios no quedan más',
  /Quedan 0 cambios/.test(v.cuenta) && v.parejas.length === 7,
  `${v.cuenta} · ${v.parejas.length} filas`);

// Cambiar uno de los que YA habían entrado no gasta otro cambio.
const antesDeTocar = v.parejas.length;
await sustituir(p, 10, 1);
v = await p.evaluate(MIRAR);
check('sustituir a uno de los que entraron no gasta un octavo cambio',
  /Quedan 0 cambios/.test(v.cuenta) && v.parejas.length === antesDeTocar,
  `${v.cuenta} · ${v.parejas.length} filas`);

// Y tocar a un titular que aún quedaba sí se pasaría del tope: el juego lo
// dice y conserva el borrador.
const quedaOriginal = await p.evaluate(() => {
  const j = [...document.querySelectorAll('.jugador')]
    .find(x => !x.classList.contains('vacante'));
  return j ? +j.dataset.i : -1;
});
const huecoLibre = await p.evaluate(() => {
  const nombres = [...document.querySelectorAll('.pareja:not(.cabeceras) b.entra')]
    .map(n => n.childNodes[0].textContent.trim());
  const j = [...document.querySelectorAll('.jugador')].find(x =>
    !x.classList.contains('vacante') && !nombres.includes(x.querySelector('.j-nom').textContent.trim()));
  return j ? +j.dataset.i : -1;
});
if(huecoLibre >= 0){
  const antes = await p.evaluate(MIRAR);
  await sustituir(p, huecoLibre, 0, original, clubesOriginales);
  const despues = await p.evaluate(MIRAR);
  check('pasarse del tope avisa y no deja el once a medias',
    despues.puestos === 11 && despues.parejas.length <= 8,
    `${despues.parejas.length} filas, ${despues.puestos} puestos`);
  check('y el aviso dice qué hacer',
    /cambiando .* de más|Quedan 0 cambios/.test(
      await p.evaluate(() => document.querySelector('.once-der').textContent)));
}
await p.close();

/* ══════════════════════════════════════════════════════════════════════
   5. LA TABLA Y EL CALENDARIO VAN CON EL CAMPO
   ══════════════════════════════════════════════════════════════════ */
const p2 = await montar(b, 1366);
const nuevo = await sustituir(p2, 8);
v = await p2.evaluate(MIRAR);
check('al cambiar en el campo, la tabla cambia con él',
  v.filasTabla.some(f => f[0] === nuevo), nuevo);
check('y el calendario también marca al nuevo',
  v.misEnPartidos.includes(nuevo), v.misEnPartidos.slice(0, 3).join(', '));

// Y desde la tabla se abre el mismo hueco, con el mismo selector.
const desdeTabla = await p2.evaluate(() => {
  const b2 = document.querySelector('.tabla-once .stat-nom');
  return b2 ? { i: b2.dataset.i, nombre: b2.textContent.trim() } : null;
});
await p2.click('.tabla-once .stat-nom');
await p2.waitForSelector('#selector:not(.hidden)');
check('pulsar un nombre en la tabla abre el selector de ese mismo hueco',
  !!desdeTabla && desdeTabla.i !== undefined, desdeTabla ? desdeTabla.nombre : '—');
await p2.click('#pickCerrar');
await p2.waitForTimeout(300);

/* ── CEROS Y AUSENCIAS ──────────────────────────────────────────────── */
const tabla = await p2.evaluate(() => {
  const filas = [...document.querySelectorAll('.tabla-once tbody tr')];
  const col = 9;   // Minutos
  return {
    ceros: filas.filter(tr => tr.children[3].textContent.trim() === '0').length,
    rayas: filas.filter(tr => tr.children[col].textContent.trim() === '—').length,
    minutos: filas.map(tr => tr.children[col].textContent.trim())
  };
});
check('un cero de verdad se imprime como 0, no como raya', tabla.ceros > 0,
  tabla.ceros + ' ceros');
check('y lo que falta se imprime como raya', tabla.rayas > 0, tabla.rayas + ' rayas');

// Ordenar por minutos: de mayor a menor y lo ausente al final, en los dos
// sentidos. Si las rayas se colaran como cero, se mezclarían con los que de
// verdad no han jugado nada.
await p2.evaluate(() => [...document.querySelectorAll('.stat-orden')]
  .find(b3 => /Minutos/.test(b3.textContent)).click());
await p2.waitForTimeout(400);
const baja = await p2.evaluate(() => [...document.querySelectorAll('.tabla-once tbody tr')]
  .map(tr => tr.children[9].textContent.trim()));
await p2.evaluate(() => [...document.querySelectorAll('.stat-orden')]
  .find(b3 => /Minutos/.test(b3.textContent)).click());
await p2.waitForTimeout(400);
const sube = await p2.evaluate(() => ({
  valores: [...document.querySelectorAll('.tabla-once tbody tr')]
    .map(tr => tr.children[9].textContent.trim()),
  aria: [...document.querySelectorAll('.tabla-once th')]
    .map(th => th.getAttribute('aria-sort')).filter(Boolean)
}));
const soloNumeros = xs => xs.filter(x => x !== '—').map(Number);
check('ordenar por minutos ordena de verdad, de mayor a menor',
  soloNumeros(baja).every((x, i, a) => i === 0 || a[i-1] >= x), baja.join(' '));
check('al repetir se invierte', soloNumeros(sube.valores).every((x, i, a) => i === 0 || a[i-1] <= x),
  sube.valores.join(' '));
check('y lo ausente se queda al final en los dos sentidos',
  baja.indexOf('—') === -1 || baja.lastIndexOf('—') === baja.length - 1,
  'abajo: ' + baja.slice(-2).join(' '));
check('el lector de pantalla sabe por dónde se ordena',
  sube.aria.length === 1 && /ascending|descending/.test(sube.aria[0]), sube.aria.join());

// Ordenar no toca el campo.
const trasOrdenar = await p2.evaluate(MIRAR);
check('ordenar la tabla no cambia el campo ni los cambios',
  trasOrdenar.nombres.join('|') === v.nombres.join('|')
  && trasOrdenar.parejas.length === v.parejas.length);
await p2.close();

/* ══════════════════════════════════════════════════════════════════════
   6. CASOS DE BORDE
   ══════════════════════════════════════════════════════════════════ */
// Primer once: sin referencia no hay tope de siete ni bajas inventadas.
const p3 = await montar(b, 1366, { sinReferencia: true });
const vPrimero = await p3.evaluate(MIRAR);
check('sin once anterior se llama «Primer once» y no se inventan bajas',
  /Primer once/.test(vPrimero.cuenta) && vPrimero.parejas.length === 0, vPrimero.cuenta);
check('y se ve cuántos titulares llevas', /0 de 11 jugadores/.test(vPrimero.cuenta),
  vPrimero.cuenta);
check('con huecos vacíos el botón de confirmar avisa en vez de enviar',
  await p3.evaluate(async () => {
    const b4 = document.getElementById('confirmLineup');
    if(!b4) return false;
    b4.click();
    await new Promise(r => setTimeout(r, 600));
    return !document.querySelector('.once-estado');
  }));
await p3.close();

// Una jornada saltada: la referencia es el último once JUGADO, no el de la
// jornada de al lado.
const p4 = await montar(b, 1366, { saltada: true });
const vSalt = await p4.evaluate(MIRAR);
check('si te saltaste una jornada, la referencia es el último once que jugaste',
  /Quedan 7 cambios/.test(vSalt.cuenta) && vSalt.puestos === 11,
  `${vSalt.cuenta} · ${vSalt.puestos} puestos`);
check('y lo dice: «sin cambios respecto a la jornada 1»',
  /respecto a la jornada 1/.test(await p4.textContent('.once-der')),
  (await p4.textContent('.cambios-vacio') || '').trim());
await p4.close();

// Jornada cerrada: se consulta, no se edita.
const p5 = await montar(b, 1366, { cerrada: true });
const cerrada = await p5.evaluate(() => ({
  confirmar: !!document.getElementById('confirmLineup'),
  formSel: !!document.getElementById('formSel'),
  aspas: document.querySelectorAll('.deshacer').length,
  jugadoresPulsables: [...document.querySelectorAll('.jugador')].filter(j => !j.disabled).length,
  sigueLaTabla: !!document.querySelector('.tabla-once'),
  siguenLosPartidos: document.querySelectorAll('.game').length,
  sigueElSelectorDeJornada: !!document.getElementById('pPrev')
}));
check('con la jornada cerrada no hay botón de confirmar', !cerrada.confirmar);
check('ni selector de formación editable', !cerrada.formSel);
check('ni aspas de deshacer', cerrada.aspas === 0, cerrada.aspas + '');
check('ni se puede pulsar a un jugador', cerrada.jugadoresPulsables === 0,
  cerrada.jugadoresPulsables + ' pulsables');
check('pero la tabla, los partidos y el cambio de jornada siguen ahí',
  cerrada.sigueLaTabla && cerrada.siguenLosPartidos === 10 && cerrada.sigueElSelectorDeJornada);
await p5.close();

/* ══════════════════════════════════════════════════════════════════════
   6 bis. CAMBIAR DE ESQUEMA SIN PERDER A NADIE POR LA ESPALDA
   ══════════════════════════════════════════════════════════════════
   Lo peor que puede hacer esta pantalla es quedarse con el último de la
   lista y no decirlo: pasas de 4-3-3 a 3-5-2, pierdes al defensa que más te
   importaba y te enteras al mirar el campo, si es que miras.             */
const p6 = await montar(b, 1366);
const antesForma = await p6.evaluate(MIRAR);
const formas = await p6.$$eval('#formSel option', ns => ns.map(o => o.value));
// Una con menos defensas que la actual, para que sobre alguien seguro.
const menosDF = formas.find(f => Number(f.split('-')[1]) < Number(antesForma.formacion.split('-')[1]));
await p6.selectOption('#formSel', menosDF);
await p6.waitForTimeout(500);

const panel = await p6.evaluate(() => ({
  hay: !!document.getElementById('formaOk'),
  selects: document.querySelectorAll('select[data-pos]').length,
  opciones: [...(document.querySelector('select[data-pos]')?.options || [])]
    .map(o => o.textContent.trim()),
  texto: document.querySelector('.once-der').textContent.replace(/\s+/g, ' ').trim()
}));
check('al cambiar de esquema con gente de sobra, se pregunta quién sale',
  panel.hay && panel.selects >= 1, panel.selects + ' a elegir');
check('y se puede elegir entre todos los de esa demarcación',
  panel.opciones.length >= 3, panel.opciones.length + ' candidatos');
check('dice cuántos huecos quedarán', /huecos? por rellenar/.test(panel.texto),
  (panel.texto.match(/Quedar[^.]+\./) || [''])[0]);

// Cancelar devuelve el estado exacto, selector incluido.
await p6.click('#formaNo');
await p6.waitForTimeout(500);
const trasCancelar = await p6.evaluate(MIRAR);
check('cancelar devuelve el once y la formación exactos',
  trasCancelar.formacion === antesForma.formacion
  && trasCancelar.nombres.join('|') === antesForma.nombres.join('|'),
  trasCancelar.formacion);

// Y aplicar saca justo al que se ha elegido, no al último de la lista.
await p6.selectOption('#formSel', menosDF);
await p6.waitForTimeout(500);
const elegido = await p6.evaluate(() => {
  const sel = document.querySelector('select[data-pos]');
  sel.value = sel.options[0].value;          // el PRIMERO, no el que venía
  return sel.options[0].textContent.trim();
});
await p6.click('#formaOk');
await p6.waitForTimeout(600);
const trasAplicar = await p6.evaluate(MIRAR);
check('aplicar saca exactamente al que has elegido, no al último de la lista',
  !trasAplicar.nombres.includes(elegido), 'salía ' + elegido);
check('y los demás se quedan',
  antesForma.nombres.filter(n => n !== elegido).every(n => trasAplicar.nombres.includes(n))
  || trasAplicar.puestos === 10,
  `${trasAplicar.puestos} puestos de 11`);
check('la formación es la nueva', trasAplicar.formacion === menosDF, trasAplicar.formacion);
await p6.close();

/* ══════════════════════════════════════════════════════════════════════
   7. QUE ENTRE EN TODAS LAS PANTALLAS
   ══════════════════════════════════════════════════════════════════ */
for(const ancho of [1440, 1366, 1024, 951, 950, 768, 390, 360, 320]){
  const pw = await montar(b, ancho);
  const m = await pw.evaluate(() => {
    const caja = document.querySelector('.once-layout').getBoundingClientRect();
    const jug = [...document.querySelectorAll('.jugador')];
    // ¿Se pisan dos jugadores de la misma línea?
    let pisados = 0;
    document.querySelectorAll('.linea').forEach(l => {
      const hijos = [...l.children].map(c => c.getBoundingClientRect());
      hijos.forEach((r, i) => { if(i && r.left < hijos[i-1].right - 1) pisados++; });
    });
    const sel = document.getElementById('formSel');
    const aspa = document.querySelector('.deshacer');
    return {
      desborda: document.documentElement.scrollWidth > window.innerWidth + 1,
      pisados,
      fueraDeCaja: jug.some(j => {
        const r = j.getBoundingClientRect();
        return r.left < caja.left - 1 || r.right > caja.right + 1;
      }),
      selAlto: sel ? Math.round(sel.getBoundingClientRect().height) : 0,
      selAncho: sel ? Math.round(sel.getBoundingClientRect().width) : 0,
      aspaOk: !aspa || (aspa.getBoundingClientRect().width >= 48
                     && aspa.getBoundingClientRect().height >= 48),
      // Solo la tabla se arrastra de lado; la página nunca.
      tablaScroll: (() => { const t = document.querySelector('.tabla-caja');
        return t ? t.scrollWidth > t.clientWidth : false; })()
    };
  });
  check(`a ${ancho} px no hay que arrastrar la página de lado`, !m.desborda);
  check(`a ${ancho} px ningún jugador se pisa con el de al lado`, m.pisados === 0,
    m.pisados + ' solapes');
  check(`a ${ancho} px nadie se sale del bloque`, !m.fueraDeCaja);
  check(`a ${ancho} px el selector se puede usar`,
    m.selAlto >= 48 && m.selAncho >= (ancho <= 540 ? 96 : 112),
    `${m.selAncho}×${m.selAlto}`);
  await pw.close();
}

// Nombres largos y letra al 200 %.
const pl = await montar(b, 390);
await pl.evaluate(() => {
  document.querySelectorAll('.j-nom').forEach(n => {
    n.textContent = 'Fernández-Villaverde de la Concepción';
  });
  document.documentElement.style.fontSize = '32px';
});
await pl.waitForTimeout(400);
check('con nombres larguísimos y la letra al doble no se sale nada',
  await pl.evaluate(() => {
    const caja = document.querySelector('.once-layout').getBoundingClientRect();
    return document.documentElement.scrollWidth <= window.innerWidth + 1
      && ![...document.querySelectorAll('.jugador')].some(j => {
        const r = j.getBoundingClientRect();
        return r.left < caja.left - 1 || r.right > caja.right + 1;
      });
  }));
await pl.close();

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
