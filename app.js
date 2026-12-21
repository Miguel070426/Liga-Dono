// ============================================================
// Liga Dono · juego
// ============================================================
// No sabe que Supabase existe: todo pasa por DB, que se puede sustituir por
// una capa falsa en las pruebas (window.__LIGA_FAKE_DB__).
// La importación es perezosa a propósito: si hay una capa falsa inyectada, db.js
// no se carga, y con él tampoco el Supabase del CDN. Así se puede probar el
// juego entero sin red.
// La versión viaja de index.html hasta aquí: si no, el navegador puede
// quedarse con un db.js viejo aunque app.js sea nuevo, y entonces el juego
// habla con la base de datos con las reglas de antes. Pasó de verdad: dos
// cuentas creadas a medias contra un `claim_slot` que ya no existía.
const VERSION = new URL(import.meta.url).searchParams.get('v') || '';
const DB = window.__LIGA_FAKE_DB__
  || (await import('./db.js' + (VERSION ? '?v=' + VERSION : ''))).default;
// El dibujo de los escudos va aparte porque lo usan dos sitios muy distintos:
// la pantalla de alta, para elegirlo, y el juego entero, para pintarlo.
const ESC = await import('./escudo.js' + (VERSION ? '?v=' + VERSION : ''));

const N_JORNADAS = 11;
/* Las formaciones, con un número por línea y ninguna repetida.

   Había diez y tres sobraban. En este juego un futbolista es portero,
   defensa, centrocampista o delantero: no hay medias puntas ni pivotes. Así
   que un 4-2-3-1 y un 4-1-4-1 montaban exactamente el mismo equipo que un
   4-5-1 —cuatro atrás, cinco en medio, uno arriba— y solo servían para que
   eligieras una creyendo que cambiaba algo. Y el 3-4-2-1 sí era distinto,
   seis centrocampistas, pero con nombre de cuatro cifras: ahora es 3-6-1.

   El «1-» de delante es el portero y se queda por dentro, porque así están
   guardadas todas las alineaciones. En pantalla no se enseña. */
const FORMATIONS = {
  '1-4-4-2':{DF:4,MF:4,FW:2}, '1-4-3-3':{DF:4,MF:3,FW:3}, '1-3-4-3':{DF:3,MF:4,FW:3},
  '1-3-5-2':{DF:3,MF:5,FW:2}, '1-5-3-2':{DF:5,MF:3,FW:2}, '1-5-4-1':{DF:5,MF:4,FW:1},
  '1-4-5-1':{DF:4,MF:5,FW:1}, '1-3-6-1':{DF:3,MF:6,FW:1}
};

/* Las que se retiraron, y a cuál equivalen. Hace falta porque una copia de
   seguridad antigua puede devolver una alineación con el nombre viejo, y sin
   esto el juego se quedaría sin saber cuántos huecos pintar. */
const FORMACIONES_RETIRADAS = {
  '1-4-2-3-1':'1-4-5-1',   // mismo equipo: 4 defensas, 5 medios, 1 delantero
  '1-4-1-4-1':'1-4-5-1',   // ídem
  '1-3-4-2-1':'1-3-6-1'    // la misma, solo que ahora se llama por lo que es
};
const normalizaFormacion = f =>
  FORMACIONES_RETIRADAS[f] || (FORMATIONS[f] ? f : '1-4-4-2');
const CATS = [
  {key:'goles',       label:'Goles',             icon:'⚽', h:'hg', a:'ag'},
  {key:'asistencias', label:'Asistencias',       icon:'🎯', h:'ha', a:'aa'},
  {key:'tarjetas',    label:'Tarjetas',          icon:'🟨', h:'ht', a:'at2'},
  {key:'ptsEquipo',   label:'Puntos por equipo', icon:'🏆', h:'hp', a:'ap'},
  {key:'porteria0',   label:'Portería a cero',   icon:'🧤', h:'h0', a:'a0'},
  {key:'faltas',      label:'Faltas',            icon:'⚠️', h:'hf', a:'af'},
  {key:'minutos',     label:'Minutos jugados',   icon:'⏱️', h:'hmi', a:'ami'},
  {key:'tiros',       label:'Tiros a puerta',    icon:'🥅', h:'hs', a:'as2'}
];
const POS_LABEL = {GK:'Portero', DF:'Defensas', MF:'Centrocampistas', FW:'Delanteros'};

/* Las formaciones se guardan como «1-4-4-2», con el portero delante, pero en
   el fútbol se dicen sin él: un 4-4-2. El número de dentro no se toca —está
   guardado así en todas las alineaciones— y solo se cambia cómo se enseña. */
const formacionBonita = f => String(f || '').replace(/^1-/, '');
// POS_LABEL encabeza un bloque del once y por eso va en plural. Cuando se
// habla de un solo hueco hace falta el singular: «Elegir defensas» para un
// hueco suena a que caben varios.
const POS_UNO = {GK:'portero', DF:'defensa', MF:'centrocampista', FW:'delantero'};
const capital = t => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
const POS_ORDER = {GK:0, DF:1, MF:2, FW:3};
const CLUB_NOISE = new Set(['fc','cf','cd','ud','sd','ad','ac','ca','rc','rcd','sad','afc','club','de','del','la','el','los','las']);

const S = {
  league:null, managers:[], clubs:[], players:[], me:null, isAdmin:false,
  standings:[], form:{}, playoffs:null, jornadas:0, plazas:0,
  view:'inicio', viewPrev:'inicio', clasSec:'tabla', viewJornada:1, plantillaJornada:1,
  cache:{}, draft:null, busy:false,
  // Lo que lleva cada jugador en la temporada, y el hueco que se está eligiendo.
  temporada:{}, eligiendo:null
};

/* ---------------------------------------------------------------- utilidades */
const $ = id => document.getElementById(id);
function esc(s){
  if(s === undefined || s === null) return '';
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function initials(name){
  const raw = String(name||'').trim().split(/\s+/).filter(Boolean);
  const words = raw.filter(w => !CLUB_NOISE.has(w.toLowerCase()));
  const use = words.length ? words : raw;
  if(!use.length) return '??';
  if(use.length === 1) return use[0].slice(0,2).toUpperCase();
  return (use[0][0] + use[1][0]).toUpperCase();
}
const mgr       = id => S.managers.find(m => m.id === id) || {club_name:'—', owner_name:'', slot:0};
const clubName  = id => (S.clubs.find(c => c.id === id) || {}).name || '';
const clubHl    = id => (S.clubs.find(c => c.id === id) || {}).highlightly_id || null;

/* El escudo de un club de Primera.

   No es un archivo nuestro: la dirección se construye con el identificador
   que ya guardamos de cada club, así que los veinte escudos no cuestan ni
   una llamada a la API ni un byte en el repositorio. Comprobados los 20.

   Es decoración: el nombre del club va al lado en todos los sitios donde se
   usa esto, y por eso el alt va vacío — quien navega a oídas ya oye el
   nombre y no necesita oírlo dos veces. Si la imagen no carga, el listener
   de abajo la esconde y queda el nombre solo, que es lo que había antes.  */
/* Escudos nuestros, para los clubes cuya imagen de la API no vale.

   El del Racing de Santander llegaba dentro de un cuadrado blanco en vez de
   recortado, y entre diecinueve transparentes parecía que se había roto algo.
   Se probó a disimularlo con CSS —redondeándolo— y quedaba mejor, pero seguía
   siendo un disco blanco entre escudos que flotan.

   Así que se guarda uno propio, recortado a mano desde una imagen que trajo
   Miguel: fondo fuera, recorte al contorno y 128 px. Son 24 kB y resuelve el
   problema de raíz en vez de taparlo. Si algún día otro club llega igual de
   mal, se añade su número aquí y su archivo en `escudos/`. */
const ESCUDOS_PROPIOS = new Set([
  3970699   // Racing de Santander
]);

function escudoClub(clubId, clase = ''){
  const hl = clubHl(clubId);
  if(!hl) return '';
  const src = ESCUDOS_PROPIOS.has(Number(hl))
    ? `escudos/${hl}.png`
    : `https://highlightly.net/soccer/images/teams/${hl}.png`;
  return `<img class="esc-club ${clase}" alt="" aria-hidden="true" loading="lazy" decoding="async"
    src="${src}">`;
}

// `error` no burbujea, así que se escucha en captura. Un solo listener para
// toda la página en vez de un onerror por escudo.
addEventListener('error', e => {
  const t = e.target;
  if(t && t.tagName === 'IMG' && t.classList.contains('esc-club')) t.classList.add('sin-carga');
}, true);
const clamp     = j => Math.max(1, Math.min(N_JORNADAS, j|0));
const isMine    = id => S.me && id === S.me.id;
// Abierta = ni cerrada a mano, ni pasada la hora del primer partido. La
// base de datos rechaza igual lo que llegue tarde; esto es para que la
// pantalla no te deje escribir un once que luego no se va a guardar.
const jornadaOpen = () =>
  S.league && !S.league.lineups_locked && !(S.jEstado && S.jEstado.cerrada);

// Cada render asíncrono coge un número. Si mientras esperaba a la red han
// pedido otro render, el viejo se calla en vez de pisar la pantalla.
let renderSeq = 0;
const newRender = () => ++renderSeq;
const stale = seq => seq !== renderSeq;

let toastTimer = null;
function toast(msg, kind){
  const old = document.querySelector('.toast');
  if(old) old.remove();
  const el = document.createElement('div');
  el.className = 'toast ' + (kind || '');
  el.textContent = msg;
  document.body.appendChild(el);
  // Además de verse, se dice: un aviso que solo aparece en una esquina no
  // existe para quien usa lector de pantalla. Un fallo interrumpe; un
  // «guardado» espera su turno.
  const vivo = $('avisos');
  if(vivo){
    vivo.setAttribute('role', kind === 'bad' ? 'alert' : 'status');
    vivo.textContent = msg;
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.remove(); if(vivo) vivo.textContent = ''; }, 4200);
}

// Quien tiene «reducir movimiento» activado lo tiene por algo. Aquí ninguna
// animación aporta información, así que se va directo al estado final.
const sinMovimiento = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const desplazar = (el, arriba) => {
  const suave = sinMovimiento() ? 'auto' : 'smooth';
  if(el) el.scrollIntoView({ behavior: suave, block: 'nearest' });
  else window.scrollTo({ top: arriba || 0, behavior: suave });
};
function loadingHtml(txt){
  return `<div class="loading"><div class="spinner"></div>${esc(txt || 'Cargando…')}</div>`;
}
async function guard(fn, label){
  if(S.busy) return;
  S.busy = true;
  try{ await fn(); }
  catch(err){ console.error(err); toast(err.message || (label || 'Algo ha fallado'), 'bad'); }
  finally{ S.busy = false; }
}

/* ---------------------------------------------------------------- acceso */
function showStep(id){
  document.querySelectorAll('.auth-step').forEach(s => s.classList.toggle('hidden', s.id !== id));
  $('authOverlay').classList.remove('hidden');
}
function hideAuth(){ $('authOverlay').classList.add('hidden'); }
function stepErr(id, msg){
  const el = $(id);
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
}

async function fillFreeSlots(){
  const sel = $('claimSlot');
  sel.innerHTML = '<option value="">Cargando…</option>';
  try{
    const slots = await DB.freeSlots();
    const free = slots.filter(s => !s.taken);
    // De cuántos es la liga. Es lo único que se sabe antes de entrar, así que
    // en cuanto llega se repinta el lema: hasta ahora decía el de reserva.
    S.plazas = slots.length;
    if(!S.me) $('hdrSub').textContent = lemaLiga();
    sel.innerHTML = free.length
      ? free.map(s => `<option value="${s.slot}">Plaza ${s.slot}</option>`).join('')
      : '<option value="">— no quedan plazas libres —</option>';
    $('doClaimNext').disabled = free.length === 0;
    if(!free.length) stepErr('claimErr', 'La liga está completa. Si ya eres manager, entra con tu código.');
  }catch(err){
    sel.innerHTML = '<option value="">— error —</option>';
    stepErr('claimErr', err.message);
  }
}

// ------------------------------------------------------------ ELEGIR ESCUDO
// El mismo selector sirve en el alta y para cambiarlo luego desde Inicio.
// Devuelve un mando con el que quien lo monta lee la receta al guardar.
function montarSelectorEscudo(caja, inicial){
  const e = { ...ESC.POR_DEFECTO, ...inicial };

  caja.innerHTML = `<div class="esc-builder">
    <div class="esc-vista"></div>
    <div class="esc-mandos">
      <div class="esc-grupo"><span class="esc-lbl">Forma</span><div class="esc-chips" data-g="forma"></div></div>
      <div class="esc-grupo"><span class="esc-lbl">Diseño</span><div class="esc-chips" data-g="patron"></div></div>
      <div class="esc-grupo"><span class="esc-lbl">Color principal</span><div class="esc-chips" data-g="c1"></div></div>
      <div class="esc-grupo"><span class="esc-lbl">Color secundario</span><div class="esc-chips" data-g="c2"></div></div>
      <div class="esc-grupo"><span class="esc-lbl">Símbolo</span><div class="esc-chips" data-g="simbolo"></div></div>
      <button type="button" class="btn ghost small" data-azar>Sorpréndeme</button>
    </div>
  </div>`;

  const grupo = k => caja.querySelector(`[data-g="${k}"]`);
  const vista = caja.querySelector('.esc-vista');

  grupo('forma').innerHTML = Object.entries(ESC.FORMAS).map(([k, v]) =>
    `<button type="button" class="esc-chip forma" data-k="${k}" title="${v.n}" aria-label="Forma ${v.n}" aria-pressed="false">
       <svg viewBox="0 0 100 124" aria-hidden="true"><path d="${v.d}" fill="none" stroke="currentColor" stroke-width="8"/></svg>
     </button>`).join('');
  grupo('patron').innerHTML = Object.entries(ESC.PATRONES).map(([k, v]) =>
    `<button type="button" class="esc-chip" data-k="${k}" aria-pressed="false">${v.n}</button>`).join('');
  grupo('simbolo').innerHTML = Object.entries(ESC.SIMBOLOS).map(([k, v]) =>
    v.d ? `<button type="button" class="esc-chip simbolo" data-k="${k}" title="${v.n}" aria-label="Símbolo ${v.n}" aria-pressed="false">
             <svg viewBox="12 16 76 76" aria-hidden="true">${v.d.replace(/CC/g, 'currentColor')}</svg></button>`
        : `<button type="button" class="esc-chip" data-k="${k}" aria-pressed="false">${v.n}</button>`).join('');
  for(const c of ['c1', 'c2']){
    grupo(c).innerHTML = ESC.PALETA.map(p =>
      `<button type="button" class="esc-color" data-k="${p.h}" style="background:#${p.h}"
               aria-label="${p.n}" title="${p.n}" aria-pressed="false"></button>`).join('');
  }

  function pinta(){
    vista.innerHTML = ESC.dibujar(e, { alt:'Vista previa de tu escudo' });
    for(const k of ['forma', 'patron', 'simbolo', 'c1', 'c2']){
      grupo(k).querySelectorAll('[data-k]').forEach(b =>
        b.setAttribute('aria-pressed', String(b.dataset.k === e[k])));
    }
  }

  for(const k of ['forma', 'patron', 'simbolo', 'c1', 'c2']){
    grupo(k).addEventListener('click', ev => {
      const b = ev.target.closest('[data-k]');
      if(!b) return;
      e[k] = b.dataset.k;
      pinta();
    });
  }
  caja.querySelector('[data-azar]').addEventListener('click', () => {
    const uno = a => a[Math.floor(Math.random() * a.length)];
    e.forma   = uno(Object.keys(ESC.FORMAS));
    e.patron  = uno(Object.keys(ESC.PATRONES));
    e.simbolo = uno(Object.keys(ESC.SIMBOLOS));
    e.c1      = uno(ESC.PALETA).h;
    do { e.c2 = uno(ESC.PALETA).h; } while(e.c2 === e.c1);
    pinta();
  });

  pinta();
  return {
    valor: () => ESC.escribir(e),
    // Las iniciales no se piden aparte: salen del nombre del club mientras
    // lo escribe, que es un campo que ya está ahí arriba.
    iniciales(nombreClub){
      const i = ESC.inicialesDe(nombreClub);
      if(i !== e.ini){ e.ini = i; pinta(); }
    }
  };
}

let selectorAlta = null;

// Lo que se recogió en el paso 1, a la espera del paso 2. No se crea nada
// hasta el final: así nadie se queda con media cuenta por cerrar la pestaña
// mientras elegía escudo.
let alta = null;

function wireAuth(){
  $('goClaim').addEventListener('click', () => {
    stepErr('claimErr','');
    alta = null;
    showStep('stepClaim');
    fillFreeSlots();
    pintarUsuario();
  });

  // ---- paso 1: el usuario se propone a partir del nombre ----
  const pintarUsuario = () => {
    if($('claimUser').dataset.tocado) return;
    $('claimUser').value = DB.usuarioSugerido($('claimOwner').value);
    $('claimUserVista').textContent = $('claimUser').value || '—';
  };
  $('claimOwner').addEventListener('input', pintarUsuario);
  $('claimUser').addEventListener('input', () => {
    $('claimUser').dataset.tocado = '1';
    $('claimUserVista').textContent = $('claimUser').value || '—';
  });
  // El aviso en rojo se va en cuanto tocas algo. Dejarlo puesto mientras ya
  // has corregido el fallo hace dudar de si lo has corregido.
  ['claimOwner','claimPass','claimJoin','claimUser'].forEach(id =>
    $(id).addEventListener('input', () => stepErr('claimErr','')));
  $('claimSlot').addEventListener('change', () => stepErr('claimErr',''));
  $('claimClub').addEventListener('input', () => stepErr('clubErr',''));

  $('claimUserCambiar').addEventListener('click', () => {
    $('claimUser').classList.remove('hidden');
    $('claimUserAyuda').classList.remove('hidden');
    $('claimUserCambiar').classList.add('hidden');
    $('claimUser').focus();
  });

  $('doClaimNext').addEventListener('click', () => guard(async () => {
    const slot  = +$('claimSlot').value;
    const owner = $('claimOwner').value.trim();
    const user  = $('claimUser').value.trim();
    const pass  = $('claimPass').value;
    const join  = $('claimJoin').value.trim();
    stepErr('claimErr','');
    if(!slot)  { stepErr('claimErr','Elige una plaza.'); return; }
    if(!owner) { stepErr('claimErr','Pon tu nombre: es como te verán los demás.'); return; }
    if(!user)  { stepErr('claimErr','De tu nombre no sale un usuario válido. Pulsa «cambiar» y escribe uno.'); return; }
    if(!pass)  { stepErr('claimErr','Elige una contraseña.'); return; }
    if(!join)  { stepErr('claimErr','Falta el código de la liga. Pídeselo a la organización.'); return; }
    const malC = DB.revisaClave(pass);
    if(malC){ stepErr('claimErr', malC); return; }

    // Se comprueba el código y el usuario AQUÍ, antes de que nadie se ponga a
    // diseñar un escudo. Decirle lo del código al final, después del trabajo
    // bonito, es la peor forma de dar un error.
    $('doClaimNext').disabled = true;
    try{
      const mal = await DB.compruebaAlta(user, join);
      if(mal){ stepErr('claimErr', mal); return; }
    }catch(err){
      stepErr('claimErr', err.message); return;
    }finally{ $('doClaimNext').disabled = false; }

    alta = { slot, owner, user, pass, join };
    stepErr('clubErr','');
    showStep('stepClub');
    if(!selectorAlta){
      selectorAlta = montarSelectorEscudo($('claimEscudo'), ESC.sugerir(owner));
      $('claimClub').addEventListener('input', () => selectorAlta.iniciales($('claimClub').value));
    }else{
      selectorAlta.iniciales($('claimClub').value || owner);
    }
  }));
  $('clubVolver').addEventListener('click', () => { stepErr('claimErr',''); showStep('stepClaim'); });
  $('goSignIn').addEventListener('click', () => { stepErr('signInErr',''); showStep('stepSignIn'); });
  $('goAdmin').addEventListener('click', () => { stepErr('adminErr',''); showStep('stepAdmin'); });
  document.querySelectorAll('.backWelcome').forEach(b => b.addEventListener('click', () => showStep('stepWelcome')));

  // ---- paso 2: el club, y aquí sí se crea todo de una vez ----
  $('doClaim').addEventListener('click', () => guard(async () => {
    if(!alta){ showStep('stepClaim'); return; }
    const club = $('claimClub').value.trim();
    stepErr('clubErr','');
    if(!club){ stepErr('clubErr','Tu club necesita un nombre.'); return; }
    $('doClaim').disabled = true;
    try{
      // Una sola llamada al final. La cuenta no existe hasta aquí, así que
      // dejarlo a medias no deja nada suelto que arreglar después.
      await DB.claim(alta.slot, club, alta.owner, alta.user, alta.pass, alta.join,
                     selectorAlta ? selectorAlta.valor() : null);
      alta = null;
      hideAuth();
      await boot();
      toast('Plaza fichada. Ya puedes poner tu once', 'good');
    }catch(err){
      /* Hay dos fallos que no se pueden arreglar desde aquí, porque lo que
         hay que cambiar está en el paso 1:

         · la plaza, si otro la ha cogido mientras elegías escudo;
         · el usuario, si otro se ha quedado con el mismo. Y esto pasa más de
           lo que parece: el usuario se propone a partir del nombre, así que
           dos amigos que se llamen Javier reciben los dos «javier». Con diez
           personas entrando a la vez desde el mismo mensaje, es cuestión de
           minutos.

         En los dos casos se vuelve al paso 1 con el aviso puesto. Dejar el
         error aquí sería un callejón sin salida: el campo que hay que
         corregir no está en esta pantalla. */
      const esDePaso1 = /plaza|usuario/i.test(err.message || '');
      if(!esDePaso1){ stepErr('clubErr', err.message); return; }
      stepErr('claimErr', err.message);
      showStep('stepClaim');
      if(/usuario/i.test(err.message)){
        // Y se abre el campo, que viene plegado: si no, le estás diciendo que
        // cambie algo que no puede ni ver.
        $('claimUser').classList.remove('hidden');
        $('claimUserAyuda').classList.remove('hidden');
        $('claimUserCambiar').classList.add('hidden');
        $('claimUser').dataset.tocado = '1';
        $('claimUser').focus();
        $('claimUser').select();
      }else{
        await fillFreeSlots();
      }
    }finally{ $('doClaim').disabled = false; }
  }));

  $('doSignIn').addEventListener('click', () => guard(async () => {
    const user = $('signInUser').value.trim();
    const pass = $('signInPass').value;
    stepErr('signInErr','');
    if(!user){ stepErr('signInErr','Escribe tu usuario.'); return; }
    if(!pass){ stepErr('signInErr','Escribe tu contraseña.'); return; }
    $('doSignIn').disabled = true;
    try{
      await DB.signIn(user, pass);
      hideAuth();
      await boot();
    }catch(err){ stepErr('signInErr', err.message); }
    finally{ $('doSignIn').disabled = false; }
  }));

  // Entrar con Enter desde cualquiera de los dos campos: en el móvil el teclado
  // ofrece «ir» y es lo que se pulsa.
  ['signInUser','signInPass'].forEach(id => $(id).addEventListener('keydown', e => {
    if(e.key === 'Enter') $('doSignIn').click();
  }));

  $('doAdmin').addEventListener('click', () => guard(async () => {
    stepErr('adminErr','');
    if(!(await DB.session())){
      stepErr('adminErr','Entra primero con tu código de manager.');
      return;
    }
    const ok = await DB.claimAdmin($('adminCode').value.trim());
    if(!ok){ stepErr('adminErr','Ese código de dirección no es válido.'); return; }
    toast('Panel de dirección activado', 'good');
    hideAuth();
    await boot();
  }));

  $('gearBtn').addEventListener('click', () => {
    if(S.isAdmin){ switchView('panel'); return; }
    stepErr('adminErr','');
    showStep('stepAdmin');
  });
}

/* ---------------------------------------------------------------- arranque */
async function boot(){
  $('hdrSub').textContent = 'Cargando…';
  const snap = await DB.bootstrap();

  // Una sesión sin plaza y sin dirección viene de un alta que se quedó a
  // medias: la cuenta se creó pero no llegó a atarse a ninguna plaza. Dejar
  // entrar así es lo peor de los dos mundos, porque el juego se ve vacío, no
  // se puede alinear, y encima parece que estás dentro. Fuera la sesión y a
  // empezar otra vez, que es lo único que arregla eso.
  if(!snap.me && !snap.isAdmin){
    await DB.signOut();
    Object.assign(S, snap, { me:null, isAdmin:false });
    await fillFreeSlots();
    showStep('stepWelcome');
    $('hdrSub').textContent = lemaLiga();
    toast('Esa cuenta no llegó a fichar plaza. Empieza otra vez por «Es mi primera vez».', 'bad');
    return;
  }

  Object.assign(S, snap);
  S.cache = {};
  refCache = {}; partidosCache = {};
  S.viewJornada = clamp(S.league.current_jornada);
  S.plantillaJornada = clamp(S.league.current_jornada);
  S.draft = null;

  const [st, fm, je, tmp] = await Promise.all([
    DB.standings(), DB.form(),
    // Si esto falla no se cae el juego: se pierde la cuenta atrás, nada más.
    // El cierre de verdad lo aplica la base de datos, no esta consulta.
    DB.jornadaEstado(clamp(S.league.current_jornada)).catch(() => null),
    // Tampoco: sin esto la lista de elegir jugador sale sin números, que es
    // como estaba antes. No es motivo para no dejar alinear.
    DB.seasonStats ? DB.seasonStats().catch(() => []) : Promise.resolve([])
  ]);
  S.temporada = {};
  (tmp || []).forEach(r => { S.temporada[r.club_player_id] = r; });
  S.jEstado = je;
  S.standings = st;
  S.form = {};
  fm.forEach(r => { (S.form[r.manager_id] = S.form[r.manager_id] || []).push(r.res); });

  $('panelTab').classList.toggle('hidden', !S.isAdmin);
  $('gearBtn').classList.toggle('on', S.isAdmin);
  renderAll();
  escucharCambios();
}

/* ------------------------------------------------------- AVISO EN VIVO
   Doce personas mirando la misma jornada tienen que verla moverse sin darle a
   recargar. Llega un aviso que solo dice «algo ha cambiado» y se vuelve a
   pedir todo por los caminos normales, que respetan los permisos: así la
   alineación a ciegas sigue a ciegas.

   Con dos cuidados, porque refrescar a destiempo es peor que no refrescar:

     · Si estás escribiendo —el foco en un campo— o estás en el panel de
       dirección metiendo datos, no se toca nada. Sale un aviso que pulsas
       cuando te venga bien.
     · Tu alineación a medio hacer se conserva, y la jornada que estabas
       mirando también: refrescar no te devuelve a la jornada actual.          */
let avisoPend = null, avisoTimer = null, canalVivo = null;

function escucharCambios(){
  if(canalVivo || !DB.onChange) return;
  canalVivo = DB.onChange(motivo => {
    clearTimeout(avisoTimer);
    avisoPend = motivo;
    avisoTimer = setTimeout(aplicarAviso, 900);
  });
}

function escribiendoAhora(){
  const el = document.activeElement;
  return !!(el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName));
}

async function aplicarAviso(){
  if(!avisoPend) return;
  if(escribiendoAhora() || S.view === 'panel'){ pintarAvisoPendiente(); return; }
  const motivo = avisoPend;
  avisoPend = null;
  try{ await refrescarEnVivo(); }
  catch(e){ return; }
  destellar(motivo);
}

// Como boot(), pero sin llevarse por delante lo que estabas haciendo.
async function refrescarEnVivo(){
  const seq = newRender();
  const vj = S.viewJornada, pj = S.plantillaJornada, draft = S.draft;
  const abiertaAntes = jornadaOpen();

  const snap = await DB.bootstrap();
  if(stale(seq)) return;
  Object.assign(S, snap);
  S.cache = {};
  S.viewJornada = clamp(vj);
  S.plantillaJornada = clamp(pj);
  S.draft = draft && draft.jornada === S.plantillaJornada ? draft : null;

  const [st, fm] = await Promise.all([DB.standings(), DB.form()]);
  if(stale(seq)) return;
  S.standings = st;
  S.form = {};
  fm.forEach(r => { (S.form[r.manager_id] = S.form[r.manager_id] || []).push(r.res); });

  $('panelTab').classList.toggle('hidden', !S.isAdmin);
  $('gearBtn').classList.toggle('on', S.isAdmin);
  renderAll();

  // Si te cierran la jornada con cambios sin guardar, mejor decirlo que
  // dejarte pulsar Guardar contra una puerta cerrada.
  if(abiertaAntes && !jornadaOpen() && draft && draft.dirty){
    toast('La organización ha cerrado la jornada. Tus últimos cambios no se han guardado.', 'bad');
  }
}

function pintarAvisoPendiente(){
  if($('avisoVivo')) return;
  const b = document.createElement('button');
  b.id = 'avisoVivo';
  b.className = 'aviso-vivo';
  b.textContent = 'Hay datos nuevos · actualizar';
  b.addEventListener('click', () => guard(async () => {
    b.remove();
    avisoPend = null;
    await refrescarEnVivo();
  }));
  document.body.appendChild(b);
}

function destellar(motivo){
  const pill = $('hdrJornada');
  if(!pill) return;
  pill.classList.add('late');
  pill.title = 'Actualizado: ' + motivo;
  setTimeout(() => pill.classList.remove('late'), 1200);
}

async function jornadaData(j){
  if(S.cache[j]) return S.cache[j];
  // Los partidos entran aquí porque sin ellos no se puede decir si un jugador
  // no ha puntuado o es que todavía no ha jugado. Ver `estadoDelClub`.
  const [results, lineups, clubStats, playerStats, partidos] = await Promise.all([
    DB.results(j), DB.lineups(j), DB.clubStats(j), DB.playerStats(j),
    DB.matchesOfJornada(j).catch(() => [])
  ]);
  // por ficha de jugador: una sola entrada aunque lo hayan elegido varios
  const byPlayer = {};
  playerStats.forEach(r => { byPlayer[r.club_player_id] = r; });
  S.cache[j] = { results, lineups, clubStats, playerStats, byPlayer, partidos };
  return S.cache[j];
}
function invalidate(j){ if(j === undefined) S.cache = {}; else delete S.cache[j]; }

