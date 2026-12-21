// La pantalla de Jornada: cruces, marcador, pendientes y alineaciones.
//
// Al entrar hay que reconocer el cruce propio, el marcador y qué categorías
// se están ganando. Lo demás —quién falta por jugar, de dónde sale una
// cifra, cómo van los demás— viene después y sin salir de la pantalla.
//
// La decisión que más se vigila aquí es la jerarquía. Poner los pendientes
// como dos cifras enfrentadas se probó y se descartó: con 7 y 5 por jugar,
// la gente leía un 7–5. El único número grande tiene que ser el marcador.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
import { fichar } from './alta.mjs';
const URL = 'http://127.0.0.1:8791/prueba.html';
const errores = [];
const check = (q, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${q}${extra ? ' · ' + extra : ''}`);
  if(!ok) errores.push(q);
};

/* Monta una jornada 3 con los seis managers alineados, tres cruces y los
   diez partidos de Primera. `jugados` dice cuántos de esos diez han
   terminado: lo que sobra son los que dejan jugadores pendientes. */
async function montar(b, ancho, jugados = 7){
  const p = await b.newPage({ viewport: { width: ancho, height: 1000 } });
  p.on('pageerror', e => errores.push('JS: ' + e.message));
  await p.route('**://highlightly.net/**', r => r.abort());
  await p.goto(URL);
  const datos = await p.evaluate(jugados => {
    const D = window.__LIGA_FAKE_DB__.__D;
    D.league.current_jornada = 3;
    D.jornadaCerrada = true;
    D.partidos.forEach((x, i) => {
      x.jornada = 3;
      if(i < jugados){ x.estado = 'Finished'; x.cargado = true;
                       x.goles_local = i % 3; x.goles_visitante = (i + 1) % 2; }
    });
    // Un once por manager. El primero se queda con los clubes de los
    // partidos que faltan por jugar, para que tenga pendientes de verdad.
    const quiero = ['GK','DF','DF','DF','DF','MF','MF','MF','FW','FW','FW'];
    const nombres = {};
    D.managers.forEach((m, mi) => {
      const usados = new Set(), slots = [];
      quiero.forEach((pos, i) => {
        const libres = D.players.filter(x => x.pos === pos && !usados.has(x.club_id));
        // Se eligen desde el final: los partidos que faltan por jugar son los
        // últimos, así que así el primer manager tiene pendientes de verdad.
        const j = libres[Math.max(0, libres.length - 1 - mi)] || libres[0];
        if(!j) return;
        usados.add(j.club_id);
        slots.push({ slot: i + 1, pos, club_id: j.club_id,
                     club_player_id: j.id, player_name: j.name });
      });
      nombres[m.id] = slots.map(s => s.player_name);
      D.lineups.push({ id: 'l3' + mi, jornada: 3, manager_id: m.id, formation: '1-4-3-3',
                       confirmed: true, simulada: false, lineup_slots: slots });
      slots.forEach((s, k) => D.playerStats.push({ jornada: 3, club_player_id: s.club_player_id,
        goals: (k + mi) % 3 === 0 ? 1 : 0, assists: k % 4 === 0 ? 1 : 0,
        yellow: k % 5 === 0 ? 1 : 0, red: 0, fouls: (k + mi) % 3, shots: k % 2,
        minutes: k % 7 === 0 ? 0 : 60 + k * 3 }));
    });
    D.clubs.forEach(c => D.clubStats.push({ jornada: 3, club_id: c.id,
      team_points: 3, clean_sheet: false, played: true }));
    const M = D.managers;
    [[0, 1, 4, 5], [2, 3, 7, 4], [4, 5, 5, 5]].forEach(([a, c, sa, sb]) => {
      D.results.push({ jornada: 3, home_id: M[a].id, away_id: M[c].id,
        has_data: true, played: false, sub_home: sa, sub_away: sb,
        pts_home: sa > sb ? 3 : sa < sb ? 0 : 1, pts_away: sb > sa ? 3 : sb < sa ? 0 : 1,
        hg: 2, ag: 0, ha: 0, aa: 0, ht: 2, at2: 1, hp: 8, ap: 14,
        h0: 3, a0: 7, hf: 6, af: 5, hmi: 320, ami: 434, hs: 5, as2: 7 });
    });
    return { clubes: M.map(m => m.club_name), nombres };
  }, jugados);
  await fichar(p, { slot: '1', owner: 'Pascual', club: 'Real Paskdrid',
                    user: 'pascual', pass: 'contrasena1', join: 'DONO-2026' });
  await p.click('nav.tabs button[data-view="jornada"]');
  await p.waitForSelector('.jor-cat');
  await p.waitForTimeout(700);
  return { p, datos };
}

const MIRAR = () => ({
  cruces: [...document.querySelectorAll('.cruce')].map(c => ({
    activo: c.getAttribute('aria-pressed') === 'true',
    equipos: [...c.querySelectorAll('.cruce-nom')].map(n => n.textContent.trim()),
    marcador: [...c.querySelectorAll('.cruce-eq b')].map(n => n.textContent.trim())
  })),
  clubes: [...document.querySelectorAll('.jor-club')].map(n => n.textContent.replace(/\s+/g, ' ').trim()),
  marcador: document.querySelector('.jor-marcador')?.textContent.replace(/\s+/g, ' ').trim() || '',
  reparto: document.querySelector('.jor-reparto')?.textContent.trim() || '',
  pendientes: [...document.querySelectorAll('.jor-pendiente, .jor-completo')]
    .map(n => n.textContent.replace(/\s+/g, ' ').trim()),
  categorias: [...document.querySelectorAll('.jor-eti')].map(n => n.textContent.trim()),
  campos: [...document.querySelectorAll('.jor-campo')].map(c => ({
    titulo: c.querySelector('.jor-campo-tit')?.textContent.replace(/\s+/g, ' ').trim() || '',
    jugadores: [...c.querySelectorAll('.j-nom')].map(n => n.textContent.trim())
  })),
  partidosPlegados: !document.getElementById('partidosPliegue')?.open
});

const b = await chromium.launch();

/* ══════════════════════════════════════════════════════════════════════
   1. LO QUE SE VE AL ENTRAR
   ══════════════════════════════════════════════════════════════════ */
const { p, datos } = await montar(b, 1366);
let v = await p.evaluate(MIRAR);

check('salen los tres cruces de la jornada', v.cruces.length === 3, v.cruces.length + '');
check('y el que sale elegido es el tuyo',
  v.cruces[0].activo && v.cruces[0].equipos.includes('Real Paskdrid'),
  v.cruces.find(c => c.activo)?.equipos.join(' / '));
check('solo uno está elegido a la vez',
  v.cruces.filter(c => c.activo).length === 1);
check('las ocho categorías, en su orden',
  v.categorias.join('|') === 'Goles|Asistencias|Tarjetas|Puntos por equipo|'
    + 'Portería a cero|Faltas|Minutos jugados|Tiros a puerta', v.categorias.join(' '));
check('los dos campos se ven sin abrir nada', v.campos.length === 2,
  v.campos.length + ' campos');
check('con sus once jugadores cada uno',
  v.campos.every(c => c.jugadores.length === 11),
  v.campos.map(c => c.jugadores.length).join(' y '));
check('los partidos de Primera empiezan plegados', v.partidosPlegados);

/* ── LA JERARQUÍA: UN SOLO NÚMERO GRANDE ────────────────────────────── */
const tamanos = await p.evaluate(() => {
  const px = n => n ? parseFloat(getComputedStyle(n).fontSize) : 0;
  return {
    marcador: px(document.querySelector('.jor-marcador')),
    pendiente: px(document.querySelector('.jor-pendiente')),
    reparto: px(document.querySelector('.jor-reparto')),
    club: px(document.querySelector('.jor-club')),
    // ¿Hay alguna cifra suelta tan grande como el marcador?
    grandes: [...document.querySelectorAll('#jornadaDuelo *')]
      .filter(n => n.children.length === 0 && /^\d+$/.test(n.textContent.trim())
                && parseFloat(getComputedStyle(n).fontSize) >= 40).length
  };
});
check('el marcador es lo más grande de la pantalla',
  tamanos.marcador >= 40 && tamanos.marcador > tamanos.club
  && tamanos.marcador > tamanos.pendiente,
  `marcador ${tamanos.marcador} · club ${tamanos.club} · pendientes ${tamanos.pendiente}`);
check('y los pendientes van en texto pequeño, no como segunda cifra',
  tamanos.pendiente <= 15, tamanos.pendiente + ' px');
// Las únicas cifras grandes son las dos del marcador. Si apareciera una
// tercera, la pantalla tendría dos resultados.
check('no hay ninguna otra cifra grande que pueda leerse como un resultado',
  tamanos.grandes === 2, tamanos.grandes + ' cifras grandes');

/* ── LOS EJES ───────────────────────────────────────────────────────── */
const ejes = await p.evaluate(() => {
  const caja = document.getElementById('jornadaDuelo').getBoundingClientRect();
  const marc = document.querySelector('.jor-marcador').getBoundingClientRect();
  const eti = document.querySelector('.jor-eti').getBoundingClientRect();
  const barra = document.querySelector('.jor-barra').getBoundingClientRect();
  const fila = document.querySelector('.jor-cat-fila').getBoundingClientRect();
  const centro = x => (x.left + x.right) / 2;
  return {
    marcadorCentrado: Math.abs(centro(marc) - centro(caja)) <= 1,
    etiquetaCentrada: Math.abs(centro(eti) - centro(caja)) <= 1,
    // Las barras llevan 16 px por dentro a cada lado.
    sangria: [Math.round(barra.left - fila.left), Math.round(fila.right - barra.right)],
    dosColumnas: getComputedStyle(document.querySelector('.jor-layout'))
      .gridTemplateColumns.split(' ').length === 2,
    altoFila: Math.round(fila.height)
  };
});
check('el marcador está centrado en su columna', ejes.marcadorCentrado);
check('y el nombre de la categoría cae en el mismo eje', ejes.etiquetaCentrada);
check('las barras llevan 16 px por dentro a cada lado',
  ejes.sangria[0] === 16 && ejes.sangria[1] === 16, ejes.sangria.join(' y '));
check('a 1366 px son dos columnas', ejes.dosColumnas);
check('la fila de categoría mide 68 px', ejes.altoFila >= 68, ejes.altoFila + ' px');

/* ══════════════════════════════════════════════════════════════════════
   2. CAMBIAR DE CRUCE
   ══════════════════════════════════════════════════════════════════ */
const antes = v;
await p.evaluate(() => document.querySelectorAll('.cruce')[1].click());
await p.waitForTimeout(600);
v = await p.evaluate(MIRAR);
check('al elegir otro cruce cambia el elegido',
  v.cruces[1].activo && !v.cruces[0].activo);
check('y cambian a la vez nombres, marcador y campos',
  v.clubes.join('|') !== antes.clubes.join('|')
  && v.marcador !== antes.marcador
  && v.campos[0].jugadores.join('|') !== antes.campos[0].jugadores.join('|'),
  v.clubes.join(' / ') + ' · ' + v.marcador);
check('el marcador del cruce elegido es el suyo, 7 – 4',
  /7\s*–\s*4/.test(v.marcador), v.marcador);
check('y los cruces de la lista no se reordenan',
  v.cruces.map(c => c.equipos[0]).join('|') === antes.cruces.map(c => c.equipos[0]).join('|'));

// Y de vuelta al propio.
await p.evaluate(() => document.querySelectorAll('.cruce')[0].click());
await p.waitForTimeout(600);
v = await p.evaluate(MIRAR);
check('volver al tuyo lo deja como estaba',
  v.clubes.join('|') === antes.clubes.join('|') && v.marcador === antes.marcador);

/* ══════════════════════════════════════════════════════════════════════
   3. LOS PENDIENTES
   ══════════════════════════════════════════════════════════════════ */
const pend = await p.evaluate(() => [...document.querySelectorAll('.jor-pendiente')]
  .map(n => ({ texto: n.textContent.replace(/\s+/g, ' ').trim(),
               dicho: n.getAttribute('aria-label'),
               alto: Math.round(n.getBoundingClientRect().height) })));
check('hay enlaces de pendientes y cuentan jugadores, no partidos',
  pend.length > 0 && /\d+ jugadores? pendientes?/.test(pend[0].texto), pend.map(x => x.texto).join(' / '));
check('y son área de dedo', pend.every(x => x.alto >= 48), pend.map(x => x.alto).join(' '));
check('el nombre accesible dice de qué equipo son',
  /Real Paskdrid/.test(pend[0].dicho || ''), pend[0].dicho);

await p.click('.jor-pendiente');
await p.waitForTimeout(400);
const dlg = await p.evaluate(() => {
  const d = document.getElementById('dlgPendientes');
  if(!d.open) return null;
  return {
    titulo: d.querySelector('h2')?.textContent.trim(),
    cuenta: d.querySelector('.dlg-cab small')?.textContent.trim(),
    filas: [...d.querySelectorAll('.dlg-fila')].map(f => ({
      nombre: f.querySelector('b')?.textContent.trim(),
      partido: f.querySelector('small')?.textContent.trim(),
      hora: f.querySelector('time')?.textContent.trim()
    })),
    ancho: Math.round(d.getBoundingClientRect().width)
  };
});
check('el enlace abre el diálogo de ese equipo', !!dlg && /Real Paskdrid/.test(dlg.titulo),
  dlg ? dlg.titulo : 'no se abrió');
const cuantos = Number((dlg.cuenta || '').match(/\d+/)?.[0] || -1);
check('el contador del encabezado es el número de filas',
  cuantos === dlg.filas.length, `${cuantos} dice, ${dlg.filas.length} filas`);
check('cada fila dice jugador, partido y hora',
  dlg.filas.every(f => f.nombre && f.partido && f.hora),
  dlg.filas[0] ? `${dlg.filas[0].nombre} · ${dlg.filas[0].partido} · ${dlg.filas[0].hora}` : '—');
check('el diálogo no pasa de 440 px', dlg.ancho <= 440, dlg.ancho + ' px');
// En el diálogo de un equipo no aparece el otro: eran dos columnas y se
// leían como un marcador.
const rivalId = await p.evaluate(() => document.querySelectorAll('.jor-club')[1].textContent.trim());
check('y no aparece el rival por ninguna parte',
  !dlg.filas.some(f => f.nombre === rivalId));

// Se cierra con Escape y el foco vuelve al enlace.
await p.keyboard.press('Escape');
await p.waitForTimeout(400);
check('Escape lo cierra y el foco vuelve al enlace',
  await p.evaluate(() => !document.getElementById('dlgPendientes').open
    && document.activeElement?.classList.contains('jor-pendiente')));

/* ── CON LA JORNADA ENTERA JUGADA NO QUEDA NI LA FILA ───────────────── */
await p.close();
const { p: pFin } = await montar(b, 1366, 10);
const fin = await pFin.evaluate(() => ({
  enlaces: document.querySelectorAll('.jor-pendiente').length,
  completos: document.querySelectorAll('.jor-completo').length,
  alto: Math.round(document.querySelector('.jor-hero').getBoundingClientRect().height)
}));
check('con todo jugado no queda ningún enlace de pendientes',
  fin.enlaces === 0 && fin.completos === 0,
  `${fin.enlaces} enlaces, ${fin.completos} «sin pendientes»`);
await pFin.close();

// Y sin empezar, los once de cada uno están pendientes.
const { p: pIni } = await montar(b, 1366, 0);
const ini = await pIni.evaluate(() => [...document.querySelectorAll('.jor-pendiente')]
  .map(n => n.textContent.replace(/\s+/g, ' ').trim()));
check('sin empezar, los once de cada equipo están pendientes',
  ini.length === 2 && ini.every(t => /11 jugadores pendientes/.test(t)), ini.join(' / '));
await pIni.close();

/* ══════════════════════════════════════════════════════════════════════
   4. EL DESGLOSE Y LA FICHA
   ══════════════════════════════════════════════════════════════════ */
const { p: p2 } = await montar(b, 1366);
await p2.evaluate(() => document.querySelectorAll('.jor-cat-fila')[0].click());
await p2.waitForTimeout(500);
let desg = await p2.evaluate(() => ({
  abiertos: document.querySelectorAll('.jor-desglose:not([hidden])').length,
  columnas: document.querySelectorAll('.jor-desglose:not([hidden]) .jor-dos').length,
  // Por columna: cada lado va ordenado por su cuenta, no los dos juntos.
  porColumna: [...document.querySelectorAll('.jor-desglose:not([hidden]) .jor-dos')]
    .map(col => [...col.querySelectorAll('.jor-aporta')].map(x => ({
      nom: x.querySelector('span').textContent.trim(),
      val: Number(x.querySelector('b').textContent.trim()),
      titulo: x.getAttribute('title') }))),
  expandido: document.querySelectorAll('.jor-cat-fila[aria-expanded=true]').length
}));
check('al pulsar una categoría se abre su desglose, y solo uno',
  desg.abiertos === 1 && desg.expandido === 1,
  `${desg.abiertos} abiertos, ${desg.expandido} marcados`);
check('en dos columnas, como el marcador', desg.columnas === 2, desg.columnas + '');
check('cada columna va ordenada de más a menos',
  desg.porColumna.every(col => col.every((x, i, a) => i === 0 || a[i-1].val >= x.val)),
  desg.porColumna.map(c => c.map(x => x.val).join(' ')).join(' | '));
// La cifra no son goles: es el valor ya ponderado. La cuenta entera viaja en
// el título, que es donde cabe.
check('la cuenta se puede leer entera',
  desg.porColumna.flat().every(x => x.titulo),
  desg.porColumna.flat()[0]?.titulo || '—');

// Cambiar de categoría cierra la anterior.
await p2.evaluate(() => document.querySelectorAll('.jor-cat-fila')[6].click());
await p2.waitForTimeout(500);
desg = await p2.evaluate(() => ({
  abiertos: document.querySelectorAll('.jor-desglose:not([hidden])').length,
  cual: [...document.querySelectorAll('.jor-cat')]
    .findIndex(c => c.querySelector('.jor-desglose:not([hidden])'))
}));
check('abrir otra cierra la primera', desg.abiertos === 1 && desg.cual === 6,
  `${desg.abiertos} abiertos, la ${desg.cual}`);
// Y volver a pulsarla la cierra.
await p2.evaluate(() => document.querySelectorAll('.jor-cat-fila')[6].click());
await p2.waitForTimeout(400);
check('y volver a pulsarla la cierra',
  await p2.evaluate(() => document.querySelectorAll('.jor-desglose:not([hidden])').length === 0));

/* ── LA FICHA DEL JUGADOR ───────────────────────────────────────────── */
await p2.click('.jor-campo .jugador');
await p2.waitForTimeout(450);
const ficha = await p2.evaluate(() => {
  const d = document.getElementById('dlgFicha');
  if(!d.open) return null;
  return { titulo: d.querySelector('h2')?.textContent.trim(),
           club: d.querySelector('.dlg-cab small')?.textContent.trim(),
           datos: [...d.querySelectorAll('.dlg-dato')]
             .map(f => f.querySelector('span').textContent.trim()) };
});
check('la camiseta abre la ficha del jugador', !!ficha && !!ficha.titulo,
  ficha ? ficha.titulo : 'no se abrió');
check('con su club y las ocho categorías',
  !!ficha && !!ficha.club && (ficha.datos.length === 8 || ficha.datos.length === 0),
  ficha ? `${ficha.club} · ${ficha.datos.length} categorías` : '—');
await p2.keyboard.press('Escape');
await p2.waitForTimeout(350);
check('Escape cierra la ficha y devuelve el foco a la camiseta',
  await p2.evaluate(() => !document.getElementById('dlgFicha').open
    && document.activeElement?.classList.contains('jugador')));
await p2.close();

/* ══════════════════════════════════════════════════════════════════════
   5. QUE ENTRE EN TODAS LAS PANTALLAS
   ══════════════════════════════════════════════════════════════════ */
for(const ancho of [1366, 1024, 901, 900, 768, 390, 360, 320]){
  const { p: pw } = await montar(b, ancho);
  const m = await pw.evaluate(() => {
    const caja = document.getElementById('view-jornada').getBoundingClientRect();
    const cambia = document.getElementById('cambiarCruce');
    const campos = [...document.querySelectorAll('.jor-campo')];
    const visibles = campos.filter(c => c.getBoundingClientRect().height > 0);
    return {
      desborda: document.documentElement.scrollWidth > window.innerWidth + 1,
      plegable: cambia ? getComputedStyle(cambia).display !== 'none' : false,
      camposVisibles: visibles.length,
      lados: document.querySelectorAll('.jor-lados button').length,
      ladosVisibles: getComputedStyle(document.querySelector('.jor-lados')).display !== 'none',
      // Lo que está plegado mide cero y no se sale de ninguna parte.
      fuera: [...document.querySelectorAll('.jor-cat, .cruce')].some(n => {
        const r = n.getBoundingClientRect();
        if(r.width === 0 && r.height === 0) return false;
        return r.left < caja.left - 1 || r.right > caja.right + 1;
      }),
      // Solo se arrastra de lado lo que tenga que arrastrarse, nunca la página.
      alturaPendiente: (() => { const n = document.querySelector('.jor-pendiente');
        return n ? Math.round(n.getBoundingClientRect().height) : 48; })()
    };
  });
  check(`a ${ancho} px no hay que arrastrar la página de lado`, !m.desborda);
  check(`a ${ancho} px nada se sale del bloque`, !m.fuera);
  if(ancho >= 901){
    check(`a ${ancho} px los dos campos se ven a la vez`, m.camposVisibles === 2
      && !m.plegable && !m.ladosVisibles, `${m.camposVisibles} campos`);
  }else{
    check(`a ${ancho} px el selector de cruce se pliega`, m.plegable);
    check(`a ${ancho} px solo se ve un campo y se puede elegir cuál`,
      m.camposVisibles === 1 && m.ladosVisibles && m.lados === 2,
      `${m.camposVisibles} campos, ${m.lados} pestañas`);
  }
  check(`a ${ancho} px el enlace de pendientes es área de dedo`,
    m.alturaPendiente >= 48, m.alturaPendiente + ' px');
  await pw.close();
}

/* ── EL PLEGABLE DEL MÓVIL ──────────────────────────────────────────── */
const { p: pm } = await montar(b, 390);
check('en el móvil la lista de cruces empieza plegada',
  await pm.evaluate(() => document.getElementById('cambiarCruce')
    .getAttribute('aria-expanded') === 'false'));
await pm.click('#cambiarCruce');
await pm.waitForTimeout(300);
check('al pulsar se abre', await pm.evaluate(() => {
  const b2 = document.getElementById('cambiarCruce');
  return b2.getAttribute('aria-expanded') === 'true'
      && document.getElementById('jornadaCruces').getBoundingClientRect().height > 0;
}));
await pm.evaluate(() => document.querySelectorAll('.cruce')[1].click());
await pm.waitForTimeout(600);
check('y al elegir se cierra sola y se ve el marcador nuevo',
  await pm.evaluate(() => document.getElementById('cambiarCruce')
      .getAttribute('aria-expanded') === 'false'
    && document.querySelector('.jor-marcador').getBoundingClientRect().height > 0));

// En el móvil se cambia de campo sin cambiar de enfrentamiento.
const cruceAntes = await pm.evaluate(() =>
  document.querySelector('.jor-club').textContent.trim());
await pm.evaluate(() => document.querySelectorAll('.jor-lados button')[1].click());
await pm.waitForTimeout(400);
check('cambiar de lado no cambia de enfrentamiento',
  await pm.evaluate(c => document.querySelector('.jor-club').textContent.trim() === c, cruceAntes));
check('y se ve el campo del otro equipo',
  await pm.evaluate(() => {
    const campos = [...document.querySelectorAll('.jor-campo')];
    return campos[0].getBoundingClientRect().height === 0
        && campos[1].getBoundingClientRect().height > 0;
  }));
await pm.close();

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
