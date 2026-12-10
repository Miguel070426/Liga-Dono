// ============================================================
// Capa de datos falsa · para las pruebas del navegador
// ============================================================
// Sustituye a db.js entero. app.js no sabe que Supabase existe, así que con
// esto se prueba el juego completo sin red y sin tocar la base de verdad.
//
// Vive EN EL REPOSITORIO a propósito. La versión anterior estaba en una
// carpeta temporal y se perdió entera cuando se recicló la máquina: las
// diecinueve baterías, la semilla y el sitio de pruebas, todo. Las pruebas
// son parte del proyecto; si no están versionadas, no existen.
(function(){
  'use strict';

  const ahora = () => new Date();
  const enHoras = h => new Date(Date.now() + h * 3600000).toISOString();
  const copia = x => JSON.parse(JSON.stringify(x));

  // ---------------------------------------------------------- los veinte clubes
  // Con su identificador de verdad, que es lo que construye la dirección del
  // escudo. Si estos números se inventaran, la prueba del escudo no probaría
  // nada: pasaría igual con una dirección que en producción da 404.
  const CLUBES = [
    ['Alavés', 462026], ['Athletic Club', 452665], ['Atlético de Madrid', 451814],
    ['Celta de Vigo', 458622], ['Deportivo de La Coruña', 463728], ['Elche', 679031],
    ['Espanyol', 460324], ['FC Barcelona', 450963], ['Getafe', 465430],
    ['Levante', 459473], ['Málaga', 456069], ['Osasuna', 619461],
    ['Racing de Santander', 3970699], ['Rayo Vallecano', 620312], ['Real Betis', 462877],
    ['Real Madrid', 461175], ['Real Sociedad', 467132], ['Sevilla', 456920],
    ['Valencia', 453516], ['Villarreal', 454367]
  ].map(([name, hl], i) => ({ id: 'c' + (i + 1), name, highlightly_id: hl }));

  const POS = ['GK', 'DF', 'MF', 'FW'];
  const PLANTILLA = { GK: 2, DF: 5, MF: 5, FW: 3 };

  function jugadoresDe(club, n){
    const out = [];
    for(const pos of POS){
      for(let k = 1; k <= PLANTILLA[pos]; k++){
        out.push({
          id: `p${n}-${pos}${k}`, club_id: club.id,
          name: `${pos}${k} del ${club.name}`, pos,
          activo: true, revisar: false, club_segun_api: null, motivo_baja: null
        });
      }
    }
    return out;
  }

  function semilla(){
    const clubs = copia(CLUBES);
    const players = clubs.flatMap((c, i) => jugadoresDe(c, i + 1));
    const managers = Array.from({length: 6}, (_, i) => ({
      id: 'm' + (i + 1), slot: i + 1,
      club_name: i === 0 ? 'Null City' : 'Club ' + (i + 1),
      owner_name: 'Dueño ' + (i + 1),
      usuario: 'user' + (i + 1), user_id: null, is_admin: false,
      escudo: null
    }));

    // Diez partidos de Primera: los veinte clubes emparejados de dos en dos.
    // El primero marca la hora de cierre, y hay uno en otro mes a propósito
    // para que se vea si una fecha se escribe sin mes.
    const base = new Date(Date.now() + 26 * 3600000);
    const partidos = [];
    for(let i = 0; i < 10; i++){
      const local = clubs[i * 2], visitante = clubs[i * 2 + 1];
      const cuando = new Date(base.getTime() + i * 26 * 3600000);
      partidos.push({
        match_id: 'x' + (i + 1), jornada: 1,
        local: local.name, visitante: visitante.name,
        local_club: local.id, visitante_club: visitante.id,
        comienza: cuando.toISOString(), fecha: cuando.toISOString().slice(0, 10),
        estado: 'Scheduled', goles_local: null, goles_visitante: null,
        cargado: false, excluido: false, motivo: null
      });
    }

    return {
      // `minutos_desde` va a 1, que es lo que recibe una liga nueva: la regla
      // de minutos vale desde el primer día. La de verdad lo tiene en 2 porque
      // se estrenó con la jornada 1 ya jugada, y eso lo prueba su batería.
      league: { id: 'lg1', name: 'Liga Dono', current_jornada: 1,
                lineups_locked: false, admin_user_id: null, playoff_arriba: 4,
                minutos_desde: 1 },
      managers, clubs, players, partidos,
      lineups: [], standings: [], form: [], results: [],
      playerStats: [], clubStats: [], picked: [],
      session: null, usuarios: {}, latidos: [], temporada: [],
      jornadaCerrada: false, clubesFuera: [], cierre: partidos[0].comienza,
      jornadas: 10, joinCode: 'DONO-2026'
    };
  }

  let D = semilla();

  // --------------------------------------------------------------- utilidades
  const esperar = v => Promise.resolve(copia(v));
  const yo = () => D.managers.find(m => m.user_id && m.user_id === D.session) || null;
  const yo_ = yo;

  function huecosDe(formacion){
    const n = { '1-4-4-2': {DF:4, MF:4, FW:2}, '1-4-3-3': {DF:4, MF:3, FW:3} }[formacion]
           || {DF:4, MF:4, FW:2};
    const slots = [{slot: 1, pos: 'GK'}];
    let s = 2;
    for(const pos of ['DF', 'MF', 'FW']){
      for(let k = 0; k < n[pos]; k++) slots.push({slot: s++, pos});
    }
    return slots.map(x => ({...x, id: 'ls' + x.slot, club_id: null,
                            club_player_id: null, player_name: ''}));
  }

  // Las mismas reglas que db.js. Si se separan, una prueba en verde no dice
  // nada: estaría probando contra reglas que el juego de verdad no aplica.
  const MIN_USUARIO = 3, MIN_CLAVE = 6;
  const canon = u => String(u || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');

  const FALSA = {
    // Lo que las pruebas manipulan directamente para montar un escenario.
    get __D(){ return D; },
    __reset(){ D = semilla(); },

    MIN_USUARIO, MIN_CLAVE,
    usuarioSugerido(nombre){
      const limpio = canon(String(nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
      return limpio.length >= MIN_USUARIO ? limpio.slice(0, 20) : '';
    },
    revisaUsuario(u){
      return canon(u).length < MIN_USUARIO
        ? 'El usuario necesita al menos ' + MIN_USUARIO + ' caracteres, y solo letras, '
          + 'números, puntos, guiones o rayas.'
        : null;
    },
    revisaClave(c){
      return String(c || '').length < MIN_CLAVE
        ? 'La contraseña necesita al menos ' + MIN_CLAVE + ' caracteres.'
        : null;
    },
    // Comprueba código y usuario sin crear nada, como `usuario_libre`.
    async compruebaAlta(usuario, joinCode){
      const mal = FALSA.revisaUsuario(usuario);
      if(mal) return mal;
      if(String(joinCode || '').trim().toUpperCase() !== D.joinCode.toUpperCase()){
        return 'El código de la liga no es correcto';
      }
      if(D.usuarios[canon(usuario)]) return 'El usuario «' + canon(usuario) + '» ya está cogido. Elige otro.';
      return null;
    },

    // ------------------------------------------------------------ sesión
    async session(){ return D.session; },
    async freeSlots(){
      return D.managers.filter(m => !m.user_id).map(m => ({slot: m.slot, club_name: m.club_name}));
    },
    async claim(slot, club, owner, usuario, clave, joinCode, escudo){
      const malC = FALSA.revisaClave(clave);
      if(malC) throw new Error(malC);
      if(joinCode !== D.joinCode) throw new Error('El código de la liga no es correcto');
      const m = D.managers.find(x => x.slot === +slot);
      if(!m || m.user_id) throw new Error('Esa plaza ya está cogida');
      if(D.usuarios[usuario]) throw new Error('Ese usuario ya existe');
      m.user_id = 'u' + slot; m.club_name = club; m.owner_name = owner;
      m.usuario = usuario; if(escudo) m.escudo = escudo;
      D.usuarios[usuario] = {clave, user_id: m.user_id};
      D.session = m.user_id;
      return m;
    },
    async signIn(usuario, clave){
      const u = D.usuarios[usuario];
      if(!u || u.clave !== clave) throw new Error('Usuario o contraseña incorrectos');
      D.session = u.user_id;
    },
    async signOut(){ D.session = null; },
    async changePassword(nueva){
      const m = yo(); if(!m) return;
      const par = Object.values(D.usuarios).find(u => u.user_id === m.user_id);
      if(par) par.clave = nueva;
    },
    async resetPassword(){ },
    async claimAdmin(code){
      const m = yo();
      if(!m || code !== 'ADMIN-2026') return false;
      m.is_admin = true; return true;
    },

    // ------------------------------------------------------------ carga
    async bootstrap(){
      const me = yo();
      return copia({
        league: D.league, managers: D.managers, clubs: D.clubs, players: D.players,
        me, jornadas: D.jornadas || 0, isAdmin: !!(me && me.is_admin)
      });
    },
    async standings(){ return esperar(D.standings); },
    async form(){ return esperar(D.form); },
    async results(j){ return esperar(D.results.filter(r => r.jornada === j)); },
    /* Los onces, con la misma regla que la base de verdad: con la jornada
       abierta solo se devuelve el tuyo.

       Antes devolvía todos, y eso no es un atajo inofensivo: una base falsa
       más generosa que la real convierte las pruebas en un sello de goma.
       Pasó ya una vez con el identificador del once —imitaba el fallo en vez
       de delatarlo— y volvió a pasar aquí. La regla de la casa es que lo que
       el juego lee de una respuesta tiene que venir como viene de verdad. */
    async lineups(j){
      const yo = yo_(); 
      const cerrada = D.jornadaCerrada || j < D.league.current_jornada;
      return esperar(D.lineups.filter(l =>
        l.jornada === j && (cerrada || (yo && l.manager_id === yo.id))));
    },
    async playerStats(j){ return esperar(D.playerStats.filter(r => r.jornada === j)); },
    async pickedPlayers(j){ return esperar(D.picked.filter(r => r.jornada === j)); },
    async clubStats(j){ return esperar(D.clubStats.filter(r => r.jornada === j)); },
    async matchesOfJornada(j){ return esperar(D.partidos.filter(p => p.jornada === j)); },
    async jornadaEstado(j){
      return copia({
        jornada: j, cerrada: D.jornadaCerrada, cierre: D.cierre,
        clubes_fuera: D.clubesFuera
      });
    },
    /* El último once válido tuyo antes de esta jornada, igual que la de
       verdad: los identificadores de los jugadores, la jornada de la que
       salen y cuántos cambios te quedan.

       Antes devolvía siempre vacío, y eso es una base falsa más blanda que
       la real: con ella jamás se habría visto si la precarga del once
       anterior funciona, porque nunca había once anterior que precargar. */
    async onceReferencia(jornada){
      const yo = yo_();
      if(!yo) return {limite: null, jornada_ref: null, jugadores: []};
      const previas = D.lineups
        .filter(l => l.manager_id === yo.id && l.jornada < jornada
                  && (l.lineup_slots || []).some(s => s.club_player_id))
        .sort((a, b) => b.jornada - a.jornada);
      if(!previas.length) return {limite: null, jornada_ref: null, jugadores: []};
      const ref = previas[0];
      return copia({
        limite: 7,
        jornada_ref: ref.jornada,
        jugadores: (ref.lineup_slots || []).map(s => s.club_player_id).filter(Boolean)
      });
    },

    // Lo que lleva cada jugador en la temporada. Por defecto vacío, como está
    // la liga de verdad hasta octubre; `__conTemporada()` lo rellena para
    // poder probar la lista con números y sin ellos.
    async seasonStats(){ return esperar(D.temporada); },

    // ------------------------------------------------------------ alineación
    async saveLineup(leagueId, jornada, managerId, formation, slots){
      let l = D.lineups.find(x => x.jornada === jornada && x.manager_id === managerId);
      if(!l){
        l = {id: 'l' + D.lineups.length, jornada, manager_id: managerId,
             formation, confirmed: false, simulada: false, lineup_slots: []};
        D.lineups.push(l);
      }
      l.formation = formation;
      l.lineup_slots = copia(slots);
      // Devolver el identificador, como el de verdad. No lo hacía, y por eso
      // las pruebas no vieron que confirmar estaba roto al estrenar plaza.
      return {blocked: false, lineupId: l.id};
    },
    async estadoAlineaciones(jornada){
      return copia(D.managers.map(m => {
        const l = D.lineups.find(x => x.jornada === jornada && x.manager_id === m.id);
        return { manager_id: m.id, slot: m.slot, club_name: m.club_name,
                 owner_name: m.owner_name, formation: l ? l.formation : null,
                 jugadores: l ? (l.lineup_slots || []).filter(s => s.club_player_id).length : 0,
                 confirmada: !!(l && l.confirmed) };
      }));
    },
    async setConfirmed(id, confirmed){
      const l = D.lineups.find(x => x.id === id); if(l) l.confirmed = confirmed;
      return {blocked: false};
    },
    async saveEscudo(receta){
      const m = yo(); if(m) m.escudo = receta;
      return {blocked: false};
    },
    // Existía en db.js desde el principio y el juego no la llamaba: nadie
    // podía cambiarse el nombre de su club. Aquí se imita la regla de la
    // base — solo tu fila, o cualquiera si diriges.
    async renameOwnClub(managerId, club, owner){
      const m = yo();
      if(!m || (m.id !== managerId && !m.is_admin)) return {blocked: true};
      const obj = D.managers.find(x => x.id === managerId);
      if(!obj) return {blocked: true};
      obj.club_name = club; obj.owner_name = owner;
      return {blocked: false};
    },

    // ------------------------------------------------------------ en vivo
    onChange(handler){
      let visto = D.latidos.length;
      const t = setInterval(() => {
        if(D.latidos.length !== visto){ visto = D.latidos.length; handler('alineación'); }
      }, 400);
      return () => clearInterval(t);
    },

    // ------------------- lo que solo toca la organización, en esqueleto ------
    async loadMatch(){ return {}; },
    async closeClubData(){ return {}; },
    async refreshFixtures(){ return {}; },
    async simulate(){ return {}; },
    async simulatedCount(){ return 0; },
    async checkJornada(){ return {ok: true}; },
    async clearSimulation(){ return {}; },
    async playoffs(){ return []; },
    async excludeMatch(){ return {}; },
    async includeMatch(){ return {}; },
    async setDeadline(j, cuando){ D.cierre = cuando; return {}; },
    async cicloEstado(){ return {}; },
    async cicloAhora(){ return {}; },
    async backups(){ return []; },
    async backupNow(){ return {}; },
    async backupJson(){ return {}; },
    async restoreBackup(){ return {}; },
    async searchPlayer(){ return []; },
    async lookCandidate(){ return {}; },
    async addSigning(){ return {}; },
    async setLeague(){ return {}; },
    async upsertClubStats(){ return {}; },
    async upsertPlayerStats(){ return {}; },
    async addClub(){ return {}; },
    async renameClub(){ return {}; },
    async deleteClub(){ return {}; },
    async addPlayers(){ return 0; },
    async setPlayerStatus(){ return {}; },
    async deletePlayer(){ return {}; },
    async adminSetManager(){ return {}; },
    async freeSlot(){ return {}; },
    async generateBrackets(){ return {}; },
    async saveGame(){ return {}; }
  };

  // Reparte estadísticas de temporada de mentira, pero verosímiles: unos
  // titulares con muchos minutos, unos suplentes con pocos y unos cuantos sin
  // jugar. Sin esa mezcla no se puede comprobar que la lista ordene por quien
  // juega, que es de lo que sirve el orden.
  FALSA.__conTemporada = function(){
    D.temporada = D.players.map((p, i) => {
      if(i % 7 === 0) return null;                    // uno de cada siete no juega
      const titular = i % 3 !== 0;
      const partidos = titular ? 3 + (i % 3) : 1 + (i % 2);
      return {
        club_player_id: p.id,
        goals:   p.pos === 'FW' ? (i % 4) : (i % 9 === 0 ? 1 : 0),
        assists: i % 5 === 0 ? 1 : 0,
        yellow:  i % 6 === 0 ? 1 : 0,
        red:     i % 47 === 0 ? 1 : 0,
        // Las faltas entraron en el resumen de temporada el 10/12, para poder
        // ordenar por ellas. La base falsa las devuelve porque la real las
        // devuelve: sin eso, ordenar por faltas «funcionaría» en las pruebas
        // dejando a todos a cero.
        fouls:   i % 4,
        shots:   i % 3,
        minutes: partidos * (titular ? 85 : 22),
        partidos
      };
    }).filter(Boolean);
    return D.temporada.length;
  };

  // Ayudas para montar escenarios desde las pruebas.
  FALSA.__huecosDe = huecosDe;
  FALSA.__enHoras = enHoras;

  window.__LIGA_FAKE_DB__ = FALSA;
})();