/* ---------------------------------------------------------------- navegación */
function switchView(name){
  // El reglamento ya no es pestaña, así que hay que saber de dónde venías
  // para que «Volver» te devuelva ahí y no siempre a Inicio.
  if(name !== S.view) S.viewPrev = S.view || 'inicio';
  S.view = name;
  document.querySelectorAll('nav.tabs button').forEach(b => b.classList.toggle('active', b.dataset.view === name));
  $('helpBtn').classList.toggle('on', name === 'reglas');
  $('hdrCrest').classList.toggle('on', name === 'cuenta');
  document.body.classList.toggle('vista-jornada', name === 'jornada');
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  const el = $('view-' + name);
  if(el) el.classList.add('active');
  desplazar(null, 0);
  renderAll();
  // Si el aviso se quedó esperando porque estabas en el panel, ahora ya cabe.
  if(avisoPend && name !== 'panel'){
    const b = $('avisoVivo'); if(b) b.remove();
    aplicarAviso();
  }
}

function renderHeader(){
  const j = clamp(S.league.current_jornada);
  $('hdrJornada').textContent = `Jornada ${j}` + (S.league.lineups_locked ? ' · cerrada' : '');
  const st = S.me ? S.standings.find(s => s.manager_id === S.me.id) : null;
  $('hdrSub').textContent = S.me
    ? `${S.me.club_name} · ${st && st.pj ? st.rank + 'º con ' + st.pts + ' pts' : 'sin jugar todavía'}`
    : lemaLiga();

  // Con plaza fichada manda tu escudo; sin ella se queda el balón de la liga.
  const hc = $('hdrCrest');
  hc.classList.toggle('con-escudo', !!S.me);
  hc.innerHTML = S.me ? ESC.escudoDe(S.me, { clase:'esc-mini' }) : '⚽';

  pintarPie();
  // Solo con la sesión puesta: con el acceso delante lo que toca es entrar.
  pintarInstalar();

  const b = $('globalBanner');
  const e = S.jEstado || {};
  const cierre = e.cierre ? new Date(e.cierre) : null;
  const cerrada = S.league.lineups_locked || e.cerrada;

  if(cerrada){
    b.innerHTML = `<div class="banner locked banner-cerrada">🔒 <span><strong>Jornada ${j} cerrada.</strong>
      Las alineaciones ya no se pueden cambiar y se han destapado todos los onces.</span></div>`;
  }else if(cierre){
    // Sin la coletilla de que nadie ve el once de nadie. Es verdad y es
    // importante la primera vez, pero leerla cada semana es ruido: vive en el
    // reglamento. Aquí se quedan los dos datos que sirven —hasta cuándo y
    // cómo llegar— porque el aviso sale en todas las pantallas y el que lo
    // lee el viernes por la tarde lo que necesita es el atajo.
    b.innerHTML = `<div class="banner locked">✍️ <span><strong>Jornada ${j} abierta.</strong>
      Cierre: <strong class="cuenta" id="hastaCierre">${fechaCierre(cierre)}</strong>.</span>${
      S.me ? '<button type="button" class="banner-ir" id="irAlinear">Mi once →</button>' : ''}</div>`;
    marcarCuentaAtras(cierre);
  }else{
    b.innerHTML = `<div class="banner locked">✍️ <span><strong>Jornada ${j} abierta.</strong>
      Todavía sin fecha de cierre.</span>${
      S.me ? '<button type="button" class="banner-ir" id="irAlinear">Mi once →</button>' : ''}</div>`;
  }
  const ir = $('irAlinear');
  if(ir) ir.addEventListener('click', () => switchView('plantilla'));
  pintarClubesFuera();
}

/* ============================================================
   «PONLO EN TU PANTALLA DE INICIO»
   ============================================================
   Miguel mandó el enlace al grupo y se encontró con lo de siempre: él no sabe
   qué móvil tiene cada uno, los pasos no son los mismos en iPhone que en
   Android, y **si tocas el enlace desde WhatsApp se abre dentro de WhatsApp**,
   donde no existe la opción de instalar. Eso le iba a pasar a los cinco y le
   convertía a él en el servicio técnico.

   Así que lo explica el propio juego, con los pasos del móvil que lo está
   abriendo. Tres reglas para que no sea una molestia:

   - **No sale si ya está instalado.** Se mira si abre en modo aplicación.
   - **No sale en ordenador.** Ahí no hay pantalla de inicio que valga.
   - **Si dices que no, no vuelve a salir.** Guardado en el propio móvil.

   De la detección de navegadores dentro de otras apps no me fío: WhatsApp en
   iPhone se presenta casi igual que Safari. Por eso en iPhone no se adivina:
   se dan los pasos **y** se avisa de que si no aparece esa opción es que está
   abierto dentro de otra aplicación. Vale para los dos casos sin acertar
   ninguno a ciegas.                                                        */
const INSTALAR_DICHO_QUE_NO = 'liga-dono-instalar-no';

function yaEstaInstalado(){
  return window.matchMedia?.('(display-mode: standalone)').matches
      || navigator.standalone === true;
}
function dijoQueNo(){
  // En navegación privada esto revienta, y entonces se trata como un «no lo
  // ha dicho»: enseñar la barra de más es mejor que fallar al arrancar.
  try { return localStorage.getItem(INSTALAR_DICHO_QUE_NO) === '1'; }
  catch(e){ return false; }
}
function apuntarQueNo(){
  try { localStorage.setItem(INSTALAR_DICHO_QUE_NO, '1'); } catch(e){}
}

let instalarPrompt = null;   // lo que ofrece Android para instalar de un toque
addEventListener('beforeinstallprompt', ev => {
  ev.preventDefault();
  instalarPrompt = ev;
  pintarInstalar();
});
addEventListener('appinstalled', () => {
  instalarPrompt = null;
  $('instalarBarra')?.classList.add('hidden');
});

function pintarInstalar(){
  const caja = $('instalarBarra');
  if(!caja) return;
  const ua = navigator.userAgent || '';
  const esIOS = /iphone|ipad|ipod/i.test(ua)
             || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);   // iPad moderno
  const esAndroid = /android/i.test(ua);

  if(yaEstaInstalado() || dijoQueNo() || (!esIOS && !esAndroid)){
    caja.classList.add('hidden');
    return;
  }

  let pasos;
  if(esIOS){
    pasos = `Dale a <strong>Compartir</strong> <span class="ins-ico">↑</span> y baja hasta
      <strong>«Añadir a pantalla de inicio»</strong>.
      <span class="ins-nota">¿No te aparece? Entonces lo has abierto dentro de otra app
      (WhatsApp, Instagram…). Ábrelo en Safari y vuelve a probar.</span>`;
  }else if(instalarPrompt){
    pasos = `Un toque y lo tienes con su icono, sin barra de navegador.`;
  }else{
    pasos = `Abre el menú <strong>⋮</strong> de arriba a la derecha y elige
      <strong>«Instalar aplicación»</strong>.
      <span class="ins-nota">¿No te aparece? Entonces lo has abierto dentro de otra app
      (WhatsApp, Instagram…). Ábrelo en Chrome y vuelve a probar.</span>`;
  }

  caja.innerHTML = `<div class="ins-txt"><strong>Ponlo en tu pantalla de inicio</strong>
      <span class="ins-pasos">${pasos}</span></div>
    <div class="ins-botones">
      ${instalarPrompt ? '<button type="button" class="ins-si" id="insInstalar">Instalar</button>' : ''}
      <button type="button" class="ins-no" id="insNo">Ahora no</button>
    </div>`;
  caja.classList.remove('hidden');

  $('insNo').addEventListener('click', () => {
    apuntarQueNo();
    caja.classList.add('hidden');
  });
  const si = $('insInstalar');
  if(si) si.addEventListener('click', async () => {
    const p = instalarPrompt;
    instalarPrompt = null;
    caja.classList.add('hidden');
    try { await p.prompt(); } catch(e){}
  });
}

/* El pie: qué versión llevas puesta y cómo traerte la nueva.
   Puesto en la pantalla de inicio, el juego abre sin barra de navegador, y
   entonces **no hay botón de recargar ni tirar hacia abajo**. Si a alguien se
   le queda pegada una versión vieja, se queda sin salida: ya pasó una vez con
   un manager que creó dos cuentas a medias porque su móvil seguía con el
   JavaScript viejo hablando con la base nueva.

   Por eso el pie dice la versión y se puede tocar para recargar. No es
   decoración: es la única salida que queda en modo aplicación. Y recarga con
   la hora pegada a la dirección, que es lo que obliga al móvil a ir a buscar
   la página de verdad en vez de darte la que tenía guardada. */
function versionPuesta(){
  const src = document.querySelector('script[src*="app.js"]')?.getAttribute('src') || '';
  return (src.match(/v=(\d+)/) || [])[1] || '';
}
function pintarPie(){
  const v = versionPuesta();
  const recarga = id =>
    `<button type="button" class="foot-recargar" id="${id}">Recargar</button>`;
  const version = v ? ` · <span class="foot-ver">versión ${esc(v)}</span>` : '';
  const alPulsar = id => {
    const b = $(id);
    if(b) b.addEventListener('click', () =>
      location.replace(location.pathname + '?r=' + Date.now()));
  };

  const pie = $('footNote');
  if(pie){
    pie.innerHTML = `${S.isAdmin ? 'Modo dirección activo' : 'Liga Dono'}${version} · ${recarga('recargarBtn')}`;
    alPulsar('recargarBtn');
  }
  // Y la copia de dentro del acceso, que es donde el pie de verdad no llega.
  const gp = $('gatePie');
  if(gp){
    gp.innerHTML = `${version.replace(/^ · /, '')} · ${recarga('recargarGate')}`;
    gp.classList.remove('hidden');
    alPulsar('recargarGate');
  }
}

const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const MESES = ['enero','febrero','marzo','abril','mayo','junio',
               'julio','agosto','septiembre','octubre','noviembre','diciembre'];

// La hora del cierre, escrita como la diría una persona.
//
// El mes va siempre. Sin él ponía «el viernes 9», y con la liga empezando en
// octubre nadie sabía si ese 9 era de este mes o del siguiente. «Hoy» y
// «mañana» se quedan sin fecha porque ahí no hay nada que confundir.
function fechaCierre(d){
  const hoy = new Date();
  const mismoDia = d.toDateString() === hoy.toDateString();
  const hora = d.toLocaleTimeString('es-ES', {hour:'2-digit', minute:'2-digit'});
  if(mismoDia) return `hoy a las ${hora}`;
  const manana = new Date(hoy); manana.setDate(hoy.getDate() + 1);
  if(d.toDateString() === manana.toDateString()) return `mañana a las ${hora}`;
  return `el ${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]} a las ${hora}`;
}

// Las últimas horas se avisan con color, que es cuando la gente se despista.
// No hay reloj corriendo a propósito: un contador de segundos en pantalla
// gasta batería y no aporta nada cuando faltan dos días.
function marcarCuentaAtras(cierre){
  const el = $('hastaCierre');
  if(!el) return;
  const horas = (cierre - Date.now()) / 3600000;
  el.classList.toggle('urge', horas <= 3);
  el.classList.toggle('pronto', horas > 3 && horas <= 24);
}

// Los clubes que se han sacado de la jornada, avisados arriba del todo para
// que nadie se entere después de haber alineado.
function pintarClubesFuera(){
  const fuera = (S.jEstado && S.jEstado.clubes_fuera) || [];
  const b = $('globalBanner');
  if(!fuera.length || !b) return;
  b.insertAdjacentHTML('beforeend', `<div class="banner warn">⚠️ <span>
    <strong>Fuera de esta jornada:</strong> ${fuera.map(c =>
      `${esc(c.club)}${c.motivo ? ' <span class="club-tag">(' + esc(c.motivo) + ')</span>' : ''}`
    ).join(' · ')}. Sus jugadores no puntúan y no se pueden elegir.</span></div>`);
}

function renderAll(){
  if(!S.league) return;
  renderHeader();
  switch(S.view){
    case 'inicio':        renderInicio(); break;
    case 'plantilla':     renderPlantilla(); break;
    case 'jornada':       renderJornada(); break;
    // Clasificación lleva dentro las dos caras de la misma pregunta —cómo va
    // la liga—, así que solo se pinta la que se está mirando.
    case 'clasificacion':
      if(S.clasSec === 'playoffs') renderPlayoffs(); else renderClasificacion();
      break;
    case 'panel':         renderPanel(); break;
    case 'cuenta':        pintarCuenta(); break;
  }
}

/* ============================================================
   BLOQUES DE MARCADOR
   ============================================================ */
/* ============================================================
   TÚ SIEMPRE A LA IZQUIERDA, EN TU CRUCE
   ============================================================
   Lo pidió Miguel el 9/12: en tu propio enfrentamiento te sales tú a la
   izquierda, juegues en casa o fuera. Leerlo siempre igual es más cómodo y
   en la liga regular ser local no da ninguna ventaja.

   Pero entonces **la posición deja de significar «local»**, y en el playoff
   eso sí importa: ahí el local se lleva un plus en cada categoría y gana los
   empates. Así que quién juega en casa pasa a decirse con una etiqueta en
   vez de deducirse del sitio. Los cruces de los demás no se tocan: ahí no
   hay un «tú» y manda el local, como siempre.                             */
function vistaDelCruce(fr){
  const voltear = !!(S.me && fr.away_id === S.me.id);
  return {
    voltear,
    izqId:  voltear ? fr.away_id  : fr.home_id,
    derId:  voltear ? fr.home_id  : fr.away_id,
    subIzq: voltear ? fr.sub_away : fr.sub_home,
    subDer: voltear ? fr.sub_home : fr.sub_away,
    ptsIzq: voltear ? fr.pts_away : fr.pts_home,
    ptsDer: voltear ? fr.pts_home : fr.pts_away,
    kIzq: c => voltear ? c.a : c.h,
    kDer: c => voltear ? c.h : c.a
  };
}

/* ============================================================
   EL ENFRENTAMIENTO POR CATEGORÍAS
   ============================================================
   Una fila por categoría: tu cifra, el nombre, la suya, y debajo una barra
   que las dos comparten. La barra había estado y se quitó el 9/12 con el
   argumento de Pascual: ganar 18-17 vale lo mismo que ganar 18-0, así que
   daba peso a una diferencia que no cuenta. Vuelve ahora **con ese
   argumento intacto**: el punto lo sigue adjudicando la cuenta y nunca el
   ancho, y por eso el check es lo único que dice quién ganó. Lo que la barra
   añade es lo otro que preguntaba Miguel —si fue ajustado o una paliza—,
   que con dos números sueltos no se ve: 865-854 y 14-7 se leían igual.

   Cuidado con el orden de los lados: tú siempre a la izquierda, juegues en
   casa o fuera, y **nunca cambia según quién vaya ganando**. Quién es local
   lo dice la etiqueta «casa», que en el playoff decide los empates.         */

// El valor de una categoría SIN convertirlo a cero por las bravas. null, una
// cadena vacía o cualquier cosa no finita significan «no lo sé», que no es
// lo mismo que un cero: el cero es un dato y se enseña como tal.
function valorCat(fr, campo){
  const x = fr[campo];
  if(x === null || x === undefined || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

function catsFrom(fr, v){
  const vv = v || vistaDelCruce(fr);
  return CATS.map(c => {
    const va = valorCat(fr, vv.kIzq(c)), vb = valorCat(fr, vv.kDer(c));
    // La misma cuenta de siempre. Si falta un lado no se adjudica nada: dar
    // la categoría por perdida porque un dato no ha llegado sería inventarse
    // un resultado.
    const winner = (va === null || vb === null) ? null
      : (va > vb ? 'a' : (vb > va ? 'b' : 'tie'));
    return { ...c, va, vb, winner };
  });
}

/* El ancho del trozo izquierdo, en tanto por ciento y con todos sus
   decimales: aquí no se redondea nada, que lo pinte el navegador. Devuelve
   null cuando no hay dos cantidades que repartir, y entonces la fila enseña
   la pista vacía en vez de inventarse un reparto. */
function anchoIzq(va, vb){
  if(va === null || vb === null) return null;
  if(va < 0 || vb < 0) return null;          // negativos: cifras sí, barra no
  const total = va + vb;
  if(!(total > 0)) return null;              // 0-0 de verdad: pista sin relleno
  return (100 * va / total) + '%';
}

const TIC_SVG = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" '
  + 'focusable="false"><path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke="currentColor" '
  + 'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';






/* ============================================================
   DE QUÉ JUGADOR SALE CADA CATEGORÍA
   ============================================================
   Hasta ahora, para saber por qué habías perdido los goles había que bajar
   hasta dos tablas de once filas cada una y cruzarlas a ojo. Lo señaló
   Pascual: la pantalla tenía los datos, pero la interpretación la ponías tú.

   Y resuelve de paso una confusión que él también señaló. El número que sale
   al lado de «Goles» no son goles: es el valor ya ponderado, y el gol de un
   defensa cuenta 2. Quien ve un 2 habiendo marcado uno piensa que hay un
   error de cuentas. Aquí se ve la cuenta entera —«1 gol × 2»— sin tener que
   ir al reglamento.

   Por eso esto y la tabla simplificada salieron juntas: quitarle a la fila la
   barra y dejar los números solos, sin poder abrirlos, habría hecho que se
   parecieran todavía más a goles de verdad.                                */
function explicaAporte(key, slot, ps, cs){
  const pos = slot.pos, n = x => x || 0;
  if(key === 'goles'){
    const g = n(ps.goals); if(!g) return null;
    const m = MULT.goles[pos] || 1;
    return `${g} ${g === 1 ? 'gol' : 'goles'}${m > 1 ? ` × ${m}` : ''}`;
  }
  if(key === 'asistencias'){
    const a = n(ps.assists); if(!a) return null;
    return `${a} ${a === 1 ? 'asistencia' : 'asistencias'}`;
  }
  if(key === 'tarjetas'){
    const y = n(ps.yellow), r = n(ps.red); if(!y && !r) return null;
    const t = [];
    if(y) t.push(`${y} amarilla${y === 1 ? '' : 's'}`);
    if(r) t.push(`${r} roja${r === 1 ? '' : 's'} × 3`);
    return t.join(' · ');
  }
  if(key === 'ptsEquipo'){
    const p = cs ? n(cs.team_points) : 0; if(!p) return null;
    return p === 3 ? 'su club ganó · 3' : 'su club empató · 1';
  }
  if(key === 'porteria0'){
    if(!(cs && cs.clean_sheet)) return null;
    const m = MULT.porteria0[pos] || 0; if(!m) return null;
    return `portería a 0 × ${m}`;
  }
  if(key === 'faltas'){
    const f = n(ps.fouls); if(!f) return null;
    return `${f} ${f === 1 ? 'falta' : 'faltas'}`;
  }
  if(key === 'minutos'){
    const m = n(ps.minutes); if(!m) return null;
    return `${m} minutos`;
  }
  if(key === 'tiros'){
    const t = n(ps.shots); if(!t) return null;
    const m = MULT.tiros[pos] || 1;
    return `${t} ${t === 1 ? 'tiro' : 'tiros'}${m > 1 ? ` × ${m}` : ''}`;
  }
  return null;
}

// Quién puso algo en esa categoría, de más a menos. Devuelve null si el once
// de ese manager no está a la vista: con la jornada abierta solo ves el tuyo,
// y esta pantalla no es sitio para saltarse eso.
function aportantes(fr, managerId, key){
  const cache = S.cache[fr.jornada] || {};
  const lu = (cache.lineups || []).find(l => l.manager_id === managerId);
  if(!lu) return null;
  return [...(lu.lineup_slots || [])]
    .map(s => {
      const ps = (cache.byPlayer || {})[s.club_player_id] || {};
      const cs = (cache.clubStats || []).find(c => c.club_id === s.club_id);
      return { slot: s, valor: aporteDe(s, ps, cs, fr.jornada)[key],
               texto: explicaAporte(key, s, ps, cs) };
    })
    .filter(x => x.valor)
    .sort((a, b) => b.valor - a.valor);
}

function ladoAportantesHtml(fr, managerId, key){
  const lista = aportantes(fr, managerId, key);
  const club = esc(mgr(managerId).club_name);
  if(lista === null){
    return `<div class="apo-lado"><div class="apo-club">${club}</div>
      <p class="apo-vacio">Se verá al cerrarse la jornada.</p></div>`;
  }
  if(!lista.length){
    return `<div class="apo-lado"><div class="apo-club">${club}</div>
      <p class="apo-vacio">Nadie sumó aquí.</p></div>`;
  }
  return `<div class="apo-lado"><div class="apo-club">${club}</div>
    ${lista.map(x => `<div class="apo-fila">
      <span class="apo-txt"><span class="apo-nom">${esc(x.slot.player_name || '—')}</span>
        <span class="apo-sub">${esc(capital(POS_UNO[x.slot.pos] || x.slot.pos))}${
          x.texto ? ' · ' + esc(x.texto) : ''}</span></span>
      <span class="apo-val num">${x.valor}</span>
    </div>`).join('')}</div>`;
}

/* ============================================================
   TRES COSAS QUE SE DECÍAN IGUAL
   ============================================================
   `club_stats.played` vale false por dos motivos muy distintos: porque el
   partido se ha sacado de la jornada, y porque todavía no se ha jugado. El
   ciclo rellena esa tabla en cada vuelta con los partidos terminados hasta
   ese momento, así que a mitad de jornada casi todos los clubes están a
   false. El juego decía «no jugó» de todos ellos y apagaba la fila: el 5/12,
   con tres de diez partidos jugados, eran entre siete y nueve de los once
   jugadores de cada manager. A quien mira el sábado por la noche eso le dice
   que le han dejado tirado medio equipo cuando en realidad juega el domingo.

   El estado de verdad sale de los partidos de la jornada, que el juego ya
   tiene cargados. Esto NO cambia ninguna cuenta: los subpuntos se siguen
   calculando igual, con `played`, que es lo mismo que hace la base de datos.
   Lo único que cambia es lo que se lee.                                    */
const DIA_LARGO = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

// «juega sáb 5 dic 18:30» tiene dos problemas y los dos se vieron en el móvil
// de Miguel: ocupa tanto que parte la línea en dos con los clubes de nombre
// largo, y dentro de una misma jornada la fecha sobra, porque todo cae en la
// misma semana. Con «hoy», «mañana» y el día de la semana cabe de sobra y se
// lee antes. La fecha entera solo vuelve si el partido está a más de una
// semana, que es cuando sí hace falta.
function cuandoJuega(p){
  if(!p || !p.comienza) return 'por jugar';
  const d = new Date(p.comienza);
  const hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const dia = new Date(d);  dia.setHours(0, 0, 0, 0);
  const dias = Math.round((dia - hoy) / 86400000);
  if(dias === 0) return `hoy ${hora}`;
  if(dias === 1) return `mañana ${hora}`;
  if(dias > 1 && dias < 7) return `${DIA_CORTO[d.getDay()]} ${hora}`;
  return `${d.getDate()} ${MES_CORTO[d.getMonth()]} ${hora}`;
}

// Devuelve en qué punto está el club dentro de la jornada. `clase` es para el
// CSS y `texto` es lo que se lee debajo del nombre; vacío significa que no hay
// nada que explicar porque su partido ya está contado.
function estadoDelClub(clubId, partidos){
  if(!clubId) return { clase: '', corto: '', largo: '' };
  // Si la lista de partidos no ha llegado no se sabe nada, y lo que no se sabe
  // no se dice: sin esto, un fallo al pedirla marcaría a los once con «no
  // juega esta jornada», que es peor que el fallo que se vino a arreglar.
  if(!partidos || !partidos.length) return { clase: '', corto: '', largo: '' };
  const p = partidos.find(x => x.local_club === clubId || x.visitante_club === clubId);
  if(!p)          return { clase: 'fuera', corto: 'no cuenta', largo: 'no juega esta jornada' };
  if(p.excluido)  return { clase: 'fuera', corto: 'no cuenta',
                           largo: p.motivo || 'partido fuera de la jornada' };
  if(p.estado !== 'Finished'){
    // Un partido empezado no «juega sáb 5 dic 18:30»: se está jugando. Lo
    // vio Miguel el 5/12 con el Villarreal en marcha y su centrocampista
    // anunciado para una hora que ya había pasado.
    //
    // No se mira el estado que trae la API, se mira el reloj: ese estado
    // puede venir viejo —el calendario se refresca cada tanto, no en
    // directo— y entonces diría «sin empezar» de un partido en marcha. Pasadas
    // tres horas ya no se dice que se está jugando, porque ningún partido dura
    // tanto: si sigue sin constar terminado, es que faltan los datos.
    const desde = p.comienza ? (Date.now() - new Date(p.comienza)) / 3600000 : -1;
    if(desde >= 0 && desde < 3) return { clase: 'jugando',   corto: 'jugando',   largo: '' };
    if(desde >= 3)              return { clase: 'pendiente', corto: 'sin datos', largo: '' };
    return { clase: 'pendiente', corto: cuandoJuega(p), largo: '' };
  }
  if(!p.cargado)  return { clase: 'pendiente', corto: 'sin datos', largo: '' };
  return { clase: '', corto: '', largo: '' };
}

// Y lo mismo para el jugador. Si su club ya jugó y él no tiene minutos, es un
// cero definitivo y hay que decirlo: es justo lo que no se distinguía de un
// cero que todavía puede cambiar.
function estadoDelJugador(slot, ps, partidos){
  if(!partidos || !partidos.length) return { clase: '', corto: '', largo: '' };
  const e = estadoDelClub(slot.club_id, partidos);
  if(e.clase) return e;
  if(!(ps && ps.minutes)) return { clase: 'sin-minutos', corto: 'no jugó', largo: '' };
  return { clase: '', corto: '', largo: '' };
}

// Lo que hizo el jugador, en palabras. Antes era una ristra de iconos
// —«1⚽ 3🥅 90'»— que había que descifrar, y para saber de dónde salía cada
// número había que bajar a la tabla de ocho columnas. Ahora la fila lo dice y
// la tabla se queda para quien quiera la cuenta exacta.
//
// Solo lo que hizo de verdad: aquí no se pondera nada. La ponderación es cosa
// de las categorías y se ve al abrirlas.
function loQueHizo(slot, ps, cs, jornada){
  const n = x => x || 0, t = [];
  if(n(ps.goals))   t.push(`${ps.goals} ${ps.goals === 1 ? 'gol' : 'goles'}`);
  if(n(ps.assists)) t.push(`${ps.assists} ${ps.assists === 1 ? 'asistencia' : 'asistencias'}`);
  if(n(ps.red))         t.push('roja');
  else if(n(ps.yellow)) t.push(n(ps.yellow) === 1 ? 'amarilla' : `${ps.yellow} amarillas`);
  if(n(ps.shots))   t.push(`${ps.shots} ${ps.shots === 1 ? 'tiro' : 'tiros'}`);
  // La portería a cero solo se dice cuando de verdad la cobra. Desde que hay
  // que jugar 20 minutos para llevársela, un suplente que entró en el 80
  // habría salido aquí con «portería a 0» y un cero en la categoría: la fila
  // diciendo una cosa y la cuenta otra.
  if(aporteDe(slot, ps, cs, jornada).porteria0) t.push('portería a 0');
  if(n(ps.fouls))   t.push(`${ps.fouls} ${ps.fouls === 1 ? 'falta' : 'faltas'}`);
  return t.join(' · ');
}


/* ============================================================
   DE DÓNDE SALE CADA NÚMERO
   ============================================================
   La pregunta que genera todas las discusiones de un juego así es «¿por qué
   he sacado 0 en minutos?». Eso no se resuelve discutiendo: se enseña la
   cuenta, jugador a jugador, y se acabó.

   Los multiplicadores tienen que ser los mismos que aplica la base de datos:
   la vista slot_contrib, tal y como la dejó la migración 0011 (amarilla 1,
   roja 3). Si alguna vez dejan de serlo, el desglose no cuadraría con el total
   y sería peor que no tenerlo — así que se comprueba contra el resultado
   oficial y, si no cuadra, se dice en vez de enseñar una cuenta falsa.     */
const MULT = {
  goles:     {GK:2, DF:2, MF:1, FW:1},
  porteria0: {GK:3, DF:2, MF:1, FW:1},
  tiros:     {GK:3, DF:3, MF:2, FW:1}
};

// Desde qué jornada hace falta jugar para cobrar las dos categorías que son
// del club. Lo decide la liga, no el juego: una liga nueva empieza en 1 y la
// regla vale desde el primer día. En la nuestra vale 2, porque se decidió con
// la jornada 1 ya jugada.
const MIN_EQUIPO = 1;    // minutos para cobrar los puntos del equipo
const MIN_PORTERIA = 20; // minutos para cobrar la portería a cero
function reglaDeMinutos(jornada){
  const desde = (S.league && S.league.minutos_desde) || 1;
  return jornada >= desde;
}

// Lo que aporta un jugador en cada categoría. Si su club no jugó, nada: es la
// regla del reglamento y por eso se devuelve todo a cero en vez de omitirlo.
//
// Y desde la jornada que diga la liga, las dos categorías que salen del club
// —puntos por equipo y portería a cero— piden además que el jugador haya
// jugado. Sin eso, un lesionado en la grada las daba enteras: dos de ocho
// categorías, una cuarta parte del juego, cobradas sin pisar el campo.
//
// Esta cuenta tiene que dar lo mismo que `slot_contrib` en la base de datos.
// Si alguna vez dejan de coincidir, el desglose no cuadraría con el resultado
// oficial — y el juego lo dice en vez de enseñar una cuenta falsa.
function aporteDe(slot, ps, cs, jornada){
  const noJugo = slot.club_id && cs && cs.played === false;
  const z = k => noJugo ? 0 : k;
  const min = ps.minutes || 0;
  const rige = reglaDeMinutos(jornada);
  const puedeEquipo   = !rige || min >= MIN_EQUIPO;
  const puedePorteria = !rige || min >= MIN_PORTERIA;
  return {
    goles:       z((ps.goals   || 0) * (MULT.goles[slot.pos]     || 1)),
    asistencias: z(ps.assists  || 0),
    tarjetas:    z((ps.yellow  || 0) + 3 * (ps.red || 0)),
    ptsEquipo:   z(puedeEquipo && cs ? (cs.team_points || 0) : 0),
    porteria0:   z(puedePorteria && cs && cs.clean_sheet ? (MULT.porteria0[slot.pos] || 0) : 0),
    faltas:      z(ps.fouls    || 0),
    minutos:     z(min),
    tiros:       z((ps.shots   || 0) * (MULT.tiros[slot.pos]     || 1)),
    noJugo
  };
}


/* ============================================================
   INICIO
   ============================================================ */
async function renderInicio(){
  const seq = newRender();
  const hero = $('inicioHero'), last = $('inicioLast'), top = $('inicioTop');
  if(!S.me){
    hero.innerHTML = `<div class="hero"><div class="hero-top">
      <div class="crest-big">⚙</div>
      <div class="hero-id"><div class="hero-eyebrow">Modo dirección</div>
      <div class="hero-team">Sin club asignado</div>
      <div class="hero-owner">Esta cuenta no tiene plaza de manager en la liga.</div></div></div></div>`;
    last.innerHTML = '<p class="empty">Sin cruces propios.</p>';
  }else{
    hero.innerHTML = loadingHtml();
    last.innerHTML = loadingHtml();
    const j = clamp(S.league.current_jornada);
    const st = S.standings.find(s => s.manager_id === S.me.id) || {rank:'—', pts:0, pj:0, g:0, e:0, p:0, sub_f:0, sub_c:0};
    const data = await jornadaData(j);
  if(stale(seq)) return;
    const fr = data.results.find(r => r.home_id === S.me.id || r.away_id === S.me.id);
    const myLu = data.lineups.find(l => l.manager_id === S.me.id);
    const filled = myLu && (myLu.lineup_slots || []).some(s => s.club_player_id);

    const form = (S.form[S.me.id] || []).slice(-5);
    const dots = form.map(f => `<span class="dot ${f}">${f}</span>`).join('')
      + Array.from({length: Math.max(0, 5 - form.length)}, () => '<span class="dot none">·</span>').join('');

    let next = `<div class="next-strip"><span class="vs">Jornada ${j}</span><div class="rival">Descansas esta jornada</div></div>`;
    if(fr){
      const rivalId = fr.home_id === S.me.id ? fr.away_id : fr.home_id;
      const rst = S.standings.find(s => s.manager_id === rivalId) || {rank:'—', pts:0};
      let cta;
      if(!jornadaOpen())        cta = '<span class="badge soft">Jornada cerrada</span>';
      else if(!filled)          cta = '<button class="btn" id="heroLineup">Alinear mi once</button>';
      else if(!myLu.confirmed)  cta = '<span class="badge draw">Sin confirmar</span> <button class="btn ghost small" id="heroLineup">Revisar</button>';
      else                      cta = '<span class="badge win">Confirmada</span> <button class="btn ghost small" id="heroLineup">Ver</button>';
      next = `<div class="next-strip">
        <span class="vs">Jornada ${j} · te enfrentas a</span>
        <div class="rival">${esc(mgr(rivalId).club_name)}
          <small>${esc(mgr(rivalId).owner_name || 'plaza libre')} · ${rst.rank}º con ${rst.pts} pts</small></div>
        <div class="cta">${cta}</div></div>`;
    }

    hero.innerHTML = `<div class="hero">
      <div class="hero-top">
        ${ESC.escudoDe(S.me, { clase:'esc-hero' })}
        <div class="hero-id">
          <div class="hero-eyebrow">Tu club</div>
          <div class="hero-team">${esc(S.me.club_name)}</div>
          <div class="hero-owner">Manager: ${esc(S.me.owner_name || '—')}</div>
        </div>
        <div class="hero-rank"><div class="pos">${st.rank}º</div>
          <div class="lbl">${st.pj ? 'en la tabla' : 'de salida'}</div></div>
      </div>
      ${next}
      <div class="tiles">
        <div class="tile"><div class="v">${st.pts}</div><div class="k">Puntos</div></div>
        <div class="tile"><div class="v">${st.g}-${st.e}-${st.p}</div><div class="k">G · E · P</div></div>
        <div class="tile"><div class="v">${st.sub_f}<span style="font-size:14px;color:var(--chalk-dim);">:${st.sub_c}</span></div><div class="k">Subpuntos F : C</div></div>
        <div class="tile"><div class="v" style="font-size:14px;">Racha</div><div class="dots">${dots}</div></div>
      </div></div>`;
    const hb = $('heroLineup');
    if(hb) hb.addEventListener('click', () => { S.plantillaJornada = j; switchView('plantilla'); });

    // último cruce con datos
    let found = null;
    for(let jj = j; jj >= 1 && !found; jj--){
      const d = await jornadaData(jj);
      if(stale(seq)) return;
      const r = d.results.find(x => (x.home_id === S.me.id || x.away_id === S.me.id) && x.has_data);
      if(r) found = r;
    }
    if(!found){
      last.innerHTML = '<p class="empty">Todavía no has disputado ningún cruce con datos cargados.</p>';
    }else{
      const home = found.home_id === S.me.id;
      const mine = home ? found.sub_home : found.sub_away;
      const his  = home ? found.sub_away : found.sub_home;
      const rival = home ? found.away_id : found.home_id;
      const badge = mine > his ? '<span class="badge win">Victoria</span>'
                  : (his > mine ? '<span class="badge lose">Derrota</span>' : '<span class="badge draw">Empate</span>');
      last.innerHTML = `
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
          ${badge}<span class="club-tag">Jornada ${found.jornada} vs ${esc(mgr(rival).club_name)}</span></div>
        <div style="font-size:38px;font-weight:bold;color:var(--gold);font-variant-numeric:tabular-nums;">
          ${mine} <span style="color:var(--chalk-dim);font-size:24px;">–</span> ${his}</div>
        <div class="club-tag" style="margin-bottom:12px;">subpuntos</div>
        <button class="btn ghost small" id="lastDetail">Ver desglose por categorías</button>`;
      $('lastDetail').addEventListener('click', () => { S.viewJornada = found.jornada; switchView('jornada'); });
    }
  }

  const arriba = playoffArriba();
  const shown = S.standings.slice(0,5);
  if(S.me && !shown.some(s => s.manager_id === S.me.id)){
    const mineRow = S.standings.find(s => s.manager_id === S.me.id);
    if(mineRow) shown.push(mineRow);
  }
  top.innerHTML = `<table>
    <tr><th>#</th><th>Club</th><th>PJ</th><th>Pts</th></tr>
    ${shown.map(s => `<tr class="${isMine(s.manager_id) ? 'me' : ''}">
      <td><span class="zone ${s.rank <= arriba ? 'zone-top' : 'zone-low'}" role="img" aria-label="${s.rank <= arriba ? 'Playoff por el título' : 'Playoff de consolación'}"></span>${s.rank}</td>
      <td>${esc(s.club_name)}</td><td>${s.pj}</td>
      <td><strong style="color:var(--gold);">${s.pts}</strong></td></tr>`).join('')}
  </table>
  <div style="margin-top:12px;"><button class="btn ghost small" id="toStandings">Ver clasificación completa</button></div>`;
  $('toStandings').addEventListener('click', () => switchView('clasificacion'));

}

// Cambiar la propia contraseña. Hace falta porque la organización puede poner
// una para que entres, y nadie debería quedarse con una contraseña que eligió
// otro.
/* ---------------------------------------------------------- MI CUENTA
   Lo que es tuyo y no del partido: el nombre de tu club, tu escudo y tu
   contraseña. Se abre con tu escudo, arriba a la izquierda.

   Vivía en Inicio, y son cosas que se tocan una vez ocupando sitio fijo en la
   pantalla que más se mira.

   El candado de abajo se quitó al mudarla aquí, dando por hecho que su propia
   pantalla no se repinta. Error: quien repinta no es Inicio, es el refresco en
   vivo, que rehace la pantalla en la que estés cuando otro guarda su once o
   pasa el ciclo. Lo cazó la prueba del escudo —a mitad del bucle de
   «sorpréndeme» los botones desaparecían de debajo del ratón— y el candado
   volvió.

   De paso se puede cambiar el nombre del club. `renameOwnClub` llevaba escrito
   en db.js desde el principio y NADIE lo llamaba: no había forma de cambiarse
   el nombre del club desde el juego, ni tú ni los otros once. */
function pintarCuenta(){
  const c = $('cuentaBody');
  if(!c) return;
  if(!S.me){
    c.innerHTML = '<p class="empty">Esta cuenta no tiene plaza de manager.</p>';
    return;
  }

  // Con el selector de escudo abierto no se repinta.
  if($('miEscudo') && !$('miEscudo').classList.contains('hidden')) return;

  c.innerHTML = `<h2>Mi cuenta</h2>
    <p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">
      Entras como <strong>${esc(S.me.usuario || '—')}</strong>. Nada de esta pantalla afecta a los
      puntos: es cómo te llamas y cómo te ven.</p>

    <h3 style="margin:18px 0 4px;">Tu club</h3>
    <div class="grid cols-2" style="align-items:end;">
      <div><label for="miClub">Nombre del club</label>
        <input type="text" id="miClub" value="${esc(S.me.club_name || '')}" maxlength="40"></div>
      <div><label for="miDueno">Tu nombre</label>
        <input type="text" id="miDueno" value="${esc(S.me.owner_name || '')}" maxlength="40"></div>
    </div>
    <div class="toolbar" style="margin:10px 0 0;">
      <button class="btn ghost small" id="miNombreGuardar">Guardar nombres</button>
    </div>

    <h3 style="margin:22px 0 4px;">Tu contraseña</h3>
    <div class="toolbar" style="margin-bottom:0;">
      <input type="password" id="miClaveNueva" placeholder="Contraseña nueva, mínimo 8"
             autocomplete="new-password" aria-label="Contraseña nueva" style="max-width:260px;">
      <button class="btn ghost small" id="miClaveGuardar">Cambiar mi contraseña</button>
      <button class="btn ghost small" id="miSalir">Cerrar sesión</button>
    </div>
    <h3 style="margin:22px 0 4px;">Tu escudo</h3>
    <div class="esc-resumen">
      <span id="miEscudoVista">${ESC.escudoDe(S.me, { clase:'esc-sm' })}</span>
      <div>
        <p style="font-size:12px;color:var(--chalk-dim);margin:0 0 7px;">
          Cámbialo cuando quieras. No afecta a los puntos, solo a cómo te ven.</p>
        <button class="btn ghost small" id="miEscudoAbrir">Cambiar escudo</button>
      </div>
    </div>
    <div id="miEscudo" class="hidden"></div>
    <div class="toolbar hidden" id="miEscudoBarra" style="margin:10px 0 0;">
      <button class="btn ghost small" id="miEscudoGuardar">Guardar escudo</button>
      <button class="btn ghost small" id="miEscudoCancelar">Cancelar</button>
    </div>`;

  // El selector es algo que se toca una vez: desplegado siempre se comía
  // media pantalla de Inicio por debajo de lo que sí se mira a diario. Se
  // monta la primera vez que se abre, no antes.
  let selector = null;
  const plegar = abierto => {
    $('miEscudo').classList.toggle('hidden', !abierto);
    $('miEscudoBarra').classList.toggle('hidden', !abierto);
    $('miEscudoAbrir').classList.toggle('hidden', abierto);
  };
  $('miEscudoAbrir').addEventListener('click', () => {
    if(!selector){
      selector = montarSelectorEscudo($('miEscudo'),
        S.me.escudo ? ESC.leer(S.me.escudo) : ESC.sugerir(S.me.club_name));
    }
    plegar(true);
  });
  $('miEscudoCancelar').addEventListener('click', () => {
    // Lo elegido y no guardado se descarta: al volver a abrir se monta otra
    // vez desde lo que hay guardado.
    selector = null;
    $('miEscudo').innerHTML = '';
    plegar(false);
  });
  $('miEscudoGuardar').addEventListener('click', () => guard(async () => {
    const receta = selector.valor();
    await DB.saveEscudo(receta);
    S.me.escudo = receta;
    const enLista = S.managers.find(m => m.id === S.me.id);
    if(enLista) enLista.escudo = receta;
    $('miEscudoVista').innerHTML = ESC.escudoDe(S.me, { clase:'esc-sm' });
    renderHeader();
    plegar(false);
    toast('Escudo guardado', 'good');
  }));

  $('miNombreGuardar').addEventListener('click', () => guard(async () => {
    const club = $('miClub').value.trim(), dueno = $('miDueno').value.trim();
    if(!club){ toast('Tu club necesita un nombre', 'bad'); return; }
    const r = await DB.renameOwnClub(S.me.id, club, dueno);
    if(r.blocked){ toast('No se ha podido guardar', 'bad'); return; }
    S.me.club_name = club; S.me.owner_name = dueno;
    const enLista = S.managers.find(m => m.id === S.me.id);
    if(enLista){ enLista.club_name = club; enLista.owner_name = dueno; }
    renderHeader();
    toast('Nombres guardados', 'good');
  }));

  $('miClaveGuardar').addEventListener('click', () => guard(async () => {
    const v = $('miClaveNueva').value;
    if(!v){ toast('Escribe la contraseña nueva', 'bad'); return; }
    await DB.changePassword(v);
    $('miClaveNueva').value = '';
    toast('Contraseña cambiada', 'good');
  }));
  // Estaba solo dentro del panel de dirección, así que un jugador normal no
  // tenía forma de salir de su propia sesión.
  $('miSalir').addEventListener('click', () => guard(async () => {
    if(!confirm('¿Cerrar sesión? Necesitarás tu usuario y tu contraseña para volver.')) return;
    await DB.signOut();
    location.reload();
  }));
}

/* ============================================================
   MI PLANTILLA
   ============================================================ */
function buildSlots(formation){
  const f = FORMATIONS[normalizaFormacion(formation)];
  const list = ['GK'];
  for(let i=0;i<f.DF;i++) list.push('DF');
  for(let i=0;i<f.MF;i++) list.push('MF');
  for(let i=0;i<f.FW;i++) list.push('FW');
  return list.map(pos => ({pos, club_id:null, club_player_id:null, player_name:''}));
}
function validate(slots){
  const errors = [], used = {};
  // Un solo recuento. Antes se avisaba por separado de los clubes sin asignar
  // y de los jugadores sin elegir, que con dos desplegables eran dos pasos
  // distintos. Ya no lo son: eliges jugador y el club viene con él, así que
  // los dos mensajes decían lo mismo y con el mismo número.
  let faltan = 0;
  slots.forEach(s => {
    if(!s.club_player_id) faltan++;
    if(s.club_id) used[s.club_id] = (used[s.club_id]||0) + 1;
  });
  if(faltan) errors.push(faltan === 1
    ? 'Falta 1 jugador por elegir.'
    : `Faltan ${faltan} jugadores por elegir.`);
  Object.entries(used).forEach(([id,n]) => {
    if(n > 1) errors.push(`"${clubName(id)}" aparece ${n} veces — máximo 1 jugador por club.`);
  });
  return { valid: errors.length === 0, errors };
}
/* ============================================================
   PARTIR DEL ONCE ANTERIOR
   ============================================================
   Abrir cada jornada con once huecos vacíos y un 4-4-2 por defecto obliga a
   rehacer el equipo entero cada semana, cuando el reglamento solo deja
   cambiar siete: cuatro van a repetir sí o sí. Y desde que hay que jugar
   para puntuar, el que no toca su once ya no cobra esa cuarta parte del
   juego que antes le caía igual. Empezar de cero cada semana se paga caro.

   Así que se parte del último once válido, pero **como borrador y sin
   confirmar**. Al que no entre a revisarlo no se le deja alineado por la
   espalda: eso sería peor que el hueco vacío, porque no se entera.

   Dos decisiones a propósito:
   - El jugador que ya no está activo NO se arrastra; su hueco se queda
     vacío, que es exactamente donde hay que mirar.
   - La formación se deduce de las posiciones del once anterior, porque
     `once_referencia` devuelve los jugadores y no la formación. Si las
     cuentas no cuadran con ninguna de las ocho, se queda el 4-4-2 y se
     coloca lo que quepa.                                                  */
function borradorDesdeAnterior(ref){
  const ids = (ref && ref.jugadores) || [];
  if(ids.length < 11) return null;
  const fichas = ids.map(id => S.players.find(p => p.id === id))
                    .filter(p => p && p.activo !== false);
  if(!fichas.length) return null;

  const cuenta = { GK:0, DF:0, MF:0, FW:0 };
  fichas.forEach(p => { if(cuenta[p.pos] !== undefined) cuenta[p.pos]++; });
  const forma = Object.keys(FORMATIONS).find(f =>
    cuenta.GK === 1 && FORMATIONS[f].DF === cuenta.DF
    && FORMATIONS[f].MF === cuenta.MF && FORMATIONS[f].FW === cuenta.FW) || '1-4-4-2';

  const slots = buildSlots(forma);
  const porPos = { GK:[], DF:[], MF:[], FW:[] };
  fichas.forEach(p => { if(porPos[p.pos]) porPos[p.pos].push(p); });
  slots.forEach(s => {
    const p = (porPos[s.pos] || []).shift();
    if(!p) return;
    s.club_id = p.club_id; s.club_player_id = p.id; s.player_name = p.name;
  });
  const puestos = slots.filter(s => s.club_player_id).length;
  if(!puestos) return null;
  return { formation: forma, slots, puestos, faltan: 11 - puestos,
           deJornada: ref.jornada_ref };
}

// El once con el que se cuentan los cambios, pedido una sola vez por jornada.
// Lo usan el contador de cambios y la precarga, así que vive aquí y no dentro
// de la pantalla.
async function onceAnterior(j){
  if(!refCache[j]){
    try{ refCache[j] = await DB.onceReferencia(j); }
    catch(err){ refCache[j] = { limite:null, jornada_ref:null, jugadores:[] }; }
  }
  // El selector lo necesita para saber a quién sustituye el que entra, y allí
  // no hay jornada a mano.
  S.refCacheUltimo = refCache[j];
  return refCache[j];
}

async function ensureDraft(){
  const j = S.plantillaJornada;
  if(S.draft && S.draft.jornada === j) return S.draft;
  const d = await jornadaData(j);
  const lu = d.lineups.find(l => l.manager_id === S.me.id);
  if(lu){
    const slots = [...(lu.lineup_slots || [])].sort((a,b) => a.slot - b.slot)
      .map(s => ({pos:s.pos, club_id:s.club_id, club_player_id:s.club_player_id, player_name:s.player_name}));
    const forma = normalizaFormacion(lu.formation);
    S.draft = { jornada:j, formation:forma, slots: slots.length ? slots : buildSlots(forma),
                lineupId:lu.id, confirmed:lu.confirmed, simulada:!!lu.simulada, dirty:false };
  }else{
    // Solo se precarga en la jornada que se está jugando. En una pasada en la
    // que no alineaste, enseñar un once de relleno sería mentir sobre lo que
    // hiciste aquella semana.
    const esLaDeAhora = j === clamp(S.league.current_jornada) && jornadaOpen();
    const pre = esLaDeAhora ? borradorDesdeAnterior(await onceAnterior(j)) : null;
    S.draft = pre
      ? { jornada:j, formation:pre.formation, slots:pre.slots, lineupId:null,
          confirmed:false, simulada:false, dirty:false, desdeAnterior:pre }
      : { jornada:j, formation:'1-4-4-2', slots:buildSlots('1-4-4-2'),
          lineupId:null, confirmed:false, simulada:false, dirty:false };
  }
  return S.draft;
}

/* ============================================================
   ELEGIR JUGADOR · reconocer en vez de recordar
   ============================================================
   La regla de interfaz que hay detrás: no obligues a nadie a acordarse de
   algo que puedes enseñarle. El diseño anterior pedía el club primero, o sea
   pedía recordar dónde juega cada futbolista. Este enseña la lista.

   Lo que la lista tiene que resolver:
     · son muchos — 190 defensas, 170 delanteros. Sin buscador no sirve.
     · sigue habiendo un jugador por club. Los clubes ya usados salen en gris
       con el motivo, no desaparecidos: si desaparecen, buscas a tu jugador,
       no lo encuentras y piensas que falta de la base.
     · un club sacado de la jornada tampoco vale, y por la misma razón se
       enseña tachado en vez de esconderse.                                 */

// Lo que lleva hecho un jugador esta temporada, en corto. Sin puntos: en esta
// liga los jugadores no tienen puntos, los tiene tu club al comparar sus ocho
// categorías con las del rival. Inventar un número aquí sería mentir.
/* El lema de la cabecera para quien todavía no tiene plaza.

   Estuvo escrito a mano —«12 managers · 11 jornadas»— y se quedó mintiendo el
   día que la liga pasó a seis managers y diez jornadas. Un número a mano en
   una pantalla es un número que algún día será falso, así que sale de los
   datos; y lo que no se sepa, no se dice. */
/* Cuántos entran en el playoff por el título.

   Sale de la base de datos. Estuvo escrito a mano como «8» en cuatro sitios,
   y el día que la liga pasó de doce managers a seis los cuatro se quedaron
   mintiendo a la vez: el pie de la clasificación anunciaba un playoff de
   1º a 8º en una liga de seis. Si no se sabe, se cae a la mitad de arriba,
   que es lo menos falso que se puede decir sin dato. */
function playoffArriba(){
  const n = S.managers.length;
  const v = S.league && S.league.playoff_arriba;
  if(v && v > 0 && v < n) return v;
  return n ? Math.ceil(n / 2) : 0;
}

// El pie de la clasificación, con los puestos de verdad en vez de «1º-8º».
function pintarZonas(){
  const n = S.managers.length, a = playoffArriba();
  const top = $('zonaTop'), low = $('zonaLow');
  if(!top || !low) return;
  top.textContent = (a ? `1º-${a}º · ` : '') + 'Playoff por el título';
  low.textContent = (a && n > a ? `${a + 1}º-${n}º · ` : '') + 'Playoff de consolación';
  const regla = $('reglaPlayoff');
  if(regla && a && n > a){
    // «del 5º al 6º» para dos puestos suena a formulario. Con pocos, se nombran.
    const abajo = n - a === 1 ? `el ${n}º`
                : n - a === 2 ? `el ${a + 1}º y el ${n}º`
                : `del ${a + 1}º al ${n}º`;
    regla.textContent = `Los ${a} primeros al playoff por el título; ${abajo}, al de consolación.`;
  }
}

function lemaLiga(){
  const n = S.managers.length || S.plazas;
  const partes = [];
  if(n) partes.push(`${n} managers`);
  if(S.jornadas) partes.push(`${S.jornadas} jornadas`);
  partes.push('playoffs');
  return partes.length > 1 ? partes.join(' · ') : 'Liga fantasy entre amigos';
}

function lineaTemporada(playerId, destacar){
  const t = S.temporada[playerId];
  // Sin datos no se dice nada. «Sin datos aún» repetido en cada jugador era
  // once veces la misma frase para contar que no hay nada que contar; en la
  // lista de elegir ya lo explica un aviso arriba, una sola vez.
  if(!t || !t.partidos) return '';
  // La categoría por la que has ordenado va resaltada: si has pedido «los que
  // más faltas hacen», el número de faltas es el que vienes a comparar y
  // tiene que saltar a la vista sin buscarlo entre los otros cinco.
  const bits = [];
  const mete = (clave, texto) => {
    if(!texto) return;
    bits.push(destacar === clave
      ? `<span class="pick-foco">${texto}</span>` : texto);
  };
  mete('goals',    t.goals   ? `${t.goals}⚽`   : '');
  mete('assists',  t.assists ? `${t.assists}🎯` : '');
  mete('tarjetas', (t.yellow || t.red)
    ? `${t.yellow ? t.yellow + '🟨' : ''}${t.yellow && t.red ? ' ' : ''}${t.red ? t.red + '🟥' : ''}` : '');
  mete('fouls',    t.fouls   ? `${t.fouls}⚠️`  : '');
  mete('shots',    t.shots   ? `${t.shots}🥅` : '');
  // Los minutos van siempre: es el dato que más salva a la hora de elegir.
  // Un jugador con 40 minutos en toda la liga es un suplente, y eso no se
  // deduce de que no haya marcado.
  bits.push(`<span class="pick-min${destacar === 'minutes' || destacar === 'juegan'
    ? ' pick-foco' : ''}">${t.minutes}′ en ${t.partidos}</span>`);
  return `<span class="pick-stats">${bits.join(' ')}</span>`;
}

// Por qué no puedes coger a este jugador, o null si sí puedes.
function motivoVetado(jug, i, d, fuera){
  if(fuera[jug.club_id]) return fuera[jug.club_id];
  const otro = d.slots.findIndex((s, k) => k !== i && s.club_id === jug.club_id);
  if(otro >= 0) return `ya tienes al ${esc(d.slots[otro].player_name || 'de este club')}`;
  return null;
}

/* A quién se enfrenta cada club esta jornada.

   Es el único dato de la lista que cambia cada semana: los goles de un
   jugador son casi los mismos el viernes que el anterior, su rival no. Y pesa
   en dos de las ocho categorías —los puntos de equipo y la portería a cero—,
   así que «el Betis recibe al Levante» es una razón de verdad para fichar a
   un bético. Antes había que salir de aquí, mirar la lista de partidos y
   volver. */
function cruceDeLaJornada(partidos){
  const m = {};
  (partidos || []).forEach(p => {
    if(p.excluido) return;
    if(p.local_club)     m[p.local_club]     = { rival: p.visitante_club, casa: true };
    if(p.visitante_club) m[p.visitante_club] = { rival: p.local_club,     casa: false };
  });
  return m;
}

/* ============================================================
   ORDENAR EL BUSCADOR POR CATEGORÍA
   ============================================================
   Lo pidió Pascual y es el cambio que más encaja con este juego en concreto.
   En un fantasy normal buscas al mejor futbolista; aquí buscas **al que te
   gana una categoría**, que no es lo mismo. El que necesita cerrar la
   categoría de faltas quiere al que más hace, y ese probablemente no sea
   bueno. Es el mismo argumento con el que Miguel descartó el 4/12 meter un
   número resumen a la derecha: no existe un número que resuma a un jugador
   cuando el juego reparte ocho categorías.

   Seis de las ocho. Las dos que faltan —puntos por equipo y portería a
   cero— son del club y no del jugador, y del histórico de los clubes no se
   guarda nada. Antes que ofrecer un orden inventado, no se ofrece.          */
const ORDENES = [
  { key:'juegan',      label:'Los que más juegan', valor:t => t.minutes || 0 },
  { key:'goals',       label:'Goles',              valor:t => t.goals   || 0 },
  { key:'assists',     label:'Asistencias',        valor:t => t.assists || 0 },
  { key:'tarjetas',    label:'Tarjetas',           valor:t => (t.yellow || 0) + (t.red || 0) },
  { key:'fouls',       label:'Faltas',             valor:t => t.fouls   || 0 },
  { key:'shots',       label:'Tiros a puerta',     valor:t => t.shots   || 0 },
  { key:'minutes',     label:'Minutos jugados',    valor:t => t.minutes || 0 },
  { key:'nombre',      label:'Nombre',             valor:null }
];
const ordenPorKey = k => ORDENES.find(o => o.key === k) || ORDENES[0];

function abrirSelector(i, d, fuera, cruces){
  // El orden se recuerda entre huecos: si estás montando la defensa mirando
  // tarjetas, no quieres volver a elegirlo once veces.
  S.eligiendo = { i, d, fuera, cruces: cruces || {}, texto:'', club:'',
                  orden: S.ordenPick || 'juegan' };
  const sl = d.slots[i];
  $('pickTitulo').textContent = `${POS_LABEL[sl.pos]} · hueco ${i + 1}`;
  $('pickBuscar').value = '';
  $('pickClub').innerHTML = '<option value="">Todos los clubes</option>' +
    S.clubs.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  $('pickClub').value = '';
  $('pickOrden').innerHTML = ORDENES.map(o =>
    `<option value="${o.key}">${esc(o.label)}</option>`).join('');
  $('pickOrden').value = S.eligiendo.orden;
  pintarSelector();
  $('selector').classList.remove('hidden');
  document.body.classList.add('con-selector');
  // El buscador no se enfoca solo en el móvil: levantaría el teclado encima de
  // la lista antes de que hayas visto lo que hay, que es justo lo que se
  // quería enseñar. En el ordenador sí, que ahí escribir es lo natural.
  if(innerWidth > 700) $('pickBuscar').focus();
}

function cerrarSelector(){
  S.eligiendo = null;
  $('selector').classList.add('hidden');
  document.body.classList.remove('con-selector');
}

/* El nombre del rival, corto.

   Primero se probó con el escudo del rival en vez del nombre, porque
   «Deportivo de La Coruña · ✈️ Racing de Santander» no cabe en un móvil ni de
   lejos. No salió bien: a trece píxeles el escudo es una mancha de color y no
   te dice contra quién juegas, que es justo el dato que venías a buscar.

   Así que el nombre, recortado. Se quita el «FC», el «Club» y todo lo que
   venga detrás de un «de» —que en los nombres de los clubes españoles es
   siempre la ciudad, no el club—, y las dos casas Reales que quedarían
   ambiguas llevan su propio apaño. El escudo del rival se queda solo para la
   cabecera, donde hay sitio y va acompañado del nombre entero. */
const RIVAL_CORTO = {
  'Real Madrid':    'R. Madrid',
  'Real Sociedad':  'R. Sociedad',
  'Real Betis':     'Betis',
  'Rayo Vallecano': 'Rayo'
};

function nombreCorto(nombre){
  const n = String(nombre || '');
  if(RIVAL_CORTO[n]) return RIVAL_CORTO[n];
  return n.replace(/^(FC|CF|CD|RC|UD|SD)\s+/, '')
          .replace(/\s+(FC|CF|CD|RC|UD|SD|Club)$/, '')
          .replace(/\s+de\s+.*$/, '')
          .trim() || n;
}

function cruceHtml(clubId){
  const c = (S.eligiendo && S.eligiendo.cruces) ? S.eligiendo.cruces[clubId] : null;
  if(!c || !c.rival) return '';
  const nom = clubName(c.rival);
  return ` · <span class="pick-cruce" title="${c.casa ? 'En casa contra' : 'Fuera contra'} ${
    esc(nom)}">${c.casa ? '🏠' : '✈️'} ${esc(nombreCorto(nom))}</span>`;
}

function pintarSelector(){
  const e = S.eligiendo;
  if(!e) return;
  const sl = e.d.slots[e.i];
  const norm = t => String(t || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const busca = norm(e.texto);

  let lista = S.players.filter(p => p.pos === sl.pos && p.activo !== false);
  if(e.club) lista = lista.filter(p => p.club_id === e.club);
  if(busca)  lista = lista.filter(p => norm(p.name).includes(busca)
                                    || norm(clubName(p.club_id)).includes(busca));

  // Por defecto, primero los que juegan: es lo que más ayuda a decidir. Con
  // la liga sin empezar no hay minutos y cae al alfabético, que es lo
  // correcto —sin datos, cualquier otro orden sería una opinión disfrazada
  // de dato. Y desde el 10/12 se puede ordenar por seis de las ocho
  // categorías, que es lo que de verdad se viene a buscar aquí.
  const orden = ordenPorKey(e.orden);
  if(orden.valor){
    lista.sort((a, b) => {
      const va = orden.valor(S.temporada[a.id] || {});
      const vb = orden.valor(S.temporada[b.id] || {});
      return vb - va || a.name.localeCompare(b.name);
    });
  }else{
    lista.sort((a, b) => a.name.localeCompare(b.name));
  }

  const hayDatos = Object.keys(S.temporada).length > 0;
  const cuerpo = $('pickLista');
  if(!lista.length){
    cuerpo.innerHTML = `<p class="empty">Ningún ${POS_UNO[sl.pos]} coincide${
      e.texto ? ' con «' + esc(e.texto) + '»' : ''}.</p>`;
  }else{
    cuerpo.innerHTML = lista.map(p => {
      const veto = motivoVetado(p, e.i, e.d, e.fuera);
      const elegido = p.id === sl.club_player_id;
      return `<button type="button" class="pick-fila${veto ? ' vetada' : ''}${elegido ? ' elegida' : ''}"
        data-p="${p.id}" ${veto ? 'disabled' : ''}>
        ${escudoClub(p.club_id, 'esc-fila')}
        <span class="pick-txt">
          <span class="pick-nom">${esc(p.name)}</span>
          <span class="pick-sub">${esc(clubName(p.club_id))}${
            // El rival no se repite cuando ya has filtrado por club: ahí sale
            // una sola vez arriba. Siete béticos con «🏠 Levante» siete veces
            // es ruido, y encima el club lo has elegido tú. Y a quien no
            // puedes fichar tampoco le hace falta: contra quién juega no te
            // sirve de nada, y el motivo del veto necesita todo el ancho.
            (e.club || veto) ? '' : cruceHtml(p.club_id)}${
            veto ? ` · <span class="pick-veto">${veto}</span>` : ''}</span>${
            // Los números, en su propia línea. Juntos con el club y el rival
            // se cortaban —«Racing de Santander · 🏠 Deportivo 11⚽ 4🟨 889′
            // e...»— y los minutos, que es el dato que más sirve, se quedaban
            // fuera. Es la opción A que eligió Miguel el 4/12.
            //
            // A quien no puedes elegir no se le ponen: el motivo del veto ya
            // está arriba y es lo único que necesitas leer.
            veto ? '' : `<span class="pick-nums">${lineaTemporada(p.id, e.orden)}</span>`}
        </span>
        ${elegido ? '<span class="pick-tic" aria-hidden="true">✓</span>' : ''}
      </button>`;
    }).join('');
  }
  $('pickCuenta').textContent = lista.length === 1
    ? '1 jugador' : `${lista.length} jugadores`;
  // Con un club filtrado, el cruce sube a la cabecera: el dato está una vez,
  // en el sitio que le toca, en vez de repetido en cada fila.
  const cab = $('pickCruce');
  const cc = e.club ? (S.eligiendo.cruces || {})[e.club] : null;
  cab.innerHTML = cc && cc.rival
    ? `${cc.casa ? '🏠 en casa contra' : '✈️ fuera contra'} ${escudoClub(cc.rival, 'esc-rival')} <strong>${esc(clubName(cc.rival))}</strong>`
    : '';
  cab.classList.toggle('hidden', !(cc && cc.rival));
  /* De quién son estos números.

     Son de LaLiga, no de nuestra liga, y eso hay que decirlo o alguien verá
     «15 goles» y creerá que los metió en nuestra competición, que no ha
     empezado. El aviso que había solo salía cuando no había nada que enseñar;
     ahora también cuando lo hay, que es cuando puede confundir. */
  const aviso = $('pickAviso');
  aviso.textContent = hayDatos
    ? 'Goles, asistencias, tarjetas, faltas, tiros y minutos en LaLiga esta temporada. No en la nuestra.'
    : 'Aún no hay estadísticas: la liga no ha empezado.';
  aviso.classList.remove('hidden');
}

function wireSelector(){
  $('pickCerrar').addEventListener('click', cerrarSelector);
  $('selector').addEventListener('click', ev => {
    if(ev.target.id === 'selector') cerrarSelector();
  });
  addEventListener('keydown', ev => {
    if(ev.key === 'Escape' && S.eligiendo) cerrarSelector();
  });
  $('pickBuscar').addEventListener('input', () => {
    if(!S.eligiendo) return;
    S.eligiendo.texto = $('pickBuscar').value;
    pintarSelector();
  });
  $('pickClub').addEventListener('change', () => {
    if(!S.eligiendo) return;
    S.eligiendo.club = $('pickClub').value;
    pintarSelector();
  });
  $('pickOrden').addEventListener('change', () => {
    if(!S.eligiendo) return;
    S.ordenPick = S.eligiendo.orden = $('pickOrden').value;
    pintarSelector();
  });
  $('pickLista').addEventListener('click', ev => {
    const b = ev.target.closest('.pick-fila');
    if(!b || b.disabled || !S.eligiendo) return;
    const { i, d } = S.eligiendo;
    const p = S.players.find(x => x.id === b.dataset.p);
    if(!p) return;
    /* A quién sustituye este jugador. Si el hueco lo ocupaba un titular de tu
       once anterior, sustituye a ÉSE. Si lo ocupaba alguien que ya era un
       cambio, hereda su origen: cuando B pasa a C, el que salió sigue siendo
       A, y es a A a quien devuelve el aspa. Esto es una relación y hay que
       guardarla cuando ocurre; los dos onces por sí solos no la dicen. */
    const antes = d.slots[i].club_player_id;
    d.vinculos = d.vinculos || {};
    const previos = new Set((S.refCacheUltimo && S.refCacheUltimo.jugadores) || []);
    if(antes && previos.has(antes)) d.vinculos[i] = antes;
    else if(!antes) delete d.vinculos[i];
    // si antes ya era un cambio, d.vinculos[i] se queda como estaba
    d.slots[i].club_id = p.club_id;
    d.slots[i].club_player_id = p.id;
    d.slots[i].player_name = p.name;
    d.dirty = true;
    cerrarSelector();
    renderPlantilla();
  });
}

/* ============================================================
   EL CAMPO, LAS CAMISETAS Y LOS CAMBIOS
   ============================================================
   La lista por puestos contestaba «a quién tengo» leyendo once filas. El
   campo lo contesta de un vistazo, porque la posición del jugador ya dice su
   demarcación: no hacen falta etiquetas de POR/DEF/MED/DEL debajo del nombre.

   Y al lado, lo que la lista no contestaba: a quién has cambiado y cuánto te
   queda. Antes eso era una chapita con «3 de 7 cambios» y a los nuevos se les
   ponía la palabra «nuevo»; para saber a quién habías quitado no había nada,
   había que acordarse.                                                    */

/* Los colores de equipación. La base de datos guarda los veinte clubes pero
   no de qué color visten, así que la tabla vive aquí, indexada por el nombre
   real que devuelve `clubs`. Un club que no esté sale con camiseta neutra y
   su nombre de verdad: el color nunca sustituye al texto. */
const EQUIPACIONES = {
  'Alavés':                 { base:'#ffffff', dibujo:'#1964bc', patron:'franjas' },
  'Athletic Club':          { base:'#ffffff', dibujo:'#d52b1e', patron:'franjas' },
  'Atlético de Madrid':     { base:'#ffffff', dibujo:'#db293c', patron:'franjas' },
  'Celta de Vigo':          { base:'#96d3f5', dibujo:'#96d3f5', patron:'lisa' },
  'Deportivo de La Coruña': { base:'#ffffff', dibujo:'#2978bd', patron:'franjas' },
  'Elche':                  { base:'#ffffff', dibujo:'#0a8a3c', patron:'franjas' },
  'Espanyol':               { base:'#ffffff', dibujo:'#2189d2', patron:'franjas' },
  'FC Barcelona':           { base:'#244892', dibujo:'#ae2041', patron:'franjas' },
  'Getafe':                 { base:'#2461cc', dibujo:'#2461cc', patron:'lisa' },
  'Levante':                { base:'#ffffff', dibujo:'#1c3f94', patron:'franjas' },
  'Málaga':                 { base:'#ffffff', dibujo:'#60b9ee', patron:'franjas' },
  'Osasuna':                { base:'#ca2336', dibujo:'#ca2336', patron:'lisa' },
  'Racing de Santander':    { base:'#ffffff', dibujo:'#268853', patron:'franjas' },
  'Rayo Vallecano':         { base:'#ffffff', dibujo:'#d6273b', patron:'diagonal' },
  'Real Betis':             { base:'#ffffff', dibujo:'#139b63', patron:'franjas' },
  'Real Madrid':            { base:'#ffffff', dibujo:'#ffffff', patron:'lisa' },
  'Real Sociedad':          { base:'#ffffff', dibujo:'#0a4ea2', patron:'franjas' },
  'Sevilla':                { base:'#fafafa', dibujo:'#fafafa', patron:'lisa' },
  'Valencia':               { base:'#ffffff', dibujo:'#ffffff', patron:'lisa' },
  'Villarreal':             { base:'#ffdf32', dibujo:'#ffdf32', patron:'lisa' }
};
const EQUIPACION_NEUTRA = { base:'#c3d0cd', dibujo:'#c3d0cd', patron:'lisa' };
// Por nombre, nunca por un número de orden: un `id === 0` para dibujar el
// Rayo se rompe el día que cambia el orden de la tabla.
const equipacionDe = clubId => EQUIPACIONES[clubName(clubId)] || EQUIPACION_NEUTRA;

/* Cada camiseta necesita su propio identificador de recorte: con dos
   instancias del componente en la misma página, un id repetido hace que la
   segunda camiseta se recorte con la silueta de la primera. */
let nCamiseta = 0;
function camisetaSvg(clubId){
  const k = equipacionDe(clubId);
  const uid = 'cam' + (++nCamiseta);
  const dibujo = k.patron === 'diagonal' ? 'M10 55L53 4'
               : k.patron === 'franjas'  ? 'M20 0V58M32 0V58M44 0V58' : '';
  return `<svg class="camiseta" viewBox="0 0 64 58" aria-hidden="true" focusable="false">
    <defs><clipPath id="${uid}"><path d="M21 3Q32 17 43 3L53 7 63 21 51 29 47 23V56H17V23L13 29 1 21 11 7Z"/></clipPath></defs>
    <g clip-path="url(#${uid})">
      <rect width="64" height="58" fill="${k.base}"/>
      ${dibujo ? `<path d="${dibujo}" stroke="${k.dibujo}" stroke-width="6"/>` : ''}
      <path d="M20 2Q32 19 44 2M17 53H47" fill="none" stroke="#101c2a" stroke-width="2"/>
      <path d="M38 17h6v5l-3 2-3-2Z" fill="#f3bd51" stroke="#253233"/>
    </g></svg>`;
}

/* El césped. La perspectiva es del terreno y solo del terreno: los jugadores
   y los textos se dibujan de frente en una capa aparte, porque un nombre
   inclinado no se lee. Arriba el campo mide el 81 % del ancho y abajo el
   100 %. */
function cespedSvg(){
  const xy = (x, y) => { const t = y / 560, k = 0.81 / (1 - 0.19 * t);
                         return [300 + (x - 300) * k, y * k]; };
  const traza = puntos => 'M' + puntos.map(p => xy(p[0], p[1]).join(',')).join('L');
  const arco = (x, y, r, desde = 0, hasta = 2 * Math.PI) =>
    traza(Array.from({ length: 61 }, (_, i) => {
      const a = desde + (hasta - desde) * i / 60;
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    }));
  let bandas = '';
  for(let i = 0; i < 12; i++){
    const y = i * 560 / 12, z = (i + 1) * 560 / 12;
    bandas += `<path d="${traza([[0,y],[600,y],[600,z],[0,z]])}Z" fill="${
      i % 2 ? '#21614f' : '#1e5949'}" stroke="#1e5949" stroke-width=".6"/>`;
  }
  let lineas = traza([[14,14],[586,14],[586,546],[14,546],[14,14]])
             + traza([[14,280],[586,280]]) + arco(300, 280, 72);
  for(const vuelta of [0, 1]){
    const y = a => vuelta ? 560 - a : a;
    for(const [x, h] of [[152,100],[228,44]])
      lineas += traza([[x,y(14)],[x,y(h)],[600-x,y(h)],[600-x,y(14)]]);
    lineas += arco(300, y(75), 48, vuelta ? -2.59 : 0.55, vuelta ? -0.55 : 2.59)
            + arco(300, y(75), 2);
    for(const x of [14, 586]){
      const a = x === 14 ? 0 : Math.PI / 2;
      lineas += arco(x, y(14), 12, vuelta ? -a - Math.PI/2 : a, vuelta ? -a : a + Math.PI/2);
    }
  }
  return `<svg class="cesped" viewBox="0 0 600 560" preserveAspectRatio="none"
    aria-hidden="true" focusable="false">${bandas}<path d="${lineas}" fill="none"
    stroke="#d0eee4" stroke-opacity=".33" stroke-width="1.5"/></svg>`;
}

// De arriba abajo: delanteros, centrocampistas, defensas y portero.
const LINEAS_CAMPO = ['FW', 'MF', 'DF', 'GK'];
function campoHtml(d, editable, fuera){
  const lineas = LINEAS_CAMPO.map(pos => {
    const huecos = d.slots.map((s, i) => ({ s, i })).filter(x => x.s.pos === pos);
    return `<div class="linea linea-${pos.toLowerCase()}${
      huecos.length >= 5 ? ' apretada' : ''}">${huecos.map(({ s, i }) => {
      const puesto = !!s.club_player_id;
      const club = clubName(s.club_id);
      const sinClub = puesto && !!(fuera && fuera[s.club_id]);
      const etiqueta = puesto
        ? `${POS_LABEL[s.pos].replace(/e?s$/, '')}: ${s.player_name}, ${club}.${
            editable ? ' Pulsa para cambiarlo.' : ''}`
        : `${capital(POS_UNO[s.pos])} sin elegir.${editable ? ' Pulsa para elegir jugador.' : ''}`;
      return `<button type="button" class="jugador${puesto ? '' : ' vacante'}${
        sinClub ? ' sin-partido' : ''}" data-i="${i}" ${editable ? '' : 'disabled'}
        aria-label="${esc(etiqueta)}">${puesto
          ? `${camisetaSvg(s.club_id)}<span class="j-nom">${esc(s.player_name)}</span>
             <span class="j-club">${esc(club || 'sin club')}</span>`
          : `<span class="j-mas" aria-hidden="true">+</span>
             <span class="j-nom">${esc(POS_CORTA[s.pos])}</span>`}</button>`;
    }).join('')}</div>`;
  }).join('');
  return cespedSvg() + lineas;
}
const POS_CORTA = { GK:'POR', DF:'DEF', MF:'MED', FW:'DEL' };

/* ---------- QUIÉN SALE Y QUIÉN ENTRA ----------
   Los conjuntos dicen cuántos cambios llevas, pero no a quién sustituyó cada
   uno: eso es una relación y hay que guardarla cuando ocurre. `d.vinculos`
   la guarda por hueco, no por posición en la lista — al reordenar o cambiar
   de formación, el índice visual deja de significar nada.

   Al abrir la jornada no hay vínculos guardados todavía, así que se empareja
   por demarcación. Cuando hay varios candidatos de la misma posición el
   emparejamiento es una suposición, pero lo que hace el aspa —devolver a ese
   jugador a ese hueco— es correcto en cualquier caso. */
function parejasDeCambios(d, ref){
  const anteriores = (ref && ref.jugadores) || [];
  if(!anteriores.length) return [];
  const enElOnce = new Set(d.slots.map(s => s.club_player_id).filter(Boolean));
  const ausentes = anteriores.filter(id => !enElOnce.has(id));
  const entrantes = d.slots.map((s, i) => ({ s, i }))
    .filter(x => x.s.club_player_id && !anteriores.includes(x.s.club_player_id));
  const libres = ausentes.slice();
  const parejas = [];
  d.vinculos = d.vinculos || {};
  // Primero los que ya tienen vínculo guardado: ésos no son una suposición.
  for(const x of entrantes){
    const guardado = d.vinculos[x.i];
    const k = guardado ? libres.indexOf(guardado) : -1;
    if(k >= 0) parejas.push({ sale: libres.splice(k, 1)[0], entra: x.s, hueco: x.i });
  }
  // Y los demás, por demarcación.
  for(const x of entrantes){
    if(parejas.some(p => p.hueco === x.i)) continue;
    let k = libres.findIndex(id => (S.players.find(p => p.id === id) || {}).pos === x.s.pos);
    if(k < 0) k = 0;
    parejas.push({ sale: libres.length ? libres.splice(k, 1)[0] : null,
                   entra: x.s, hueco: x.i });
  }
  // Y los huecos vacíos de un titular que ya no está: también son una baja.
  for(const id of libres) parejas.push({ sale: id, entra: null, hueco: null });
  return parejas.sort((a, b) => (a.hueco ?? 99) - (b.hueco ?? 99));
}

const fichaDe = id => S.players.find(p => p.id === id) || null;

function cambiosHtml(d, ref, editable, v, restantes, hayLimite){
  const parejas = parejasDeCambios(d, ref);
  const cuenta = hayLimite
    ? (restantes === 1 ? 'Queda 1 cambio' : `Quedan ${Math.max(restantes, 0)} cambios`)
    : 'Primer once';
  /* Cuántos llevas puestos. Solo cuando dice algo: con el once completo y el
     límite en marcha, «11 de 11» es ruido al lado de «quedan 2 cambios». En
     el primer once, en cambio, es lo único que mide el avance. */
  const puestos = d.slots.filter(s => s.club_player_id).length;
  const progreso = (!hayLimite || puestos < 11)
    ? `<span class="cambios-progreso">${puestos} de 11 jugadores</span>` : '';
  const nombre = (nom, club, fuerte) => `<b class="${fuerte ? 'entra' : 'sale'}">${
    esc(nom)}<small>${esc(club || '—')}</small></b>`;
  const flecha = '<span class="flecha" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" '
    + 'stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M4 12h16m-6-6 6 6-6 6"/></svg></span>';
  const aspa = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" '
    + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">'
    + '<path d="M5 5L19 19M19 5L5 19"/></svg>';

  const filas = parejas.map(pr => {
    const f = fichaDe(pr.sale);
    const titulo = f ? `Deshacer cambio. Recuperar a ${f.name}` : '';
    return `<div class="pareja">
      ${f ? nombre(f.name, clubName(f.club_id), false) : '<b class="sale">—</b>'}
      ${flecha}
      ${pr.entra
        ? nombre(pr.entra.player_name, clubName(pr.entra.club_id), true)
        : `<b class="entra vacia">${esc(capital(POS_UNO[(d.slots[pr.hueco] || {}).pos] || 'hueco'))} libre</b>`}
      ${editable && f
        ? `<button type="button" class="deshacer" data-sale="${esc(pr.sale)}" data-hueco="${
            pr.hueco == null ? '' : pr.hueco}" title="${esc(titulo)}" aria-label="${esc(titulo)}">${aspa}</button>`
        : '<span></span>'}
    </div>`;
  }).join('');

  const sinCambios = !parejas.length;
  return `<div class="cambios-cuenta" aria-live="polite"><span class="cambios-n">${
      esc(cuenta)}</span>${progreso}</div>
    ${sinCambios
      ? `<p class="cambios-vacio">${hayLimite
          ? 'Sin cambios respecto a la jornada ' + ref.jornada_ref : 'Elige tus once jugadores.'}</p>`
      : `<div class="pareja cabeceras"><span>Sale</span><span></span><span>Entra</span><span></span></div>${filas}`}
    <div class="once-confirmar">${confirmarHtml(d, editable, v, restantes)}</div>
    <div class="once-nota" role="status" id="onceNota"></div>`;
}

function confirmarHtml(d, editable, v, restantes){
  if(!editable) return d.confirmed
    ? '<div class="once-estado">Alineación confirmada</div>'
    : '<div class="once-estado apagado">Esta jornada ya no se puede editar.</div>';
  if(restantes !== null && restantes < 0)
    return `<p class="once-aviso">Estás cambiando ${-restantes} jugadores de más. Recupera
      a alguno de los que salen antes de confirmar.</p>`;
  if(d.confirmed && !d.dirty)
    return `<div class="once-estado">Alineación confirmada</div>
      <button type="button" class="link" id="editLineup">Editar alineación</button>
      <span class="save-state" id="saveState" hidden></span>`;
  return `<button type="button" class="primary" id="confirmLineup">Confirmar alineación</button>
    <span class="save-state" id="saveState"></span>`;
}

/* ---------- LAS OCHO CATEGORÍAS, JUGADOR A JUGADOR ----------
   Dos de las ocho no se pueden enseñar y conviene decir por qué en vez de
   inventarse un número: **puntos por equipo y portería a cero son del club,
   no del jugador**, y del histórico de los clubes no se guarda nada. Salen
   como raya para todos, igual que cualquier otro dato que no tenemos.

   Las tarjetas sí son del jugador, pero el valor de la categoría no son las
   cartulinas: una roja cuenta por tres. Se enseña el valor del juego y el
   desglose va en el título, con las mismas palabras que el desglose de la
   pantalla de Jornada. */
const COLS_STATS = [
  { k:'nombre',  t:'Jugador' },
  { k:'rival',   t:'Rival' },
  { k:'partidos',t:'PJ' },
  { k:'goals',   t:'Goles' },
  { k:'assists', t:'Asist.' },
  { k:'tarjetas',t:'Tarjetas' },
  { k:'ptsEq',   t:'Pts. equipo' },
  { k:'porteria',t:'Portería a cero' },
  { k:'fouls',   t:'Faltas' },
  { k:'minutes', t:'Minutos' },
  { k:'shots',   t:'Tiros a puerta' }
];

function filaStats(s, cruces){
  const t = S.temporada[s.club_player_id] || null;
  const c = cruces[s.club_id];
  const n = x => (t && Number.isFinite(Number(x)) && Number(x) !== 0) || x === 0 ? Number(x) : null;
  const amar = t ? Number(t.yellow || 0) : null, roja = t ? Number(t.red || 0) : null;
  return {
    id: s.club_player_id,
    hueco: s.i,
    nombre: s.player_name,
    club: clubName(s.club_id),
    rival: c && c.rival ? nombreCorto(clubName(c.rival)) : null,
    partidos: t ? n(t.partidos) : null,
    goals:    t ? n(t.goals)   : null,
    assists:  t ? n(t.assists) : null,
    tarjetas: t ? (amar + roja * 3) || 0 : null,
    detalleTarjetas: t ? [amar ? `${amar} amarilla${amar === 1 ? '' : 's'}` : '',
                          roja ? `${roja} roja${roja === 1 ? '' : 's'} × 3` : '']
                          .filter(Boolean).join(' · ') : '',
    ptsEq: null,       // del club, no del jugador: no hay histórico
    porteria: null,    // ídem
    fouls:   t ? n(t.fouls)   : null,
    minutes: t ? n(t.minutes) : null,
    shots:   t ? n(t.shots)   : null
  };
}

function statsOnceHtml(d, cruces, editable){
  const filas = d.slots.map((s, i) => ({ ...s, i }))
    .filter(s => s.club_player_id).map(s => filaStats(s, cruces));
  if(!filas.length) return '';
  const orden = S.ordenStats || { k:null, dir:-1 };
  if(orden.k){
    const num = COLS_STATS.findIndex(c => c.k === orden.k) >= 2;
    filas.sort((a, b) => {
      const x = a[orden.k], y = b[orden.k];
      // Lo que falta siempre al final, se ordene en el sentido que se ordene.
      if(x == null) return y == null ? 0 : 1;
      if(y == null) return -1;
      return num ? orden.dir * (x - y) : orden.dir * String(x).localeCompare(String(y), 'es');
    });
  }
  const vacio = '<span class="sin-dato" aria-label="sin dato">—</span>';
  const celda = (f, c) => {
    if(c.k === 'nombre') return `<button type="button" class="stat-nom" data-i="${f.hueco}"${
      editable ? '' : ' disabled'}>${esc(f.nombre)}</button>`;
    const x = f[c.k];
    if(x == null) return vacio;
    if(c.k === 'tarjetas' && f.detalleTarjetas)
      return `<span title="${esc(f.detalleTarjetas)}">${x}</span>`;
    return String(x);
  };
  const cabecera = COLS_STATS.map(c => {
    const hay = c.k === 'nombre' || filas.some(f => f[c.k] != null);
    const activa = orden.k === c.k;
    const flecha = activa ? (orden.dir === 1 ? ' ↑' : ' ↓') : '';
    return `<th scope="col"${activa ? ` aria-sort="${orden.dir === 1 ? 'ascending' : 'descending'}"` : ''}>${
      hay && c.k !== 'nombre' && c.k !== 'rival'
        ? `<button type="button" class="stat-orden" data-k="${c.k}">${esc(c.t)}${flecha}</button>`
        : esc(c.t)}</th>`;
  }).join('');
  return `<div class="datos-cab"><h2>Estadísticas del once</h2>
      <span class="datos-periodo">Acumulado de temporada</span></div>
    <div class="tabla-caja" tabindex="0" role="group" aria-label="Estadísticas del once, se desplaza de lado">
      <table class="tabla-once"><thead><tr>${cabecera}</tr></thead><tbody>${
      filas.map(f => `<tr>${COLS_STATS.map(c =>
        `<td${c.k === 'nombre' ? ' class="col-nom"' : (c.k === 'rival' ? ' class="col-rival"' : '')}>${
          celda(f, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="datos-nota">Puntos por equipo y portería a cero son del club, no del jugador,
      y de los clubes no se guarda histórico: por eso van con raya. El resto es lo que llevas
      de temporada.</p>`;
}

async function renderPlantilla(){
  const seq = newRender();
  const head = $('plantillaHead'), avisos = $('plantillaAvisos');
  const layout = $('plantillaOnce'), stats = $('plantillaStats');
  if(!S.me){
    head.innerHTML = '<div class="card"><p class="empty">Esta cuenta no tiene plaza de manager.</p></div>';
    avisos.innerHTML = ''; layout.hidden = true;
    stats.innerHTML = ''; $('plantillaPartidos').innerHTML = '';
    return;
  }
  layout.hidden = false;
  const j = S.plantillaJornada;
  const cur = clamp(S.league.current_jornada);
  const d = await ensureDraft();
  if(stale(seq)) return;

  // El borrador que estás tocando, no lo guardado: si acabas de poner al
  // Madrid quieres ver marcado el Madrid al momento, sin guardar antes.
  pintarPartidosDelBorrador(j, d);
  const editable = j === cur && jornadaOpen();

  // El once con el que se cuentan los cambios. Se pide una vez por jornada y
  // se guarda: no cambia mientras editas.
  const ref = await onceAnterior(j);
  if(stale(seq)) return;
  const anteriores = new Set(ref.jugadores || []);
  const cambiados = (d.slots || [])
    .filter(s => s.club_player_id && !anteriores.has(s.club_player_id));
  const hayLimite = ref.jornada_ref != null && ref.limite != null;
  const restantes = hayLimite ? ref.limite - cambiados.length : null;
  const v = validate(d.slots);

  const badge = d.confirmed ? '<span class="badge win">Confirmada</span>'
    : (d.slots.some(s => s.club_player_id) ? '<span class="badge draw">Sin confirmar</span>' : '<span class="badge soft">Vacía</span>');
  head.innerHTML = `<div class="once-barra">
      <div class="once-quien">${ESC.escudoDe(S.me, { clase:'esc-sm' })}
        <span class="club-tag">${esc(S.me.owner_name || '—')} · ${
          editable ? 'jornada abierta' : (j === cur ? 'jornada cerrada' : 'jornada ya pasada')}</span></div>
      <div class="once-nav">${badge}
        <div class="jnav">
          <button id="pPrev" aria-label="Jornada anterior" ${j<=1?'disabled':''}><span aria-hidden="true">‹</span></button>
          <span class="lbl">Jornada ${j}</span>
          <button id="pNext" aria-label="Jornada siguiente" ${j>=N_JORNADAS?'disabled':''}><span aria-hidden="true">›</span></button>
        </div></div>
    </div>`;
  $('pPrev').addEventListener('click', () => { S.plantillaJornada = clamp(j-1); S.draft = null; renderPlantilla(); });
  $('pNext').addEventListener('click', () => { S.plantillaJornada = clamp(j+1); S.draft = null; renderPlantilla(); });

  if(!editable && !d.slots.some(s => s.club_player_id)){
    avisos.innerHTML = '<p class="empty">No alineaste en esta jornada.</p>';
    layout.hidden = true; stats.innerHTML = '';
    return;
  }

  // Los clubes sacados de la jornada no se pueden elegir. El motivo viaja
  // hasta la propia fila de la lista: si solo se avisara después de guardar,
  // alguien gastaría un hueco de su once en un jugador que no va a puntuar.
  const fuera = {};
  ((j === clamp(S.league.current_jornada) && S.jEstado && S.jEstado.clubes_fuera) || [])
    .forEach(c => { fuera[c.club_id] = c.motivo || 'fuera de esta jornada'; });
  const cruces = cruceDeLaJornada(partidosCache[j]);
  const muertos = d.slots.filter(s => s.club_id && fuera[s.club_id]);

  avisos.innerHTML = `
    ${editable ? '' : '<div class="banner locked">🔒 Esta jornada no se puede editar. Solo consulta.</div>'}
    ${d.simulada ? `<div class="banner warnb">🎲 <strong>Este once no lo has puesto tú.</strong> Lo dejó el simulador
      de la organización para probar el juego. Cámbialo a tu gusto${editable ? ' y al guardar pasa a ser tuyo' : ''}.</div>` : ''}
    ${d.desdeAnterior ? `<div class="banner infob">↩️ <span><strong>Hemos partido de tu once de la jornada ${
      d.desdeAnterior.deJornada}.</strong> ${d.desdeAnterior.faltan
        ? (d.desdeAnterior.faltan === 1
            ? 'Falta 1 por rellenar: ese jugador ya no está en su club.'
            : `Faltan ${d.desdeAnterior.faltan} por rellenar: esos jugadores ya no están en su club.`)
        : 'Están los once.'} Todavía no está guardado: repásalo, cámbialo a tu gusto y dale a
      confirmar.</span></div>` : ''}
    ${muertos.length ? `<div class="banner warnb">⚠️ <span>${
      muertos.length === 1 ? 'Un jugador tuyo no puntuará' : muertos.length + ' jugadores tuyos no puntuarán'}
      esta jornada: ${muertos.map(s => esc(clubName(s.club_id))).join(', ')}
      ${muertos.length === 1 ? 'está' : 'están'} fuera.</span></div>` : ''}`;

  $('onceEquipo').textContent = S.me.club_name;
  $('onceControles').innerHTML = editable
    ? `<label for="formSel">Formación</label>
       <select id="formSel">${Object.keys(FORMATIONS).map(f =>
         `<option value="${f}" ${f===d.formation?'selected':''}>${formacionBonita(f)}</option>`).join('')}</select>`
    : `<span class="once-formacion">Formación ${esc(formacionBonita(d.formation))}</span>`;
  $('oncePitch').innerHTML = campoHtml(d, editable, fuera);
  $('onceCambios').innerHTML = cambiosHtml(d, ref, editable, v, restantes, hayLimite);
  stats.innerHTML = statsOnceHtml(d, cruces, editable);

  const nota = $('onceNota');
  if(nota && editable){
    const faltan = d.slots.filter(s => !s.club_player_id).length;
    nota.textContent = faltan
      ? (faltan === 1 ? 'Falta 1 jugador por elegir.' : `Faltan ${faltan} jugadores por elegir.`)
      : (v.valid ? '' : v.errors.join(' '));
  }

  // Abrir un jugador: desde la camiseta y desde su fila de la tabla. El mismo
  // hueco, el mismo selector y el mismo borrador — por índice de hueco, nunca
  // por el texto que se ve.
  const abrir = i => abrirSelector(i, d, fuera, cruces);
  layout.querySelectorAll('.jugador').forEach(b =>
    b.addEventListener('click', () => abrir(+b.dataset.i)));
  stats.querySelectorAll('.stat-nom').forEach(b =>
    b.addEventListener('click', () => abrir(+b.dataset.i)));
  stats.querySelectorAll('.stat-orden').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.k, o = S.ordenStats || {};
    S.ordenStats = { k, dir: o.k === k ? -o.dir : -1 };
    renderPlantilla();
  }));

  if(!editable) return;

  /* El aspa devuelve al que salía y retira solo al que había entrado en su
     hueco. No toca el resto de cambios, aunque sean posteriores. */
  $('onceCambios').querySelectorAll('.deshacer').forEach(b => b.addEventListener('click', () => {
    const sale = b.dataset.sale, hueco = b.dataset.hueco === '' ? null : +b.dataset.hueco;
    const f = fichaDe(sale);
    if(!f) return;
    // Recuperarlo no puede dejar dos jugadores del mismo club.
    const choque = d.slots.find((s, k) => k !== hueco && s.club_id === f.club_id);
    if(choque){
      toast(`${f.name} juega en el ${clubName(f.club_id)} y ya tienes a ${choque.player_name}. `
          + 'Cambia primero a ese.', 'bad');
      return;
    }
    let i = hueco;
    if(i == null) i = d.slots.findIndex(s => !s.club_player_id && s.pos === f.pos);
    if(i == null || i < 0){
      toast(`Para recuperar a ${f.name} necesitas un hueco de ${POS_UNO[f.pos]}. `
          + 'Quita antes a alguno.', 'bad');
      return;
    }
    d.slots[i].club_id = f.club_id;
    d.slots[i].club_player_id = f.id;
    d.slots[i].player_name = f.name;
    if(d.vinculos) delete d.vinculos[i];
    d.dirty = true;
    renderPlantilla();
  }));

  /* Cambiar de esquema conserva los jugadores que caben en el nuevo.

     Se llevaba el club y el nombre pero se dejaba el identificador del
     jugador, que es lo único que de verdad lo identifica. El hueco quedaba
     vacío en pantalla y el club seguía contando como usado: un club fantasma,
     bloqueado por un jugador que ya no estaba y que por tanto no se podía
     quitar. Si cambiabas de esquema con medio once puesto, te quedabas sin
     poder elegir a nadie de esos clubes para el resto de la tarde. */
  /* Cambiar de esquema conserva a todos los que caben, y cuando sobra gente
     **se elige quién sale**, uno por uno.

     Antes se quedaba fuera el último de la lista, sin decirlo. Eso es lo
     peor que puede hacer aquí: pasas de 4-4-2 a 4-3-3, pierdes al
     centrocampista que más te importaba y te enteras al mirar el campo, si
     es que miras. Y si no lo querías, cancelar tiene que devolverte el
     estado exacto que tenías, selector incluido. */
  function aplicarFormacion(nf, elegidos){
    const byPos = {GK:[],DF:[],MF:[],FW:[]};
    d.slots.forEach((s, i) => { if(s.club_player_id) byPos[s.pos].push({ s, i }); });
    // Los que el usuario ha dicho que salen van al final de su cola.
    Object.keys(byPos).forEach(pos => {
      const fuera = (elegidos && elegidos[pos]) || [];
      byPos[pos].sort((a, b) =>
        (fuera.includes(a.s.club_player_id) ? 1 : 0) - (fuera.includes(b.s.club_player_id) ? 1 : 0));
    });
    const ns = buildSlots(nf), vinculos = {};
    ns.forEach((s, k) => {
      const pool = byPos[s.pos];
      if(pool && pool.length){
        const o = pool.shift();
        s.club_id = o.s.club_id;
        s.club_player_id = o.s.club_player_id;
        s.player_name = o.s.player_name;
        // El vínculo con el titular al que sustituyó viaja con el jugador,
        // no con el número de hueco.
        if(d.vinculos && d.vinculos[o.i]) vinculos[k] = d.vinculos[o.i];
      }
    });
    d.formation = nf; d.slots = ns; d.vinculos = vinculos; d.dirty = true;
    renderPlantilla();
  }

  $('formSel').addEventListener('change', e => {
    const nf = e.target.value, anterior = d.formation;
    const cuentaPorPos = pos => d.slots.filter(s => s.pos === pos && s.club_player_id).length;
    const nuevos = buildSlots(nf);
    const sobran = {};
    ['GK','DF','MF','FW'].forEach(pos => {
      const caben = nuevos.filter(s => s.pos === pos).length;
      const hay = cuentaPorPos(pos);
      if(hay > caben) sobran[pos] = hay - caben;
    });
    if(!Object.keys(sobran).length){ aplicarFormacion(nf); return; }

    const huecosNuevos = nuevos.filter(s => !s.club_player_id).length
      - Object.values(sobran).reduce((a, b) => a + b, 0);
    $('onceCambios').innerHTML = `<div class="cambios-cuenta"><span class="cambios-n">Pasar a ${
        esc(formacionBonita(nf))}</span></div>
      <p class="once-aviso">Con ${esc(formacionBonita(nf))} no caben todos. Elige quién sale;
        el resto se queda donde está.</p>
      ${Object.entries(sobran).map(([pos, n]) => Array.from({ length: n }, (_, k) => `
        <label class="forma-sale"><span>Sale ${esc(POS_UNO[pos])}</span>
          <select data-pos="${pos}" data-k="${k}">${d.slots
            .filter(s => s.pos === pos && s.club_player_id)
            .map((s, idx) => `<option value="${esc(s.club_player_id)}" ${
              idx === d.slots.filter(x => x.pos === pos && x.club_player_id).length - 1 - k
                ? 'selected' : ''}>${esc(s.player_name)}</option>`).join('')}</select></label>`)
        .join('')).join('')}
      <p class="once-nota">${(() => {
        const puestos = d.slots.filter(s => s.club_player_id).length;
        const sale = Object.values(sobran).reduce((a, b) => a + b, 0);
        const vacantes = 11 - (puestos - sale);
        return vacantes === 1 ? 'Quedará 1 hueco por rellenar.'
             : `Quedarán ${vacantes} huecos por rellenar.`;
      })()}</p>
      <div class="once-confirmar">
        <button type="button" class="primary" id="formaOk">Aplicar formación</button>
        <button type="button" class="link" id="formaNo">Cancelar</button></div>`;
    $('formaNo').addEventListener('click', () => { d.formation = anterior; renderPlantilla(); });
    $('formaOk').addEventListener('click', () => {
      const elegidos = {};
      $('onceCambios').querySelectorAll('select[data-pos]').forEach(sel => {
        (elegidos[sel.dataset.pos] = elegidos[sel.dataset.pos] || []).push(sel.value);
      });
      aplicarFormacion(nf, elegidos);
    });
  });

  // Guardar, a secas. Vive aparte porque confirmar también lo necesita.
  // Devuelve si ha salido bien, para que quien lo llame sepa si seguir.
  async function guardarOnce(){
    const ss = $('saveState');
    ss.textContent = 'Guardando…'; ss.className = 'save-state saving';
    const res = await DB.saveLineup(S.league.id, j, S.me.id, d.formation, d.slots);
    if(res.blocked){
      ss.textContent = 'No se ha guardado'; ss.className = 'save-state failed';
      toast('La jornada se ha cerrado mientras editabas: no se ha guardado nada.', 'bad');
      await boot();
      return false;
    }
    d.lineupId = res.lineupId || d.lineupId;
    d.dirty = false;
    invalidate(j);
    return true;
  }

  const editBtn = $('editLineup');
  if(editBtn) editBtn.addEventListener('click', () => guard(async () => {
    const res = await DB.setConfirmed(d.lineupId, false);
    if(res.blocked){ toast('La jornada está cerrada.', 'bad'); await boot(); return; }
    d.confirmed = false;
    invalidate(j);
    renderPlantilla();
  }));

  /* Confirmar guarda primero si hace falta.

     Antes no: si tenías cambios sin guardar, el botón se quedaba mirándote y
     soltaba un «guarda los cambios antes de confirmar» que desaparecía solo.
     Pulsabas Confirmar, no pasaba nada visible, y la conclusión razonable era
     que el botón estaba roto. Lo dijeron cuatro de los seis el día que
     entraron. El paso sobraba: quien confirma su once, claro que quiere
     guardarlo. */
  /* Y guarda TAMBIÉN cuando el once no se ha guardado nunca, aunque no haya
     nada «sin guardar».

     Esto estuvo roto desde el 9/12 y lo cazó Belu el 18. El borrador que se
     monta con tu once de la semana anterior nace con `dirty:false` —porque
     nadie ha tocado nada— y sin `lineupId` —porque todavía no existe en la
     base—. Quien lo daba por bueno tal cual y pulsaba Confirmar se comía un
     «No se ha podido guardar la alineación» y se quedaba sin alinear. Quien
     cambiaba un solo jugador no lo veía nunca, porque ese cambio ponía
     `dirty` y entonces sí guardaba. O sea: **fallaba justo a quien estaba
     conforme con su equipo**, que es el caso más normal de todos.

     `dirty` respondía a «¿has tocado algo?» y aquí la pregunta es otra:
     «¿hay algo que todavía no está en la base?». Un borrador recién montado
     también lo está. */
  const confBtn = $('confirmLineup');
  if(confBtn) confBtn.addEventListener('click', () => guard(async () => {
    /* Nunca se envía un once a medias. Antes el botón salía desactivado y no
       decía por qué; ahora se pulsa, dice qué falta y te lleva al primer
       hueco vacío, que es lo que ibas a tener que buscar de todos modos. */
    const hueco = d.slots.findIndex(s => !s.club_player_id);
    if(hueco >= 0){
      const faltan = d.slots.filter(s => !s.club_player_id).length;
      toast(faltan === 1 ? 'Te falta 1 jugador por elegir.'
                         : `Te faltan ${faltan} jugadores por elegir.`, 'bad');
      abrirSelector(hueco, d, fuera, cruces);
      return;
    }
    if(!v.valid){ toast(v.errors.join(' '), 'bad'); return; }
    if((d.dirty || !d.lineupId) && !await guardarOnce()) return;
    if(!d.lineupId){ toast('No se ha podido guardar la alineación.', 'bad'); return; }
    const res = await DB.setConfirmed(d.lineupId, true);
    if(res.blocked){ toast('La jornada está cerrada.', 'bad'); await boot(); return; }
    d.confirmed = true;
    invalidate(j);
    toast('Alineación confirmada', 'good');
    renderPlantilla();
  }));
}

/* ============================================================
   JORNADA
   ============================================================ */
/* ============================================================
   JORNADA
   ============================================================
   Los cruces a la izquierda y el elegido a la derecha. Antes el tuyo salía
   arriba y los demás en un acordeón que había que abrir y cerrar para
   comparar; ahora los tres se ven a la vez y cambiar de uno a otro no mueve
   nada de sitio.

   El único número grande de la pantalla es el marcador del cruce. Los
   jugadores que le quedan a cada equipo van debajo, en texto pequeño y
   separados: puestos como dos cifras enfrentadas se leían como un segundo
   resultado, y eso fue lo que se descartó al probarlo.                  */

// Quién le queda por jugar a un equipo. Un jugador está pendiente si su club
// tiene partido en esta jornada y ese partido no ha terminado. Cero minutos
// en un partido acabado NO es estar pendiente: es no haber jugado.
function pendientesDe(managerId, cache){
  const lu = (cache.lineups || []).find(l => l.manager_id === managerId);
  if(!lu) return null;                       // el once no está a la vista
  const partidos = cache.partidos || [];
  if(!partidos.length) return null;          // sin partidos no se sabe nada
  return [...(lu.lineup_slots || [])]
    .sort((a, b) => a.slot - b.slot)
    .map(s => {
      const p = partidos.find(x => x.local_club === s.club_id || x.visitante_club === s.club_id);
      return { slot: s, partido: p };
    })
    .filter(x => x.partido && !x.partido.excluido && x.partido.estado !== 'Finished')
    .sort((a, b) => new Date(a.partido.comienza || 0) - new Date(b.partido.comienza || 0));
}

function cruceFilaHtml(fr, activo){
  const v = vistaDelCruce(fr);
  const live = !!fr.has_data;
  const lado = (id, marcador, color) => {
    const m = mgr(id);
    return `<span class="cruce-eq ${color}">${ESC.escudoDe(m, { clase:'esc-cruce' })}
      <span class="cruce-nom">${esc(m.club_name)}</span>
      <b class="num">${live ? marcador : '–'}</b></span>`;
  };
  return `<button type="button" class="cruce" data-id="${esc(fr.home_id)}"
      aria-pressed="${activo}">
    ${lado(v.izqId, v.subIzq, 'izq')}
    ${lado(v.derId, v.subDer, 'der')}
  </button>`;
}

function repartoJornadaHtml(v, izq, der, live){
  if(!live) return '';
  const a = Number(v.ptsIzq), b = Number(v.ptsDer);
  if(!Number.isFinite(a) || !Number.isFinite(b)) return '';
  const puntos = n => `${n} ${n === 1 ? 'punto' : 'puntos'}`;
  if(a === b) return `${puntos(a)} cada uno`;
  const esMio = !!(S.me && (S.me.id === v.izqId || S.me.id === v.derId));
  const ganaIzq = a > b, club = ganaIzq ? izq : der, n = Math.max(a, b);
  if(!esMio) return `${puntos(n)} de liga para ${club.club_name}`;
  const ganasTu = S.me.id === (ganaIzq ? v.izqId : v.derId);
  return `<span class="${ganaIzq ? 'izq' : 'der'}">${ganasTu ? 'Ganas' : 'Pierdes'} · ${
    ganasTu ? puntos(n) : '0 puntos'}</span>`;
}

function heroHtml(fr, v, cache){
  const live = !!fr.has_data;
  const izq = mgr(v.izqId), der = mgr(v.derId);
  const gIzq = live && v.subIzq > v.subDer, gDer = live && v.subDer > v.subIzq;
  const duenyo = m => String(m.owner_name || '').trim();

  // El enlace de pendientes. Sin pendientes no se subraya ni se puede pulsar:
  // no hay nada que abrir.
  const enlace = (id, color) => {
    const lista = pendientesDe(id, cache);
    if(lista === null) return '<span class="jor-hueco" aria-hidden="true"></span>';
    if(!lista.length) return '<span class="jor-completo">Sin pendientes</span>';
    const n = lista.length;
    return `<button type="button" class="jor-pendiente ${color}" data-eq="${esc(id)}"
      aria-haspopup="dialog" aria-label="${esc(mgr(id).club_name)}, ${n} ${
        n === 1 ? 'jugador pendiente' : 'jugadores pendientes'}">${n}<span
        class="jor-larga">&nbsp;${n === 1 ? 'jugador' : 'jugadores'}</span>&nbsp;${
        n === 1 ? 'pendiente' : 'pendientes'}</button>`;
  };
  const pIzq = enlace(v.izqId, 'izq'), pDer = enlace(v.derId, 'der');
  /* La fila entera desaparece cuando no le queda nada por jugar a ninguno de
     los dos: dejar dos «Sin pendientes» es reservar sitio para contar que no
     hay nada que contar. Si uno tiene y el otro no, el que no tiene sí lo
     dice, para que no parezca que falta el dato. */
  const nIzq = (pendientesDe(v.izqId, cache) || []).length;
  const nDer = (pendientesDe(v.derId, cache) || []).length;
  const hayPendientes = nIzq > 0 || nDer > 0;

  return `<div class="jor-hero">
    ${ESC.escudoDe(izq, { clase:'esc-hero-j' })}
    <p class="jor-marcador">${live
      ? `<span class="${gIzq ? 'izq' : ''}">${v.subIzq}</span><span class="jor-raya">–</span><span class="${
          gDer ? 'der' : ''}">${v.subDer}</span>`
      : '<span>–</span><span class="jor-raya">·</span><span>–</span>'}</p>
    ${ESC.escudoDe(der, { clase:'esc-hero-j' })}
    <h2 class="jor-club izq">${esc(izq.club_name)}${
      !v.voltear ? ' <span class="jor-casa" title="Juega en casa">casa</span>' : ''}</h2>
    <p class="jor-reparto">${repartoJornadaHtml(v, izq, der, live)}</p>
    <h2 class="jor-club der">${esc(der.club_name)}${
      v.voltear ? ' <span class="jor-casa" title="Juega en casa">casa</span>' : ''}</h2>
    ${duenyo(izq) || duenyo(der)
      ? `<small>${esc(duenyo(izq))}</small><span></span><small>${esc(duenyo(der))}</small>` : ''}
    ${hayPendientes ? pIzq + '<span></span>' + pDer : ''}
  </div>`;
}

/* Las ocho comparaciones. El punto lo adjudica la cuenta y lo dice el check;
   la barra solo cuenta lo apretado que fue. Ganar 18-17 vale lo mismo que
   ganar 18-0, así que el ancho nunca decide nada. */
function filaCategoriaHtml(c, fr, v, abierta, live){
  const ancho = live ? anchoIzq(c.va, c.vb) : null;
  const cifra = x => x === null ? '—' : String(x);
  const ganaA = live && c.winner === 'a', ganaB = live && c.winner === 'b';
  const empate = live && c.winner === 'tie';
  const tic = '<svg class="jor-tic" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" '
    + 'focusable="false"><path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke="currentColor" '
    + 'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const izqGana = ganaA || empate, derGana = ganaB || empate;
  // El nombre accesible resume la fila entera: categoría, los dos equipos con
  // su cifra y a quién va el punto. Un «5 a 4» sin nombres no dice de quién es
  // cada número.
  const dice = x => x === null ? 'dato pendiente' : x;
  const dicho = `${c.label}. ${mgr(v.izqId).club_name}, ${dice(c.va)}. `
    + `${mgr(v.derId).club_name}, ${dice(c.vb)}. ` + (!live
    ? 'Todavía sin datos.'
    : ganaA ? `Punto para ${mgr(v.izqId).club_name}.`
    : ganaB ? `Punto para ${mgr(v.derId).club_name}.`
    : empate ? 'Punto para los dos.' : 'Falta un dato: sin punto adjudicado.');

  return `<div class="jor-cat${abierta ? ' abierta' : ''}">
    <button type="button" class="jor-cat-fila" data-k="${c.key}"
      aria-expanded="${abierta}" aria-controls="desg-${c.key}" aria-label="${esc(dicho)}">
      <span class="jor-vals" aria-hidden="true">
        <span class="jor-val izq ${izqGana ? 'gana' : ''}">${cifra(c.va)}${izqGana ? tic : ''}</span>
        <span class="jor-eti">${esc(c.label)}<svg class="jor-chev" width="12" height="12"
          viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M1 4L6 9 11 4"
          fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
          stroke-linejoin="round"/></svg></span>
        <span class="jor-val der ${derGana ? 'gana' : ''}">${derGana ? tic : ''}${cifra(c.vb)}</span>
      </span>
      <span class="jor-barra${ancho === null ? ' vacia' : ''}"${
        ancho === null ? '' : ` style="--ancho-izq:${ancho}"`} aria-hidden="true"><span></span><span></span></span>
    </button>
    <div class="jor-desglose" id="desg-${c.key}"${abierta ? '' : ' hidden'}></div>
  </div>`;
}

// El desglose de una categoría, en dos columnas con la misma orientación que
// el marcador. Cada nombre abre su ficha.
function desgloseCategoriaHtml(fr, v, key){
  const lado = id => {
    const lista = aportantes(fr, id, key);
    if(lista === null) return '<p class="jor-vacio">Se verá al cerrarse la jornada.</p>';
    if(!lista.length) return '<p class="jor-vacio">—</p>';
    /* La fila es nombre y cifra, como pide el diseño. Pero el número no son
       goles: es el valor ya ponderado, y el gol de un defensa cuenta 2. Quien
       ve un 2 habiendo marcado uno piensa que hay un error — lo señaló
       Pascual en noviembre. Así que la cuenta entera viaja en el nombre
       accesible y en el título, sin romper la fila. */
    return lista.map(x => {
      const cuenta = x.texto ? `${x.slot.player_name}, ${x.valor}. ${x.texto}`
                             : `${x.slot.player_name}, ${x.valor}`;
      return `<button type="button" class="jor-aporta" data-p="${esc(x.slot.club_player_id)}"
        title="${esc(cuenta)}" aria-label="${esc(cuenta + '. Ver su ficha')}"><span>${
        esc(x.slot.player_name || '—')}</span>
        <b class="${id === v.izqId ? 'izq' : 'der'}">${x.valor}</b></button>`;
    }).join('');
  };
  const a = lado(v.izqId), b = lado(v.derId);
  if(/jor-vacio/.test(a) && /jor-vacio/.test(b) && !/Se verá/.test(a + b))
    return '<p class="jor-sin">Sin aportaciones</p>';
  return `<div class="jor-dos">${a}</div><div class="jor-dos">${b}</div>`;
}

/* El campo de consulta: el mismo dibujo que en Alineación pero sin nada que
   tocar del once. Debajo del nombre, los minutos de la jornada; si su partido
   no ha terminado, cuándo juega; y si terminó sin que saliera, «No jugó». */
function campoJornadaHtml(managerId, cache, lado){
  const lu = (cache.lineups || []).find(l => l.manager_id === managerId);
  const m = mgr(managerId);
  if(!lu) return `<article class="jor-campo ${lado}">
    <h3 class="jor-campo-tit ${lado}"><span>${esc(m.club_name)}</span></h3>
    <p class="empty">Esta alineación todavía no se puede ver.</p></article>`;
  const slots = [...(lu.lineup_slots || [])].sort((a, b) => a.slot - b.slot);
  const partidos = cache.partidos || [];
  const lineas = LINEAS_CAMPO.map(pos => {
    const hay = slots.filter(s => s.pos === pos);
    return `<div class="linea linea-${pos.toLowerCase()}${hay.length >= 5 ? ' apretada' : ''}">${
      hay.map(s => {
        const ps = (cache.byPlayer || {})[s.club_player_id] || {};
        /* El apunte de debajo sale de `estadoDelJugador`, que es la misma
           cuenta que usa el resto del juego. Distingue tres cosas que se
           confundían: el que todavía no ha jugado, el que jugó su club y él
           no salió, y el partido que se está jugando ahora mismo. Los
           minutos en blanco NO son un cero. */
        const e = estadoDelJugador(s, ps, partidos);
        const pie = e.clase ? e.corto : (ps.minutes || 0) + '′';
        const porque = e.largo ? ` ${e.largo}.` : '';
        return `<button type="button" class="jugador${
            e.clase === 'fuera' ? ' sin-partido' : ''}" data-p="${esc(s.club_player_id)}"
          title="${esc(`${s.player_name} · ${clubName(s.club_id)} · ${pie}.${porque}`)}"
          aria-label="${esc(`${s.player_name}, ${clubName(s.club_id)}. ${pie}.${porque} Ver su ficha`)}">
          ${camisetaSvg(s.club_id)}<span class="j-nom">${esc(s.player_name)}</span>
          <span class="j-club est-${esc(e.clase || 'jugado')}">${esc(pie)}</span></button>`;
      }).join('')}</div>`;
  }).join('');
  return `<article class="jor-campo ${lado}">
    <h3 class="jor-campo-tit ${lado}"><span>${esc(m.club_name)}</span>
      <small>${esc(formacionBonita(lu.formation))}</small></h3>
    <div class="pitch">${cespedSvg()}${lineas}</div></article>`;
}

async function renderJornada(){
  const seq = newRender();
  const j = clamp(S.viewJornada);
  S.viewJornada = j;
  const cur = clamp(S.league.current_jornada);
  $('jLabel').textContent = `Jornada ${j}`;
  // El título ya lo dice el h1 de al lado; repetirlo en la flecha era decir
  // «Jornada 3» dos veces en la misma línea.
  $('jNum').textContent = j;
  $('jPrev').disabled = j <= 1;
  $('jNext').disabled = j >= N_JORNADAS;
  $('jNow').hidden = j === cur;

  const duelo = $('jornadaDuelo'), lista = $('jornadaCruces'), onces = $('jornadaOnces');
  duelo.innerHTML = loadingHtml();
  $('partidosReales').innerHTML = loadingHtml();

  const d = await jornadaData(j);
  if(stale(seq)) return;
  pintarPartidos('partidosReales', j, d);

  const cruces = d.results || [];
  if(!cruces.length){
    lista.innerHTML = '';
    duelo.innerHTML = '<p class="empty">Esta jornada no tiene cruces.</p>';
    onces.innerHTML = '';
    $('jEstadoTxt').textContent = '';
    return;
  }

  /* Cuál se enseña. Por defecto el tuyo, que es a lo que entra uno. Si
     cambias de jornada y el elegido ya no existe, se vuelve al tuyo en vez de
     quedarse en blanco. */
  const mio = S.me ? cruces.find(r => r.home_id === S.me.id || r.away_id === S.me.id) : null;
  let activo = cruces.find(r => r.home_id === S.cruceActivo);
  if(!activo) activo = mio || cruces[0];
  S.cruceActivo = activo.home_id;

  // El estado deportivo de la jornada, que no es lo mismo que si se puede
  // editar: una jornada cerrada para alinear puede seguir en curso.
  const algunoCargado = cruces.some(r => r.has_data);
  const todoJugado = cruces.length && cruces.every(r => r.played);
  $('jEstadoTxt').textContent = todoJugado ? 'Finalizada'
    : (algunoCargado ? 'En curso' : 'Sin empezar');

  lista.innerHTML = cruces.map(fr => cruceFilaHtml(fr, fr.home_id === activo.home_id)).join('');

  const v = vistaDelCruce(activo);
  const live = !!activo.has_data;
  const cats = catsFrom(activo, v);
  duelo.innerHTML = heroHtml(activo, v, d)
    + `<div class="jor-cats">${cats.map(c =>
        filaCategoriaHtml(c, activo, v, S.catAbierta === c.key, live)).join('')}</div>`;
  if(S.catAbierta){
    const caja = duelo.querySelector('#desg-' + S.catAbierta);
    if(caja) caja.innerHTML = desgloseCategoriaHtml(activo, v, S.catAbierta);
  }

  onces.innerHTML = `<h2 class="jor-sec-tit">Alineaciones</h2>
    <div class="jor-lados" role="tablist" aria-label="Alineación que se ve">
      ${[v.izqId, v.derId].map((id, k) => {
        const lu = (d.lineups || []).find(l => l.manager_id === id);
        return `<button type="button" role="tab" class="${k ? 'der' : 'izq'}"
          aria-selected="${(S.ladoOnce || 0) === k}" data-lado="${k}">${esc(mgr(id).club_name)}${
          lu ? ' · ' + esc(formacionBonita(lu.formation)) : ''}</button>`;
      }).join('')}
    </div>
    <div class="jor-campos" data-lado="${S.ladoOnce || 0}">
      ${campoJornadaHtml(v.izqId, d, 'izq')}
      ${campoJornadaHtml(v.derId, d, 'der')}
    </div>`;

  // ---- lo que se puede pulsar ----
  lista.querySelectorAll('.cruce').forEach(b => b.addEventListener('click', () => {
    S.cruceActivo = b.dataset.id;
    S.catAbierta = null;
    S.ladoOnce = 0;
    $('cambiarCruce').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('con-cruces');
    renderJornada();
  }));

  rayaDeLasBarras(duelo);

  duelo.querySelectorAll('.jor-cat-fila').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.k;
    S.catAbierta = S.catAbierta === k ? null : k;
    renderJornada();
    const vuelve = $('jornadaDuelo').querySelector(`.jor-cat-fila[data-k="${k}"]`);
    if(vuelve) vuelve.focus({ preventScroll: true });
  }));

  duelo.querySelectorAll('.jor-pendiente').forEach(b =>
    b.addEventListener('click', () => abrirPendientes(b.dataset.eq, d, b)));
  duelo.querySelectorAll('.jor-aporta').forEach(b =>
    b.addEventListener('click', () => abrirFicha(b.dataset.p, d, b)));
  onces.querySelectorAll('.jugador').forEach(b =>
    b.addEventListener('click', () => abrirFicha(b.dataset.p, d, b)));
  onces.querySelectorAll('.jor-lados button').forEach(b => b.addEventListener('click', () => {
    S.ladoOnce = +b.dataset.lado;
    onces.querySelector('.jor-campos').dataset.lado = S.ladoOnce;
    onces.querySelectorAll('.jor-lados button').forEach(x =>
      x.setAttribute('aria-selected', String(+x.dataset.lado === S.ladoOnce)));
  }));
}

/* La raya de 2 px entre los dos trozos de la barra. Solo se pone cuando los
   dos tienen sitio de verdad: con 12-0 no hay nada que separar y con 13-1
   taparía justo el trozo pequeño, que es el que hay que poder ver. Y eso solo
   se sabe midiendo, porque el mismo cruce mide distinto en un móvil que en un
   portátil. */
function rayaDeLasBarras(raiz){
  (raiz || document).querySelectorAll('.jor-barra:not(.vacia)').forEach(b => {
    const ancho = b.getBoundingClientRect().width;
    const pct = parseFloat(b.style.getPropertyValue('--ancho-izq'));
    if(!(ancho > 0) || !Number.isFinite(pct)) return;
    const trozo = ancho * pct / 100;
    b.classList.toggle('con-raya', trozo > 2 && (ancho - trozo) > 2);
  });
}

/* Los dos diálogos de esta pantalla. Los dos devuelven el foco a lo que los
   abrió y los dos se cierran con Escape, que es lo que hace `<dialog>` solo. */
function abrirPendientes(managerId, cache, origen){
  const lista = pendientesDe(managerId, cache) || [];
  const m = mgr(managerId), dlg = $('dlgPendientes');
  const n = lista.length;
  dlg.innerHTML = `<div class="dlg-cab">
      <div><h2 id="dlgPendTitulo">${esc(m.club_name)}</h2>
        <small>${n} ${n === 1 ? 'jugador pendiente' : 'jugadores pendientes'}</small></div>
      <form method="dialog"><button class="dlg-cerrar" aria-label="Cerrar">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
          stroke-width="1.7" aria-hidden="true" focusable="false"><path d="M4 4L16 16M4 16L16 4"/></svg>
      </button></form></div>
    <div class="dlg-filas">${lista.map(x => `<div class="dlg-fila">
      <div><b>${esc(x.slot.player_name || '—')}</b>
        <small>${esc(x.partido.local)} – ${esc(x.partido.visitante)}</small></div>
      <time>${esc(cuandoJuega(x.partido))}</time></div>`).join('')}</div>`;
  dlg.returnValue = '';
  dlg.showModal();
  dlg.addEventListener('close', () => origen && origen.focus({ preventScroll: true }), { once: true });
}

function abrirFicha(playerId, cache, origen){
  const dlg = $('dlgFicha');
  const ficha = S.players.find(p => p.id === playerId);
  // El nombre que se enseña sale del once, que es el que de verdad se alineó.
  let slot = null;
  (cache.lineups || []).forEach(l => (l.lineup_slots || []).forEach(s => {
    if(s.club_player_id === playerId && !slot) slot = s;
  }));
  const clubId = slot ? slot.club_id : (ficha ? ficha.club_id : null);
  const nombre = slot ? slot.player_name : (ficha ? ficha.name : '—');
  const p = (cache.partidos || []).find(x => x.local_club === clubId || x.visitante_club === clubId);
  const ps = (cache.byPlayer || {})[playerId] || {};
  const cs = (cache.clubStats || []).find(c => c.club_id === clubId);
  const jugado = p && p.estado === 'Finished' && !p.excluido;
  const aporte = slot && jugado ? aporteDe(slot, ps, cs, S.viewJornada) : null;

  dlg.innerHTML = `<div class="dlg-cab">
      <div><h2 id="dlgFichaTitulo">${esc(nombre)}</h2><small>${esc(clubName(clubId) || '—')}</small></div>
      <form method="dialog"><button class="dlg-cerrar" aria-label="Cerrar">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor"
          stroke-width="1.7" aria-hidden="true" focusable="false"><path d="M4 4L16 16M4 16L16 4"/></svg>
      </button></form></div>
    <div class="dlg-filas">
      ${p ? `<div class="dlg-fila"><b>${esc(p.local)} – ${esc(p.visitante)}</b>
        <time>${jugado && p.goles_local !== null
          ? `${p.goles_local}–${p.goles_visitante}` : esc(cuandoJuega(p))}</time></div>`
        : '<div class="dlg-fila"><b>Sin partido esta jornada</b></div>'}
      ${aporte ? CATS.map(c => `<div class="dlg-fila dlg-dato"><span>${esc(c.label)}</span>
        <b class="num">${aporte[c.key]}</b></div>`).join('') : ''}
    </div>`;
  dlg.returnValue = '';
  dlg.showModal();
  dlg.addEventListener('close', () => origen && origen.focus({ preventScroll: true }), { once: true });
}

/* ============================================================
   CLASIFICACIÓN
   ============================================================ */
/* La clasificación entra en un móvil.

   Con las 12 columnas la tabla medía 540 px dentro de una caja de 312: había
   que arrastrarla 228 px de lado, y lo que quedaba escondido eran los puntos,
   que es lo primero que quiere ver cualquiera. Se ven G, E, P, SF y SC —lo
   accesorio— y no se veía Pts.

   Así que en el móvil se esconden las columnas accesorias y sus números pasan a
   una línea pequeña debajo del nombre del club, siempre visible. Nada que
   pulsar ni descubrir: un dato escondido detrás de un gesto es un dato que la
   mitad de la gente no verá nunca. En el ordenador no cambia nada, que allí
   sobra sitio.

   PJ también se esconde: en esta liga los doce juegan siempre las mismas, así
   que es una columna que dice lo mismo doce veces. La racha se queda, que es de
   las que más se miran. */
function renderClasificacion(){
  const arriba = playoffArriba();
  pintarZonas();
  $('tablaClasificacion').innerHTML = `<div style="overflow-x:auto;"><table>
    <tr><th>#</th><th></th><th>Club</th>
      <th class="col-extra">PJ</th><th class="col-extra">G</th><th class="col-extra">E</th>
      <th class="col-extra">P</th><th class="col-extra">SF</th><th class="col-extra">SC</th>
      <th>Dif</th><th>Pts</th><th>Racha</th></tr>
    ${S.standings.map(s => `<tr class="st-row ${isMine(s.manager_id)?'me':''}">
      <td><span class="zone ${s.rank<=arriba?'zone-top':'zone-low'}" role="img" aria-label="${s.rank<=arriba?'Playoff por el título':'Playoff de consolación'}"></span>${s.rank}</td>
      <td style="width:34px;">${ESC.escudoDe(mgr(s.manager_id), { clase:'esc-fila' })}</td>
      <td>${esc(s.club_name)}<br><span class="club-tag">${esc(s.owner_name || '—')}</span>
        <span class="club-tag solo-movil">${s.pj} PJ · ${s.g}G ${s.e}E ${s.p}P · ${s.sub_f}-${s.sub_c}</span></td>
      <td class="col-extra">${s.pj}</td><td class="col-extra">${s.g}</td>
      <td class="col-extra">${s.e}</td><td class="col-extra">${s.p}</td>
      <td class="col-extra">${s.sub_f}</td><td class="col-extra">${s.sub_c}</td>
      <td>${s.sub_dif > 0 ? '+' : ''}${s.sub_dif}</td>
      <td><strong style="color:var(--gold);font-size:15px;">${s.pts}</strong></td>
      <td><div class="dots">${(S.form[s.manager_id]||[]).slice(-5).map(f=>`<span class="dot ${f}">${f}</span>`).join('') || '<span class="club-tag">—</span>'}</div></td>
    </tr>`).join('')}</table></div>`;
}

/* ============================================================
   PLAYOFFS
   ============================================================ */
async function renderPlayoffs(){
  const seq = newRender();
  if(!S.playoffs) S.playoffs = await DB.playoffs();
  if(stale(seq)) return;
  const { series, games } = S.playoffs;
  function bracket(el, which, base){
    const list = series.filter(s => s.bracket === which);
    if(!list.length){ el.innerHTML = '<p class="empty">El bracket se generará al cerrar la liga regular.</p>'; return; }
    el.innerHTML = list.map(s => {
      const winner = s.wins_high >= 2 ? s.high_id : (s.wins_low >= 2 ? s.low_id : null);
      const seedH = base + s.position, seedL = base + (which === 'top' ? 9 - s.position : 5 - s.position);
      return `<div class="bracket-match clickable" data-series="${s.series_id}">
        <div class="p ${winner===s.high_id?'winner':''}"><span><span class="seed">${seedH}º</span>${esc(mgr(s.high_id).club_name)}</span><span>${s.wins_high}</span></div>
        <div class="p ${winner===s.low_id?'winner':''}"><span><span class="seed">${seedL}º</span>${esc(mgr(s.low_id).club_name)}</span><span>${s.wins_low}</span></div>
        <div class="club-tag" style="margin-top:6px;">${winner ? 'Serie decidida' : 'Al mejor de 3'} · click para ver</div>
      </div>`;
    }).join('');
    el.querySelectorAll('.bracket-match').forEach(c => c.addEventListener('click', () => showSeries(c.dataset.series)));
  }
  bracket($('bracketTop'), 'top', 0);
  bracket($('bracketBottom'), 'bottom', 8);

  function showSeries(id){
    const s = series.find(x => x.series_id === id);
    const gs = games.filter(g => g.series_id === id).sort((a,b) => a.game_no - b.game_no);
    const el = $('playoffSeriesEditor');
    el.style.display = 'block';
    el.innerHTML = `<h2>${esc(mgr(s.high_id).club_name)} ${s.wins_high} — ${s.wins_low} ${esc(mgr(s.low_id).club_name)}</h2>
      <table><tr><th>Partido</th><th>Local (factor cancha)</th><th>Visitante</th><th>Subpuntos</th></tr>
      ${gs.map(g => {
        const away = g.home_id === s.high_id ? s.low_id : s.high_id;
        return `<tr><td>P${g.game_no}</td><td>${esc(mgr(g.home_id).club_name)}</td>
          <td>${esc(mgr(away).club_name)}</td>
          <td><strong>${g.home_sub !== null && g.away_sub !== null ? g.home_sub+' - '+g.away_sub : '—'}</strong></td></tr>`;
      }).join('')}</table>`;
    desplazar(el);
  }
}

/* ============================================================
   PANEL DE DIRECCIÓN
   ============================================================ */
let panelSec = 'jornada';
let statsJornada = null;

async function renderPanel(){
  const seq = newRender();
  const root = $('panelRoot');
  if(!S.isAdmin){ root.innerHTML = '<div class="card"><p class="empty">Zona de la organización.</p></div>'; return; }
  const secs = [['jornada','Jornada'],['ciclo','Automático'],['copias','Copias'],
                ['stats','Cargar resultados'],['managers','Managers'],
                ['equipos','Equipos y jugadores'],['playoffs','Playoffs'],
                ['simulador','Simulador'],['cuenta','Cuenta']];
  root.innerHTML = `<div class="subtabs">${secs.map(([k,l]) =>
      `<button data-sec="${k}" class="${panelSec===k?'active':''}">${l}</button>`).join('')}</div>
    <div id="panelBody">${loadingHtml()}</div>`;
  root.querySelector('.subtabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-sec]');
    if(!b) return;
    panelSec = b.dataset.sec;
    renderPanel();
  });
  const body = $('panelBody');
  if(stale(seq)) return;
  if(panelSec === 'jornada')       await panelJornada(body, seq);
  else if(panelSec === 'ciclo')    await panelCiclo(body, seq);
  else if(panelSec === 'copias')   await panelCopias(body, seq);
  else if(panelSec === 'stats')    await panelStats(body, seq);
  else if(panelSec === 'managers') panelManagers(body);
  else if(panelSec === 'equipos')  panelEquipos(body);
  else if(panelSec === 'playoffs') await panelPlayoffs(body, seq);
  else if(panelSec === 'simulador') await panelSimulador(body, seq);
  else                             panelCuenta(body);
}

/* ---------------------------------------------------------- AUTOMÁTICO
   La liga va sola: cada hora, la base de datos mira el estado real y decide.
   Carga los partidos que han terminado, cierra los datos de club y pasa de
   jornada cuando la ronda está entera.

   No va por calendario («los martes»), va por estado. Es lo único que aguanta
   una jornada intersemanal que acaba un jueves y encadena con otra el viernes.

   Esta pantalla existe porque una automatización sin parte de lo que ha hecho
   es una automatización en la que no se puede confiar: cuando alguien pregunte
   por qué su jugador no puntuó, la respuesta tiene que estar escrita.        */
const CLASE_AVISO = {
  carga:     {icono:'📥', nombre:'Carga'},
  avance:    {icono:'▶️', nombre:'Jornada'},
  exclusion: {icono:'🚫', nombre:'Fuera'},
  aviso:     {icono:'⚠️', nombre:'Ojo'},
  fallo:     {icono:'❌', nombre:'Fallo'}
};

function cuandoCorto(iso){
  if(!iso) return 'nunca';
  const d = new Date(iso);
  const min = Math.round((Date.now() - d) / 60000);
  if(min < 2)    return 'ahora mismo';
  if(min < 60)   return `hace ${min} min`;
  if(min < 1440) return `hace ${Math.round(min / 60)} h`;
  return d.toLocaleDateString('es-ES', {day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'});
}

async function panelCiclo(body, seq){
  let est;
  try{ est = await DB.cicloEstado(); }
  catch(err){ body.innerHTML = '<div class="card"><p class="empty">No se ha podido leer el estado del ciclo.</p></div>'; return; }
  if(stale(seq)) return;

  const avisos = est.avisos || [];
  const pl = est.plantillas || null;
  const filas = avisos.length
    ? avisos.map(a => {
        const c = CLASE_AVISO[a.clase] || {icono:'·', nombre:a.clase};
        return `<tr class="av-${esc(a.clase)}">
          <td style="white-space:nowrap;"><span aria-hidden="true">${c.icono}</span>
            <span class="club-tag">${cuandoCorto(a.cuando)}</span></td>
          <td>${a.jornada ? `<span class="club-tag">J${a.jornada}</span> ` : ''}${esc(a.texto)}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="2" class="empty" style="padding:14px;">Todavía no ha hecho nada. Normal: hasta que empiece la liga no hay nada que cargar.</td></tr>';

  body.innerHTML = `<div class="card">
    <h2>La liga, sola</h2>
    <p class="club-tag" style="margin:0 0 12px;">Cada hora mira el estado real: carga los partidos que han
      terminado, cierra los datos de club y pasa de jornada cuando la ronda está entera. No va por días
      de la semana, así que una jornada intersemanal no le afecta.</p>

    <div class="ciclo-datos">
      <div><label>Estado</label><strong class="${est.automatico ? 'ok' : 'off'}">${
        est.automatico ? 'Encendido' : 'Apagado'}</strong></div>
      <div><label>Última pasada</label><strong>${cuandoCorto(est.ultimo)}</strong></div>
      <div><label>Calendario real</label><strong>${cuandoCorto(est.calendario)}</strong></div>
      <div><label>Llamadas a la API hoy</label><strong>${est.llamadas_hoy} <span class="club-tag">de 100</span></strong></div>
      <div><label>Jornada en curso</label><strong>${est.jornada}</strong></div>
      <div><label>Cierra</label><strong>${est.cierre ? fechaCierre(new Date(est.cierre)) : 'sin hora'}</strong></div>
    </div>

    ${pl ? `<h3 style="margin:18px 0 6px;">Las plantillas</h3>
      <p class="club-tag" style="margin:0 0 8px;">El catálogo del que eligen los doce. Se repasa poco a poco
        contra la API, pero <strong>siempre después de los resultados</strong>: el repaso no empieza si el día
        lleva ya 40 llamadas y no pasa de 20 fichas diarias, así que nunca puede faltar una llamada para cargar
        una jornada por haberla gastado aquí.</p>
      <div class="ciclo-datos">
        <div><label>Fichas</label><strong>${pl.activas} <span class="club-tag">activas de ${pl.fichas}</span></strong></div>
        <div><label>Enlazadas con la API</label><strong>${pl.enlazadas} <span class="club-tag">· ${pl.sin_enlazar} aún no</span></strong></div>
        <div><label>Repasadas hoy</label><strong>${pl.repasadas_hoy} <span class="club-tag">de 20</span></strong></div>
        <div><label>Sin repasar nunca</label><strong>${pl.sin_repasar}</strong></div>
        <div><label>Repaso más antiguo</label><strong>${pl.mas_antigua ? cuandoCorto(pl.mas_antigua) : '—'}</strong></div>
        <div><label>Esperando tu decisión</label><strong class="${pl.a_revisar ? 'off' : ''}">${pl.a_revisar}</strong></div>
      </div>
      <p class="club-tag" style="margin:8px 0 0;">Las fichas que no están enlazadas son de gente que no ha jugado
        todavía ninguno de los partidos cargados. Se enlazan solas en cuanto juegan.</p>` : ''}

    <div class="row" style="margin-top:14px;gap:8px;flex-wrap:wrap;">
      <button class="btn" id="cicloAhora">Hacerlo ahora</button>
      <button class="btn ghost" id="cicloSwitch">${est.automatico ? 'Apagar el automático' : 'Encender el automático'}</button>
    </div>
    ${est.automatico ? '' : `<p class="warn" style="margin:10px 0 0;font-size:12px;">Apagado: no cargará
      nada ni pasará de jornada. Tendrás que hacerlo tú desde «Cargar resultados» y «Jornada».</p>`}
  </div>

  <div class="card">
    <h2>Parte de lo que ha hecho</h2>
    <div style="overflow-x:auto;"><table class="avisos">${filas}</table></div>
    <p class="club-tag" style="margin:10px 0 0;">Si saca un partido de una jornada lo dice aquí, y siempre
      se puede volver a meter desde «Jornada».</p>
  </div>`;

  $('cicloAhora').addEventListener('click', () => guard(async () => {
    const pasos = await DB.cicloAhora();
    toast(pasos.length
      ? pasos.map(p => p.detalle).join(' · ')
      : 'No había nada que hacer', 'good');
    await boot(); switchView('panel');
  }));
  $('cicloSwitch').addEventListener('click', () => guard(async () => {
    await DB.setLeague(S.league.id, { automatico: !est.automatico });
    toast(est.automatico ? 'Automático apagado' : 'Automático encendido', 'good');
    await boot(); switchView('panel');
  }));
}

/* ---------------------------------------------------------- SIMULADOR
   Para ver el juego entero funcionando antes de jugarlo de verdad: alinea al
   azar a quien no tenga once y cruza esas alineaciones con las estadísticas
   reales de una jornada ya cargada. Después comprueba que las cuentas del
   reglamento salen, que es lo que de verdad interesa.                        */
let simJornada = null, simPruebas = null;

async function panelSimulador(body, seq){
  if(simJornada === null) simJornada = clamp(S.league.current_jornada);
  const j = simJornada;
  const jOpts = Array.from({length:N_JORNADAS},(_,i)=>i+1)
    .map(n => `<option value="${n}" ${n===j?'selected':''}>Jornada ${n}</option>`).join('');

  const simuladas = await DB.simulatedCount(j);
  if(stale(seq)) return;

  const filas = (simPruebas || []).map(p => `<tr>
      <td>${esc(p.prueba)}</td>
      <td>${p.veredicto === 'BIEN' ? '<span class="badge win">bien</span>' : '<span class="badge lose">mal</span>'}</td>
      <td class="club-tag">${esc(p.detalle)}</td></tr>`).join('');
  const malas = (simPruebas || []).filter(p => p.veredicto !== 'BIEN').length;

  body.innerHTML = `
    <div class="admin-note">Esto no es parte del juego: es la prueba de que el juego funciona. Alinea al azar a
      quien no tenga once —<strong>nunca pisa la alineación de una persona</strong>— y cruza esas alineaciones con
      las estadísticas reales de la jornada. Al terminar puedes borrar solo lo simulado.</div>
    <div class="card"><div class="toolbar">
      <label style="margin:0;" for="simJ">Jornada</label><select id="simJ" style="max-width:150px;">${jOpts}</select>
      ${simuladas ? `<span class="pill warn">${simuladas} once(s) simulado(s)</span>`
                  : '<span class="pill">sin nada simulado</span>'}
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button class="btn" id="simRun">Simular la jornada ${j}</button>
      <button class="btn ghost" id="simCheck">Comprobar las cuentas</button>
      <button class="btn danger" id="simClear" ${simuladas ? '' : 'disabled'}>Borrar lo simulado</button>
    </div></div>
    ${simPruebas ? `<div class="card"><h2>Comprobación del reglamento · jornada ${j}</h2>
      ${malas ? `<p class="warn">${malas} prueba(s) no cuadran.</p>`
              : '<p class="ok">Las ocho pruebas cuadran.</p>'}
      <table><tr><th>Prueba</th><th>Veredicto</th><th>Detalle</th></tr>${filas}</table></div>` : ''}`;

  $('simJ').addEventListener('change', e => {
    simJornada = +e.target.value; simPruebas = null; renderPanel();
  });

  $('simRun').addEventListener('click', () => guard(async () => {
    const r = await DB.simulate(j);
    const dato = k => (r.find(x => x.concepto === k) || {}).detalle;
    invalidate(j);
    simPruebas = await DB.checkJornada(j);
    toast(`${dato('onces simulados')} once(s) simulado(s) · ${dato('cruces con datos')} cruce(s) con datos`, 'good');
    await boot(); switchView('panel');
  }));

  $('simCheck').addEventListener('click', () => guard(async () => {
    simPruebas = await DB.checkJornada(j);
    const malas = simPruebas.filter(p => p.veredicto !== 'BIEN');
    toast(malas.length ? `${malas.length} prueba(s) no cuadran` : 'Las ocho pruebas cuadran', malas.length ? 'bad' : 'good');
    renderPanel();
  }));

  $('simClear').addEventListener('click', () => guard(async () => {
    if(!confirm(`¿Borrar los onces simulados de la jornada ${j}? Las alineaciones de verdad no se tocan.`)) return;
    const n = await DB.clearSimulation(j);
    simPruebas = null;
    invalidate(j);
    toast(`${n} once(s) simulado(s) borrado(s)`, 'good');
    await boot(); switchView('panel');
  }));
}

/* ============================================================
   LOS PARTIDOS DE VERDAD
   ============================================================
   Contra quién juega cada club, en casa o fuera, y a qué hora. Se enseña
   donde se decide —en Mi Plantilla— y no solo en una pantalla aparte, porque
   el dato hace falta mientras eliges, no después.

   Lo que NO se enseña antes del cierre es cuántos managers tienen jugadores
   de cada partido: eso delataría los onces. Cada uno solo ve los suyos, que
   ya se los sabe.                                                          */
const DIA_CORTO = ['dom','lun','mar','mié','jue','vie','sáb'];
const MES_CORTO = ['ene','feb','mar','abr','may','jun',
                   'jul','ago','sep','oct','nov','dic'];

// Aquí el mes también va siempre. Una jornada puede caer a caballo entre dos
// meses, así que ni siquiera vale deducirlo del resto de partidos de la lista.
//
// Día y hora van en dos líneas a propósito. En una sola, con el mes dentro, la
// columna necesitaba veinte píxeles más y se los quitaba a los nombres de los
// clubes, que salían como «Atlético de …». El nombre del club es el dato; la
// hora es el apunte.
function partidoHora(p){
  if(!p.comienza) return esc(p.fecha || '');
  const d = new Date(p.comienza);
  return `<span class="pl-dia">${DIA_CORTO[d.getDay()]} ${d.getDate()} ${MES_CORTO[d.getMonth()]}</span>
    <span class="pl-hora">${d.toLocaleTimeString('es-ES', {hour:'2-digit', minute:'2-digit'})}</span>`;
}

// La Liga publica los horarios de una jornada unos días antes. Hasta entonces
// la API devuelve los diez partidos a la misma hora, una fecha de relleno, y
// el juego se la creía: enseñaba «dom 13 dic 17:00» para un partido que era
// el viernes a las 21:00, y la hora de cierre salía de ahí. Lo cazó Miguel
// mirando el calendario de verdad el 8/12.
//
// Diez partidos al mismo minuto no existe, así que se detecta solo. Cuando
// pasa no se enseña ninguna hora: se dice que todavía no están.
function horariosDeRelleno(partidos){
  const horas = new Set((partidos || []).map(p => p.comienza).filter(Boolean));
  return (partidos || []).length > 2 && horas.size === 1;
}

// `mios` es un mapa club_id -> nombre del jugador que tienes ahí.
function partidosHtml(partidos, mios = {}, opciones = {}){
  if(!partidos || !partidos.length){
    return '<p class="empty">No hay partidos cargados para esta jornada.</p>';
  }
  const relleno = horariosDeRelleno(partidos);
  // El lado se dice a mano, no por posición: en las filas que se pueden abrir
  // hay una flecha detrás del visitante, así que un «el último» se la comía a
  // él y alineaba mal al equipo de fuera.
  const lado = (nombre, clubId, der) => {
    const mio = mios[clubId];
    return `<span class="pl-eq${der ? ' pl-eq-der' : ''}${mio ? ' pl-mio' : ''}">${escudoClub(clubId)}<span class="pl-txt"><span class="pl-nom">${
      esc(nombre)}</span>${mio ? `<span class="pl-jug">${esc(mio)}</span>` : ''}</span></span>`;
  };
  const abrible = opciones.abrir !== false;
  return `<div class="partidos">${partidos.map(p => {
    const jugado = p.estado === 'Finished' && p.goles_local !== null;
    const marcador = jugado
      ? `<span class="pl-res num">${p.goles_local}–${p.goles_visitante}</span>`
      : `<span class="pl-vs">vs</span>`;
    // Un partido fuera de la jornada dice por qué. «Fuera» a secas obliga a
    // acordarse del aviso amarillo de aquella semana, y dos jornadas después
    // ya no se acuerda nadie de por qué su delantero no puntuó.
    const dentro = `<span class="pl-cuando">${p.excluido
      ? `<span class="pl-dia">fuera</span><span class="pl-motivo">${
          esc(p.motivo || 'sacado de la jornada')}</span>`
      : (relleno
          ? `<span class="pl-dia">sin</span><span class="pl-motivo">horario</span>`
          : partidoHora(p))}</span>
      ${lado(p.local, p.local_club)}
      ${marcador}
      ${lado(p.visitante, p.visitante_club, true)}`;
    // Solo se puede abrir lo que tiene números detrás. Un partido sin cargar
    // que se abriera para no enseñar nada es peor que uno que no se abre.
    if(!abrible || !p.cargado){
      return `<div class="pl-fila${p.excluido ? ' pl-fuera' : ''}">${dentro}</div>`;
    }
    return `<details class="pl-det" data-local="${p.local_club || ''}" data-visitante="${p.visitante_club || ''}">
      <summary class="pl-fila${p.excluido ? ' pl-fuera' : ''}">${dentro}<span class="pl-abrir" aria-hidden="true">▾</span></summary>
      <div class="pl-cuerpo">${loadingHtml()}</div>
    </details>`;
  }).join('')}</div>${relleno ? `
  <p class="aviso-relleno">La Liga todavía no ha publicado los horarios de esta jornada.
    En cuanto se publiquen aparecerán aquí, y con ellos la hora de cierre.</p>` : ''}${
  opciones.nota === false ? '' : `
  <p class="club-tag" style="margin:8px 0 0;">El primero de la lista marca la hora de cierre.
    Los tuyos van en dorado. Pulsa un partido ya jugado para ver a sus jugadores uno a uno.</p>`}`;
}

/* ============================================================
   EL PARTIDO DE VERDAD, JUGADOR A JUGADOR
   ============================================================
   Los números de los 22 ya están descargados: son los mismos que alimentan el
   resultado de la jornada. Enseñarlos no cuesta ninguna consulta más y quita
   la otra mitad de las discusiones — la de «¿seguro que ese no marcó?».

   Se rellena al abrir, no antes: en Mi Plantilla la mayoría de los partidos no
   se abren nunca y no tiene sentido pagar por ellos.                        */
const ORDEN_POS = { GK:0, DF:1, MF:2, FW:3 };

function jugadoresDelClub(clubId, cache, mis){
  const stats = cache.byPlayer || {};
  return S.players
    .filter(p => p.club_id === clubId && stats[p.id])
    .map(p => ({ ...p, st: stats[p.id], mio: mis && mis.has(p.id) }))
    .sort((a, b) =>
      (ORDEN_POS[a.pos] ?? 9) - (ORDEN_POS[b.pos] ?? 9) ||
      (b.st.minutes || 0) - (a.st.minutes || 0) ||
      a.name.localeCompare(b.name));
}

function ladoDelPartidoHtml(clubId, cache, mis){
  const js = clubId ? jugadoresDelClub(clubId, cache, mis) : [];
  if(!js.length){
    return `<div><h4>${escudoClub(clubId, 'esc-h4')}${esc(clubName(clubId) || '—')}</h4>
      <p class="empty" style="padding:10px;">Sin datos de este equipo.</p></div>`;
  }
  const filas = js.map(p => {
    const s = p.st;
    const bits = [];
    if(s.goals)   bits.push(`${s.goals}⚽`);
    if(s.assists) bits.push(`${s.assists}🎯`);
    if(s.yellow)  bits.push('🟨');
    if(s.red)     bits.push('🟥');
    if(s.shots)   bits.push(`${s.shots}🥅`);
    if(s.fouls)   bits.push(`${s.fouls}⚠️`);
    return `<tr${p.mio ? ' class="pj-mio"' : ''}>
      <td><span class="pos-tag pos-${p.pos}">${p.pos}</span></td>
      <td>${esc(p.name)}${p.mio ? ' <span class="pl-jug">tuyo</span>' : ''}</td>
      <td class="num">${s.minutes || 0}'</td>
      <td style="text-align:right;white-space:nowrap;">${bits.join(' ') || '<span class="club-tag">—</span>'}</td>
    </tr>`;
  }).join('');
  return `<div><h4>${escudoClub(clubId, 'esc-h4')}${esc(clubName(clubId) || '—')}</h4><table class="pj">${filas}</table></div>`;
}

// Rellena cada partido la primera vez que se abre. Si falla, se dice ahí mismo
// y el resto de la pantalla sigue funcionando: esto es información de apoyo.
function wirePartidos(el, j, mis){
  el.querySelectorAll('details.pl-det').forEach(det => {
    det.addEventListener('toggle', async () => {
      if(!det.open || det.dataset.listo) return;
      det.dataset.listo = '1';
      const cuerpo = det.querySelector('.pl-cuerpo');
      try{
        const cache = S.cache[j] || await jornadaData(j);
        cuerpo.innerHTML = `<div class="pj-grid">
          ${ladoDelPartidoHtml(det.dataset.local, cache, mis)}
          ${ladoDelPartidoHtml(det.dataset.visitante, cache, mis)}</div>`;
      }catch(err){
        delete det.dataset.listo;
        cuerpo.innerHTML = '<p class="empty">No se han podido cargar los jugadores de este partido.</p>';
      }
    });
  });
}

// Pinta los partidos en un hueco, marcando los jugadores propios. Si falla la
// consulta no se rompe la pantalla: se queda el hueco con un aviso, porque
// esto es información de apoyo y no impide jugar.
async function pintarPartidos(donde, j, d){
  const el = $(donde);
  if(!el) return;
  try{
    const partidos = await DB.matchesOfJornada(j);
    const mios = {}, mis = new Set();
    const lu = d && d.lineups && S.me
      ? d.lineups.find(l => l.manager_id === S.me.id) : null;
    (lu ? (lu.lineup_slots || []) : []).forEach(s => {
      if(s.club_id) mios[s.club_id] = s.player_name || 'tuyo';
      if(s.club_player_id) mis.add(s.club_player_id);
    });
    el.innerHTML = partidosHtml(partidos, mios);
    wirePartidos(el, j, mis);
  }catch(err){
    el.innerHTML = '<p class="empty">No se han podido cargar los partidos de Primera.</p>';
  }
}

// En Mi Plantilla se marca con lo que tienes puesto AHORA en la pantalla, no
// con lo guardado, para que al cambiar un club se vea al momento dónde juega.
let partidosCache = {};
// El once con el que se cuentan los cambios. No cambia mientras editas, así
// que se pide una vez por jornada.
let refCache = {};
/* Los partidos, tal como los quiere la pantalla de Alineación: dos columnas,
   el local a la izquierda, la hora o el resultado en medio y el visitante a
   la derecha, con TU jugador en verde debajo de su club.

   Vive aparte de `partidosHtml` a propósito: aquel lo usa también la pestaña
   de Jornada y allí la fila es otra cosa. Tocarlo habría cambiado una
   pantalla que nadie pidió cambiar.

   Y los dos gestos van separados, sin botones metidos dentro de botones: el
   centro abre el partido, el nombre de tu jugador abre tu jugador. */
function partidosDelOnceHtml(partidos, mios, editable){
  if(!partidos || !partidos.length)
    return '<p class="empty">No hay partidos cargados para esta jornada.</p>';
  const relleno = horariosDeRelleno(partidos);
  const lado = (nombre, clubId, der) => {
    const mio = mios[clubId];
    return `<div class="game-eq${der ? ' game-der' : ''}">
      <span class="game-club">${esc(nombre)}</span>
      ${mio ? `<button type="button" class="game-mio" data-i="${mio.i}"${
        editable ? '' : ' disabled'}>${esc(mio.nombre)}</button>` : ''}</div>`;
  };
  return `<div class="games">${partidos.map((p, k) => {
    const jugado = p.estado === 'Finished' && p.goles_local !== null;
    const centro = p.excluido
      ? `<span class="game-dia">fuera</span><span class="game-hora">${
          esc(p.motivo || 'de la jornada')}</span>`
      : jugado
        ? `<span class="game-dia">${esc(diaCorto(p))}</span><span class="game-hora num">${
            p.goles_local}–${p.goles_visitante}</span>`
        : relleno
          ? '<span class="game-dia">sin</span><span class="game-hora">horario</span>'
          : `<span class="game-dia">${esc(diaCorto(p))}</span><span class="game-hora">${
              esc(horaCorta(p))}</span>`;
    const abrible = jugado && p.cargado;
    return `<div class="game-wrap" data-k="${k}" data-local="${p.local_club || ''}"
        data-visitante="${p.visitante_club || ''}">
      <div class="game${p.excluido ? ' game-fuera' : ''}">
        ${lado(p.local, p.local_club)}
        ${abrible
          ? `<button type="button" class="game-centro" aria-expanded="false"
              aria-label="Ver el ${esc(p.local)} contra ${esc(p.visitante)} jugador a jugador">${centro}</button>`
          : `<div class="game-centro quieto">${centro}</div>`}
        ${lado(p.visitante, p.visitante_club, true)}
      </div>
      <div class="game-detalle" hidden></div>
    </div>`;
  }).join('')}</div>${relleno ? `
    <p class="datos-nota">La Liga todavía no ha publicado los horarios de esta jornada.
      En cuanto se publiquen aparecerán aquí, y con ellos la hora de cierre.</p>` : ''}`;
}
const diaCorto = p => p.comienza
  ? `${DIA_CORTO[new Date(p.comienza).getDay()]} ${new Date(p.comienza).getDate()}` : '';
const horaCorta = p => p.comienza
  ? new Date(p.comienza).toLocaleTimeString('es-ES', { hour:'2-digit', minute:'2-digit' }) : '';

async function pintarPartidosDelBorrador(j, d){
  const el = $('plantillaPartidos');
  if(!el) return;
  if(!partidosCache[j]){
    el.innerHTML = loadingHtml();
    try{ partidosCache[j] = await DB.matchesOfJornada(j); }
    catch(err){ el.innerHTML = '<p class="empty">No se han podido cargar los partidos de Primera.</p>'; return; }
  }
  const mios = {}, mis = new Set();
  (d.slots || []).forEach((s, i) => {
    if(s.club_id) mios[s.club_id] = { nombre: s.player_name || 'tuyo', i };
    if(s.club_player_id) mis.add(s.club_player_id);
  });
  const editable = j === clamp(S.league.current_jornada) && jornadaOpen();
  el.innerHTML = '<div class="datos-cab"><h2>Partidos de la jornada</h2></div>'
    + partidosDelOnceHtml(partidosCache[j], mios, editable);

  el.querySelectorAll('.game-mio').forEach(b => b.addEventListener('click', () => {
    const fuera = {};
    ((j === clamp(S.league.current_jornada) && S.jEstado && S.jEstado.clubes_fuera) || [])
      .forEach(c => { fuera[c.club_id] = c.motivo || 'fuera de esta jornada'; });
    abrirSelector(+b.dataset.i, d, fuera, cruceDeLaJornada(partidosCache[j]));
  }));
  el.querySelectorAll('.game-centro').forEach(b => b.addEventListener('click', async () => {
    const caja = b.closest('.game-wrap'), cuerpo = caja.querySelector('.game-detalle');
    const abierto = !cuerpo.hidden;
    cuerpo.hidden = abierto;
    b.setAttribute('aria-expanded', String(!abierto));
    if(abierto || cuerpo.dataset.listo) return;
    cuerpo.dataset.listo = '1';
    cuerpo.innerHTML = loadingHtml();
    try{
      const cache = S.cache[j] || await jornadaData(j);
      cuerpo.innerHTML = `<div class="pj-grid">
        ${ladoDelPartidoHtml(caja.dataset.local, cache, mis)}
        ${ladoDelPartidoHtml(caja.dataset.visitante, cache, mis)}</div>`;
    }catch(err){
      delete cuerpo.dataset.listo;
      cuerpo.innerHTML = '<p class="empty">No se han podido cargar los datos del partido.</p>';
    }
  }));
}

// Un datetime-local quiere «2026-09-18T20:59» en hora local, sin zona.
function paraInput(d){
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function panelJornada(body, seq){
  const cur = clamp(S.league.current_jornada);
  const locked = S.league.lineups_locked;
  const [d, est, alin] = await Promise.all([
    jornadaData(cur),
    DB.jornadaEstado(cur).catch(() => ({})),
    DB.estadoAlineaciones(cur).catch(() => [])]);
  if(stale(seq)) return;
  body.innerHTML = `
    <div class="admin-note">El ciclo de una jornada: <strong>abierta</strong> (cada uno alinea a ciegas) →
      <strong>cerrada</strong> (se destapan los onces) → cargas los resultados → pasas a la siguiente.</div>
    <div class="card">
      <h2>Jornada en juego</h2>
      <div style="display:flex;flex-wrap:wrap;gap:8px;">${Array.from({length:N_JORNADAS},(_,i)=>i+1)
        .map(n => `<div class="jchip ${n===cur?'cur':''}" data-j="${n}">Jornada ${n}${n===cur?' ✓':''}</div>`).join('')}</div>
      <div style="margin-top:16px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <button class="btn ${locked?'ghost':''}" id="toggleLock">${locked?'Reabrir la jornada':'Cerrar ya, a mano'}</button>
        <span class="club-tag">${locked
          ? 'Cerrada a mano: nadie puede editar y todos ven todos los onces.'
          : 'Solo hace falta si quieres adelantar el cierre. Normalmente cierra sola.'}</span>
      </div>
    </div>
    <div class="card">
      <h2>Cuándo se cierra la jornada ${cur}</h2>
      <p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">
        La marca el primer partido de la jornada que no esté excluido. A esa hora se bloquean
        las alineaciones y se destapan los onces, sin que nadie tenga que hacer nada.</p>
      <div class="toolbar">
        <span class="pill ${est.cerrada ? 'warn' : ''}">${
          est.cerrada ? 'Ya cerrada'
          : (est.cierre ? 'Cierra ' + fechaCierre(new Date(est.cierre)) : 'Sin hora: refresca el calendario')}</span>
        ${est.a_mano ? '<span class="pill warn">hora puesta a mano</span>' : ''}
      </div>
      <div class="toolbar" style="margin-bottom:0;">
        <label style="margin:0;" for="cierreManual">Cambiar la hora</label>
        <input type="datetime-local" id="cierreManual" style="max-width:230px;"
               value="${est.cierre ? paraInput(new Date(est.cierre)) : ''}">
        <button class="btn ghost small" id="cierreGuardar">Fijar</button>
        <button class="btn ghost small" id="cierreAuto" ${est.a_mano ? '' : 'disabled'}>Volver al automático</button>
      </div>
    </div>
    <div class="card"><h2>Estado de las alineaciones · jornada ${cur}</h2>
      <table><tr><th>#</th><th>Club</th><th>Manager</th><th>Formación</th><th>Estado</th></tr>
      ${alin.map(a => {
        // Cuántos lleva puestos, no quiénes. Desde que la organización no ve
        // los onces ajenos con la jornada abierta, esto sale de una consulta
        // aparte que no devuelve ni un nombre de jugador.
        const state = !a.jugadores ? '<span class="badge lose">Sin alinear</span>'
          : (a.confirmada ? '<span class="badge win">Confirmada</span>'
             : `<span class="badge draw">${a.jugadores} de 11, sin confirmar</span>`);
        return `<tr><td>${a.slot}</td><td>${esc(a.club_name)}</td>
          <td>${a.owner_name ? esc(a.owner_name) : '<span class="club-tag">plaza libre</span>'}</td>
          <td>${a.formation ? esc(formacionBonita(a.formation)) : '—'}</td><td>${state}</td></tr>`;
      }).join('')}</table>
      <p class="club-tag" style="margin:10px 0 0;">Puedes ver quién ha alineado, pero no a quién ha
        puesto: con la jornada abierta los onces están ocultos también para la organización.</p></div>`;

  body.querySelectorAll('.jchip').forEach(c => c.addEventListener('click', () => guard(async () => {
    // Al cambiar de jornada se quita el cierre a mano: si no, la jornada
    // nueva nacía cerrada y había que acordarse de reabrirla. A partir de
    // aquí manda la hora del primer partido.
    await DB.setLeague(S.league.id, { current_jornada: +c.dataset.j, lineups_locked: false });
    toast(`Jornada ${c.dataset.j} en juego`, 'good');
    await boot(); switchView('panel');
  })));
  $('toggleLock').addEventListener('click', () => guard(async () => {
    await DB.setLeague(S.league.id, { lineups_locked: !locked });
    toast(locked ? 'Jornada reabierta' : 'Jornada cerrada a mano', 'good');
    await boot(); switchView('panel');
  }));
  $('cierreGuardar').addEventListener('click', () => guard(async () => {
    const v = $('cierreManual').value;
    if(!v){ toast('Elige una fecha y una hora', 'bad'); return; }
    await DB.setDeadline(cur, new Date(v).toISOString());
    toast('Hora de cierre fijada', 'good');
    await boot(); switchView('panel');
  }));
  $('cierreAuto').addEventListener('click', () => guard(async () => {
    await DB.setDeadline(cur, null);
    toast('Vuelve a mandar el calendario', 'good');
    await boot(); switchView('panel');
  }));
}

async function panelStats(body, seq){
  if(statsJornada === null) statsJornada = clamp(S.league.current_jornada);
  const j = statsJornada;
  const [d, picked] = await Promise.all([jornadaData(j), DB.pickedPlayers(j)]);
  if(stale(seq)) return;

  const jOpts = Array.from({length:N_JORNADAS},(_,i)=>i+1)
    .map(n => `<option value="${n}" ${n===j?'selected':''}>Jornada ${n}</option>`).join('');

  // clubes que aparecen en alguna alineación de la jornada
  const clubIds = [...new Set(d.lineups.flatMap(l => (l.lineup_slots||[]).map(s => s.club_id)).filter(Boolean))]
    .sort((a,b) => clubName(a).localeCompare(clubName(b)));

  const csRows = clubIds.map(id => {
    const cs = d.clubStats.find(c => c.club_id === id) || {team_points:0, clean_sheet:false, played:true};
    return `<div class="grid cols-3" data-club="${id}" style="align-items:end;margin-bottom:10px;">
      <div><label>Club</label><strong style="font-size:13px;">${esc(clubName(id))}</strong></div>
      <div><label aria-hidden="true">Pts. de liga</label><input type="number" class="cTp" aria-label="Puntos de liga de ${esc(clubName(id))}" value="${cs.team_points}" min="0" max="3"></div>
      <div><label>Portería a 0 / ¿jugó?</label>
        <select class="cCs" aria-label="Portería a cero de ${esc(clubName(id))}"><option value="0" ${!cs.clean_sheet?'selected':''}>Sin portería a 0</option><option value="1" ${cs.clean_sheet?'selected':''}>Portería a 0</option></select>
        <select class="cPl" style="margin-top:4px;" aria-label="¿Jugó el ${esc(clubName(id))}?"><option value="1" ${cs.played!==false?'selected':''}>Jugó</option><option value="0" ${cs.played===false?'selected':''}>No jugó</option></select>
      </div></div>`;
  }).join('');

  const pRows = picked.map(p => {
    const ps = d.byPlayer[p.club_player_id] || {};
    const n = k => ps[k] || 0;
    return `<tr data-player="${p.club_player_id}">
      <td style="min-width:170px;"><span class="pos-tag pos-${p.pos}">${p.pos}</span> ${esc(p.player_name)}
        <br><span class="club-tag">${esc(p.club_name)}${p.elegido_por > 1 ? ' · lo tienen '+p.elegido_por : ''}</span></td>
      <td><input type="number" class="pG"  value="${n('goals')}" min="0"></td>
      <td><input type="number" class="pA"  value="${n('assists')}" min="0"></td>
      <td><input type="number" class="pY"  value="${n('yellow')}" min="0" max="1"></td>
      <td><input type="number" class="pR"  value="${n('red')}" min="0" max="1"></td>
      <td><input type="number" class="pF"  value="${n('fouls')}" min="0"></td>
      <td><input type="number" class="pS"  value="${n('shots')}" min="0"></td>
      <td><input type="number" class="pM"  value="${n('minutes')}" min="0" max="120"></td></tr>`;
  }).join('');

  const cruces = d.results.map(fr => {
    const live = fr.has_data;
    return `<tr><td>${esc(mgr(fr.home_id).club_name)}</td>
      <td style="text-align:center;font-weight:bold;white-space:nowrap;">${live ? fr.sub_home+' - '+fr.sub_away : '– · –'}</td>
      <td>${esc(mgr(fr.away_id).club_name)}</td>
      <td style="text-align:center;" class="club-tag">${live ? fr.pts_home+' - '+fr.pts_away : 'pendiente'}</td></tr>`;
  }).join('');

  const repes = picked.filter(p => p.elegido_por > 1).length;

  // los partidos de Primera de esa jornada, para poder cargarlos de la API
  let partidos = [];
  try { partidos = await DB.matchesOfJornada(j); }
  catch(e){ partidos = null; }
  if(stale(seq)) return;
  const jugados    = (partidos || []).filter(p => p.estado === 'Finished');
  const porCargar  = jugados.filter(p => !p.cargado);
  const sinJugar   = (partidos || []).length - jugados.length;

  // Qué partidos están sacados de esta jornada, para poder devolverlos.
  const estJ = await DB.jornadaEstado(j).catch(() => ({}));
  if(stale(seq)) return;
  const clubesFuera = new Set(((estJ && estJ.clubes_fuera) || []).map(c => c.club));

  const mRows = (partidos || []).map(p => {
    const marcador = p.goles_local === null ? '–' : `${p.goles_local}-${p.goles_visitante}`;
    const sacado = clubesFuera.has(p.local) || clubesFuera.has(p.visitante);
    const estado = sacado
      ? '<span class="pill warn">fuera de la jornada</span>'
      : (p.estado !== 'Finished'
        ? '<span class="club-tag">sin jugar</span>'
        : (p.cargado ? '<span class="badge win">cargado</span>' : '<span class="pill warn">pendiente</span>'));
    return `<tr data-match="${p.match_id}" class="${sacado ? 'fuera' : ''}">
      <td class="club-tag" style="white-space:nowrap;">${esc(p.fecha || '')}</td>
      <td>${esc(p.local)}</td>
      <td style="text-align:center;font-weight:bold;white-space:nowrap;">${marcador}</td>
      <td>${esc(p.visitante)}</td>
      <td style="text-align:right;" class="mEstado">${estado}</td>
      <td style="text-align:right;"><button class="btn ghost small ${sacado ? 'mMeter' : 'mSacar'}">${
        sacado ? 'Devolver' : 'Sacar'}</button></td></tr>`;
  }).join('');

  body.innerHTML = `
    <div class="admin-note">Cada jugador se introduce <strong>una sola vez</strong> y cuenta para todos los managers
      que lo eligieron.${repes ? ` Esta jornada hay ${repes} jugador(es) elegido(s) por más de uno.` : ''}
      Lo normal es cargarlo todo de la API; los formularios de abajo son para corregir a mano si hace falta.</div>
    <div class="card"><div class="toolbar">
      <label style="margin:0;" for="stJ">Jornada</label><select id="stJ" style="max-width:150px;">${jOpts}</select>
      <span class="pill">${clubIds.length} club(es)</span>
      <span class="pill">${picked.length} jugador(es) elegido(s)</span>
    </div></div>
    <div class="card"><h2>Cargar de la API · jornada ${j}</h2>
      ${partidos === null
        ? '<p class="warn">No se ha podido leer el calendario real. Prueba a refrescarlo.</p>'
        : `<p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">
            Baja de Highlightly los goles, asistencias, minutos, faltas, tiros y tarjetas de los 22 jugadores
            de cada partido, y saca del marcador los puntos de equipo y la portería a cero. Va de partido en
            partido: son unos segundos cada uno.</p>
          <div class="toolbar">
            <span class="pill">${jugados.length} jugado(s)</span>
            ${porCargar.length ? `<span class="pill warn">${porCargar.length} por cargar</span>`
                               : '<span class="pill">todos cargados</span>'}
            ${sinJugar ? `<span class="pill">${sinJugar} sin jugar</span>` : ''}
          </div>
          ${mRows ? `<div style="overflow-x:auto;"><table id="mTabla">${mRows}</table></div>` : '<p class="empty">Esta jornada no tiene partidos en el calendario real.</p>'}
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button class="btn" id="loadJornada" ${porCargar.length ? '' : 'disabled'}>
              ${porCargar.length ? `Cargar ${porCargar.length} partido(s)` : 'Nada por cargar'}</button>
            <button class="btn ghost small" id="reloadJornada">Volver a cargar todos</button>
            <button class="btn ghost small" id="refreshFixtures">Refrescar calendario</button>
            <span id="loadProgress" class="club-tag"></span>
          </div>`}
    </div>
    ${picked.length === 0 ? '<div class="card"><p class="empty">Nadie ha alineado todavía en esta jornada. Los datos ya cargados se aplicarán en cuanto alineen.</p></div>' : `
    <div class="card"><h2>Datos de los clubes reales</h2>${csRows}
      <button class="btn small" id="saveClubStats">Guardar datos de clubes</button></div>
    <div class="card"><h2>Jugadores elegidos · jornada ${j}</h2>
      <div style="overflow-x:auto;"><table>
        <tr><th>Jugador</th><th>Gol</th><th>Asist</th><th>Am</th><th>Roja</th><th>Faltas</th><th>Tiros</th><th>Min</th></tr>
        ${pRows}</table></div>
      <div style="margin-top:14px;"><button class="btn" id="savePlayerStats">Guardar estadísticas</button></div></div>
    <div class="card"><h2>Cómo quedan los cruces</h2>
      <table><tr><th>Local</th><th style="text-align:center;">Subpuntos</th><th>Visitante</th><th style="text-align:center;">Pts liga</th></tr>
      ${cruces}</table></div>`}`;

  $('stJ').addEventListener('change', e => { statsJornada = +e.target.value; renderPanel(); });

  // La carga va partido a partido y va contando en pantalla. Si uno falla, los
  // demás siguen: lo cargado queda cargado y el fallo se dice al final.
  const cargarPartidos = async lista => {
    const prog = $('loadProgress');
    const btns = [$('loadJornada'), $('reloadJornada'), $('refreshFixtures')].filter(Boolean);
    btns.forEach(b => b.disabled = true);
    let ok = 0, fallos = [], fichas = 0, altas = 0;
    for(const [i, p] of lista.entries()){
      if(prog) prog.textContent = `${i+1} de ${lista.length} · ${p.local} - ${p.visitante}…`;
      const celda = body.querySelector(`tr[data-match="${p.match_id}"] .mEstado`);
      if(celda) celda.innerHTML = '<span class="club-tag">cargando…</span>';
      try{
        const r = await DB.loadMatch(p.match_id);
        ok++; fichas += r.guardados || 0; altas += r.nuevos || 0;
        if(celda) celda.innerHTML = '<span class="badge win">cargado</span>';
      }catch(e){
        fallos.push(`${p.local} - ${p.visitante}: ${e.message}`);
        if(celda) celda.innerHTML = '<span class="pill warn">falló</span>';
      }
    }
    if(ok){
      try{ await DB.closeClubData(j); }
      catch(e){ fallos.push('datos de club: ' + e.message); }
    }
    if(prog) prog.textContent = '';
    invalidate(j);
    if(fallos.length){
      toast(`${ok} de ${lista.length} cargados. Falló: ${fallos[0]}`, 'bad');
    }else{
      toast(`${ok} partido(s) · ${fichas} fichas${altas ? ` · ${altas} jugador(es) nuevo(s)` : ''}`, 'good');
    }
    await boot(); switchView('panel');
  };

  const lj = $('loadJornada');
  if(lj) lj.addEventListener('click', () => guard(() => cargarPartidos(porCargar)));

  const rj = $('reloadJornada');
  if(rj) rj.addEventListener('click', () => guard(async () => {
    if(!jugados.length){ toast('No hay partidos jugados en esta jornada', 'bad'); return; }
    if(!confirm(`¿Volver a cargar los ${jugados.length} partidos? Gasta ${jugados.length} llamadas de las 100 del día.`)) return;
    await cargarPartidos(jugados);
  }));

  const rf = $('refreshFixtures');
  if(rf) rf.addEventListener('click', () => guard(async () => {
    const n = await DB.refreshFixtures();
    toast(`Calendario refrescado · ${n} partido(s)`, 'good');
    invalidate(j);
    await boot(); switchView('panel');
  }));

  // Sacar un partido de la jornada, o devolverlo. Sirve para el aplazado —sus
  // clubes no puntúan— y sobre todo para el adelantado, donde además arrastra
  // la hora de cierre al día del partido si no se saca.
  body.querySelectorAll('[data-match] .mSacar').forEach(b =>
    b.addEventListener('click', () => guard(async () => {
      const fila = b.closest('[data-match]');
      const cual = fila.children[1].textContent + ' – ' + fila.children[3].textContent;
      const motivo = prompt(`¿Por qué sale «${cual}» de la jornada ${j}?\n`
        + 'Ej.: aplazado · adelantado, ya se jugó', 'aplazado');
      if(motivo === null) return;
      await DB.excludeMatch(j, +fila.dataset.match, motivo);
      toast('Partido fuera de la jornada. Sus dos clubes no puntúan', 'good');
      invalidate(j);
      await boot(); switchView('panel');
    })));
  body.querySelectorAll('[data-match] .mMeter').forEach(b =>
    b.addEventListener('click', () => guard(async () => {
      const fila = b.closest('[data-match]');
      await DB.includeMatch(j, +fila.dataset.match);
      toast('Partido devuelto a la jornada', 'good');
      invalidate(j);
      await boot(); switchView('panel');
    })));

  const scb = $('saveClubStats');
  if(scb) scb.addEventListener('click', () => guard(async () => {
    const rows = [...body.querySelectorAll('[data-club]')].map(r => ({
      league_id: S.league.id, jornada: j, club_id: r.dataset.club,
      team_points: +r.querySelector('.cTp').value || 0,
      clean_sheet: r.querySelector('.cCs').value === '1',
      played:      r.querySelector('.cPl').value === '1'
    }));
    await DB.upsertClubStats(rows);
    invalidate(j);
    toast('Datos de clubes guardados', 'good');
    await boot(); switchView('panel');
  }));

  const spb = $('savePlayerStats');
  if(spb) spb.addEventListener('click', () => guard(async () => {
    const rows = [...body.querySelectorAll('tr[data-player]')].map(r => ({
      league_id: S.league.id, jornada: j, club_player_id: r.dataset.player,
      goals:         +r.querySelector('.pG').value || 0,
      assists:       +r.querySelector('.pA').value || 0,
      yellow:        +r.querySelector('.pY').value || 0,
      red:           +r.querySelector('.pR').value || 0,
      fouls:         +r.querySelector('.pF').value || 0,
      shots:         +r.querySelector('.pS').value || 0,
      minutes:       +r.querySelector('.pM').value || 0
    }));
    await DB.upsertPlayerStats(rows);
    invalidate(j);
    toast('Estadísticas guardadas', 'good');
    await boot(); switchView('panel');
  }));
}

function panelManagers(body){
  body.innerHTML = `<div class="admin-note">Puedes corregir el nombre del club o del manager. Liberar una plaza la
      deja libre para que otro la fiche: quien la tenía pierde el acceso a ese club.
      <strong>Como no hay correos, tú eres el «he olvidado mi contraseña»</strong>: si alguien no puede entrar,
      le pones una nueva aquí y se la pasas.</div>
    <div class="card"><h2>Managers</h2>
    ${S.managers.map(m => `<div data-m="${m.id}" style="margin-bottom:16px;padding-bottom:14px;border-bottom:1px solid rgba(244,241,230,0.07);">
      <div class="grid cols-3" style="align-items:end;">
        <div><label aria-hidden="true">Plaza ${m.slot} — club</label><input type="text" class="mClub" aria-label="Nombre del club de la plaza ${m.slot}" value="${esc(m.club_name)}"></div>
        <div><label aria-hidden="true">Manager</label><input type="text" class="mOwner" aria-label="Nombre del manager de la plaza ${m.slot}" value="${esc(m.owner_name)}" placeholder="libre"></div>
        <div style="display:flex;gap:6px;">
          <button class="btn small mSave">Guardar</button>
          <button class="btn ghost small mFree" ${m.user_id ? '' : 'disabled'}>Liberar</button>
        </div>
      </div>
      <div class="toolbar" style="margin:8px 0 0;">
        ${m.usuario
          ? `<span class="pill">usuario: <strong>${esc(m.usuario)}</strong></span>
             <input type="text" class="mPass" placeholder="contraseña nueva, mínimo 8"
                    aria-label="Contraseña nueva para ${esc(m.usuario)}" style="max-width:230px;">
             <button class="btn ghost small mReset">Reponer contraseña</button>`
          : '<span class="club-tag">plaza libre · sin cuenta</span>'}
      </div>
    </div>`).join('')}</div>`;

  body.querySelectorAll('[data-m]').forEach(row => {
    const id = row.dataset.m;
    row.querySelector('.mSave').addEventListener('click', () => guard(async () => {
      await DB.adminSetManager(id, {
        club_name: row.querySelector('.mClub').value.trim() || 'Plaza',
        owner_name: row.querySelector('.mOwner').value.trim()
      });
      toast('Manager guardado', 'good');
      await boot(); switchView('panel');
    }));
    row.querySelector('.mFree').addEventListener('click', () => guard(async () => {
      const m = mgr(id);
      if(!confirm(`¿Liberar la plaza ${m.slot}? Quien la tenía perderá el acceso a ese club.`)) return;
      await DB.freeSlot(id);
      toast('Plaza liberada', 'good');
      await boot(); switchView('panel');
    }));
    const reset = row.querySelector('.mReset');
    if(reset) reset.addEventListener('click', () => guard(async () => {
      const campo = row.querySelector('.mPass');
      const nueva = campo.value;
      if(!nueva){ toast('Escribe la contraseña nueva antes', 'bad'); return; }
      const m = mgr(id);
      if(!confirm(`¿Ponerle una contraseña nueva a ${m.usuario}? La que tuviera deja de servir.`)) return;
      const quien = await DB.resetPassword(id, nueva);
      campo.value = '';
      toast(`Contraseña nueva para ${quien}. Pásasela.`, 'good');
    }));
  });
}

const SPANISH_POS = {
  'portero':'GK','guardameta':'GK','arquero':'GK',
  'defensa':'DF','defensa central':'DF','central':'DF','lateral':'DF',
  'lateral izquierdo':'DF','lateral derecho':'DF',
  'carrilero izquierdo':'DF','carrilero derecho':'DF','carrilero':'DF',
  'medio':'MF','medio centro':'MF','mediocampista':'MF','centrocampista':'MF',
  'pivote':'MF','mediocentro':'MF','mediocentro defensivo':'MF','mediocentro ofensivo':'MF',
  'mediapunta':'MF','interior derecho':'MF','interior izquierdo':'MF','interior':'MF',
  'extremo':'FW','extremo izquierdo':'FW','extremo derecho':'FW',
  'delantero':'FW','delantero centro':'FW','segundo delantero':'FW','ariete':'FW'
};

// Reconoce tres formatos de pegado:
//   A · "Nombre - GK"                            (posición ya en clave)
//   B · "Nombre<tab>Portero" o "Nombre Portero"  (posición al final de la línea)
//   C · la posición en su propia línea y el nombre unas líneas más arriba
//       (así lo suelta el bloque de Transfermarkt)
const POS_PHRASES = Object.keys(SPANISH_POS).sort((a, b) => b.length - a.length);

// Devuelve {name, pos} si la línea termina en una posición en español. Se prueban
// las frases largas primero, para que "defensa central" gane a "defensa".
function trailingPos(line){
  const low = line.toLowerCase();
  for(const p of POS_PHRASES){
    if(low === p) return { name:'', pos:SPANISH_POS[p] };
    if(low.endsWith(p) && /[\s\t,;·|-]/.test(low[low.length - p.length - 1] || '')){
      const name = line.slice(0, line.length - p.length).replace(/[\t\s,;·|–-]+$/,'').trim();
      if(name) return { name, pos:SPANISH_POS[p] };
    }
  }
  return null;
}

function parseBulk(text){
  const lines = text.replace(/\u00a0/g, ' ').split('\n').map(l => l.trim()).filter(Boolean);
  const out = [], seen = new Set();
  const add = (name, pos) => {
    name = name.replace(/\s{2,}/g, ' ').trim();
    if(!name || name.length < 2) return;
    const k = name.toLowerCase();
    if(seen.has(k)) return;
    seen.add(k); out.push({ name, pos });
  };
  const soloPos = [];   // líneas que son solo una posición, para el formato C

  lines.forEach((l, i) => {
    const m = l.match(/^(.+?)[-–,]\s*(GK|DF|MF|FW)\s*$/i);
    if(m){ add(m[1].trim(), m[2].toUpperCase()); return; }
    const t = trailingPos(l);
    if(t && t.name){ add(t.name, t.pos); return; }
    if(t) soloPos.push(i);
  });

  soloPos.forEach(i => {
    const pos = SPANISH_POS[lines[i].toLowerCase()];
    for(let j = i - 1; j >= 0 && j >= i - 4; j--){
      const c = lines[j];
      if(/^\d+(\s|$)/.test(c)) continue;
      if(/mill\.|€|\d{1,2}\/\d{1,2}\/\d{4}/.test(c)) continue;
      if(SPANISH_POS[c.toLowerCase()]) continue;
      const n = c.split('\t')[0].trim();
      if(n.length > 1){ add(n, pos); break; }
    }
  });
  return out;
}

// Lo que la organización necesita saber de un jugador de un vistazo: si está,
// si se le ha dado de baja, o si la API lo pone en un club que no reconocemos
// y hace falta que alguien lo mire.
function estadoJugador(p){
  if(p.activo === false) return `<span class="pill warn">baja</span>`;
  if(p.revisar) return `<span class="pill warn" title="La API lo pone en «${esc(p.club_segun_api || '?')}»">a revisar</span>`;
  return '<span class="club-tag">en plantilla</span>';
}

let equiposClub = null;
/* ---------------------------------------------------------- COPIAS
   Hay dos formas de perder la liga y hacen falta dos remedios.

   Si algo borra datos y el proyecto sigue vivo, se restaura de una copia
   guardada dentro de la propia base: un clic. Pero si se pierde el proyecto
   entero, una copia que vive dentro de él no sirve de nada — para eso está el
   botón de descargar, que es el único respaldo que sobrevive al proyecto.

   El plan gratuito de Supabase no da copias restaurables, así que hasta aquí
   no había ninguna red.                                                     */
function tamanoCorto(b){
  if(!b) return '—';
  return b < 1024 ? b + ' B'
       : b < 1048576 ? Math.round(b / 1024) + ' kB'
       : (b / 1048576).toFixed(1) + ' MB';
}

async function panelCopias(body, seq){
  let cs;
  try{ cs = await DB.backups(); }
  catch(err){ body.innerHTML = '<div class="card"><p class="empty">No se han podido leer las copias.</p></div>'; return; }
  if(stale(seq)) return;

  const filas = cs.length ? cs.map(c => `<tr data-id="${c.id}">
      <td><strong>${cuandoCorto(c.cuando)}</strong><br>
        <span class="club-tag">${new Date(c.cuando).toLocaleString('es-ES')}</span></td>
      <td>${esc(c.motivo)}${c.jornada ? `<br><span class="club-tag">jornada ${c.jornada}</span>` : ''}</td>
      <td class="num"><span class="club-tag">${c.alineaciones} onces · ${c.huecos} huecos<br>
        ${c.fichas} fichas · ${c.estadisticas} datos<br>${tamanoCorto(c.bytes)}</span></td>
      <td style="text-align:right;white-space:nowrap;">
        <button class="btn ghost small cpBajar">Descargar</button>
        <button class="btn danger small cpVolver">Restaurar</button></td>
    </tr>`).join('')
    : '<tr><td colspan="4" class="empty" style="padding:14px;">Todavía no hay ninguna copia.</td></tr>';

  body.innerHTML = `<div class="card">
    <h2>Copias de seguridad</h2>
    <p class="club-tag" style="margin:0 0 10px;">El plan gratuito de Supabase no da copias que se puedan
      restaurar, así que estas las hace el juego. Se guarda <strong>lo que no se puede volver a bajar</strong>:
      las alineaciones, las plazas, los escudos, los clubes, las fichas y las decisiones sobre jornadas. Las
      estadísticas también, para no tener que gastar 110 llamadas rebajándolas.</p>
    <p class="club-tag" style="margin:0 0 10px;">Se hace una <strong>al terminar cada jornada</strong> y una
      <strong>al día</strong>, solas. No gastan ninguna llamada a la API: es todo dentro de la base.</p>
    <div class="row" style="gap:8px;flex-wrap:wrap;">
      <input type="text" id="cpMotivo" placeholder="Para qué es esta copia…" style="max-width:240px;">
      <button class="btn" id="cpAhora">Hacer copia ahora</button></div>
  </div>

  <div class="card">
    <h2>Las que hay · ${cs.length}</h2>
    <div class="admin-note" style="margin-top:0;">⚠️ <strong>Descarga una de vez en cuando.</strong> Una copia
      guardada dentro del proyecto te salva si algo borra datos, pero no si se pierde el proyecto entero. El
      fichero que bajas al ordenador es el único respaldo que sobrevive a eso. <strong>Lleva dentro los dos
      códigos de la liga</strong>, así que guárdalo para ti y no lo reenvíes.</div>
    <div style="overflow-x:auto;"><table class="copias">${filas}</table></div>
    <p class="warn" style="margin:10px 0 0;font-size:12px;">Restaurar devuelve la liga <strong>entera</strong> a
      como estaba: alineaciones, plazas y resultados. Si alguien fichó plaza después de esa copia, se queda sin
      ella y tendría que volver a fichar. Antes de restaurar se guarda otra copia de cómo está ahora, así que
      una restauración equivocada también se deshace.</p>
  </div>`;

  $('cpAhora').addEventListener('click', () => guard(async () => {
    const id = await DB.backupNow($('cpMotivo').value.trim());
    toast('Copia ' + id + ' guardada', 'good');
    await renderPanel();
  }));

  body.querySelectorAll('tr[data-id]').forEach(fila => {
    const id = Number(fila.dataset.id);
    const c = cs.find(x => x.id === id);

    fila.querySelector('.cpBajar').addEventListener('click', () => guard(async () => {
      const datos = await DB.backupJson(id);
      const dia = new Date(c.cuando).toISOString().slice(0, 16).replace(/[:T]/g, '-');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(datos, null, 1)],
        { type: 'application/json' }));
      a.download = `liga-dono-${dia}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      toast('Guárdalo fuera del proyecto: es el respaldo de verdad', 'good');
    }));

    fila.querySelector('.cpVolver').addEventListener('click', () => guard(async () => {
      const q = prompt(
        `Vas a devolver la liga a como estaba el ${new Date(c.cuando).toLocaleString('es-ES')}.\n\n`
        + 'Se pierde todo lo que haya pasado después: alineaciones, resultados y plazas fichadas.\n'
        + 'Antes se guarda una copia de cómo está ahora, así que esto también se puede deshacer.\n\n'
        + 'Escribe RESTAURAR para seguir:');
      if(q === null) return;
      const r = await DB.restoreBackup(id, q);
      toast(`Restaurada la copia ${r.restaurada}. Respaldo de lo anterior: ${r.respaldo}`, 'good');
      await boot(); switchView('panel');
    }));
  });
}

/* ---------------------------------------------------------- FICHAJES
   El mercado sigue abierto todo el año para los jugadores sin contrato, así que
   el catálogo se queda corto. Hay tres formas de arreglarlo y esta es la del
   medio:

     · gratis, pero tarde  — el que juega entra solo desde el acta del partido
     · gratis, y ahora     — escribir el nombre a mano, aquí abajo
     · dos llamadas        — buscarlo en la API, que es esto

   La búsqueda de la API no dice el club (solo acepta `name`: se comprobó que
   rechaza `leagueId` y `teamId`), así que el club de cada candidato se pide de
   uno en uno y lo pide el navegador, no el servidor. Así cada petición es corta
   —el navegador corta a los 8 segundos— y la organización ve el club antes de
   añadir nada.                                                              */
function wireFichajes(){
  const btn = $('fichBuscar'), caja = $('fichRes'), campo = $('fichNombre');
  if(!btn || !caja) return;

  const pinta = cands => {
    if(!cands.length){
      caja.innerHTML = '<p class="empty">Nadie con ese nombre. Prueba con el nombre completo.</p>';
      return;
    }
    caja.innerHTML = `<table class="fich">${cands.map(c => `<tr data-hl="${c.hl_id}">
      <td>${esc(c.nombre || '—')}${c.nombre_completo && c.nombre_completo !== c.nombre
            ? `<br><span class="club-tag">${esc(c.nombre_completo)}</span>` : ''}</td>
      <td class="fich-club">${c.ya_lo_tenemos
            ? `<span class="pill">ya está · ${esc(c.club_nuestro || 'sin club')}</span>`
            : '<span class="club-tag">club sin mirar</span>'}</td>
      <td style="text-align:right;white-space:nowrap;">
        <button class="btn ghost small fichVer">Ver club</button>
        <button class="btn small fichAdd" disabled>Añadir</button></td></tr>`).join('')}</table>`;

    caja.querySelectorAll('tr[data-hl]').forEach(fila => {
      const hl = Number(fila.dataset.hl);
      const celda = fila.querySelector('.fich-club');
      const ver = fila.querySelector('.fichVer');
      const add = fila.querySelector('.fichAdd');

      ver.addEventListener('click', () => guard(async () => {
        ver.disabled = true; celda.innerHTML = '<span class="club-tag">mirando…</span>';
        const d = await DB.lookCandidate(hl);
        celda.innerHTML = d.de_primera
          ? `<strong>${esc(d.club)}</strong> <span class="pos-tag pos-${esc(d.pos)}">${esc(d.pos)}</span>${
              d.desde ? `<br><span class="club-tag">en el club desde ${esc(d.desde)}</span>` : ''}`
          : `<span class="warn">${esc(d.club_api || 'la API no dice club')}</span>
             <br><span class="club-tag">no es de Primera</span>`;
        add.disabled = !d.de_primera;
        ver.remove();
      }));

      add.addEventListener('click', () => guard(async () => {
        add.disabled = true;
        const r = await DB.addSigning(hl);
        if(!r.ok){ toast(r.motivo || 'No se ha podido añadir', 'bad'); add.disabled = false; return; }
        toast(`${r.nombre} · ${r.que} al ${r.club} como ${r.pos}`, 'good');
        await boot(); switchView('panel');
      }));
    });
  };

  const buscar = () => guard(async () => {
    const n = campo.value.trim();
    if(n.length < 3){ toast('Escribe al menos tres letras', 'bad'); return; }
    caja.innerHTML = loadingHtml();
    pinta(await DB.searchPlayer(n));
  });
  btn.addEventListener('click', buscar);
  campo.addEventListener('keydown', e => { if(e.key === 'Enter') buscar(); });
}

function panelEquipos(body){
  if(!equiposClub && S.clubs.length) equiposClub = S.clubs[0].id;
  const list = S.players.filter(p => p.club_id === equiposClub)
    .sort((a,b) => POS_ORDER[a.pos]-POS_ORDER[b.pos] || a.name.localeCompare(b.name));
  const revisar = S.players.filter(p => p.revisar)
    .sort((a,b) => clubName(a.club_id).localeCompare(clubName(b.club_id)) || a.name.localeCompare(b.name));
  const bajas = S.players.filter(p => p.activo === false)
    .sort((a,b) => clubName(a.club_id).localeCompare(clubName(b.club_id)) || a.name.localeCompare(b.name));

  body.innerHTML = `<div class="admin-note">Esta es la base de la que los managers eligen sus jugadores. Ellos no la
      ven: solo ven los desplegables ya rellenos. Un club sin jugadores no se puede elegir.</div>
    ${revisar.length ? `<div class="card"><h2>Fichas por revisar · ${revisar.length}</h2>
      <p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">La API pone a esta gente en un club que no
        reconocemos. Puede ser una baja de verdad o el mismo club escrito de otra forma, así que no se toca nada
        hasta que lo mires tú. Mientras tanto siguen disponibles para alinear.</p>
      <table><tr><th>Jugador</th><th>Club nuestro</th><th>Club según la API</th><th></th></tr>${revisar.map(p =>
        `<tr><td>${esc(p.name)}</td><td>${esc(clubName(p.club_id))}</td>
         <td>${esc(p.club_segun_api || '—')}</td>
         <td style="text-align:right;white-space:nowrap;">
           <button class="btn ghost small pKeep" data-p="${p.id}">Sigue aquí</button>
           <button class="btn danger small pDrop" data-p="${p.id}">Darlo de baja</button></td></tr>`).join('')}</table>
    </div>` : ''}
    ${bajas.length ? `<div class="card"><h2>De baja · ${bajas.length}</h2>
      <p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">Ya no se pueden elegir, pero la ficha sigue ahí
        para que las jornadas ya jugadas se sigan viendo bien.</p>
      <table><tr><th>Jugador</th><th>Club</th><th>Motivo</th><th></th></tr>${bajas.map(p =>
        `<tr><td>${esc(p.name)}</td><td>${esc(clubName(p.club_id))}</td>
         <td>${esc(p.motivo_baja || '—')}</td>
         <td style="text-align:right;"><button class="btn ghost small pKeep" data-p="${p.id}">Volver a darlo de alta</button></td></tr>`).join('')}</table>
    </div>` : ''}
    <div class="card"><h2>Clubes de Primera</h2>
      <div class="grid cols-4">${S.clubs.map(c => `<div style="display:flex;gap:4px;align-items:center;" data-c="${c.id}">
        <input type="text" class="cName" value="${esc(c.name)}" style="flex:1;">
        <button class="btn danger small cDel" aria-label="Quitar el club ${esc(c.name)}"><span aria-hidden="true">✕</span></button></div>`).join('')}</div>
      <div style="margin-top:12px;display:flex;gap:8px;">
        <input type="text" id="newClub" placeholder="Añadir club…" style="max-width:220px;">
        <button class="btn ghost small" id="addClub">+ Añadir</button></div></div>
    <div class="card"><h2>Fichajes</h2>
      <p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">Para cuando un club ficha a alguien y
        quieres que se pueda elegir <strong>antes</strong> de que juegue su primer partido. Si esperas, no hace
        falta hacer nada: el que juega entra solo, porque el acta del partido trae las dos plantillas enteras.
        Escribir el nombre a mano más abajo también vale y no gasta ninguna llamada. Esto de aquí es para que la
        ficha quede bien enlazada desde el primer día, con su nombre y su puesto tal y como los dice la API.</p>
      <p style="font-size:12px;color:var(--chalk-dim);">Buscar gasta <strong>1 llamada</strong>. Ver el club de
        un candidato, <strong>1 más</strong>. La búsqueda no dice el club —la API no deja filtrar por liga— así
        que con nombres muy comunes saldrán homónimos de medio mundo y habrá que mirar alguno.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <input type="text" id="fichNombre" placeholder="Nombre del fichaje…" style="max-width:260px;">
        <button class="btn" id="fichBuscar">Buscar</button></div>
      <div id="fichRes" style="margin-top:12px;"></div>
    </div>
    <div class="card"><h2>Plantillas reales</h2>
      <div class="toolbar"><label style="margin:0;" for="clubSel">Club</label>
        <select id="clubSel" style="max-width:250px;">${S.clubs.map(c =>
          `<option value="${c.id}" ${c.id===equiposClub?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
        <span class="pill">${list.filter(p => p.activo !== false).length} en plantilla${
          list.some(p => p.activo === false) ? ` · ${list.filter(p => p.activo === false).length} de baja` : ''}</span></div>
      <div class="grid cols-3" style="align-items:end;">
        <div><label for="npName">Nombre</label><input type="text" id="npName" placeholder="Ej. Vinícius Jr."></div>
        <div><label for="npPos">Posición</label><select id="npPos">
          <option value="GK">Portero (GK)</option><option value="DF">Defensa (DF)</option>
          <option value="MF">Centrocampista (MF)</option><option value="FW">Delantero (FW)</option></select></div>
        <div><button class="btn" id="addPlayer">+ Añadir</button></div></div>
      <h3 style="margin-top:20px;">Pegar la plantilla entera</h3>
      <p style="font-size:12px;color:var(--chalk-dim);margin-top:0;">Pega el bloque tal cual de Flashscore o
        Transfermarkt, o línea a línea como <code>Nombre - POS</code>.</p>
      <textarea id="bulk" rows="6" placeholder="Pega aquí…"></textarea>
      <div style="margin-top:10px;"><button class="btn ghost" id="addBulk">Añadir todos</button></div>
      <h3 style="margin-top:20px;">Plantilla cargada</h3>
      ${list.length ? `<table><tr><th>Jugador</th><th>Posición</th><th>Estado</th><th></th></tr>${list.map(p =>
        `<tr><td>${esc(p.name)}</td><td><span class="pos-tag pos-${p.pos}">${p.pos}</span></td>
         <td>${estadoJugador(p)}</td>
         <td style="text-align:right;"><button class="btn danger small pDel" data-p="${p.id}" aria-label="Borrar la ficha de ${esc(p.name)}"><span aria-hidden="true">✕</span></button></td></tr>`).join('')}</table>`
        : '<p class="empty">Sin jugadores. Hasta que cargues alguno, nadie puede elegir de este club.</p>'}
    </div>`;

  wireFichajes();
  $('clubSel').addEventListener('change', e => { equiposClub = e.target.value; renderPanel(); });
  $('addClub').addEventListener('click', () => guard(async () => {
    const v = $('newClub').value.trim();
    if(!v) return;
    await DB.addClub(S.league.id, v);
    toast('Club añadido', 'good'); await boot(); switchView('panel');
  }));
  body.querySelectorAll('[data-c]').forEach(row => {
    const id = row.dataset.c;
    row.querySelector('.cName').addEventListener('change', e => guard(async () => {
      await DB.renameClub(id, e.target.value.trim());
      toast('Club renombrado', 'good'); await boot(); switchView('panel');
    }));
    row.querySelector('.cDel').addEventListener('click', () => guard(async () => {
      if(!confirm(`¿Quitar "${clubName(id)}"? Se irán también sus jugadores.`)) return;
      await DB.deleteClub(id);
      toast('Club borrado', 'good'); equiposClub = null; await boot(); switchView('panel');
    }));
  });
  $('addPlayer').addEventListener('click', () => guard(async () => {
    const name = $('npName').value.trim();
    if(!name) return;
    await DB.addPlayers(equiposClub, [{name, pos: $('npPos').value}]);
    toast('Jugador añadido', 'good'); await boot(); switchView('panel');
  }));
  $('addBulk').addEventListener('click', () => guard(async () => {
    const parsed = parseBulk($('bulk').value);
    if(!parsed.length){ toast('No se ha reconocido ningún jugador', 'bad'); return; }
    const n = await DB.addPlayers(equiposClub, parsed);
    toast(`${n} jugador(es) añadido(s) de ${parsed.length} reconocidos`, 'good');
    await boot(); switchView('panel');
  }));
  body.querySelectorAll('.pDel').forEach(b => b.addEventListener('click', () => guard(async () => {
    await DB.deletePlayer(b.dataset.p);
    await boot(); switchView('panel');
  })));
  const marcar = (sel, patch, aviso) => body.querySelectorAll(sel).forEach(b =>
    b.addEventListener('click', () => guard(async () => {
      const { blocked } = await DB.setPlayerStatus(b.dataset.p, patch);
      if(blocked){ toast('No se ha guardado: hace falta ser de la organización', 'bad'); return; }
      toast(aviso, 'good'); await boot(); switchView('panel');
    })));
  marcar('.pKeep', { activo:true, revisar:false, motivo_revision:null, motivo_baja:null }, 'Sigue en plantilla');
  marcar('.pDrop', { activo:false, revisar:false, motivo_baja:'baja confirmada por la organización', motivo_revision:null }, 'Dado de baja');
}

async function panelPlayoffs(body, seq){
  S.playoffs = await DB.playoffs();
  if(stale(seq)) return;
  const { series, games } = S.playoffs;
  body.innerHTML = `<div class="admin-note">Genera los brackets al terminar la liga regular y carga los subpuntos de
      cada partido, con el plus de factor cancha del local ya sumado.</div>
    <div class="card"><div class="flex-between"><h2 style="border:none;margin:0;">Brackets</h2>
      <button class="btn small" id="genBrackets">Generar / Actualizar</button></div>
      <div class="bracket-wrap" style="margin-top:14px;">${series.length ? series.map(s => {
        const w = s.wins_high >= 2 ? s.high_id : (s.wins_low >= 2 ? s.low_id : null);
        return `<div class="bracket-match clickable" data-s="${s.series_id}">
          <div class="p ${w===s.high_id?'winner':''}"><span>${esc(mgr(s.high_id).club_name)}</span><span>${s.wins_high}</span></div>
          <div class="p ${w===s.low_id?'winner':''}"><span>${esc(mgr(s.low_id).club_name)}</span><span>${s.wins_low}</span></div>
          <div class="club-tag" style="margin-top:6px;">${s.bracket==='top'?'Título':'Consolación'} · click para editar</div></div>`;
      }).join('') : '<p class="empty">Sin generar.</p>'}</div></div>
    <div class="card" id="serEdit" style="display:none;"></div>`;

  $('genBrackets').addEventListener('click', () => guard(async () => {
    await DB.generateBrackets();
    toast('Brackets generados', 'good');
    renderPanel();
  }));
  body.querySelectorAll('[data-s]').forEach(c => c.addEventListener('click', () => {
    const s = series.find(x => x.series_id === c.dataset.s);
    const gs = games.filter(g => g.series_id === s.series_id).sort((a,b)=>a.game_no-b.game_no);
    const el = $('serEdit');
    el.style.display = 'block';
    el.innerHTML = `<h2>${esc(mgr(s.high_id).club_name)} vs ${esc(mgr(s.low_id).club_name)} — al mejor de 3</h2>
      ${gs.map(g => {
        const away = g.home_id === s.high_id ? s.low_id : s.high_id;
        return `<div class="grid cols-3" style="align-items:end;margin-bottom:10px;" data-g="${g.id}">
          <div><label>P${g.game_no} — local</label><strong>${esc(mgr(g.home_id).club_name)}</strong>
            <span class="club-tag">vs ${esc(mgr(away).club_name)}</span></div>
          <div><label aria-hidden="true">Subpuntos local</label><input type="number" class="gH" aria-label="Subpuntos del local en el partido ${g.game_no}" value="${g.home_sub ?? ''}" min="0" max="16"></div>
          <div><label aria-hidden="true">Subpuntos visitante</label><input type="number" class="gA" aria-label="Subpuntos del visitante en el partido ${g.game_no}" value="${g.away_sub ?? ''}" min="0" max="16"></div>
        </div>`;
      }).join('')}
      <button class="btn" id="saveSeries">Guardar serie</button>`;
    $('saveSeries').addEventListener('click', () => guard(async () => {
      for(const row of el.querySelectorAll('[data-g]')){
        const h = row.querySelector('.gH').value, a = row.querySelector('.gA').value;
        await DB.saveGame(row.dataset.g, h === '' ? null : +h, a === '' ? null : +a);
      }
      toast('Serie guardada', 'good');
      renderPanel();
    }));
  }));
}

function panelCuenta(body){
  body.innerHTML = `<div class="admin-note">La organización es una cuenta como las demás, con el rol activado. El
      código de dirección se cambia en la base de datos (tabla <code>leagues</code>, columna
      <code>admin_claim_code</code>).</div>
    <div class="card"><h2>Sesión</h2>
      <p style="font-size:13px;">${S.me ? 'Entras como <strong>'+esc(S.me.club_name)+'</strong> (plaza '+S.me.slot+').' : 'Sin plaza de manager.'}</p>
      <button class="btn danger" id="signOut">Cerrar sesión en este dispositivo</button>
      <p class="club-tag" style="margin-top:10px;">Para volver a entrar necesitarás tu usuario y tu contraseña.</p></div>`;
  $('signOut').addEventListener('click', () => guard(async () => {
    if(!confirm('¿Cerrar sesión? Necesitarás tu usuario y tu contraseña para volver.')) return;
    await DB.signOut();
    location.reload();
  }));
}

/* ============================================================
   ARRANQUE
   ============================================================ */
document.querySelectorAll('nav.tabs button').forEach(b =>
  b.addEventListener('click', () => switchView(b.dataset.view)));

// Las dos caras de Clasificación: la tabla y el cuadro de playoffs.
document.querySelectorAll('#clasSubtabs button').forEach(b =>
  b.addEventListener('click', () => {
    S.clasSec = b.dataset.sec;
    document.querySelectorAll('#clasSubtabs button').forEach(x =>
      x.classList.toggle('active', x === b));
    $('clasSec-tabla').classList.toggle('hidden', S.clasSec !== 'tabla');
    $('clasSec-playoffs').classList.toggle('hidden', S.clasSec !== 'playoffs');
    renderAll();
  }));

// El selector de jugador se cablea una vez: vive fuera de la pantalla de
// alinear, que se repinta entera cada vez que tocas algo.
wireSelector();

// Mi cuenta se abre con tu propio escudo. Solo con plaza fichada: sin ella no
// hay nada tuyo que ajustar.
$('hdrCrest').addEventListener('click', () => { if(S.me) switchView('cuenta'); });
$('cuentaVolver').addEventListener('click', () => switchView(S.viewPrev || 'inicio'));

// El reglamento vive fuera del menú, en el «?» de la cabecera.
$('helpBtn').addEventListener('click', () =>
  switchView(S.view === 'reglas' ? (S.viewPrev || 'inicio') : 'reglas'));
$('reglasVolver').addEventListener('click', () => switchView(S.viewPrev || 'inicio'));

$('jPrev').addEventListener('click', () => { S.viewJornada = clamp(S.viewJornada-1); renderJornada(); });
$('jNext').addEventListener('click', () => { S.viewJornada = clamp(S.viewJornada+1); renderJornada(); });
$('jNow').addEventListener('click',  () => { S.viewJornada = clamp(S.league.current_jornada); renderJornada(); });
// En el móvil la lista de cruces se pliega: si no, antes del marcador hay que
// pasar por tres enfrentamientos que a lo mejor no te interesan.
$('cambiarCruce').addEventListener('click', e => {
  const b = e.currentTarget;
  b.setAttribute('aria-expanded', b.getAttribute('aria-expanded') !== 'true');
});

(async function init(){
  // El pie, desde el primer momento y aunque no hayas entrado. Es justo en la
  // pantalla de acceso donde más falta hace: si a alguien se le queda pegada
  // una versión vieja, puede que ni llegue a poder entrar, y en modo
  // aplicación no tiene barra de navegador con la que recargar.
  pintarPie();
  wireAuth();
  try{
    if(await DB.session()){
      await boot();
      return;
    }
    showStep('stepWelcome');
    $('hdrSub').textContent = lemaLiga();
  }catch(err){
    console.error(err);
    $('hdrSub').textContent = 'Error de conexión';
    $('globalBanner').innerHTML = `<div class="banner error">⚠️ <span>No se ha podido conectar con la liga:
      ${esc(err.message)}</span></div>`;
  }
})();
