# Liga Fantasy · base de datos

Proyecto Supabase: **`liga-fantasy`** (`kcrxekmsltxtavbujmwq`, eu-west-3)

Las migraciones de `migrations/` están ya aplicadas. La liga arranca sembrada:
12 plazas libres, 20 clubes de Primera sin plantillas, calendario de 11 jornadas
y la jornada 1 abierta.

## Cómo entra la gente

**Usuario y contraseña, elegidos por cada uno.** Al fichar plaza se eligen, se
crea la cuenta y se entra directo: no hay nada que apuntar. Sigue sin haber
correos de verdad —Supabase Auth necesita uno, así que se deriva del usuario
(`upepe@ligadono.app`)—, pero la parte memorable la elige la persona.

Antes esto era un código generado que hacía de usuario y de contraseña a la
vez, y la idea era buena en el papel: nada que recordar y sirve en cualquier
dispositivo. En la práctica falló en todo lo que importaba:

- Nadie se acuerda de `LD-VZMW-UWX4`, así que hay que guardarlo y se pierde.
- **Teclearlo en un móvil falla.** Un manager con su plaza fichada no conseguía
  entrar. Comprobado hasta el fondo: el código era el correcto —verificado
  contra el cifrado de su propia cuenta—, la cuenta estaba sana, una llamada
  directa al servicio de acceso con ese código devolvía 200 y un token, y el
  sitio publicado era la versión actual. En los registros, sus intentos desde
  el iPhone salían como `invalid_credentials`. Lo teclado no era el código.
- Al ser también el usuario, **un carácter cambiado no se distingue de «esa
  persona no se ha registrado»**: el juego no puede decir cuál de las dos cosas
  pasa, y el aviso acabó mandando a fichar otra vez a quien ya tenía plaza.
- El gestor de contraseñas del navegador no podía ayudar, porque no había un
  campo de contraseña que guardar.

El precio del cambio, asumido a la vista: **sin correo no hay «he olvidado mi
contraseña» automático**. La repone la organización desde su panel
(`reponer_contrasena`), que para doce amigos es quien va a estar de todas
formas. Y cada uno puede cambiarse la suya desde **Mi cuenta**, para no quedarse
con una que le puso otro.

El usuario no distingue mayúsculas ni espacios de más, y es único por liga. Al
fichar se comprueba que esté libre **antes** de crear la cuenta: si no, cada
intento con un usuario ya cogido dejaría una cuenta huérfana en Auth.

Cuando el acceso falla no se dice cuál de las dos cosas está mal. Decir «ese
usuario no existe» dejaría probar nombres hasta dar con los de la liga.

Para fichar hace falta además el **código de la liga**, que es la puerta de
entrada: sin él, cualquiera que encontrase la URL pública podría ocupar una
plaza libre. Se reparte entre los 12. Ese sí sigue siendo un código, pero se
teclea una vez en la vida y con él delante.

Quien organiza usa el **código de dirección**, que convierte su cuenta en
administradora.

> **Los códigos no se escriben aquí.** Este repositorio es público, y el
> historial de Git también, así que un código escrito en el README queda
> expuesto para siempre aunque se borre después. Viven solo en la base de datos.

Para consultarlos o cambiarlos, desde el editor SQL de Supabase:

```sql
select join_code, admin_claim_code from leagues;
update leagues set join_code = '...', admin_claim_code = '...';
```

El código de dirección solo funciona mientras la liga no tenga administrador
asignado, o para quien ya lo sea. Una vez reclamado, no le sirve a nadie más.

## Quién puede hacer qué

Lo decide Postgres, no el navegador. El PIN de la versión local dejó de ser una
cortina de cliente.

| | Jugador | Organización |
|---|---|---|
| Ver clasificación, cruces, clubes, plantillas | sí | sí |
| Editar su alineación | solo la suya, y solo con la jornada abierta | cualquiera |
| Ver la alineación de un rival | solo si la jornada está cerrada o ya pasó | siempre |
| Cargar estadísticas | no | sí |
| Mover o cerrar la jornada | no | sí |
| Cambiar plazas, cuentas o roles | no | sí |
| Cambiar su nombre de club y su escudo | solo los suyos | cualquiera |

De `managers`, alguien con sesión solo puede escribir `club_name`, `owner_name`
y `escudo`, y solo en su fila. El resto de columnas —`is_admin`, `user_id`,
`slot`, `usuario`— no se tocan desde el navegador: las escriben funciones
`security definer`. Esto no era así hasta la migración 0026; ver más abajo.

El flujo de una jornada es: abierta (cada uno alinea a ciegas) → la organización
la cierra (`lineups_locked = true`, y ahí se destapan los onces) → carga las
estadísticas → pasa a la jornada siguiente.

**Detalle importante para el cliente:** cuando alguien intenta guardar con la
jornada cerrada, RLS no devuelve error, devuelve **cero filas afectadas**. Hay
que comprobar las filas y avisar, en vez de dar por bueno un guardado que no
ocurrió.

## Cómo se carga una jornada

Se aprieta un botón en el panel y baja todo de Highlightly. De dónde sale cada
categoría del reglamento:

| Categoría | Campo del box score |
|---|---|
| Goles | `statistics.goalsScored` |
| Asistencias | `statistics.assists` |
| Amarillas | `statistics.cardsYellow` |
| Rojas | `statistics.cardsRed` |
| Faltas | `statistics.fouledOthers` (las que comete, no las que recibe) |
| Tiros a puerta | `statistics.shotsOnTarget` |
| Minutos | `minutesPlayed` — **fuera** de `statistics`, al nivel del jugador |

Los puntos por equipo y la portería a cero no vienen por jugador: se sacan del
marcador, que ya está en `hl_matches`.

`app.cargar_partido(match_id)` hace las dos cosas de una sola llamada a la API:
guarda las estadísticas y mantiene las dos plantillas (enlaza, mueve, da de
alta, apunta que se le ha visto jugar). Separarlas costaría el doble de cuota.
`app.cargar_jornada(jornada, pausa)` recorre los 10 partidos desde SQL.

Desde el navegador la carga va **partido a partido**, no de golpe: una jornada
entera es un minuto largo entre llamadas y pausas, y PostgREST corta mucho
antes. Partido a partido cada uno son un par de segundos, y el panel puede ir
contando por dónde va.

Qué ronda real alimenta cada jornada nuestra lo dice `jornada_rondas`: nuestra
liga son 11 jornadas y la de verdad 38. Arranca en la primera ronda que estaba
entera por jugar —la 7— y va de la 7 a la 17, del 18 de septiembre al 20 de
diciembre. Apuntaba a la 1, jugada en agosto, lo que habría hecho empezar con
una jornada ya decidida antes de que nadie alineara.

**Comprobado contra los datos reales.** Jornada 1: 453 fichas, 28 goles por
jugador y 28 en los marcadores, 19.749 minutos (≈20 equipos × 990), 20 filas de
club y 28 puntos repartidos, que es lo que dan 8 partidos decididos y 2
empates. Jornada 2: 455 fichas y 22 goles por los dos lados. En el Sevilla 2-1
Rayo, los totales por club salen clavados a los del JSON crudo.

`cardsSecondYellow` no se lee: en ese mismo partido da 4 amarillas y 4 dobles
amarillas por equipo, sin un solo caso en que difieran. Es una copia, no un
dato, y por eso el reglamento funde la doble amarilla con la roja.

`hl_matches` lleva dos marcas y no una: `cosechado` es "de aquí hemos sacado
los jugadores" y `stats_cargadas` es "de aquí tenemos las estadísticas". Al
principio compartían una, y la jornada 2 aparecía como cargada porque sus
partidos se habían cosechado en su día para montar las plantillas, cuando no
tenía ni un dato de jugador.

## Cómo se cargan las estadísticas

Por **jugador y jornada** (`player_jornada_stats`), no por hueco de alineación:
los goles de un jugador son una propiedad del jugador, no de quién lo eligió. Se
introducen una vez y cuentan para todos los managers que lo tengan. Antes se
guardaban por hueco, lo que multiplicaba el trabajo y permitía que un dedazo
diera números distintos para el mismo jugador en cruces distintos.

La vista `picked_players` da la lista de trabajo de cada jornada: a quién han
elegido y por cuántos managers.

Es además el requisito para automatizar la carga desde una API de datos, porque
las APIs devuelven estadísticas por jugador.

## Puntuación

Los pesos del reglamento viven en SQL (`slot_contrib`), así que no se pueden
tocar desde el navegador:

- Goles: portero y defensa 2, medio y delantero 1
- Tiros: portero y defensa 3, medio 2, delantero 1
- Portería a 0: portero 3, defensa 2, medio y delantero 1
- Tarjetas: amarilla 1, roja 3. La doble amarilla cuenta como roja
- Minutos jugados: 1 por minuto, todas las posiciones
- Asistencias, faltas y puntos de club: tal cual
- Si el club real de un jugador no jugó esa jornada, ese jugador no puntúa en nada

La octava categoría fue córners hasta la migración 0010. Los córners eran un dato
del club, así que los 11 jugadores de una alineación aportaban los de sus clubes
y la categoría medía más la suerte del sorteo de clubes que las decisiones del
manager. Los minutos son un dato del jugador y premian acertar con los titulares.

Un subpunto por categoría, y empate reparte uno a cada uno. Los subpuntos de un
lado son, por tanto, el número de categorías en las que va igual o por delante.
Más subpuntos = 3 puntos de liga; empate a subpuntos = 1 para cada uno.

## De dónde sale cada número

Debajo de cada alineación destapada hay un desplegable, **«Ver de dónde sale cada
número»**, con los 11 jugadores en filas y las 8 categorías en columnas: lo que
aporta cada uno, y el total abajo. Viene plegado para no estorbar a quien solo
quiere ver el resultado.

La pregunta que genera discusiones en un juego así es «¿por qué he sacado eso en
minutos?». No se resuelve discutiendo: se enseña la cuenta y se acaba.

El cálculo lo hace el navegador (`aporteDe` en `app.js`), porque los datos por
jugador ya están descargados y así no cuesta ninguna consulta más. Eso duplica
los pesos del reglamento fuera de SQL, con el riesgo de que un día dejen de
coincidir — así que **el desglose se comprueba a sí mismo**: suma sus 11 filas
por categoría y las compara con el resultado oficial que manda la base de datos.
Si no cuadran, avisa en rojo en vez de enseñar una cuenta falsa. El oficial
siempre manda.

Los pesos del navegador tienen que seguir a la vista `slot_contrib` tal y como la
dejó la migración 0011. Si algún día se cambia el reglamento en SQL, hay que
tocar también `MULT` y `aporteDe` en `app.js`.

### El partido real, abierto

En la lista de partidos de Primera, uno ya cargado se abre y enseña a los
jugadores de los dos equipos con sus minutos, goles, asistencias, tarjetas,
tiros y faltas. Está tanto en la pestaña Jornada como en Mi Plantilla, que es
donde se decide a quién alinear.

No cuesta ninguna consulta más: son los mismos datos que ya alimentan el
resultado, y la plantilla de cada club ya viene en el arranque. El contenido se
rellena al abrir cada partido, no antes, porque en Mi Plantilla la mayoría no se
abren nunca. Los partidos sin cargar no se pueden abrir: uno que se abriera para
no enseñar nada sería peor que uno que no se abre.

**Solo se marcan los jugadores propios.** Marcar los del rival destaparía su once
desde una pantalla que no está protegida por las reglas de la jornada, así que
hay una prueba dedicada a ello (`t-partido.mjs`).

## La liga va sola (migraciones 0030 y 0031)

Cada hora, `pg_cron` llama a `app.ciclo()` dentro de la propia base de datos. No
hace falta ningún servidor: la clave de la API está en el baúl y las llamadas
salen de Postgres con la extensión `http`.

Lo que hace, en este orden:

1. **Refresca el calendario real** cada 6 h. Es lo que trae los aplazamientos y
   los cambios de hora, así que va primero.
2. **Carga los partidos terminados** de la jornada en curso y de la anterior —la
   anterior por si alguno acabó después de pasar de jornada—. Máximo 4 por
   pasada, para no comerse la cuota.
3. **Cierra los datos de club** de lo que acaba de cargar, en la misma pasada. Si
   se dejara para después, el desglose de la pantalla no cuadraría con el
   resultado oficial mientras tanto y saldría el aviso de descuadre.
4. **Saca de la jornada lo aplazado más allá de la jornada siguiente.** Es el
   único caso que dejaría la liga congelada un mes. Por reglamento no se
   recalcula hacia atrás, así que ese partido no cuenta. Reversible con un clic.
5. **Avisa de los adelantados** —un partido jugado antes de abrirse la jornada—
   pero no los saca: eso es decisión de la organización, no del robot.
6. **Pasa de jornada** cuando la ronda está entera jugada y cargada.

**No va por calendario, va por estado.** Nada de «los martes»: es lo único que
aguanta una jornada intersemanal que acaba un jueves y encadena con otra el
viernes. En cuanto la ronda está completa, se pasa de jornada, sea lunes o sea
jueves por la noche.

Todo lo que hace queda escrito en `app_avisos` y se ve en el panel, en
**Dirección → Automático**, con un botón para adelantar la pasada y otro para
apagarlo. Una automatización sin parte de lo que ha hecho es una automatización
en la que no se puede confiar: cuando alguien pregunte por qué su jugador no
puntuó, la respuesta tiene que estar escrita.

La cuota se cuenta en `app_api_uso`, dentro de `app.highlightly()`, que es el
único sitio por el que pasan todas las llamadas. El ciclo se para solo al llegar
a 80 de las 100 diarias, para que a la organización le queden 20 por si tiene que
hacer algo a mano.

Para pararlo o mirarlo desde SQL:

```sql
select cron.unschedule('liga-dono-ciclo');
select * from cron.job_run_details order by start_time desc limit 20;
```

### Dos fallos que salieron al montarlo

**Sacar un partido de la jornada no lo sacaba de la cuenta.** `jornada_excluidos`
movía la hora de cierre y bloqueaba elegir a esos jugadores, pero `slot_contrib`
no miraba la tabla. El cartel de la pantalla decía «sus jugadores no puntúan» y
sí puntuaban: quien ya los tuviera puestos de antes seguía sumando con ellos.
Ahora la vista `clubes_excluidos` entra en `slot_contrib` y anula la aportación,
y `cerrar_datos_de_club` tampoco cuenta esos partidos. El dato no se borra, se
anula: volver a meter el partido es un clic y no una recarga desde la API.

**Un partido adelantado abría la jornada ya cerrada.** El cierre era el primer
partido de la ronda. Si uno se adelantaba a la semana anterior, ese pasaba a ser
«el primero» y la jornada nacía con la hora de cierre ya pasada: doce personas
sin poder alinear. Ahora se apunta en `leagues.jornada_desde` cuándo se abrió la
jornada —con un disparador, para que valga igual si la pasa el ciclo o la
organización— y el cierre lo marca el primer partido que quede **por jugar**.

### Y un tercero: los `revoke` no revocaban (migración 0032)

Al comprobar que un jugador normal no pudiera lanzar el ciclo salió que **sí
podía**. Por todas las migraciones hay líneas como esta:

```sql
revoke all on function app.highlightly(text) from anon, authenticated;
```

y ninguna hacía nada. En Postgres, EXECUTE sobre una función se concede por
defecto a **PUBLIC**, y quitárselo a `anon` y a `authenticated` no toca esa
concesión: los dos roles la siguen heredando por ser miembros de PUBLIC. Las 29
funciones de `app` eran ejecutables por los dos.

¿Estaba abierto de verdad? **No.** Se preguntó a la API pública con la clave
pública y contesta `PGRST106 · Only the following schemas are exposed: public,
graphql_public`. Desde el navegador no se llegaba al esquema `app` de ninguna
forma. No era un agujero: era un cierre que no cerraba. Bastaría exponer el
esquema una vez por error para que `app.highlightly` —que lleva la clave de la
API dentro— quedara al alcance de cualquiera.

Arreglado revocando de PUBLIC, más `alter default privileges` para que no vuelva
a pasar con lo que se cree en adelante. No se tocan las funciones que usan las
políticas de RLS (`app.is_admin()` y compañía): una política se evalúa con los
permisos de quien pregunta, y dejarlas sin EXECUTE cerraría el juego entero.
Comprobado por suplantación: un jugador ya no puede llamar a `app.ciclo()`,
`app.highlightly()` ni `app.cargar_partido()`, y sigue pudiendo leer la
clasificación, los resultados, los partidos y guardar su alineación.

## De dónde pueden salir los datos

Investigado y probado contra las APIs reales, no leído de su publicidad:

| Fuente | Veredicto |
|---|---|
| **Highlightly** (RapidAPI) | Sirve. Plan gratis 100/día, temporada en curso disponible, `/box-score/{matchId}` da minutos, goles, asistencias, faltas (`fouledOthers`), tiros a puerta y tarjetas por jugador |
| API-Football | Free solo llega a las temporadas 2022-2024. La actual la rechaza. Los datos por jugador sí están, pero del año que no nos sirve |
| FBref | 403 con desafío de Cloudflare: bloquean el acceso automático |
| Understat | `robots.txt` con `Disallow: /`: prohíben el rastreo |
| football-data.org | Sin datos por jugador en el plan gratuito |
| TheSportsDB | Temporada en curso gratis, pero estadísticas por equipo. Por jugador solo goles, asistencias y tarjetas vía timeline |

**Cuidado con `cardsSecondYellow` de Highlightly:** es una copia de `cardsYellow`, no
un dato real. En el Sevilla 2-1 Rayo de la jornada 1 daba 8 amarillas y 8 dobles
amarillas, con cero casos en los que los dos campos difirieran. Por eso el
reglamento funde la doble amarilla con la roja: ninguna fuente gratuita la
distingue de forma fiable.

## Enlace con Highlightly

Las estadísticas vienen de Highlightly, así que cada club y cada jugador nuestro
necesita saber su identificador allí (`clubs.highlightly_id`,
`club_players.highlightly_id`).

La clave de la API vive en el **baúl cifrado de Supabase**, nunca en el
repositorio. `app.highlightly(ruta)` la lee de ahí y hace la llamada.

```sql
select vault.create_secret('LA-CLAVE', 'highlightly_key', 'RapidAPI');
select app.highlightly('/standings?leagueId=119924&season=2026');
```

Highlightly no tiene endpoint de plantilla por equipo: `/players` solo busca por
nombre y `/teams/{id}` devuelve el escudo y poco más. Los jugadores se cosechan
de los box score de los partidos, que traen las dos plantillas enteras:
`app.refrescar_calendario()` baja el calendario y `app.cosechar_box_score(id)`
guarda los jugadores de un partido en `hl_players`.

El casado de nombres se hace en dos pasadas. Primero coincidencia exacta del
nombre normalizado dentro del mismo club, que resuelve la gran mayoría. Después
tres reglas para el resto: un nombre contenido en el otro (*Pathé Ciss* dentro de
*Pathé Ismaël Ciss*), mismo apellido con el nombre de pila abreviado (*Javi* y
*Javier*), o parecido de trigramas por encima de 0.55. Solo se aplica cuando hay
un único candidato y nadie más lo reclama.

Lo que quede sin enlazar suele ser gente que aún no ha jugado: no está en los box
score, así que no hay con qué casarlo. Se enlazan solos según vayan apareciendo.

**Identificadores de la liga real:** `leagueId=119924` es Primera; la temporada
en curso es 2026.

## Cómo se mantienen las plantillas

Las plantillas se mueven durante la temporada. El catálogo se mantiene solo a
partir de dos sitios:

- **Los box score de cada jornada**, que traen las dos plantillas enteras.
  `app.sincronizar_box_score(match_id)` enlaza al que aún no lo estaba, mueve al
  que ha cambiado de club dentro de la liga, da de alta al que no teníamos y
  apunta la fecha en que se le vio jugar. Ver jugar a alguien es prueba de que
  está.
- **El resumen de jugador** (`/players/{id}`), que dice en `profile.club.current`
  a qué club pertenece hoy. `app.verificar_jugador(id)` lo consulta y
  `app.verificar_plantillas(limite, pausa)` lo hace por tandas, con pausa entre
  llamadas porque el plan gratuito limita también por segundo.

### Los fichajes que aún no han jugado (migración 0033)

El mercado se cierra pero los clubes siguen fichando a gente sin contrato todo
el año, así que el catálogo se queda corto. Lo primero que se buscó fue una
forma barata de pedir «la plantilla del Betis». **La API no la tiene.** Probado
contra la API de verdad, no leído de su documentación:

| Ruta | Respuesta |
|---|---|
| `/teams/{id}` | 200, pero solo `id`, `logo`, `name` y `type` |
| `/teams/{id}/squad` | 404 |
| `/squads?teamId=` | 404 |
| `/squad?teamId=` | 404 |
| `/team-statistics/{id}` | 404 |
| `/players?teamId=` | 400 · *property teamId should not exist* |
| `/players?name=X&leagueId=` | 400 · *property leagueId should not exist* |

`/players` solo acepta `name`. Así que hay tres vías, por lo que cuestan:

1. **Gratis, pero tarde.** El que juega entra solo: el acta del partido trae las
   dos plantillas enteras, así que un fichaje aparece la primera vez que juega
   sin gastar ni una llamada. Ya funcionaba.
2. **Gratis, y ahora.** Escribir el nombre a mano en *Equipos y jugadores*. La
   ficha nace sin enlazar y se enlaza sola por nombre normalizado la primera vez
   que el jugador sale en un acta.
3. **Dos llamadas.** Buscarlo en la API desde *Fichajes*. Deja la ficha enlazada
   desde el primer día, con el nombre y el puesto tal y como los dice la API.

La tercera necesita una pantalla con cuidado: buscar «Vinicius» devuelve diez
homónimos de medio mundo y **la búsqueda no dice el club**. Por eso el club de
cada candidato se pide de uno en uno (`mirar_candidato`), lo pide el navegador a
su ritmo —cada petición es corta, y el rol `authenticated` corta a los 8
segundos— y el botón de añadir **está desactivado hasta que se ha visto el
club**. Si el club no es uno de los 20, no se puede añadir y se dice en qué club
está. El club lo decide la API y no la organización, así que no se puede meter a
alguien en el equipo equivocado por error de dedo.

`app.pos_desde_perfil` es un traductor aparte de `app.pos_desde_highlightly`: el
acta dice «Goalkeeper» o «Defender», pero el perfil habla otro idioma
(«Centre-Back», «Left Winger», «Attacking Midfield»). Leer el perfil con el
traductor del acta metía a todo el mundo de centrocampista, y eso cambia los
multiplicadores con los que puntúa.

### El repaso, con los resultados por delante

El repaso del catálogo (traspasos y salidas) cuesta **una llamada por jugador**,
y es el que daba miedo: quedarse sin llamadas justo cuando hay que cargar una
jornada. El reparto de las 100 del día queda así:

- Los resultados van **siempre primero**. El ciclo carga partidos antes de mirar
  plantillas y, si carga alguno, ese turno termina ahí.
- El repaso **no empieza** si el día lleva ya 40 llamadas, y no pasa de **20
  fichas al día** (`app.repasar_plantillas`).
- El ciclo entero no pasa de 80, así que quedan 20 libres para lo que haga falta
  a mano.

Peor día posible: 4 de calendario + 10 de una jornada + 20 de repaso = **34 de
100**. Nunca puede faltar una llamada para cargar un resultado por haberla
gastado en repasar plantillas. Todo esto se ve en *Dirección → Automático*.

**Nadie se da de baja solo.** La primera versión sí lo hacía, y los cuatro
primeros casos fueron cuatro falsos positivos: el resumen de jugador usa nombres
distintos de los de la clasificación —«Deportivo A Coruña» frente a «Deportivo de
La Coruña», «Athletic Bilbao» frente a «Athletic Club»— y el comparador los daba
por clubes ajenos. Borrar a un jugador que sí está tiene mucho peor arreglo que
dejar uno de más, así que ahora:

1. `app.club_por_nombre(liga, nombre)` empareja por nombre normalizado, por
   `clubs.aliases`, y en último término por parecido de trigramas, exigiendo
   0.45 de parecido y 0.15 de ventaja sobre el segundo. Los 20 clubes no se
   parecen entre sí más de 0.33, así que un ganador con esa ventaja es
   inequívoco. Probado: los 19 nombres que la API ya nos había dado cuadran
   todos, y ninguno de los clubes de fuera (Girona, Cádiz, Real Valladolid,
   Sporting, Como, Bayern…) cuadra con nada.
2. Si aun así no cuadra, el jugador se marca `revisar` y **sigue disponible para
   alinear**. Sale en la vista `jugadores_a_revisar` y en el panel de dirección,
   con el club que dice la API, para que una persona decida.

`app.norm_club` descarta las partículas y sufijos de club (`fc`, `cf`, `cd`,
`ud`, `de`, `la`, `a`…), que es lo que hace que «Deportivo A Coruña» y
«Deportivo de La Coruña» acaben en el mismo sitio.

Un jugador de baja deja de ofrecerse en los desplegables, pero su ficha no se
borra: las alineaciones de jornadas ya jugadas siguen enseñándolo, con el motivo.

## Máximo 7 cambios por jornada

De una jornada a la siguiente se pueden cambiar 7 jugadores como mucho, así que
al menos 4 repiten. `leagues.max_cambios`, por si algún día se quiere otro
número. Vale igual en playoffs.

Se cuenta contra **el último once puesto de verdad**, no contra la jornada
inmediatamente anterior. La diferencia importa: si fuera «la anterior»,
saltarse una jornada valdría como reseteo gratis del once. Quien no ha alineado
nunca entra libre, porque no hay con qué comparar.

Un jugador que se va de Primera **no da derecho a cambio gratis**: o gastas uno
de los 7 en sustituirlo, o lo dejas en el once sabiendo que no puntúa. Incluido
el caso de que se vayan tantos que no puedas repetir 4: entonces juegas con
muertos en el once. Decisión tomada a propósito — dura y simple, y las reglas
duras y simples se discuten menos.

**Esto obligó a cambiar cómo se guarda el once.** Eran varias escrituras
sueltas desde el navegador —crear la alineación, borrar los 11 huecos,
insertarlos otra vez— y una regla que mira el once entero no se puede comprobar
así: entre el borrado y la inserción el once no existe. Ahora es una sola
llamada, `guardar_alineacion(jornada, formacion, slots)`, que valida y escribe
de golpe.

De regalo desaparece un fallo que ya estaba ahí: si el borrado salía bien y la
inserción fallaba —se cae la red a media operación— te quedabas con la
alineación vacía y sin enterarte.

Comprobado contra la base de datos real, como jugador que no es la
organización:

```
jornada 1 libre: guarda 11 nuevos          → guardado, sin referencia
jornada 2 cambiando 7                      → aceptado, cambios = 7
jornada 2 cambiando 8                      → RECHAZADO
jornada 4 sin haber jugado la 3            → se compara con la jornada 2
```

La organización se salta el límite, igual que se salta la hora de cierre:
alguien tiene que poder arreglar un desastre.

## Los partidos reales, a la vista de los doce

Para decidir a quién alineas hace falta saber contra quién juega cada club, en
casa o fuera, y a qué hora. Eso obligaba a salir de la aplicación, que es un
fallo de diseño: la decisión se toma en la pantalla de alineación y el dato
estaba en otro sitio.

Los 200 partidos ya estaban en `hl_matches`, y `jornada_partidos()` ya la podía
llamar cualquier jugador —no solo la organización—. Solo faltaba devolver tres
cosas más y enseñarlo: la hora de comienzo, los identificadores de club (para
marcar «aquí juega uno de los tuyos» sin adivinar por el nombre) y si el
partido está fuera de la jornada.

Se enseña en la pestaña Jornada y, sobre todo, **en Mi Plantilla**, que es
donde de verdad se decide. Ahí se marca con el borrador que tienes en pantalla,
no con lo guardado: al cambiar un club se ve al momento dónde juega.

**Lo que no se devuelve, a propósito:** cuántos managers tienen jugadores de
cada partido. Eso delataría las alineaciones antes del cierre y se cargaría el
«alinear a ciegas». Cada uno solo ve los suyos, que ya se los sabe.

## Cuándo se cierra la jornada

La marca **el primer partido de la jornada**, no un botón. Si el primero es el
viernes a las 21:00, a las 21:00 se bloquean las alineaciones y se destapan
todos los onces. Nadie tiene que estar delante.

Antes cerraba a mano, y eso dejaba abierta la única forma real de hacer trampa
en este juego: que a alguien se le olvide cerrar y otro alinee con los partidos
ya empezados.

La hora sale de `hl_matches.comienza`, que es el `date` completo de la API
—hasta ahora se recortaba a `left(date,10)` y se tiraba la hora—. Se guarda con
zona horaria y se compara con `now()`, así que el cambio de hora de octubre se
resuelve solo.

Lo aplican **dos sitios y nada más**:

- `app.lineup_editable()`, que usan las políticas de insert, update y delete
- la política `lineups_read`, que decide cuándo se ven los onces de los rivales

Ambas pasan por `app.jornada_cerrada()`, que es `lineups_locked OR now() >=
cierre`. El botón de cerrar a mano se queda, pero ahora solo sirve para
**adelantar** el cierre.

Si no hay hora conocida —calendario sin refrescar— manda solo el botón. Dejar a
doce personas sin poder alinear por un dato que falta es peor que el riesgo que
evita.

Comprobado contra la base de datos real, haciéndose pasar por un jugador que no
es la organización:

```
jornada abierta: guarda su once        → GUARDA
pasada la hora: intenta modificarlo    → BLOQUEADO, 0 filas
pasada la hora: intenta crear otro     → BLOQUEADO
pasada la hora: intenta borrarlo       → BLOQUEADO, 0 filas
la formación guardada sigue siendo     → la de antes
```

La organización sí puede editar fuera de hora, por la política `lineups_admin`.
Es a propósito: alguien tiene que poder arreglar un desastre.

## Sacar un partido de la jornada

`jornada_excluidos(league_id, jornada, match_id, motivo)`. Resuelve dos casos:

- **Aplazado**: se juega semanas después. La jornada no espera —se congelaría la
  liga— y esos clubes no puntúan, que es la regla que ya estaba escrita.
- **Adelantado**: se juega *antes* de que la gente alinee. Quien ponga a un
  jugador de ese partido ya sabe lo que hizo. Además, sin sacarlo, el cierre se
  iría al día del adelanto y fastidiaría a los doce.

Sacar el partido hace las dos cosas a la vez: sus clubes quedan fuera **y** el
cierre se recalcula con los que quedan. Verificado:

```
cierre con los 10 partidos        → viernes 18, 21:00
cierre tras sacar el del viernes  → sábado 19, 14:00
clubes bloqueados al alinear      → Elche y Espanyol, con el motivo
al devolver el partido            → viernes 18, 21:00
```

Va por liga, no global, porque el reparto jornada→ronda ya es por liga: dos
ligas pueden empezar en rondas distintas y no tienen por qué tomar la misma
decisión sobre un adelantado.

La pantalla de alineación los bloquea con el motivo a la vista, y avisa si ya
tenías elegido a alguien de esos clubes. Un once puede ser legal y aun así
llevar jugadores que no van a puntuar; decir solo «legal ✓» engañaría.

## El escudo de cada manager

En `managers.escudo`, y **no es una imagen**: es la receta para dibujarla.

```
esp|bandas|1f7a4d|f4f1e6|balon|NC
forma|diseño|color1|color2|símbolo|iniciales
```

Unos 30 caracteres. Los doce escudos de una liga ocupan menos que este párrafo.
El dibujo lo hace el navegador (`escudo.js`), así que se ve nítido a cualquier
tamaño, de 26 px en una fila de la clasificación a pantalla completa.

Guardar una imagen subida habría costado almacenamiento y tráfico —justo el
recurso que limita cuántas ligas caben a la vez en el plan gratuito— y habría
obligado a alguien a moderar lo que suben. Así no hay nada que moderar: solo se
puede elegir entre lo que el catálogo ofrece, y la paleta está cerrada a doce
colores que combinan entre sí.

El `check` de la columna es de **forma**, no de contenido: impide que ahí acabe
texto arbitrario. Que la forma y el símbolo existan de verdad lo comprueba el
navegador al dibujar, que es quien tiene el catálogo; ante algo que no reconoce
pinta el escudo por defecto en vez de fallar. Son 66.000 combinaciones.

`claim_slot` lo recibe al fichar y `guardar_escudo(text)` lo cambia después.
Quien no tiene escudo no sale en blanco: se le dibuja uno derivado del nombre
de su club, distinto para cada nombre.

## Vistas

| Vista | Para qué |
|---|---|
| `slot_contrib` | lo que aporta cada hueco de una alineación a las 8 categorías |
| `manager_jornada_totals` | totales de un manager en una jornada |
| `fixture_results` | los 16 valores brutos del cruce, subpuntos y puntos de liga |
| `standings` | clasificación con PJ, G/E/P, subpuntos y puesto |
| `manager_form` | racha, para los últimos resultados |
| `playoff_series_state` | victorias de cada serie al mejor de 3 |
| `picked_players` | a qué jugadores ha elegido alguien en una jornada, y cuántos |
| `jugadores_a_revisar` | fichas cuyo club según la API no cuadra con ninguno de la liga |
| `jugadores_sin_aparecer` | fichas que no han salido en ningún box score todavía |

## Los códigos ya no se pueden leer desde el navegador

Estaban a la vista. La política de lectura de `leagues` es `using (true)`
porque todo el mundo necesita saber en qué jornada va la liga, y los códigos
viven en esa misma tabla, así que cualquiera con sesión podía pedir:

```sql
select join_code, admin_claim_code from leagues
```

Comprobado con la identidad de un jugador real: los veía los dos. Con el código
de la liga, un jugador lo reparte y un desconocido ocupa una plaza libre, que es
justo lo que ese código existe para evitar.

RLS decide filas, no columnas, así que se arregla con permisos de columna:
`leagues` solo deja leer `id`, `name`, `current_jornada`, `lineups_locked`,
`admin_user_id` y `created_at`. `claim_slot` y `claim_admin` son SECURITY
DEFINER y siguen viendo los códigos. Y ya que estábamos, la organización puede
mover la jornada y cerrarla desde el navegador pero no cambiar los códigos:
para eso está el editor SQL.

Verificado después del cambio, con la identidad de un jugador y de la
organización: el jugador no ve ninguno de los dos códigos pero sí la jornada;
la organización cierra la jornada pero tampoco toca los códigos.

## Tres arreglos para el móvil, medidos

Salieron de mirar el ensayo en un móvil de 390 px. Los tres eran de verdad y
los tres se comprobaron con números, no con opinión.

**1 · La clasificación no cabía.** La tabla medía 540 px dentro de una caja de
312: había que **arrastrarla 228 px de lado**, y lo que quedaba escondido eran
los **puntos**, que es lo primero que quiere ver cualquiera. Se veían G, E y P
—lo accesorio— y no se veía Pts.

Ahora en el móvil se esconden PJ, G, E, P, SF y SC, y sus números salen en una
línea pequeña debajo del nombre del club (`1 PJ · 1G 0E 0P · 6-3`), **siempre
visible**. Nada que pulsar: un dato detrás de un gesto es un dato que la mitad
de la gente no ve nunca. Quedan #, escudo, club, Dif, Pts y la racha. En el
ordenador no cambia nada, que allí sobra sitio. Medido después: **0 px de
arrastre**.

PJ se esconde porque en esta liga los doce juegan siempre las mismas: era una
columna diciendo lo mismo doce veces.

**2 · En Mi Plantilla había que bajar pantalla y media antes de poder alinear.**
Los partidos de Primera ocupaban 670 px y estaban encima, así que el primer
hueco empezaba en el **píxel 1.252** de una pantalla de 844. Abrías la pantalla
de alinear y lo primero que veías no era tu alineación. Ahora los partidos van
**debajo**: el primer hueco queda en el **píxel 528**, dentro de la primera
pantalla. La ayuda va detrás de la tarea.

**3 · La pestaña Jornada medía 2.274 px**, casi tres pantallas. Ahí los partidos
van ahora **plegados**: en esa pestaña ya no se decide nada, se mira lo que
pasó. Quedó en **1.721 px**. En Mi Plantilla siguen abiertos, porque allí sí se
decide.

Se valoró quitarlos de una de las dos pestañas y **se descartó**: hacen cosas
distintas. En Mi Plantilla están antes de jugarse, para elegir; en Jornada están
después, con el resultado y con los 22 dentro. Quitarlos de Jornada se llevaría
por delante «el partido real desglosado».

Todo esto lo vigila `t-movil.mjs`, que mide en vez de mirar.

## Mi cuenta: lo tuyo, fuera del juego

Inicio llevaba una tarjeta con el escudo, el nombre del club y la contraseña.
Son tres cosas que se tocan **una vez** y luego no vuelven a tocarse, y estaban
ocupando sitio en la pantalla que se abre cada día. Ahora viven en su propia
pantalla, a la que se entra **pulsando tu escudo de la cabecera**, que ya estaba
ahí arriba y no hacía nada.

- El escudo de la cabecera es un `<button>` de verdad, con `aria-label="Mi
  cuenta"` para quien navega a oídas, y se queda marcado mientras estás dentro.
- «Volver» te devuelve **a la pantalla donde estabas**, no a Inicio.
- El selector de escudo viene **plegado y sin montar**: sus 66.000
  combinaciones no se dibujan hasta que se piden.
- Inicio se quedó en menos de 1.200 px y ya no habla de contraseñas.

De paso salió a la luz un fallo que llevaba desde el principio: **nadie podía
cambiarse el nombre del club**. El permiso estaba dado —RLS deja escribir en tu
propia fila y el `grant` de columnas solo abre `club_name`, `owner_name` y
`escudo`— y `renameOwnClub` estaba escrito en `db.js`… y **el juego no lo
llamaba desde ningún sitio**. Un camino entero construido sin puerta. Ahora Mi
cuenta tiene los dos campos —club y tu nombre— y la cabecera se actualiza al
guardar. Si la base rechaza el cambio, el juego lo dice en vez de fingir que se
guardó: `renameOwnClub` devuelve `blocked` cuando no vuelve ninguna fila.

Y un aviso que casi se rompe: `pintarCuenta()` lleva un cortocircuito que **no
repinta mientras el selector de escudo está abierto**. Lo quité pensando que la
pantalla propia no se repintaba sola; se repinta, porque `refrescarEnVivo()`
llama a `renderAll()` sobre la vista que tengas delante. Sin ese cortocircuito,
que otro de la liga guardara su once te **borraba el escudo a medio elegir**.
Está vigilado por `t-micuenta.mjs`, que elige un escudo, provoca un refresco en
vivo y comprueba que el dibujo sigue siendo el mismo.

## El ensayo de una jornada completa

Hecho **sobre la base de datos real**, con datos reales de Primera, y deshecho
después restaurando una copia. No prueba las pantallas —eso lo hacen las 19
baterías del navegador— sino **los números**: que la cadena entera desde el acta
de un partido hasta la clasificación da lo que debe.

Cómo se montó: copia de seguridad, la jornada 1 apuntando temporalmente a la
**ronda 5** (jugada entera, 11–14 de septiembre), los 10 partidos cargados de la
API de verdad, los datos de club cerrados y los 12 onces rellenados con el
simulador. Coste: **10 llamadas** a la API.

Qué salió:

| Comprobación | Resultado |
|---|---|
| Partidos cargados | 10 de 10 · 456 fichas de jugador · 20 filas de club |
| **Goles por jugador contra los marcadores** | **29 y 29** · cuadran exactamente |
| Minutos totales | 19.922, contra los ≈19.800 de 20 equipos × 990 (la diferencia es el descuento) |
| Jugadores con minutos | 316 en 20 equipos, unos 16 por club: los 11 y los cambios |
| **Las 8 categorías de los 12 managers** | recalculadas a mano desde los datos crudos y comparadas con `manager_jornada_totals`: **12 de 12 cuadran** |
| Reparto de puntos de los 6 cruces | 6 de 6 correctos (3 al que gana, 1 y 1 si empatan) |
| Invariante de subpuntos | los 6 cumplen `total = 8 + categorías empatadas`, que es la regla del empate reparte uno a cada uno |
| Clasificación | 12 filas, 17 puntos repartidos = 5 victorias + 1 empate, y el desempate por diferencia de subpuntos bien aplicado |
| El ciclo | cerró la jornada 1, guardó su copia (425 kB con los 12 onces y los 456 datos dentro) y abrió la jornada 2 él solo |
| Restauración | las **13 tablas volvieron idénticas** a la copia previa |

Un detalle que el ensayo dejó a la vista: al usar una ronda jugada una semana
antes de que la jornada «se abriera», el ciclo marcó los 10 partidos como
adelantados. En la temporada de verdad no pasa, porque la jornada se abre antes
de que empiece su ronda. Pero enseña qué haría si el ciclo se retrasara y una
jornada naciera con partidos ya jugados: avisarlos uno por uno, y calcular el
cierre con el primer partido que quede por jugar en vez de con uno ya disputado.

## Copia de seguridad (migración 0035)

El plan gratuito de Supabase **no da copias que se puedan restaurar**, así que
hasta aquí no había ninguna red. Y el riesgo de verdad no es que Supabase pierda
la base de datos —eso no pasa— sino que **algo borre datos**: un fallo, una
pulsación en el panel, un `delete` sin `where`. Probando el ciclo quedaron en la
base real una alineación fantasma y un jugador de prueba; se vieron y se
quitaron, pero así es como se pierde una clasificación en la jornada 8.

Hay **dos formas de perder los datos y hacen falta dos remedios**:

| Qué pasa | Qué lo arregla |
|---|---|
| Algo borra datos y el proyecto sigue vivo | Restaurar de una copia guardada en la propia base. Un clic. |
| Se pierde el proyecto entero | Solo el `.json` descargado al ordenador. Una copia que vive dentro del proyecto muere con él. |

Por eso la pantalla insiste en descargar de vez en cuando, y avisa de que **el
fichero lleva dentro los dos códigos de la liga**: es para guardarlo, no para
reenviarlo.

**Qué se guarda:** las 13 tablas que no se pueden volver a bajar —`leagues`,
`clubs`, `managers`, `club_players`, `fixtures`, `jornada_rondas`,
`jornada_excluidos`, `lineups`, `lineup_slots`, `club_stats`,
`player_jornada_stats`, `playoff_series`, `playoff_games`—. Las alineaciones son
irrecuperables: son decisiones de doce personas, no un dato que esté en ningún
sitio. Las estadísticas sí se podrían rebajar de la API, pero a una llamada por
partido, así que se guardan igual.

**Qué no:** `hl_matches` y `hl_players`, que son la copia local del calendario y
se rehacen con 4 llamadas, y `latidos`, `app_avisos` y `app_api_uso`, que son
registros de funcionamiento.

Una copia entera ocupa **243 kB**. Se guardan las 25 últimas. Se hace una al
terminar cada jornada —justo antes de pasar de jornada, que es la foto que se
querría recuperar— y una al día. **No gastan ninguna llamada a la API**, y la
copia va antes que todo lo demás en el ciclo: si un día la API falla, la copia se
hace igual.

`app_copias` no es legible desde el navegador: se pasa siempre por funciones que
comprueban quién pregunta, porque una copia lleva los códigos dentro.

### La restauración, probada

Una copia que no se sabe si restaura es una promesa falsa. Se probó **sobre la
base real**: huella md5 de las 13 tablas, se destroza la liga a propósito
(nombres de club cambiados, porteros borrados, plazas en blanco, jornada en
curso movida, jornadas y cruces borrados, un once fantasma añadido) y se
restaura.

La primera vez volvieron **12 de 13**. La que no: `leagues`. El disparador
`leagues_apertura_de_jornada` tomaba la restauración de `current_jornada` por un
cambio de jornada y pisaba `jornada_desde` con la hora de ahora — y esa columna
es la que decide **a qué hora cierra la jornada**, así que restaurar movía el
cierre en silencio. Se apaga el disparador durante la restauración y se vuelve a
encender incluso si falla. Segunda vuelta: **13 de 13 idénticas**.

Antes de restaurar se guarda otra copia de cómo está todo, así que una
restauración equivocada también se deshace. Y hay que escribir `RESTAURAR` a
mano: un botón de restaurar a un clic, al lado de uno de descargar, es un
accidente esperando.

**Restaurar devuelve la liga entera** a como estaba. Si alguien fichó plaza
después de esa copia, se queda sin ella y tendría que volver a fichar; su cuenta
sigue existiendo. La pantalla lo avisa antes.

## Los escudos de los veinte clubes

Salieron de una revisión de un amigo de Miguel que sabe de interfaces. Pedía
imágenes: escudos y fotos de jugador. Los escudos **sí**; las fotos **no**, y
conviene dejar escrito por qué.

**Los escudos no cuestan nada.** La dirección se construye con el
`highlightly_id` que ya guardábamos de cada club:

```
https://highlightly.net/soccer/images/teams/{highlightly_id}.png
```

Cero llamadas a la API, cero bytes en el repositorio, y la cuota diaria
intacta. Comprobados los veinte, uno a uno: los veinte responden 200. El
cliente ya los pide en `bootstrap` —`highlightly_id` estaba en el `grant` de
`authenticated` desde el principio— así que no hizo falta ni una migración.

Van en las filas de partido, en el partido desglosado, en la fila del once y
en el detalle de cada cruce. Detalles que importan:

- **Son decoración**, con `alt` vacío y `aria-hidden`. El nombre del club está
  al lado en todos los sitios: quien navega a oídas no tiene que oírlo dos
  veces.
- **El hueco se reserva** aunque no haya escudo, para que la fila no pegue un
  salto cuando la imagen llega tarde.
- **Si una imagen falla se esconde** y queda el nombre, que nunca se quitó. Lo
  hace un solo `addEventListener('error', …, true)` para toda la página: el
  evento `error` no burbujea, así que se escucha en captura, y así no hay un
  `onerror` por escudo.
- **Con los partidos plegados no se descarga ninguno.** `loading="lazy"` más
  el pliegue de la pestaña Jornada: veinte peticiones que la mayoría de las
  visitas no llegan a necesitar. Medido: 0 peticiones plegado, 20 al abrir.

### Por qué no hay fotos de jugador

La API que usamos **no las tiene**: `/players/{id}` devuelve el campo de
imagen vacío, y no es que falten los suplentes — también está vacío el de
Mbappé. Pedir la imagen por dirección directa da 404.

Se investigó **TheSportsDB**, que sí tiene fotos y hasta recortes con fondo
transparente. Se descartó, y no por prudencia sino por lo que dicen ellos
mismos. Sus condiciones, actualizadas el 17/09/2026: «la mayoría de nuestras
imágenes las crean nuestros usuarios», y cada jugador lleva un campo
`strCreativeCommons` cuyo valor `No` significa literalmente «no trates la
imagen como apta para reutilizar», con la instrucción de no usarlas
públicamente, webs incluidas.

**Medido en 50 jugadores de La Liga: 41 marcados `No`, 9 marcados `Yes`.** El
82% de las fotos las marca como no autorizadas quien las aloja. Pagar sus 9 $
al mes no lo cambia: sus propias condiciones dicen que la suscripción «no
otorga derechos sobre imágenes de terceros».

Aparte, su clave gratuita corta las plantillas a 10 jugadores, y sus datos de
plantilla son colaborativos y flojos: devuelve a Gordon y a Livaković como
jugadores del Barça.

La conclusión de diseño es que las fotos no hacían falta. Lo que pedía esa
revisión era **reconocer en vez de recordar** —que no haya que acordarse de
dónde juega Laporte— y eso lo resuelve el escudo. La cara era el adorno.

## La cabecera, medida en cinco anchos

Venía de un aviso de que «en el móvil hay botones que se solapan». Buscado a
ojo no aparecía, y una vez llegué a decir que no existía. Existía, y la forma
de encontrarlo fue medir en vez de mirar:

- `header.top h1` tenía `white-space:nowrap` y **ningún recorte**, así que se
  salía de su caja y se colaba por debajo de la píldora de la jornada. No
  llegaba a taparla, pero de un vistazo en un móvil son dos cosas montadas.
- El subtítulo —**tu club y tu puesto, lo único de la cabecera que cambia**—
  salía cortado en «Dono FC · 2º co…», mientras el nombre de la liga, que es
  siempre el mismo, se quedaba entero.

Ahora el título se recorta en su sitio, y por debajo de 520px encoge y tu
línea se parte en dos en vez de cortarse.

A **320px** no había arreglo por tamaño de letra: al texto le quedaban 72px
porque la píldora y los dos botones se llevaban la mitad del ancho. Se quitó
**la píldora de la jornada**, que es lo que menos aporta de los cuatro —el
número sale además en el aviso, en el selector y en la propia pestaña—. Se
pierde su destello al refrescar en vivo; a cambio caben el título y tu club.

`t-cabecera.mjs` lo vigila en 320, 360, 390, 430 y 1100px, y lo hace con el
club llamado «Deportivo Siuuu FC»: con «Null City» no habría fallado nunca.

## El mes en las fechas

El juego escribía «el viernes 9 a las 21:00» y «vie 9 · 21:00», sin mes en
ningún sitio. Con la liga empezando en octubre, nadie sabía si ese 9 era de
este mes o del siguiente.

Ahora el mes va siempre. «Hoy» y «mañana» se quedan sin fecha, que ahí no hay
nada que confundir. En las filas de partido el día y la hora van en **dos
líneas**: en una sola, con el mes dentro, la columna necesitaba veinte píxeles
más y se los quitaba a los nombres, que salían como «Atlético de …». Y el
nombre del club ahora **se parte en dos líneas antes que cortarse**, porque un
club leído a medias no se reconoce, que es justo para lo que está el escudo.

Ni siquiera valía deducir el mes del primer partido: una jornada puede caer a
caballo entre dos meses, y la jornada de pruebas lo hace a propósito.

## El límite de cambios no estaba en el reglamento

Lo encontró Miguel leyendo las reglas antes de mandárselas a sus amigos.

La regla existe y **rechaza el guardado**: `guardar_alineacion` levanta una
excepción si te pasas. No es un aviso, es un no. Y no se contaba en ninguna
parte: te enterabas al intentar guardar, con el once ya montado. La peor forma
posible de descubrir una regla.

Lo que dice ahora el reglamento, sacado de la función, no de la memoria:

- **7 cambios como mucho** por jornada, o sea **al menos 4 repiten**.
- Se compara con **el último once que pusiste de verdad**, no con la jornada
  anterior sin más: saltarse una jornada no sirve para empezar de cero.
- **La primera jornada no tiene límite**, que es cuando montas el once de
  partida.

El 7 va escrito a mano en `index.html` y eso es deuda conocida:
`leagues.max_cambios` **no es legible desde el navegador** —no está en el
`grant` de columnas de `authenticated`— y solo llega dentro de
`once_referencia`, que se pide cuando ya estás alineando, no cuando lees las
reglas. Si ese número cambia en la base, hay que cambiarlo también en el
texto. Queda anotado en un comentario junto a él.

## Ausencia no es traspaso

Al reiniciar la liga salió una lista incómoda: **55 jugadores activos que no
habían jugado ni un minuto** en las cuatro jornadas reales que llegaron a
cargarse. El automático no los quita porque su regla es «si dejas de aparecer,
te doy de baja», y estos **nunca llegaron a aparecer**: no hay desde dónde
empezar a contar.

La tentación era darlos de baja a los 55, con el argumento de que la baja se
deshace sola —`cargar_partido` vuelve a poner `activo = true` a cualquiera que
salga en un acta—. **Miguel paró eso, y tenía razón:** en esa lista estaban
Rodrygo, Ferland Mendy y Marcão, que no se han ido a ninguna parte.

La regla correcta no es «lleva cuatro jornadas sin jugar» sino «ya no está en
el club». Y eso sí se puede preguntar: `/players/{id}` devuelve
`profile.club.current`.

El reparto que funcionó:

- **Él repasó los 55** y marcó 19 como idos, con el club de destino.
- **La API resolvió los 12 que dudaba**, a dos llamadas cada uno (una para
  encontrar el id por nombre, otra para el club actual).
- **Dos se salvaron por dudar en vez de decidir**: Raúl de Tomás y Sergi
  Canós figuraban «sin dorsal» y la API los pone en su club. Si se hubieran
  dado por idos, se habrían perdido dos fichajes buenos.

Total: **28 bajas, cada una con su `motivo_baja`**, y ningún club se quedó
corto en ninguna posición.

### Aarón Ochoa era Aarón Otxoa

El hallazgo del día, y no lo encontró ninguna comprobación automática.

No se había ido a ningún sitio: **lo teníamos mal escrito**. La API lo llama
*Otxoa*, con equis. Al no coincidir el nombre, el día que jugara se habría
creado un duplicado y nuestra ficha se habría quedado a cero para siempre —
exactamente el fallo de la migración 0037, pero por una variante que
`app.clave_corta` no cubre: no es una inicial abreviada, es otra ortografía.

Se corrigió el nombre en nuestra lista. Y queda la lección: **la regla de la
inicial tapa un caso, no la familia entera**. Contra las ortografías distintas
no hay más remedio que un par de ojos que sepan de fútbol.

## El escudo con el fondo pegado

Diecinueve de los veinte escudos llegan recortados y quedan flotando sobre el
verde. El del **Racing de Santander** llega dentro de un cuadrado blanco. En
una lista de veinte, canta muchísimo: parece que se ha roto algo.

No se arregla en origen, así que se disimula: se redondea, se le deja el
blanco a propósito y se le da un poco de aire dentro, para que se lea como una
chapa y no como un fallo.

Se valoró ponerle pastilla blanca **a los veinte**, que es lo que hacen
Biwenger y FotMob, y se descartó al verlo: los otros diecinueve quedan bien
como están y habría sido estropear lo que funciona por arreglar uno.

El club se marca a mano, en `ESCUDOS_CON_FONDO`. Detectar «este PNG no tiene
transparencia» exige mirarle los píxeles, y eso el navegador no lo deja hacer
con una imagen de otro dominio. Si aparece otro igual, se añade su número.

## El jugador que nunca puntuaba (migración 0037)

El fallo más caro que ha tenido el juego, y era silencioso.

La lista de jugadores se metió a mano con los nombres completos. La API, para
algunos, usa «inicial. apellido». Al cargar un acta, `app.cargar_partido`
enlazaba por nombre normalizado, así que **«Aurélien Tchouaméni» nunca casaba
con «A. Tchouaméni»**. Lo que pasaba entonces:

1. No se reconoce al jugador que ya teníamos.
2. Se crea una ficha nueva con el nombre de la API.
3. La original se queda sin enlazar: **cero puntos, para siempre**.

Y nadie se entera. Quien la hubiera elegido vería a su jugador marcar en la
tele y un cero en el juego, con un duplicado al lado en la lista.

Eran **13 jugadores**, y no precisamente suplentes: Tchouaméni, Lo Celso,
Kumbulla, Ezzalzouli, Leandro Cabrera, Cristian Romero, Obed Vargas, Abiel
Osorio, Adrián Niño, Rockson Yeboah, Giorgi Guliashvili, Alassane Diatta y
Nathan Saliba.

### La clave corta

`app.clave_corta(text)` devuelve **inicial + último apellido**: los dos nombres
de arriba dan `a tchouameni`. Se usa como **segundo intento**, nunca como
primero, y con la misma guarda de uno a uno que ya tenía el emparejado por
nombre completo: si la clave da más de un candidato por cualquiera de los dos
lados, no se enlaza nada. Un enlace equivocado es peor que ninguno.

Una pasada de una vez arregló lo que ya estaba desemparejado: **93 fichas sin
enlazar pasaron a 67**. 25 por la clave corta y una, «Adrián Niño», a mano —
la API lo llama «Adrián Niño Heredia», que no es una inicial sino un apellido
de más, y ahí la regla no llega.

Las 67 que quedan son jugadores que no han salido todavía en ningún acta. Se
enlazarán solos cuando jueguen, y ahora con dos oportunidades en vez de una.

### El guardia va en el disparador, no en la función

El segundo intento se podría haber metido dentro de `app.cargar_partido`.
Está mejor donde está: un disparador `before insert` sobre `club_players` que
mira, **justo cuando nacería el duplicado**, si hay una ficha sin enlazar del
mismo club con la misma clave corta. Si hay exactamente una, le pone el
identificador y cancela el alta.

Así protege todos los caminos que crean jugadores, no solo la carga de actas:
también los fichajes de media temporada.

**La prueba encontró un fallo antes de que llegara a producción.** La primera
versión usaba `min(cp.id)` sobre un `uuid`, y en Postgres `min()` no existe
para ese tipo. El disparador habría reventado **en cada carga de acta**, o sea
habría roto la jornada entera. Se vio porque se probó con un alta de verdad y
su marcha atrás, no leyendo el código.

### El callejón del usuario repetido

El alta en dos pasos trajo un fallo propio. El usuario se propone a partir del
nombre, así que **dos amigos que se llamen Javier reciben los dos `javier`**.
Con diez personas entrando a la vez desde el mismo mensaje de WhatsApp, eso
pasa.

El segundo se enteraba en el **paso 2**, donde no hay campo de usuario: un
callejón sin salida. Ahora ese error devuelve al paso 1, con el aviso puesto,
el campo abierto y el cursor dentro. Lo mismo que ya se hacía cuando otro te
quita la plaza.

## El alta, en dos pasos

Era un formulario de **siete campos de golpe**, con el selector de escudo
metido entre ellos. Es la primera pantalla que ve alguien invitado a la liga,
y pedía a la vez lo aburrido y lo divertido.

Ahora son dos:

1. **Entra.** Plaza, tu nombre, contraseña y código de la liga. Cuatro cosas.
2. **Monta tu club.** Nombre y escudo, solos, sin formulario alrededor.

**La cuenta no se crea hasta el final.** Los dos pasos recogen y una sola
llamada lo hace todo al terminar. Dejarlo a medias no deja nada suelto que
arreglar después — y volver atrás no pierde lo escrito.

### El código se comprueba en el paso 1

Lo que más importa de este cambio. Antes el código de la liga se validaba al
enviar, o sea **después** de que te hubieras diseñado un escudo. Decirle a
alguien que el código está mal justo después del trabajo bonito es la peor
forma de dar un error.

Ahora el paso 1 llama a `usuario_libre`, que ya existía y comprueba las dos
cosas —código correcto y usuario libre— **sin crear nada**. Si algo falla, te
enteras antes de invertir un minuto en el escudo.

### El usuario se propone, no se pide

Era un campo más que inventarse justo cuando ya te estás inventando el del
club, y quien lo rellenaba a lo loco luego no sabía con qué entrar.

Sale de tu nombre, sin tildes: «Miguel Ángel» → `miguelangel`. Se enseña
siempre («Entrarás como **miguelangel**») para que sepas con qué entras, pero
solo se convierte en campo editable si pulsas «cambiar». Y si lo cambias a
mano, deja de reescribirse al tocar el nombre.

No se puede quitar del todo, aunque la revisión lo pedía: **este juego no usa
correo**, así que el usuario *es* la forma de entrar. Quitarlo dejaría la
puerta sin llave.

### La contraseña baja de 8 a 6

Ocho era una cifra elegida por costumbre. Para doce amigos entrando desde el
móvil, cada carácter de más es una excusa para no entrar.

Seis, no cinco, y no por gusto: **es el mínimo que permite Supabase**.
Comprobado contra el proyecto de verdad, no de memoria — cinco devuelve
`422 weak_password: "Password should be at least 6 characters."`, seis
devuelve sesión. Las dos cuentas de usar y tirar de esa prueba se borraron.

### Detalles

- **El aviso en rojo se va al escribir.** Dejarlo puesto cuando ya has
  corregido el fallo hace dudar de si lo has corregido.
- **Si alguien te quita la plaza mientras eliges escudo**, el error te
  devuelve al paso 1, que es donde se eligen las plazas, con la lista
  recargada.
- `MIN_CLAVE`, `revisaClave` y `usuarioSugerido` viajan **dentro del objeto
  `DB`**, no solo como exportaciones sueltas: en las pruebas `app.js` recibe
  una capa falsa y `db.js` no se carga, así que lo que no esté ahí dentro no
  existe allí.

Lo vigila `t-alta.mjs`. Y el alta se hace desde `pruebas/alta.mjs`, un
ayudante común: estaba repetida en cinco baterías y este cambio las habría
roto las cinco.

## Elegir jugador: reconocer en vez de recordar (migración 0036)

Era el fallo de diseño más caro del juego y llevaba ahí desde el principio.

Para poner a alguien en tu once había que elegir **primero el club**, y solo
entonces se desbloqueaba el desplegable de jugadores de ese club. Eso obliga a
recordar dónde juega cada futbolista. Y no es así como funciona la cabeza de
nadie: sabes que quieres a Laporte, no sabes que juega en el Athletic.

La regla que se aplicó es la de **reconocer antes que recordar**: no obligues a
nadie a acordarse de algo que puedes enseñarle.

Ahora cada hueco es un botón que abre la lista completa de esa posición, con
buscador. Escribes «Laporte» y aparece, con su escudo, su club y lo que lleva
hecho. **El club sigue estando**, pero como filtro opcional dentro de la lista,
no como peaje obligatorio — y ahí tiene trabajo de verdad: «esta jornada quiero
a alguien del Betis, que juega en casa» es una forma legítima de elegir.

Lo que la lista tiene que resolver, y cómo:

- **Son muchos.** 190 defensas, 170 delanteros, 160 centrocampistas. Sin
  buscador la lista no sirve, así que va lo primero.
- **Sigue habiendo un jugador por club.** Los de clubes ya usados salen **en
  gris y a la vista**, con el motivo («ya tienes a X»), nunca escondidos. Si
  desaparecieran, buscarías a tu jugador, no lo encontrarías y pensarías que
  falta de la base en vez de entender la regla. Lo mismo para un club sacado
  de la jornada.
- **Ordenada por quien más juega.** Es lo que de verdad ayuda: un jugador con
  40 minutos en toda la liga es un suplente, y eso no se deduce de que no haya
  marcado. Sin datos cae al alfabético, que es lo correcto — cualquier otro
  orden sería una opinión disfrazada de dato.
- **El buscador no se enfoca solo en el móvil.** Levantaría el teclado encima
  de la lista antes de que hayas visto lo que hay, que es justo lo que se
  quería enseñar. En el ordenador sí.

### No hay «puntos por jugador», y no se inventan

La revisión pedía un resumen de puntos por jugador. En esta liga **eso no
existe**: los puntos son de tu club y salen de comparar tus ocho categorías con
las del rival. Un delantero no vale 12 puntos; aporta goles, que cuentan o no
según lo que haya hecho el delantero del otro.

Poner un número ahí habría sido inventarse un dato con pinta de oficial. Lo que
se enseña es lo que el jugador **hizo**, en crudo: `3⚽ 1🎯 2🟨 · 540′ en 6`.
Los minutos van siempre, porque son el dato que más salva al elegir.

La migración **0036** crea `player_season_stats`, que suma
`player_jornada_stats` por jugador. Va con `security_invoker = true` a
propósito: se lee con los permisos de quien pregunta. Aquí es seguro porque la
tabla de debajo ya es legible por `authenticated` con `using (true)` —son datos
de partidos reales, no alineaciones—. Una vista con derechos de dueño encima de
una tabla con RLS es justo la forma de colar datos que la política pretendía
filtrar, y eso ya estuvo a punto de pasar con `clubes_excluidos`.

**Hoy la vista devuelve 0 filas**, porque la liga no ha empezado. La lista lo
dice («aún no hay estadísticas») en vez de enseñar ceros, que parecerían malos
jugadores en vez de ausencia de datos.

### De paso

- **Dos avisos que decían lo mismo.** `validate` contaba por separado los
  clubes sin asignar y los jugadores sin elegir. Con dos desplegables eran dos
  pasos; ahora eliges jugador y el club viene con él, así que salían los dos
  mensajes con el mismo número. Se quedó uno.
- **`input[type=search]` no estaba en la lista de campos con estilo** y el
  buscador salía con el fondo blanco del navegador en medio de una pantalla
  oscura. También se ha estilado la cruz de limpiar.
- **`POS_LABEL` va en plural** porque encabeza un bloque del once, y para un
  hueco suelto hacía falta el singular: «Elegir defensas» para un hueco suena a
  que caben varios. Se añadió `POS_UNO`.

Lo vigila `t-elegir.mjs`, que comprueba lo que de verdad importa: que se llega
a un jugador escribiendo solo su nombre y **sin haber tocado el filtro de club
en ningún momento**.

## Repaso de seguridad del ciclo (migración 0034)

Pasado el analizador de Supabase después de los cambios de hoy. Tres cosas
reales, dos metidas ese mismo día:

1. **`ciclo_estado()` no comprobaba nada.** Es `security definer` y vive en el
   esquema público, así que PostgREST la publica y `anon` podía llamarla: sin
   sesión, con la URL y la clave públicas, se leía el estado del automático, la
   jornada, la hora de cierre, las llamadas gastadas, el catálogo y todos los
   avisos. No hay códigos ni contraseñas ahí, pero es información de la liga.
   Ahora pide ser la organización. Cuando exista el tablón de noticias tendrá su
   propia función con solo lo que deban ver los doce.
2. **El disparador `app.marcar_apertura_de_jornada` no fijaba `search_path`.**
3. **Las tres funciones de fichajes y `ciclo_ahora` las alcanzaba `anon`.** No
   era aprovechable —comprueban `is_admin()` antes de gastar ninguna llamada a
   la API— pero se ha revocado.

Comprobado por suplantación: la organización lo ve, alguien sin entrar no, y un
jugador normal de la liga tampoco.

Lo que el analizador marca y se queda como está, a propósito:

- **`clubes_excluidos` como vista con permisos del dueño.** Lo marca como ERROR
  y es deliberado: `authenticated` no puede leer `hl_matches`, y una vista de
  invocador dejaría a los doce sin poder leer la clasificación. Solo expone qué
  clubes tienen un partido fuera de una jornada, que ya es público.
- **`hl_matches` y `hl_players` con RLS y sin políticas.** Es el cierre buscado.
- **El resto de funciones `security definer` del esquema público** son los
  endpoints del juego, y cada una comprueba por dentro quién la llama.

Queda **sin activar**, y es un interruptor de 30 segundos en el panel de
Supabase si se quiere: *Leaked Password Protection* (Authentication → Policies),
que compara la contraseña elegida contra HaveIBeenPwned y evita que alguien use
una que ya se ha filtrado por ahí.

## Revisión de seguridad

Hecha a propósito, porque la fuga de los códigos salió de rebote y eso no es un
método. El linter de Supabase dio 25 avisos; esto es lo que resultó ser cada
cosa.

**Un fallo real, sin consecuencia por suerte.** En Postgres, crear una función
le da EXECUTE a **PUBLIC**. En las migraciones 0019 y 0021 escribí
`revoke all ... from anon` creyendo cerrar las funciones de organización, y no
cerré nada: quitaba el permiso explícito de `anon`, pero `anon` seguía
entrando por el de PUBLIC. El ACL lo decía —`=X/postgres`, con el hueco
delante, es PUBLIC— y no lo leí.

Comprobado llamando a las once funciones con la identidad de `anon` y sin
sesión: **ninguna dejaba hacer nada**. Las seis de organización se rechazan
solas, y `claim_slot` y `claim_admin` piden sesión incluso con el código
correcto. Es decir: no hubo agujero, pero por suerte y no por diseño. La
primera función que alguien añada sin ese control habría quedado abierta a
internet el día de crearla.

Arreglado donde debía: el permiso quitado de PUBLIC y dado a `authenticated`,
salvo `public_slots()`, que es lo único que se llama antes de entrar. Y
`alter default privileges` para que las próximas no nazcan abiertas. Los
ejecutables sin sesión pasan de once a uno.

El esquema `app` se queda como está, a propósito: las políticas RLS llaman a
`app.is_admin()` **como el usuario que consulta**, así que tocar los permisos
ahí rompería la lectura para todos. Lo que lo mantiene fuera de la API es que
PostgREST no publica ese esquema.

### Un segundo fallo real, este sí aprovechable (migración 0026)

Encontrado al ir a añadir el escudo, que necesitaba una columna nueva
escribible por cada manager.

La política `managers_own` deja a cada uno escribir en **su** fila, que es lo
que se quiere: renombrar su club. Pero los permisos de columna estaban abiertos:
`authenticated` tenía UPDATE sobre **todas** las columnas de `managers`,
`is_admin` incluida.

Las políticas deciden **qué filas** tocas; los permisos de columna, **qué
campos**. Aquí la fila era la correcta y el campo podía ser cualquiera.

Comprobado contra la base de datos real, haciéndose pasar por un jugador:

```
un jugador hace UPDATE managers SET is_admin=true sobre su propia fila
  → PASA, el UPDATE no da error
después, app.is_admin() devuelve
  → true
```

Es decir, cualquiera de los doce podía abrirse el panel de dirección y desde
ahí cargar resultados, cerrar la jornada o cambiarle la contraseña a otro. A
diferencia del anterior, este sí era explotable con una línea. No lo usó nadie
—solo había una plaza fichada, la de la organización— y se cerró antes de que
entrasen los otros once.

Arreglado dejando a `authenticated` solo las tres columnas que una persona
tiene por qué cambiar de sí misma: `club_name`, `owner_name` y `escudo`. Lo
demás lo escriben funciones `security definer`. «Liberar plaza» del panel
escribía `user_id`, `usuario` y `claimed_at` a pelo, así que pasa a ser
`liberar_plaza(uuid)`, que comprueba `app.is_admin()`.

Comprobado después, con la misma identidad de jugador:

```
se pone is_admin=true      → BLOQUEADO, permission denied for table managers
reescribe user_id          → BLOQUEADO
se cambia de plaza         → BLOQUEADO
renombra su club           → pasa, que es lo suyo
guarda su escudo           → pasa
```

La lección se repite: **una política RLS correcta no basta si los permisos de
columna están abiertos.** Al añadir una columna escribible hay que mirar el
`grant`, no solo la política.

**Lo que el linter marca y no es un problema:**

- *Once funciones ejecutables por usuarios con sesión.* Es el diseño: son la
  API del juego, y cada una decide por dentro quién puede qué. Verificado con
  la identidad de un jugador y de la organización.
- *`hl_matches` y `hl_players` con RLS y sin políticas.* Deliberado: denegar
  por defecto. Son materia prima interna y el panel las consulta por
  `jornada_partidos()`, que decide qué se ve.
- *Protección de contraseñas filtradas desactivada.* Nuestras contraseñas son
  códigos generados al azar, que nadie elige. Comprobarlos contra
  HaveIBeenPwned no aporta nada y podría rechazar un código válido.
- *Los avisos de rendimiento* —once claves ajenas sin índice, tres índices sin
  usar, políticas permisivas duplicadas— no se tocan. Las tablas tienen entre
  12 y 900 filas: poner índices ahí es ruido, no optimización. Cuando alguna
  pase de unas decenas de miles, se mira otra vez.

## El aviso en vivo

Doce personas mirando la misma jornada tienen que verla moverse sin darle a
recargar. Lo evidente sería publicar las tablas por Realtime y escuchar los
cambios, y es justo lo que no se hace, por dos razones:

1. **Realtime manda la fila entera** a cada suscriptor, y los permisos de
   columna no aplican ahí. Publicar `leagues` habría repartido los códigos que
   acabábamos de esconder.
2. Cargar una jornada escribe 453 filas de estadísticas. Con un trigger por
   fila serían 453 mensajes a cada cliente para decir una sola cosa.

Así que se publica una tabla que no tiene nada dentro: `latidos`, con la liga,
una hora y un motivo. Los triggers son **por sentencia**, no por fila, y
nuestras escrituras son de conjunto, de modo que una jornada entera son 10
latidos en lugar de 453 mensajes. Medido: una sentencia que toca las 453 filas
deja un solo latido.

El cliente no lee el contenido del aviso más que para el motivo. Solo se entera
de que algo cambió y vuelve a pedir los datos por los caminos normales, que
respetan RLS. Por eso la alineación a ciegas sigue a ciegas: nadie recibe la
alineación de un rival por el cable.

`latidos` se lee y nada más: los permisos de escritura están revocados, para que
lo único que separe a un desconocido de un `TRUNCATE` no sea una política que
falta.

**No verificado:** el websocket de punta a punta. La política de red del entorno
donde se hizo esto bloquea `*.supabase.co`, así que la configuración del lado de
la base de datos está comprobada (publicación, política, triggers por sentencia,
identidad de réplica) pero el viaje real del mensaje se sabrá con dos navegadores
de verdad.

## El simulador

Para ver el juego entero funcionando antes de jugarlo de verdad. Alinea al azar
a los managers que no tengan once —formación al azar de las del reglamento y,
para cada hueco, un jugador activo de un club que no esté ya usado— y cruza
esas alineaciones con las estadísticas reales de una jornada ya cargada.

Dos cosas importan más que el simulador en sí:

- **No pisa nada de verdad.** Solo alinea a quien no tiene once, marca lo que
  crea con `lineups.simulada`, y `app.borrar_simulacion()` borra solo eso. En
  cuanto una persona toca un once simulado y lo guarda, deja de estar marcado y
  pasa a ser suyo. Y mientras lo esté, la pantalla de Mi Plantilla lo dice, para
  que nadie se encuentre un once que no puso sin saber por qué.
- **Comprueba, no solo pinta.** `app.comprobar_jornada(jornada)` mira ocho
  invariantes del reglamento: 11 huecos por once, un jugador por club, un
  portero por once, los subpuntos entre 8 y 16, los puntos de liga solo 3-0 o
  1-1, que gane quien más subpuntos hace, que quien tenga el club sin jugar no
  puntúe en nada, y que la clasificación cuadre con los cruces.

Probado con las jornadas 1 y 2 reales: las ocho pruebas en verde, 24 partidos
jugados frente a 24 y 35 puntos frente a 35.

La prueba del club que no jugó se ejercitó a mano, porque en esas dos jornadas
jugaron los 20: marcando al Real Madrid como que no jugó, seis managers pierden
puntos y desaparecen 84 minutos, y la comprobación sigue en verde. Es decir, la
regla se aplica de verdad y no por casualidad.

## Funciones del panel

| Función | Para qué |
|---|---|
| `jornada_partidos(jornada)` | los partidos reales de esa jornada y si están cargados |
| `cargar_resultado_partido(match_id)` | un partido: estadísticas y mantenimiento de plantillas |
| `cerrar_datos_de_club(jornada)` | puntos de liga y portería a cero, del marcador |
| `refrescar_calendario_real()` | volver a bajar el calendario para que aparezcan los marcadores nuevos |
| `simular_jornada(jornada)` | alinear al azar a quien no tenga once |
| `comprobar_jornada(jornada)` | las ocho invariantes del reglamento |
| `borrar_simulacion(jornada)` | borrar solo los onces simulados |

Todas comprueban `app.is_admin()`. Verificado ejecutándolas con la
identidad de un jugador: las tres de escritura le rechazan.

Todas se crean con `security_invoker = true`. Sin eso se ejecutarían con los
permisos del propietario y se saltarían las políticas RLS.

## API

Solo cuatro funciones son endpoint a propósito. Los ayudantes internos viven en
el esquema `app`, que PostgREST no publica.

| Función | Quién |
|---|---|
| `public_slots()` | sin sesión: lo único que se puede consultar, para pintar las plazas libres |
| `claim_slot(slot, club, nombre, codigo_liga)` | con sesión y con el código de la liga |
| `claim_admin(codigo)` | con sesión |
| `generate_brackets()` | organización |

## Apuntado para después de la jornada 1: datos del jugador al elegirlo

Pedido por Miguel el 25/11/2026, **a hacer entre la jornada 1 y la 2**, no
antes: faltaban dos días para el arranque y tocar la pantalla de alinear justo
cuando entran diez personas nuevas es buscarse el problema.

El porqué: la pantalla de elegir jugador es donde se juega el juego, y hoy solo
enseña un total de temporada. No contesta la pregunta que uno se hace al
elegir, que es **«¿va a jugar el domingo?»**. Y en esta liga eso pesa más que
los goles: un jugador que no juega da **cero en las ocho categorías**, no poco.

Por orden de valor:

1. **La tira de las últimas cinco jornadas.** Cinco marcas: titular (60 min o
   más), suplente que entró, no jugó. De un vistazo separas al fijo del que
   calienta banquillo. Sale de `player_jornada_stats.minutes`, sin coste de
   API.
2. **El partido que le toca esa jornada**, con casa o fuera. Es lo que más
   cambia una decisión, y alimenta dos categorías directas —puntos de equipo y
   portería a cero—. Los partidos ya están cargados en `partidosCache`.
3. **Medias por jornada en vez de totales.** Para decidir importa lo esperable
   en *una* jornada, no el acumulado: compara mal un «3 goles» de seis
   partidos con otro de dos.
4. **Avisos**: «lleva 3 jornadas sin jugar», «su club no juega esta jornada».

### Lo que NO se puede recuperar

Al reiniciar la liga se borró `player_jornada_stats`, y con ella el detalle de
minutos partido a partido de las seis rondas que llegaron a cargarse. Sobrevive
`club_players.ultima_aparicion`, así que hoy solo se puede decir «última vez
que jugó: 8 nov».

Volver a cargar esas rondas costaría unas 60 llamadas y **corrompería la liga**:
los datos entrarían etiquetados con números de jornada que ahora apuntan a
otros fines de semana. No se hace.

Conclusión: la tira de cinco empieza a decir algo **desde la jornada 2** y está
completa hacia la 5 o la 6. Por eso se hace entonces y no antes.

### La trampa de diseño

Las filas del selector **ya van justas a 390 px** — se midió al construirlo. Si
se meten cuatro datos más por fila, el remedio es peor que la enfermedad. La
tira va en puntos diminutos y el rival en letra pequeña, **midiendo el
desbordamiento**, y si no cabe se mueve a una ficha que se abre al pulsar el
nombre.

## Lo que queda por hacer a mano

1. ~~Desactivar la confirmación por email~~ · hecho (Authentication → Sign In /
   Providers → sección *User Signups* → *Confirm email* en `off`). Sin eso, crear
   la cuenta al fichar se quedaba a medias esperando un correo que nadie iba a
   recibir, porque las direcciones son internas.
2. ~~Activar GitHub Pages~~ · hecho.
3. ~~Apuntar GitHub Pages a `main`~~ · hecho y comprobado el 25/11. No hizo
   falta tocar nada: el despliegue número 46 salió de `main` con el commit
   correcto, así que ya estaba bien apuntado. Se comprobó por la API de
   GitHub (`head_branch: main`, `conclusion: success`) y no abriendo la web,
   porque el proxy del contenedor tiene bloqueado `github.io`.
4. ~~Cambiar los dos códigos~~ · hecho. Estuvieron un tiempo escritos en este
   README, que es público: se han cambiado y ya no se documentan aquí.
5. ~~Cargar las plantillas~~ · hecho. Los 20 clubes tienen plantilla y se
   mantienen solas a partir de los box score.
6. **Faltan 10 managers** por fichar su plaza (25/11). Ya están dentro Miguel
   (plaza 1, *Null City*, sin once todavía) y Vallecillos (plaza 2, *Real
   Tabardillo*, con su once puesto). Hasta que fichen el resto, sus cruces
   salen contra plazas vacías. Es lo único que bloquea el arranque.
7. ~~Cargar los resultados cada jornada~~ · ya no hace falta: lo hace el ciclo
   automático. Los botones del panel siguen ahí para cuando haya que forzar algo.
8. ~~Cuatro fichas de jugador esperan decisión~~ · hechas. Se dieron de baja las
   cinco que la API sitúa fuera de Primera (Rafa Romero → Sevilla Atlético,
   Carlos Martín → Hajduk Split, Moussa Diarra → Al-Wahda, Ibra Sow → Genoa,
   Carlos Álvarez → CF América). La regla queda puesta: si la API lo pone fuera
   de Primera, se da de baja. La ficha no se borra, y si el jugador llega a
   jugar un partido de Primera el acta lo reactiva solo.
9. **Los fichajes de este verano no están.** Van entrando solos a medida que
   juegan; el que se quiera tener antes de su debut se añade desde
   *Equipos y jugadores → Fichajes*.
10. **Descargar una copia de vez en cuando** desde *Dirección → Copias*. Es lo
   único que sobrevive a perder el proyecto. El fichero lleva los códigos
   dentro: guardarlo, no reenviarlo.
11. ~~Comprobar a qué rama apunta GitHub Pages~~ · era lo mismo que el punto 3,
   y está comprobado.
12. **Borrar las dos cuentas de prueba sueltas.** Son `uprueba@ligadono.app`
   (19 sep) y `zz-prueba-longitud@ligadono.app` (9 oct). Las dos tienen cero
   plazas y cero onces, y en `public` lo único que cuelga de una cuenta es
   `managers.user_id`, así que borrarlas no toca nada del juego. Se intentó el
   25/11 y no salió: Supabase pide confirmación al dueño del proyecto antes de
   ejecutar un borrado, y la pregunta se quedó sin respuesta. Ese día el panel
   tenía además una incidencia abierta. No corre prisa.
13. **Activar la protección de contraseñas filtradas.** Sigue desactivada
   (comprobado el 25/11). Está en *Authentication → Sign In / Providers*, no
   en *Database → Policies*, que es otra cosa con el mismo nombre. La ruta
   directa es `/project/<id>/auth/providers`, y si la han movido, con Ctrl+K y
   escribir «leaked» se llega. Comprueba contra una base pública de
   contraseñas robadas; no ve la contraseña de nadie, compara una huella. No
   revisa hacia atrás, así que solo protege a quien se dé de alta después.

## No publicar con la jornada abierta

El juego es una página estática: el navegador se baja el programa al entrar y
lo deja corriendo en la pestaña. Si se publica una versión nueva mientras
alguien tiene el juego abierto, esa persona sigue con la copia vieja hasta que
cierre y vuelva a entrar. No se le rompe nada —el `?v=` del `index.html` evita
que se mezclen versiones de los archivos—, simplemente no se entera del
cambio. Miguel se lo encontró el 25/11: tuvo que salir y volver a entrar para
ver el partido de la jornada en la lista.

La regla, decidida entre los dos, es la aburrida: **de viernes por la mañana
hasta que cierre la jornada no se publica nada.** Los cambios se acumulan y
entran entre jornadas, cuando nadie está dentro. Cuesta cero y quita el
problema de en medio.

La alternativa era un aviso dentro del juego —«hay una versión nueva, recarga»—
y se descartó a propósito: es media hora de trabajo y una pieza más que puede
fallar justo la semana del estreno. Queda apuntada por si algún día hace falta
publicar de verdad con gente jugando.

Lo que sí aguanta una versión nueva es la sesión: la identificación vive en el
navegador y no depende del programa. Al recargar no te pide la contraseña otra
vez. Comprobado el 25/11.

## La liga va a ser de 6, no de 12 (27/11)

Miguel no llegó a doce amigos y decidió no esperar más. La liga será de **6
managers, ida y vuelta, con playoff al que pasan los cuatro primeros**. Los
dos últimos se cruzan entre ellos para que no se queden sin jugar.

Las cuentas: 10 jornadas de liga regular, 3 de semifinales, 3 de final. Son
16 jornadas, de la 14 de Primera a la 30 más o menos. Cabe de sobra, la Liga
llega a la 38 — el límite de 11 jornadas que figuraba antes era una elección,
no un tope.

**Nada de esto está construido.** Lo que hay montado es para 12: el calendario
son 66 cruces metidos una vez a mano (no hay función que lo regenere) y
`generate_brackets()` tiene el 8 y el 4 escritos dentro. Hace falta:

1. Un generador de calendario para N equipos, con ida o ida y vuelta.
2. Ajustar las plazas al número elegido, sin poder tocar una ya fichada.
3. Generalizar el playoff a cuántos pasan arriba y cuántos abajo.

El orden importa: el calendario desbloquea arrancar, el playoff no hace falta
hasta febrero. Montar el playoff ahora es construir en caliente una pieza que
nunca se ha ejecutado y que no se necesita en tres meses.

La regla que hay que decirle al grupo: **el número se cierra el día del
arranque**. El calendario se construye entero al empezar, así que si entra
alguien en la jornada 4 hay que rehacerlo y se pierde lo jugado.

## El playoff: al mejor de tres, y un empate sin resolver

Cómo está montado, comprobado leyendo `generate_brackets()` y la vista
`playoff_series_state`:

- Cada eliminatoria son **tres partidos y gana quien llegue a dos**.
- Los partidos 1 y 3 son en casa del mejor clasificado, el 2 en casa del peor.
  Si la serie se decide en dos, el tercero no se juega.
- Cada partido se gana por subpuntos (`playoff_games.home_sub` contra
  `away_sub`), que es quien se lleva más de las ocho categorías esa jornada.

**El agujero que tenía:** la vista solo cuenta victorias. Un partido empatado
—cuatro categorías y cuatro— no sumaba a nadie, así que una serie podía
acabar 1-1, o 0-0 con los tres empatados, y quedarse sin ganador.

**Resuelto el 27/11 por Miguel: en el playoff, un 4-4 lo gana el que juega en
casa.** Se había propuesto antes que pasara el mejor clasificado, y la suya es
mejor: aquello era un desempate de despacho y esto se decide en el campo. Y
como los partidos 1 y 3 son en casa del mejor clasificado, el empate le
favorece en dos de los tres, así que quedar primero en la liga regular pasa a
tener un premio real. Con esto todos los partidos tienen ganador y ninguna
serie puede quedarse atascada.

En la **liga regular** el 4-4 sigue siendo empate con su punto para cada uno,
que es como funciona el fútbol: en liga se empata, en eliminatoria no.

**Los tres partidos se juegan siempre**, aunque la serie ya esté decidida 2-0.
Decisión suya y con una ventaja práctica: cada ronda son 3 jornadas pase lo
que pase, así que el calendario es fijo en vez de depender de los resultados.
El coste es que el tercer partido de una serie resuelta no decide nada.

### El cuadro, con 6 equipos

| Fase | Quién juega | Jornadas |
|---|---|---|
| Liga regular | los 6, ida y vuelta | 10 |
| Ronda 1 | 1º-4º · 2º-3º · 5º-6º | 3 |
| Ronda 2 | Final (ganadores) · 3º y 4º puesto (perdedores) | 3 |

Total **16 jornadas**. El 5º y el 6º terminan tres jornadas antes que el resto:
juegan su cruce mientras los otros disputan las semifinales y ahí acaba su
temporada. Es deliberado —ponerles la serie en la ronda 2 los dejaría parados
justo al acabar la liga regular, que es peor— pero hay que avisarles.

## El calendario de 6, construido (27/11)

Dos piezas, a propósito separadas:

- **`app.rueda(n)`** no toca ninguna tabla y devuelve solo números: quién
  juega contra quién a una vuelta, por el método del círculo. Vive aparte
  justo para poder probarla con 4, 6, 8, 10 y 12 equipos sin inventarse
  plazas. Se verificó que con todos ellos nadie se enfrenta a sí mismo, nadie
  juega dos veces la misma jornada, se dan todas las parejas exactamente una
  vez, y el reparto de casa y fuera es el mejor posible (con n-1 jornadas,
  que son impares, lo máximo es que difieran en uno).

  La primera versión pasaba todas esas pruebas y aun así estaba mal: dejaba al
  equipo 0 jugando las cinco jornadas de ida fuera de casa. Se vio midiendo,
  no leyendo. Ahora el local se elige sobre la marcha, el que menos veces lo
  ha sido.

- **`public.generar_calendario(ida_vuelta)`** la aplica a las plazas reales.
  **Borra el calendario entero**, así que lleva cerrojo: se niega si hay un
  solo dato de jornada jugada o una serie de playoff creada. Probado de
  verdad, fingiendo una liga en marcha: se negó y el calendario quedó intacto.

Resultado para la liga: 30 partidos en 10 jornadas, cada pareja dos veces, una
en cada campo. Las jornadas 1 a 10 van a las rondas 14 a 22 y 24 de Primera.

## Auditoría antes del estreno (27/11)

Con la liga ya de seis, se repasó qué había quedado descolgado del cambio
desde doce. Lo limpio: sin alineaciones ni huecos huérfanos, seis plazas
correlativas, cada jornada con su ronda real cargada.

Lo que estaba roto y se arregló:

1. **El pie de la clasificación anunciaba «1º-8º» y «9º-12º»** en una liga de
   seis. Lo veía cualquiera que abriese la pestaña. Ahora el número vive en
   `leagues.playoff_arriba` (que sí se puede leer, no es secreto) y la
   pantalla lo pinta: «1º-4º» y «5º-6º».
2. **`generate_brackets()` reventaba** con 6 equipos buscando al 7º y al 8º,
   con el mensaje `null value in column low_id violates not-null constraint`.
   No se generalizó —eso es trabajo de enero— pero ahora avisa en cristiano y
   no deja nada a medias. Comprobado.

Y se pasó la base de pruebas de 12 managers a 6, para que a partir de ahora
las baterías corran contra la liga de verdad. Las cuatro siguen en verde.

## La ventaja de campo en el playoff son dos cosas, no una

Decisión de Miguel el 27/11, cuando se le enseñó que el reglamento ya tenía un
plus para el local y él acababa de añadir otra regla: **se quedan las dos.**

- El local de cada partido recibe el plus en cada categoría: +1 gol,
  +1 asistencia, +2 tarjetas, +3 puntos de equipo, +2 portería a cero,
  +3 faltas, +45 minutos, +2 tiros.
- Y si aun así los subpuntos quedan empatados, **el partido lo gana el local**.

Las dos premian lo mismo: haber quedado arriba en la liga regular, porque los
partidos 1 y 3 de cada serie se juegan en casa del mejor clasificado. Ya está
escrito en el reglamento del juego.

Queda pendiente que los subpuntos del playoff se cargan **a mano** desde el
panel: nadie los calcula solo. Para febrero.

## Dos cosas que se vieron leyendo el ciclo (27/11)

**Quien no pone once no pierde: su cruce no se juega.** `fixture_results`
marca `played` solo si los DOS equipos tienen alineación, y `standings` cuenta
únicamente los `played`. Así que una plaza sin once no regala una goleada al
rival: el partido entero desaparece de la clasificación. Durante la mañana del
27 se le dijo a Miguel varias veces que se perdía 8-0, y era falso.

El daño real de empezar con plazas vacías es otro, y es peor de explicar: esos
cruces no se juegan nunca. En una liga a ida y vuelta eso deja a unas parejas
vistas dos veces y a otras una sola, y la tabla queda descuadrada para
siempre. No hay forma de recuperarlos sin rehacer el calendario.

**El ciclo se cree que la última jornada es la 11.** Lleva escrito
`if j >= 11 then ... 'la jornada 11 es la última'`, de cuando la liga era de
doce managers a una vuelta. Ahora la última es la 10. No rompe nada —al
terminar la 10 pasaría a la 11, no encontraría ronda asignada y se pararía
sola— pero la liga se quedaría enseñando una «jornada 11» vacía en vez de
anunciar que la liga regular ha terminado. Hay que arreglarlo cuando se
generalice el playoff, que es el mismo trabajo: el ciclo tiene que saber
cuándo acaba la liga regular y empezar las eliminatorias.

## La liga se retrasa una semana (27/11)

El 27 de noviembre, con la jornada 14 empezando esa misma noche, solo había
2 de 6 plazas fichadas. Miguel decidió retrasar el arranque al **viernes 4 de
diciembre a las 21:00** para hacerlo con los seis y con tiempo.

El cambio fue correr el mapeo una posición: las jornadas 1 a 10 pasaron de las
rondas 14-22 y 24 a las **15-22, 24 y 25**. Nada más. Los 30 partidos del
calendario van por número de jornada, no por ronda de Primera, así que no se
tocaron; el once que ya tenía guardado un manager para la jornada 1 siguió
valiendo; y no se había cargado ni un resultado, así que no quedó nada a
medias. Comprobado después: 0 estadísticas, 0 partidos de la ronda 14
cargados, 30 partidos en pie y las diez rondas con calendario real.

La decisión fue suya y era la buena. Lo que estaba en juego no era empezar
tarde, era empezar torcido: los tres cruces de una jornada con plazas vacías
no se juegan nunca, y en una liga a ida y vuelta eso deja a unas parejas
vistas dos veces y a otras una sola.

## Puntos antes de empezar (3/12)

Con la liga todavía sin arrancar, cuatro equipos aparecían en la clasificación
con **un punto y un partido jugado**. Lo vio Miguel.

La causa: `fixture_results` daba un cruce por jugado con solo mirar que los
dos rivales tuvieran once puesto (`filled`), sin preguntar si se había jugado
nada. Y entonces la aritmética hacía el resto: con la liga sin empezar las
ocho categorías valen cero para los dos, una categoría empatada da un subpunto
a cada uno, así que el cruce salía 8-8, empate, un punto por barba.

Arreglado en la vista: ahora un cruce cuenta solo si además **la jornada tiene
resultados cargados**. Comprobado en los dos sentidos, que es lo que importaba:
sin resultados, cero cruces jugados; metiendo un gol de mentira y deshaciéndolo
después, los dos cruces con once completo pasaban a contar y el marcador se
movía a 8-6. La racha (`manager_form`) salía del mismo sitio y se arregló sola.

Ese arreglo dejaba la tabla moviéndose en vivo según entraban los partidos
del fin de semana, y Miguel prefirió lo contrario: **la clasificación se
actualiza cuando termina el último partido de la jornada, no durante**. Su
razón, que es buena: una tabla que baila mientras se juega confunde más que
informa y da pie a discusiones del tipo «el sábado yo iba primero».

Lo decide `app.jornada_terminada(liga, jornada)`, que vive aparte para poder
probarse sola: la jornada ha terminado cuando todos los partidos de Primera de
su ronda han acabado **y** están cargados. Los que la organización haya sacado
de la jornada no cuentan, porque si no un partido aplazado a febrero la
congelaría para siempre.

Comprobado simulando una jornada y deshaciéndolo después:

| Situación | ¿Terminada? | Cruces que cuentan |
|---|---|---|
| 9 partidos de 10, con un gol ya cargado | no | 0 |
| los 10 terminados | sí | 2 |
| 9 y uno aplazado | no | 0 |
| ese aplazado, sacado de la jornada | sí | — |

El directo no se pierde: la pestaña de Jornada sigue enseñando tu cruce
moverse partido a partido, porque mira `has_data` y no `played`. Lo que se
queda quieto es la tabla oficial.

La pestaña de Jornada no estaba afectada porque mira otra cosa (`has_data`,
que exige números de verdad). O sea que el criterio bueno ya existía en la
casa; la clasificación simplemente usaba el otro.

## El histórico de Primera, en una tabla aparte (3/12)

La gente pedía ver datos reales al elegir jugador en vez de esperar a la
jornada 5. Hay 139 partidos de Primera jugados antes de empezar nuestra liga
y sus números estaban ahí, sin bajar.

**Por qué en una tabla aparte y no en `player_jornada_stats`.** Primero se
intentó meterlos ahí con jornadas negativas, y el esquema lo rechazó: hay una
regla que obliga a que toda jornada esté entre 1 y 11, en cuatro tablas. Hizo
bien en rechazarlo. Eso llevó al plan que se había descartado por laborioso y
que resultó ser el bueno: `app.stats_previas`, con su propio cargador.

La ventaja no es de orden, es de seguridad. `app.cargar_partido`, además de
guardar números, **reactiva a los jugadores del acta y los mueve al club en
el que jugaron**. Para un partido de esta semana eso mantiene las plantillas
al día solas; para uno de agosto habría devuelto a la plantilla a los 28 que
se dieron de baja por estar vendidos o cedidos —jugaron en agosto, el sistema
los ve jugando, los reactiva, y como ya no juegan en Primera nada los vuelve
a dar de baja—. `app.cargar_historico` no escribe en `club_players` ni una
vez, así que eso no puede pasar. Comprobado con el partido más viejo que hay,
el del 15 de agosto: 44 jugadores guardados, **0 fichas tocadas**.

**Un aviso para quien venga después: el contador de llamadas miente.**
`app.highlightly` apunta la llamada ANTES de hacerla, así que si la petición
falla, el apunte se deshace con ella. El 3/12 la cuota de RapidAPI se agotó a
mitad de carga, y la primera versión de `app.cargar_historico_tanda` hizo lo
que estaba escrito: apuntar el fallo y seguir con el siguiente partido. Setenta
y nueve veces. El freno por número de llamadas no frenó nada porque miraba un
contador que decía 88 cuando el de RapidAPI iba por más de 160. Unas 80
llamadas tiradas.

Arreglado: la tanda **para en seco** ante un 429 o cualquier mensaje de cuota,
porque eso no es problema de un partido sino de todos. **El freno de verdad es
lo que responde la API, no el contador de casa.**

Quedó a medias: 60 partidos de 139. El resto, al día siguiente. Los datos no
se enseñan hasta que estén los 139: media temporada presentada como temporada
entera es un número falso, que es lo único que este proyecto no se permite.

## La organización también alineaba a ciegas (3/12)

Lo encontró Miguel tirando del botón «Ver las dos alineaciones» de la pestaña
Jornada. El juego promete en su propia pantalla que «cada uno alinea a
ciegas», y para los jugadores era verdad —comprobado haciéndose pasar por
Vallecillos: del once de Belu no veía ni una fila—. Para la organización no:
veía los seis. Y la organización juega en esta liga.

Lo grave no era que fuese a mirar, sino que pudiera. En una liga de amigos
vale más poder decir «no puedo verlo» que poder verlo.

Había **tres** puertas, no una, y las tres hacían falta cerrarlas:

- `lineups_read` llevaba un `app.is_admin()` suelto.
- `lineups_admin` era una política para TODAS las órdenes, y «todas» incluye
  leer. Ahora son tres políticas de escritura.
- `slots_write`, igual, y `app.can_edit_lineup` le dice que sí a la
  organización para cualquier once, así que dejaba leer los jugadores de
  cualquiera.

Lo que la organización sí necesita —saber quién ha alineado, para ir a buscar
a los que faltan— se devolvió aparte, en `public.estado_alineaciones()`:
cuántos lleva puestos cada uno, su formación y si está confirmada. Ni un
nombre de jugador.

**Y la lección, que es la segunda vez en tres días.** La batería escrita para
vigilar esto falló a la primera, y no por el juego: la base de pruebas falsa
devolvía todos los onces sin filtrar. Imitaba el fallo en vez de delatarlo,
igual que cuando no devolvía el identificador del once y escondió que el
botón de confirmar estaba roto. **Una base falsa más generosa que la de
verdad convierte las pruebas en un sello de goma.**

## Tocar la jornada en el panel era una trampa (4/12)

Miguel puso sin querer la jornada 2 en el panel de dirección y la devolvió a
la 1. Lo contó él mismo. No rompió nada —comprobadas las dieciocho cosas que
el panel puede cambiar, todas en su sitio— pero destapó algo que yo había
creado esa misma mañana sin verlo.

Cambiar `current_jornada` dispara `app.marcar_apertura_de_jornada`, que
repone `jornada_desde` a «ahora». Y esa marca es la que usa el ciclo para
decidir si un partido se jugó **antes de que nadie pudiera alinear**; desde
esa mañana, esos partidos se sacan solos de la jornada.

Juntando las dos cosas: si llega a tocar la jornada a las 23:00, con el
Alavés-Espanyol ya jugado, el sistema habría visto ese partido como
«adelantado» y lo habría sacado él solo de la jornada 1. Sin preguntar y sin
que nadie se enterara hasta ver la clasificación.

Dos cerrojos, porque uno solo no bastaba:

1. **Volver atrás de jornada ya no repone la marca.** Rectificar es una
   corrección, no una apertura. Solo avanzar abre jornada. Probado haciendo
   1 → 2 → 1 → 2 y deshaciéndolo: al volver no se mueve, al avanzar sí.
2. **Con la jornada cerrada ya no se saca ningún partido solo.** El sentido de
   excluir un adelantado es que nadie elija sabiendo el resultado; cerrada la
   jornada ya nadie puede elegir, así que sacarlo no protege a nadie y solo
   cambiaría el resultado por la espalda. A partir de ahí, a mano y
   decidiéndolo una persona.

Y la marca se devolvió al 27/11, que es cuando la jornada 1 pasó a apuntar a
la ronda 15.

**La lección**, que es la misma de siempre en este proyecto: automatizar algo
no solo lo hace más cómodo, también convierte botones que antes eran
inofensivos en botones peligrosos. Al hacer automática la exclusión por la
mañana no miré qué otros caminos llegaban a esa marca.

## La jornada no se movía: el calendario se miraba cada 6 horas (5/12)

Miguel, a media tarde del primer día de partidos: «se han jugado dos partidos
más y no se ha actualizado la jornada, qué pasa».

Tenía razón y el fallo era mío. El ciclo carga un partido **solo cuando lo ve
`Finished`**, y el estado de los partidos viene del calendario de la API. Ese
calendario se refrescaba cada 6 horas. El último refresco había sido a las
14:07; a las 18:45, con el Racing–Deportivo (14:00) y el Rayo–Levante (16:15)
ya terminados hacía rato, la base seguía creyendo que el primero estaba en la
primera parte y el segundo sin empezar. El ciclo pasaba cada hora, miraba, no
veía ningún partido terminado y se iba.

Seis horas es un intervalo razonable de lunes a jueves, cuando no se juega.
En sábado es justo lo contrario: entre las 14:00 y las 23:00 terminan cinco
partidos, y cada uno puede quedarse hasta seis horas sin contarse.

**Arreglado:** el calendario se refresca también cuando hay un partido de la
jornada en curso que empezó hace entre 2 y 24 horas y sigue sin figurar como
terminado. Dos horas porque un partido dura hora y cincuenta; veinticuatro
para no quedarse mirando eternamente uno aplazado. Y se exige media hora desde
el último refresco, para que dos ciclos seguidos no gasten dos llamadas.

```sql
if ult_cal is null or ult_cal < now() - interval '6 hours'
   or (ult_cal < now() - interval '30 minutes' and exists (
         select 1 from hl_matches hm2
         join jornada_rondas jr2 on jr2.ronda = hm2.ronda
         where jr2.league_id = lg and jr2.jornada = j
           and hm2.comienza between now() - interval '24 hours' and now() - interval '2 hours'
           and hm2.estado is distinct from 'Finished')) then
```

**Lo que cuesta en cuota:** una llamada más por partido colgado, no una por
hora. En cuanto el refresco lo pone en `Finished`, la condición deja de
cumplirse. El caso malo es un partido que se suspende de verdad y se queda sin
terminar: entonces son hasta 22 llamadas repartidas en el día que dura la
ventana. El tope diario del ciclo (80) lo contiene de sobra.

**Lo que se hizo a mano ese día**, además del arreglo: forzar un
`app.refrescar_calendario()` y una vuelta de `app.ciclo`, que cargó los dos
partidos. Los tres cruces de la jornada 1 pasaron a 6-5 provisional con tres
de los diez partidos de Primera jugados.

### Un efecto secundario: la autocomprobación daba un falso MAL

`app.comprobar_jornada` comparaba la clasificación con **todos** los cruces
con datos. Desde que la clasificación solo cuenta la jornada cuando termina
entera (3/12), esa comparación está mal a propósito: a mitad de jornada hay
cruces con datos y la clasificación todavía a cero. El panel decía «MAL» con
todo correcto, que es la peor clase de alarma: la que enseña a no hacer caso
de las alarmas.

Ahora compara contra los cruces con `played`, que es justo el criterio que usa
la clasificación, y se llama «la clasificación cuadra con las jornadas
terminadas». De paso, los `sum()` sobre cero filas devolvían `null` y `null =
0` no es cierto, así que una liga recién empezada también daba MAL; van con
`coalesce`. Las ocho pruebas pasan.

## «No jugó» se le decía a medio equipo (5/12)

Miguel, el sábado de la primera jornada: si un jugador no juega su partido,
¿sale en rojo o algo, para que no parezca que aún falta por jugar? Buscando
eso apareció lo contrario, y era peor.

El juego marcaba «· no jugó» y apagaba la fila al 45% a todo jugador cuyo
club tuviera `club_stats.played = false`. Y esa columna vale false por dos
motivos que no se parecen en nada: porque el partido se ha sacado de la
jornada, y porque **todavía no se ha jugado**. `app.cerrar_datos_de_club` la
rellena en cada vuelta del ciclo con los partidos terminados hasta ese
momento, así que a mitad de jornada casi todos los clubes están a false. Esa
tarde, con tres de los diez partidos disputados:

| Club | Marcados «no jugó» de 11 |
|---|---|
| Cheetos Pandilla | 9 |
| Deportivo de Brujas | 8 |
| La Subia CF | 8 |
| Null City | 8 |
| Real Paskdrid | 8 |
| Real Tabardillo | 7 |

Todos esos jugaban el domingo o el lunes. A quien abría «Ver las dos
alineaciones» el sábado por la noche el juego le decía que le habían dejado
tirados ocho de sus once.

**Lo que se hizo.** Tres estados en vez de uno, y el estado de verdad sale de
los partidos de la jornada —`jornada_partidos`, que ya devuelve `estado`,
`cargado`, `excluido`, `motivo` y `comienza`—, no de `played`:

- **Su partido no se ha jugado:** fila en su color normal y, debajo del club,
  «juega dom 6 dic 16:15». Apagarlo era el fallo: lo que todavía puede sumar
  no se apaga.
- **Su club jugó y él no salió:** «no jugó» en rojo (`--red-text`). Este es el
  que preguntaba Miguel, y es el que de verdad hacía falta distinguir: un cero
  que ya no va a cambiar.
- **El partido está fuera de la jornada:** apagado y con el motivo, como ya
  estaba desde el 4/12.

**Lo que NO se tocó: las cuentas.** Los subpuntos se siguen calculando con
`played`, que es exactamente lo que hace `slot_contrib` en la base de datos.
Esto era un cambio de lo que se lee, no del reglamento, y la batería lo
vigila: si el desglose dejara de cuadrar con el resultado oficial, el juego ya
lo dice solo, y la prueba comprueba que no lo dice.

**La guarda que importa.** `estadoDelClub` no dice nada cuando la lista de
partidos viene vacía. Sin eso, un fallo al pedirla habría marcado a los once
con «no juega esta jornada», que es el mismo fallo multiplicado por once. Va
probado con la lista rota a propósito.

### Y entonces llegó la captura de Miguel

La primera versión se publicó a las 19:15 y Miguel mandó una foto de su móvil
a las 19:28. Dos cosas que ninguna de las dieciséis comprobaciones había
visto, porque las dos solo existen fuera del navegador de las pruebas:

**«Jon Aramburu · Real Sociedad · juega sáb 5 dic 18:30»**, a las 19:28, con
ese partido en marcha. Anunciaba como futura una hora que ya había pasado. Lo
que faltaba era el cuarto estado: el partido que se está jugando ahora mismo.
Y no se mira el `estado` que trae la API —que puede venir viejo, porque el
calendario no se refresca en directo—, se mira el reloj: empezó hace menos de
tres horas y no consta terminado, luego se está jugando. Pasadas tres horas ya
no se dice eso, porque ningún partido dura tanto; se dice «sin datos».

**La línea partida.** «Atlético de Madrid · juega dom 6 / dic 21:00» caía en
dos renglones y dejaba las filas desiguales. Y aquí está lo instructivo: yo
había medido el ancho, con nombres de club reales, y cabía. Cabía *a 11 px*.
En el móvil de Miguel esa línea se ve bastante más grande —iOS agranda por su
cuenta el texto pequeño— y con esa letra no cabe. Medir con los nombres de
verdad no basta si se mide con un tamaño de letra que el usuario no tiene.

Acortar el texto no resolvía nada: «Atlético de Madrid · juega mañana 21:00»
son tres caracteres menos que los cuarenta y uno que se partían. Lo que lo
resuelve es **no pelearse por ese sitio**: el apunte se fue a la columna de la
derecha, donde ya había un guión esperando. Ahí cabe siempre, no empuja a
nadie, y encima se lee donde se va a mirar — la columna que contesta «¿qué ha
hecho este?». La fila no crece ni un píxel.

Queda así, con el texto corto a la derecha y el largo solo cuando hay algo que
explicar:

| Situación | A la derecha | Debajo del club |
|---|---|---|
| Jugó | sus números | — |
| Su club jugó y él no salió | «no jugó», en rojo | — |
| Se está jugando ahora | «jugando», en dorado | — |
| Todavía no ha jugado | «hoy 21:00», «mañana 16:15», «lun 21:00» | — |
| Empezó hace más de 3 h y no consta | «sin datos» | — |
| Fuera de la jornada | «no cuenta» | el motivo |

La batería son ahora diecinueve comprobaciones, y dos de ellas vuelven a medir
el ancho **con la letra forzada a 16 px**, que es más de lo que inflaba el
móvil de Miguel. Los números de la derecha se quedan al tamaño de la tabla: en
la primera pasada los bajé a 11 px junto con el apunte y los dejé casi
ilegibles, que se vio al mirar la captura a doble resolución y no en ninguna
prueba.

**La lección**, que es la de siempre pero con una vuelta más: «lo he probado
con datos reales» no es lo mismo que «lo he probado como lo ve él». Los
nombres eran reales; el tamaño de letra, el de mi navegador.

### Lo que esto deja pendiente

`club_stats.played` sigue significando dos cosas distintas, y ahora hay dos
sitios que saben la diferencia: la pantalla, y nadie más. Si algún día hace
falta la distinción en la base —para el diario estadístico, por ejemplo— lo
limpio es una columna aparte, no deducirlo otra vez.

### El refresco por partido colgado funcionó solo (noche del 5/12)

Comprobado a las 23:30, sin tocar nada a mano:

- Villarreal 3-1 Real Sociedad y Barcelona 4-1 Celta: los dos `Finished` y con
  las estadísticas cargadas. El Barcelona terminó sobre las 22:50 y la vuelta
  del ciclo de las 23:07 lo pilló — con el refresco viejo, de seis horas, se
  habría quedado esperando a la madrugada.
- `ultimo_calendario` en las 23:07, movido por el ciclo y no por mí.
- Ningún aviso de clase `fallo`. Tres de clase `carga`.
- **49 llamadas a la API en todo el día**, de 39 que iban a las 19:00. Diez más
  en cuatro horas, con dos partidos cargados de por medio. El refresco nuevo no
  se dispara: pide una llamada por partido colgado, no una por hora, que era
  justo lo que había que vigilar.
- Los cruces se movieron a 6-3, 5-4 y 7-4, y `played` sigue en false. Correcto:
  la jornada no termina hasta el Sevilla–Málaga del lunes.

### Y la comprobación que faltaba para la regla de minutos: el dato aguanta

La regla de los minutos se cuelga del campo `minutes` de la API, y el 5/12 por
la tarde solo había tres partidos para juzgarlo. Con cinco cargados hay 222
registros y el cuadro es limpio:

- **El box score trae la convocatoria entera**, no solo a los que juegan: 22
  fichas del Barcelona para ese partido, 16 con minutos y 6 a cero — los
  suplentes que no salieron. O sea que un cero es un cero de verdad, no un
  hueco.
- **El que no está convocado no tiene fila.** Lamine Yamal no aparece en el
  partido y su última aparición es del 8 de noviembre.
- **Ningún registro pasa de 90 minutos**, ahora sobre 222 y no sobre 133. La
  equivalencia «20 minutos = entrar antes del 70» se sostiene.

No hay ni un titular sin minutos. El dato sirve para colgar de él una regla de
puntuación.

**Y de paso apareció el agujero en carne y hueso.** La Subia CF y Real
Paskdrid tienen los dos a **Lamine Yamal** en su once. No juega desde el 8 de
noviembre, no estaba ni convocado — y esta jornada les está dando a cada uno
los **3 puntos del Barcelona**, que ganó 4-1. Es exactamente lo que Miguel
señaló por la mañana y exactamente lo que la regla corta a partir de la
jornada 2. Vale la pena enseñárselo con este nombre y no en abstracto.

Nota al margen: Logan Costa, el del Villarreal que se usó como ejemplo para
decidir que la regla no entrara esa misma noche, acabó jugando más de 20
minutos. El argumento de no cambiar las reglas con el partido empezado sigue
siendo bueno; el ejemplo concreto, resultó que no le habría tocado.

## Hay que jugar para puntuar (5/12, entra en la jornada 2)

Miguel, el sábado de la jornada 1: «puntos por equipo y portería a 0, debe
haber una regla de mínimo de minutos, ¿no?».

Tenía razón y el agujero era exactamente donde él señaló. De las ocho
categorías, seis salen del box score del jugador y se quedan a cero solas si
no juega. **Las otras dos salen de `club_stats`**, no del jugador:
`slot_contrib` solo anula a un jugador si su *club* no jugó o está excluido —
los minutos no entran en la cuenta. Así que un lesionado en la grada seguía
dando los 3 puntos de su equipo y el multiplicador entero de portería a cero
(×3 si es portero). Dos categorías de ocho: **una cuarta parte del juego se
cobraba sin pisar el campo**.

Lo que más pesa no es el agujero en sí, es lo que le hace al juego: quien no
toca su once en tres semanas seguía cobrando esa cuarta parte. El ritual de
poner el once cada viernes valía menos de lo que parecía.

### La regla

| Categoría | Qué hace falta |
|---|---|
| Puntos por equipo | jugar al menos un minuto |
| Portería a 0 | jugar al menos 20 minutos (entrar antes del 70) |
| Las otras seis | nada nuevo |

Yo había propuesto un solo umbral —un minuto para las dos— por simplicidad.
Miguel lo corrigió y su versión es mejor: **las dos categorías no miden lo
mismo**. Los puntos del equipo son el resultado del partido, estuviste o no
estuviste. La portería a cero es algo que se sostiene durante el partido, y el
que entra en el 88 no ha sostenido nada. Separarlas no complica el reglamento;
es que son cosas distintas.

**Comprobado que sus dos maneras de decirlo son la misma:** de los 133
registros de minutos que hay cargados, ninguno pasa de 90 — la API no cuenta
el descuento. Luego los minutos son 90 menos el minuto de entrada, y «20
minutos» y «entrar antes del 70» no se van a contradecir nunca.

**Y la línea separa algo real.** De las 93 actuaciones con minutos de los tres
partidos cargados: 15 por debajo de 20 minutos, 9 entre 20 y 29, 8 entre 30 y
59, 61 de 60 para arriba. Uno de cada seis que sale al campo es un cameo que
se quedaría sin la portería a cero.

Un caso que la regla trata con generosidad, y se deja así a sabiendas: el
titular que se lesiona y sale en el minuto 25 conserva la portería a cero
aunque el 0 lo aguantaran los otros sin él. Muchos juegos de fantasy piden 60
minutos justo por eso. Pasa poco y casi siempre es una lesión; subir a 60
cargaría de ceros a gente que jugó media hora larga.

### Por qué desde la jornada 2 y no esa misma noche

Miguel quería estrenarla ya. Lo que decidió el asunto fueron dos cosas que
salieron al mirarlo:

**«Ahora» no significaba «de ahora en adelante».** `fixture_results` y
`standings` son **vistas**: no hay ningún resultado guardado, se recalcula
todo cada vez que alguien abre la pantalla. Cambiar `slot_contrib` esa noche
habría reescrito la jornada 1 entera hacia atrás. Daba la casualidad de que no
cambiaba ningún número —los 18 jugadores de clubes ya jugados habían hecho los
90 minutos—, pero quedaban siete partidos por jugar con los onces bloqueados
desde el viernes.

**Y había un nombre.** Logan Costa, del Villarreal, en el once de La Subia CF,
con 3 partidos de 13 esta temporada, y el Villarreal jugándose mientras se
hablaba de esto. De los 66 jugadores elegidos había 12 de clubes aún sin jugar
que no son titulares fijos, y **cuatro de los doce eran del mismo manager**.
La regla, estrenada esa noche, le caía encima sobre todo a uno de los seis, y
justo por haber elegido el viernes con las reglas del viernes.

Una regla buena estrenada quitándole puntos a alguien en mitad de un partido
deja de discutirse por lo que dice y pasa a discutirse por cómo entró. El
precio de hacerlo bien es una condición dentro de la fórmula —«esto vale a
partir de la jornada 2»— y esta nota. Barato.

### Lo que hay que tocar cuando se construya (martes 8/12)

- `slot_contrib`: es la autoridad. La condición de jornada va **dentro**, o
  reescribe la temporada hacia atrás.
- `aporteDe` en `app.js`: repite la misma cuenta para el desglose. Si las dos
  dejan de coincidir, el juego avisa solo de que no cuadra — por eso existe esa
  comprobación.
- `app.comprobar_jornada`: añadir la prueba hermana de «club que no jugó no
  puntúa», esta vez por jugador.
- La base falsa y una batería que cubra los tres casos: 0 minutos, entre 1 y
  19, y 20 o más.
- El texto del reglamento en `index.html`.

**Antes de darla por buena:** la regla se cuelga del campo de minutos de la
API. El 5/12 solo había tres partidos vistos. Con la jornada 1 entera son diez,
y hay que mirar que ningún titular venga sin minutos antes de colgar una regla
de puntuación de ese dato.

**Y va de la mano del botón de rellenar el once** (punto 3 de la lista de
recordatorios). Hasta ahora el que se despistaba una semana seguía cobrando una
cuarta parte del juego. A partir de la jornada 2 ya no, y el primero que se vaya
de puente con tres lesionados en el once se lleva un disgusto. En una liga de
seis amigos, el que se lleva el disgusto es el candidato a dejarlo.

### Construida y publicada (8/12, migraciones 0060-0062)

La jornada 1 terminó el lunes y el martes no había partidos, así que se
publicó entre semana, que es cuando toca.

**Desde cuándo vale no está clavado en el código.** Va en
`leagues.minutos_desde`: 2 para esta liga, 1 por defecto. Pensarlo como una
constante en la vista era el error fácil — una liga nueva empezaría con las
jornadas otra vez en 1 y heredaría un «desde la 2» que nadie pidió, dejando
su primera jornada sin regla. Con la columna, una liga que empieza de cero la
tiene desde el primer día, que es lo que se querría.

**La regla vive en cuatro sitios y los cuatro tienen que decir lo mismo:**

| Dónde | Qué hace |
|---|---|
| `slot_contrib` | la autoridad: dos puertas, `act_equipo` (≥1 min) y `act_porteria` (≥20 min) |
| `aporteDe` en `app.js` | repite la cuenta para el desglose |
| `app.comprobar_jornada` | la prueba «jugador que no jugó no puntúa» |
| `pruebas/t-minutos.mjs` | doce comprobaciones sobre la pantalla |

No hace falta vigilarlos a mano: si la base y el juego dejaran de coincidir,
el desglose no cuadraría con el resultado oficial y el juego lo canta. De
hecho pasó al publicar — `t-estados` llevaba los totales oficiales escritos a
mano y la regla nueva se los movió. La prueba falló, que es exactamente lo
que tenía que hacer.

**La trampa que mordió:** `leagues` reparte permisos **columna a columna**.
`minutos_desde` nació sin ninguno, así que el arranque del juego —que pide
las columnas por su nombre— habría fallado entero para todo el mundo. Se vio
mirando `information_schema.column_privileges` antes de tocar `db.js`, no
después de que alguien no pudiera entrar. **Toda columna nueva de `leagues`
necesita su `grant select (columna) ... to authenticated`.**

### Cómo se comprobó que la puerta se abre y que no reescribe el pasado

Lo delicado de este cambio no es que funcione, es que **no** funcione hacia
atrás. Y los resultados son vistas: no hay nada guardado que mirar.

Primero, una simulación aparte de la vista: ¿qué habría dado la jornada 1 con
la regla puesta? Salió 4-5, 5-3 y 7-3. Después, con la vista ya desplegada,
se fingió `minutos_desde = 1` dentro de un bloque que termina en `RAISE
EXCEPTION` —que deshace el `UPDATE`, así que la liga nunca llegó a cambiar— y
la vista devolvió **los mismos tres marcadores**. Dos caminos independientes
dando lo mismo: la puerta se abre y hace lo que se esperaba.

Y la mitad que importa: con `minutos_desde = 2`, la jornada 1 sigue en 4-5,
4-4 y 5-3, que es como quedó. La batería lo vigila desde las dos orillas, con
una segunda pestaña en la que la regla empieza en la 2 y el que no jugó sigue
cobrando.

### Lo que habría cambiado, y por qué fue bueno no aplicarla antes

| Cruce | Como quedó | Con la regla desde la jornada 1 |
|---|---|---|
| Deportivo de Brujas – Cheetos Pandilla | 4-5 | 4-5 |
| **Null City – Real Paskdrid** | **4-4** | **5-3** |
| Real Tabardillo – La Subia CF | 5-3 | 7-3 |

Null City es el equipo de Miguel. O sea que la regla que él propuso, aplicada
esa misma noche, le habría convertido su empate en una victoria. Él no lo
sabía y la propuso igual, pero aplicarla con la jornada en juego habría
quedado fatal, y con razón: el que la propone no puede ser el que gana por
estrenarla antes de tiempo. La decisión de esperar a la jornada 2 ya era
buena por principio; esto la hace además obvia.

De dónde salía la diferencia: **Lamine Yamal**, en los onces de La Subia CF y
Real Paskdrid, sin jugar desde el 8 de noviembre y sin estar convocado contra
el Celta, daba 3 puntos a cada uno. Y **Moi Gómez**, del Osasuna, en el once
de La Subia, daba 3 puntos más y una portería a cero sin haber jugado tampoco.

### El dato de minutos, comprobado sobre la jornada entera

Con los diez partidos cargados, 444 fichas: el box score trae entre 42 y 46
jugadores por partido —la convocatoria entera de los dos equipos—, de los que
entre 29 y 32 tienen minutos. 134 vienen a cero, que son los suplentes que no
salieron. Ninguna ficha pasa de 90 minutos, así que «20 minutos» y «entrar
antes del 70» siguen siendo la misma regla. **Ni un titular sin minutos.**

## Los diez partidos a la misma hora (8/12)

Miguel, poco después de publicar la regla de minutos: «míralo bien, el primer
partido es viernes a las 21, Elche–Sevilla. No puedes cometer esos errores,
porque si no estoy yo atento el juego es error, y tú eres quien puede estar
atento a todo, no yo».

Tenía razón en todo, y el fallo era peor de lo que él había visto.

**Lo que pasaba.** La Liga publica los horarios de una jornada unos días
antes. Hasta entonces la API devuelve los diez partidos **a la misma hora**,
una fecha de relleno. La jornada 2 los tenía los diez a domingo 13 a las
17:00. El juego se lo creía y hacía dos cosas malas con ese dato:

1. **Se lo enseñaba a los jugadores** como si fuera bueno: «juega dom 13 dic
   17:00» para un partido que era el viernes a las 21:00.
2. **Sacaba de ahí la hora de cierre**, que es el primer partido de la
   jornada. O sea que la jornada 2 iba a cerrarse el domingo a las 17:00
   teniendo su primer partido el viernes a las 21:00. **Entre el viernes por
   la noche y el domingo por la tarde cualquiera podía cambiar su once
   sabiendo cómo había quedado el Elche–Sevilla.** Eso tumba la promesa que
   el juego hace por escrito en su propia pantalla.

Y hay que decir una cosa más: yo le había dicho a Miguel dos veces que la
jornada 2 cerraba el viernes, por costumbre de la jornada 1. Luego miré la
base, vi «domingo 17:00», **me corregí a mí mismo en la dirección equivocada
y le dije que me había equivocado antes**. Comprobar contra la base de datos
no es comprobar si la base de datos es justo lo que está mal. El dato de
fuera —que él conocía y yo no miré— era el bueno.

**Por qué no saltó solo.** La API ya tenía los horarios buenos; nosotros no
los habíamos recogido. El ciclo refresca el calendario cada seis horas, y
desde el 5/12 también cuando hay un partido colgado, pero nada de eso mira si
lo que ya tenemos guardado tiene sentido. Un refresco a mano a las 10:19 trajo
los diez horarios de verdad al instante, Elche–Sevilla viernes 21:00 incluido.

### El arreglo: diez partidos al mismo minuto no existe

Esa es la firma, y se detecta sin preguntarle a nadie.
`app.horarios_provisionales(ronda)` es cierto cuando una ronda tiene más de
dos partidos y todos a la misma hora. Con eso:

- **El ciclo persigue el dato bueno:** mientras la jornada en curso venga de
  relleno, el calendario se refresca **cada hora** en vez de cada seis. Son
  cuatro llamadas y para sola en cuanto La Liga publica los horarios.
- **Y lo canta en el panel**, una vez al día, diciendo en cristiano que la
  hora de cierre que se ve no es la buena.
- **El juego no enseña horas inventadas.** Cuando los diez vienen iguales, la
  lista de partidos dice «sin horario» en vez de una hora falsa, y arriba
  explica por qué.

Lo que el arreglo **no** hace es inventarse una hora de cierre. Si el
calendario miente, lo correcto es avisar, no adivinar.

Batería nueva: `pruebas/t-horarios.mjs`, seis comprobaciones. Y vigila las dos
orillas: que con horarios de relleno no se enseñe ninguna hora, y que con
horarios buenos el aviso **no** salga — si saliera siempre se convertiría en
ruido permanente, que es la forma más segura de que nadie lo lea el día que
importa.

### Lo que esto enseña, que es lo que pidió Miguel

El juego tenía dos defensas para datos malos y ninguna servía aquí. La
autocomprobación del panel mira que las cuentas cuadren entre sí; las
baterías miran que la pantalla haga lo que se espera **con los datos que les
doy yo**. Las dos pueden estar en verde con un calendario que miente, porque
ninguna se pregunta si el dato de partida tiene sentido.

Lo que faltaba era eso: una comprobación de olfato sobre el dato de fuera. Y
el patrón se repite — diez partidos a la misma hora, un titular sin minutos,
un marcador que no cambia en cuatro horas. Cuando algo del mundo real entra
en la base, hay que preguntarle si es verosímil, no solo si cuadra.

## La revisión de Pascual, primera tanda (9/12)

Miguel pasó un informe largo de Pascual sobre la pinta del juego. Buen
informe: entiende la mecánica, no solo la estética. El hallazgo que mejor lo
demuestra es que **ganar 18-17 vale lo mismo que ganar 18-0**, y de ahí
deduce que las barras proporcionales de cada categoría sobran, porque dan
protagonismo a una diferencia que no cuenta para nada. Es cierto.

Se comprobaron sus números contra la base antes de hacerle caso: el 18-17 de
puntos por equipo del cruce Null City – Real Paskdrid es exacto.

### Lo que entró hoy

**Las mayúsculas de las ocho categorías.** Pascual denunció que en el móvil
salía «Puntos por...» y «Minutos ju...». Se midió el DOM en vez de estimarlo
—la lección del 8/12— y la causa estaba clara: en mayúsculas y con letra
espaciada, «Puntos por equipo» pide 154 px y tiene 133, y «Minutos jugados»
se cortaba por dos píxeles. Quitando solo las mayúsculas, 115 px y caben las
ocho. De paso se quitaron también las del titular del hero, que era el punto
6 de la lista de Miguel y lo único que seguía gritando en la pantalla.

**Partir del once anterior.** Lo pidió Miguel en noviembre, lo propuso
Pascual por su cuenta en diciembre, y la regla de minutos lo volvió urgente:
hasta ahora el que no tocaba su once seguía cobrando una cuarta parte del
juego, y desde la jornada 2 ya no. Tres caminos distintos al mismo sitio.

Lo delicado no es precargar, es **no pasarse**:

- Va como **borrador sin guardar**. Un once precargado y dado por confirmado
  dejaría alineado a quien no ha entrado a mirarlo, y ese es precisamente el
  que no se entera. El aviso lo dice con todas las letras.
- **El jugador que ya no está en su club no se arrastra.** Su hueco se queda
  vacío, que es exactamente donde hay que mirar. Arrastrarlo sería alinear a
  alguien que no puede puntuar sin que te enteres.
- **Solo en la jornada que se está jugando.** En una pasada en la que no
  alineaste, enseñar un once de relleno sería mentir sobre lo que hiciste.
- La formación se deduce de las posiciones del once anterior, porque
  `once_referencia` devuelve los jugadores y no la formación.
- Partir del once anterior **no gasta cambios**: salen 0 de 7.

**Tú a la izquierda en tu propio cruce.** Juegues en casa o fuera. Mi pero
inicial estaba mal planteado —entendí que valía para toda la pantalla, y
Miguel hablaba solo de tu cruce—, pero dejó una consecuencia real: **la
posición deja de significar «local»**, y en el playoff el local se lleva un
plus en cada categoría y además gana los empates. Así que quién juega en casa
se dice ahora con una etiqueta en vez de deducirse del sitio. Los cruces de
los demás no se tocan: ahí no hay un «tú» y manda el local.

Y al voltear hay que voltear **todo** con el marcador: los subpuntos, los
puntos de liga, las ocho categorías, el veredicto y el orden de las
alineaciones. Si el marcador fuera volteado y las alineaciones no, acabarías
leyendo el once del rival creyendo que es el tuyo. `pruebas/t-lados.mjs`
comprueba las cinco cosas.

**La nota del histórico.** Pascual vio que Lamine Yamal no jugó y aun así
sumó 3 puntos en la jornada 1, y que eso parece un error de cálculo. Lo es a
la vista, no en la cuenta: la regla de minutos entró en la jornada 2 y no se
aplicó hacia atrás. Ahora el desglose de cualquier jornada anterior a la que
estrena la regla lo explica solo.

### Una base falsa que era más blanda que la real

`onceReferencia` devolvía siempre vacío en `pruebas/falsa.js`. Con eso, la
precarga del once anterior **jamás se habría podido probar**, porque nunca
había once anterior que precargar: la prueba habría pasado sin ejercitar una
sola línea de lo nuevo. Ahora busca el último once válido del manager, como
la de verdad. Es la tercera vez que muerde esta regla.

### Lo que queda, y por qué en este orden

Lo mejor del informe —pulsar una categoría y ver qué jugadores la ganaron—
va junto con la tabla simplificada, y no antes ni después. La tabla de
Pascual quita la barra y la chapita del subpunto y deja los números solos,
que es más limpio pero también **se parece más a un marcador de goles de
verdad**, y esos números son valores ponderados: el gol de un defensa cuenta
2. Lo que lo arregla es justo el desplegable. Publicar la tabla primero y el
desplegable tres semanas después dejaría el juego más confuso que ahora.

Lo mismo con unificar las alineaciones: la tabla de desglose existe para
zanjar discusiones sobre por qué alguien sacó un 0, y en una liga de amigos
esa es su función. Se colapsa, no se quita.

El repaso visual completo —márgenes, tipografías, redondeos— es de enero. No
porque esté mal, sino porque toca toda la aplicación y la liga está en marcha.

## La revisión de Pascual, segunda tanda (9/12, misma tarde)

Se había planeado para la semana siguiente y Miguel lo cortó en seco: «¿por
qué no haces los cambios ahora en vez de la semana que viene? Estamos a
miércoles aún». Tenía razón: la jornada 2 cierra el viernes por la mañana,
así que había dos días publicables y yo estaba curándome en salud.

Las dos piezas salieron **juntas**, que era la condición. La tabla
simplificada sin el desplegable habría dejado el juego más confuso que antes.

### Pulsar una categoría

Para saber por qué habías perdido los goles había que bajar hasta dos tablas
de once filas y cruzarlas a ojo. Ahora se pulsa la categoría y sale quién
puso qué, de más a menos, con **la cuenta entera**: «DF2 del Alavés ·
Defensa · 1 gol × 2 → 2».

Eso resuelve de paso la confusión que Pascual señaló aparte: el número que
sale al lado de «Goles» no son goles, es el valor ponderado. Quien ve un 2
habiendo marcado uno piensa que hay un error de cuentas. Ahora la cuenta está
a un toque y **se aprende el reglamento jugando**, sin ir a leerlo.

**La barra proporcional se quitó**, con el argumento de Pascual, que es mejor
que cualquiera que se me hubiera ocurrido: en este juego **ganar 18-17 vale
exactamente lo mismo que ganar 18-0**, así que la barra daba protagonismo a
una diferencia que no cuenta para nada.

Una comprobación que vale por muchas: **lo que se enseña al abrir tiene que
sumar el número de la fila**. Si el desplegable contara otra cosa que el
resultado, sería peor que no tenerlo.

Y una que no es de pinta sino de secreto: con la jornada abierta, abrir una
categoría **no puede enseñar el once del rival**. La base ya lo protege, pero
esta pantalla no puede ser la puerta de atrás. Dice «se verá al cerrarse la
jornada» y no filtra ni un nombre. Está en la batería.

### Las alineaciones, en palabras

La fila del jugador era una ristra de iconos —«1⚽ 3🥅 90'»— y para saber de
dónde salía cada número había que bajar a la tabla de ocho columnas. Ahora la
fila lo dice: «1 gol · amarilla · 1 tiro · portería a 0 · 2 faltas», con los
minutos a la derecha, que es el dato que contesta de un vistazo si tu hombre
jugó. La tabla de ocho columnas **sigue estando**, colapsada, porque es la
que zanja las discusiones sobre por qué alguien sacó un cero: se colapsa, no
se quita.

**Un fallo que se cazó mirando la captura, no en las pruebas:** la fila decía
«portería a 0» a cualquiera cuyo club la hubiera dejado, incluido el suplente
que entró en el 80. Con la regla de minutos ese no la cobra, así que la fila
habría dicho una cosa y la categoría contado otra — peor que no decir nada.
Ahora solo se dice cuando de verdad se cobra, y hay dos comprobaciones que lo
vigilan desde los dos lados: el de 19 minutos no presume de ella y el de 20
sí la lleva.

**La lección repetida:** las catorce baterías estaban en verde con ese fallo
dentro. Lo que lo cazó fue mirar la pantalla a doble resolución.

## El buscador, por categorías (10/12)

Tercera y última tanda del informe de Pascual. Miguel volvió a cortar la
espera —«yo haría hoy lo que falta»— y otra vez tenía razón: publicar el
jueves por la mañana deja día y medio de margen antes del cierre; lo
imprudente habría sido el viernes. Es el mismo error de prudencia mal
entendida que ya me corrigió el día anterior.

### Ordenar por categoría

Es el cambio que mejor encaja con este juego en concreto. En un fantasy
normal buscas al mejor futbolista; aquí buscas **al que te gana una
categoría**, que no es lo mismo: el que necesita cerrar la de faltas quiere
al que más hace, y ese probablemente no sea bueno.

Y cierra el argumento con el que Miguel descartó el 4/12 meter un número
resumen a la derecha de cada fila: como el juego reparte ocho categorías, no
existe un número que resuma a un jugador. La respuesta no era elegir un
número por él, era **dejar que ordene por el que le importa**. Pascual llegó
a lo mismo por su cuenta.

**Seis de las ocho.** Las dos que faltan —puntos por equipo y portería a
cero— son del club y no del jugador, y del histórico de los clubes no se
guarda nada, solo el de los jugadores. Antes que ofrecer un orden inventado,
no se ofrece.

Para que fueran seis hubo que meter **las faltas en el resumen de temporada**
(migración 0065): estaban en las dos tablas de origen y se habían quedado
fuera de la vista. Dos detalles del camino:

- `CREATE OR REPLACE VIEW` **solo deja añadir columnas por detrás**, no en su
  sitio lógico. `fouls` va al final; el cliente las pide por nombre y da
  igual.
- La vista **no** era `security_invoker` y se dejó como estaba. Ponérselo de
  paso habría cambiado quién ve qué sin que nadie lo hubiera pedido. Se miró
  `reloptions` antes de reescribirla, no después.

El número de la categoría elegida sale **resaltado en dorado**: si has pedido
«los que más faltas hacen», el que vienes a comparar tiene que saltar a la
vista sin buscarlo entre los otros cinco. Y el orden se recuerda entre
huecos: montando la defensa a base de tarjetas no quieres elegirlo once veces.

### La fila a tres líneas, y la duda que quedaba abierta

La opción A que eligió Miguel el 4/12: nombre, «club · 🏠 rival», y los
números en su propia línea. Antes iba todo junto y se cortaba —«Racing de
Santander · 🏠 Deportivo 11⚽ 4🟨 889′ e...»—, perdiendo los minutos, que es
el dato que más sirve.

Quedaba por decidir si el mismo estilo valía para el buscador **y** para tu
propia alineación, porque a 62 px por fila la pantalla del once crecería unos
150 px de scroll. **Se midió con las once filas llenas y la respuesta es que
no crece casi nada: 22 px.** En el buscador la fila mide 67 px, pero en la
alineación se queda en 51, porque allí no lleva el rival ni el mismo relleno.
Así que el mismo estilo vale para los dos sitios y la duda se cierra.

Esto es lo contrario de lo que pasó el 5/12 con el ancho: aquella vez estimar
en vez de medir escondió un problema; esta vez medir en vez de estimar ha
quitado uno que no existía.

### El aviso de la jornada

Pascual señaló que el aviso habla de la jornada siguiente mientras estás
mirando los resultados de la anterior, y que la explicación de que nadie ve
el once de nadie no hace falta leerla cada semana.

Se le quitó la coletilla —vive en el reglamento, que es su sitio— y se le
puso **un botón «Mi once →»**. El aviso sale en todas las pantallas, y el que
lo lee el viernes por la tarde no necesita que le recuerden la regla:
necesita llegar.

### Lo que queda del informe

Las pestañas «Mi equipo / Rival» en el móvil y el repaso visual de márgenes y
tipografías. Las dos para enero: la primera porque toca una pantalla que ya
se ha tocado tres veces esta semana, y la segunda porque toca todas.

## La excepción de la jornada 2 (14/12)

Belu y Marta no llegaron a poner su once en la jornada 2. Sin alineación, los
dos iban camino de 8-0 y 8-1. Miguel preguntó si se les podía repetir, como
excepción, el once de la jornada anterior.

**Mi primera respuesta fue que no, y el argumento principal estaba mal.** Dije
que el que pagaba era JOSEP, que sí había alineado a tiempo y podía ver cómo
se le daba la vuelta a un 8-0 ganado cumpliendo. Entonces Miguel pidió los
números, que es lo que había que haber hecho antes de opinar:

| Cruce | Antes | Con el once repetido |
|---|---|---|
| Cheetos Pandilla – La Subia CF | 8-0 | **6-4** |
| Null City – Deportivo de Brujas | 8-1 | **6-4** |

**Ninguno de los dos cruces cambia de dueño.** JOSEP gana igual y se lleva sus
3 puntos; Miguel también. Lo único que se mueve son los subpuntos, que cuentan
de desempate en la tabla. O sea que mi objeción era real pero mucho más
pequeña de lo que la pinté: dije «puede perder el partido» cuando lo que podía
perder era margen.

La lección es la de siempre en este proyecto, aplicada a una opinión en vez de
a un dato: **calcular antes de aconsejar**. Un argumento de equidad que suena
bien puede estar sostenido sobre un supuesto que nadie ha comprobado.

### Lo que se hizo

Se copiaron los dos onces de la jornada 1 tal cual, sin elegir ni retocar
ningún jugador, y se dejó constancia con un aviso en el juego para los seis:
que fue la organización, por qué, y que desde la jornada 3 lo hará el juego
solo. La transparencia aquí no es un detalle: es lo que separa una excepción
anunciada de un apaño.

Daba igual hacerlo entonces o esperar al último partido —el Espanyol–Celta de
esa noche—, porque los resultados son vistas y se recalculan solos: el partido
se sumó después a los dos lados. Es la misma propiedad que el 8/12 obligó a
meter `minutos_desde` en una columna, aquí jugando a favor.

`app.comprobar_jornada(2)` pasa las nueve pruebas después del cambio.

### Lo que queda, y es lo importante

Esto fue un parche de una vez. Lo que lo hace innecesario es el **respaldo
automático**: si al cerrar la jornada alguien no ha alineado, el juego repite
su último once válido **en ese momento**, antes de que empiece ningún partido.
Ahí sí es a ciegas de verdad, que es lo único que lo hace limpio.

Está medio construido: `borradorDesdeAnterior` y `once_referencia` ya saben
sacar el último once válido y colocarlo por posiciones. Falta llevarlo al
cierre de la jornada, en la base, y anunciarlo antes de que entre.

## El juego, en la pantalla de inicio (15/12)

Miguel lo pidió así: «quiero que el juego sea como una PWA». Con lo que hay
ahora, se añade a la pantalla de inicio y abre con icono propio, sin barra de
navegador y a pantalla completa.

### Lo que lleva, y lo que NO lleva a propósito

Manifiesto, iconos (192, 512, uno *maskable* para Android y el de 180 para
iOS, que no sale del manifiesto) y las etiquetas de iOS. El icono se dibuja
con Playwright a partir de un SVG, con los colores de la liga, y está pensado
para leerse a 48 px, que es como se ve de verdad.

**No lleva service worker, y es la decisión importante.** Un service worker
guarda el juego dentro del móvil y lo sirve desde ahí. Este proyecto ya se
quemó una vez con una versión vieja pegada a un teléfono —un manager creó dos
cuentas a medias porque su JavaScript viejo hablaba con la base nueva—, y un
fallo *dentro* de un service worker es de otra categoría: se queda clavado y
no se arregla desde el servidor, porque es él quien sirve la versión rota. Sin
él no hay nada offline; tampoco hay nada que se atasque. Si algún día se pone,
tiene que ser mirando primero a la red y cayendo al caché solo si no hay, y
jamás guardando respuestas de Supabase: ver resultados viejos sería peor que
no ver nada.

### El problema que trae el modo aplicación, y que no es obvio

**Sin barra de navegador no hay botón de recargar ni tirar hacia abajo.** A
quien se le quede pegada una versión vieja se queda sin salida. Justo lo que
el proyecto ya sufrió, pero ahora sin escapatoria.

Por eso el pie dice **qué versión llevas puesta** y trae un botón de recargar
que vuelve a pedir la página con la hora pegada a la dirección, que es lo que
obliga al móvil a ir a buscarla de verdad.

Y hay una copia dentro de la pantalla de acceso. Esa es la que importa: si la
versión vieja impide entrar, el pie de abajo queda **detrás** del acceso y no
se puede ni tocar.

**El intento que salió mal, que es el que enseña algo:** primero subí el pie
de verdad por encima del acceso con `z-index`. Tapó el botón de fichar plaza
y se cayeron catorce baterías de golpe. La pantalla de acceso cubre todo a
propósito; lo que hacía falta no era pelearse con el apilado, era una copia
dentro. Las baterías lo cazaron en el sitio, no en producción.

### Lo que se vio mirando la captura y no en las pruebas

- La línea de la versión salía **arriba del todo**, encima de «Bienvenido»,
  porque el hueco se insertó como primer hijo. Se manda al final con
  `order:99` en vez de colarla entre los pasos del acceso, que se muestran y
  se ocultan.
- La bienvenida decía «11 jornadas» y la liga son 10 desde el 27/11. Llevaba
  tres semanas ahí. El título de la pestaña también seguía diciendo «12
  Managers».

### Y una base falsa que era más pobre que la real

`pruebas/sitio.sh` **quitaba** los `?v=` de la página de pruebas para que el
navegador no guardara nada entre tandas. Efecto secundario: el pie no tenía
versión que enseñar y la comprobación no se podía escribir. Ahora pone un
`?v=` **nuevo en cada arranque**: ni guarda nada entre tandas, ni miente sobre
cómo es la página de verdad.

Batería nueva: `pruebas/t-pwa.mjs`, veintiuna comprobaciones. Vigila las dos
orillas — que lo de instalar esté bien puesto, y que **no se haya colado un
service worker** sin pensarlo.

## Estado de la verificación

Comprobado ejecutando SQL con la identidad de un jugador y de la organización:

- Un jugador no puede cargar estadísticas, mover la jornada, hacerse
  administrador, renombrar el club de otro ni alinear en una jornada que no está
  en juego.
- Fichar plaza con un código de liga equivocado se rechaza, y la versión de
  `claim_slot` sin código ya no existe.
- Con la jornada abierta, un jugador solo ve su propia alineación; al cerrarla,
  ve las de todos.
- Los pesos por posición y la regla del club que no jugó dan los valores
  esperados.
- Un cruce de prueba con 4-5 en goles y 3-2 en asistencias da 7-7 en subpuntos y
  1-1 en puntos de liga, el mismo resultado que el cálculo del juego local.

**No verificado:** el flujo HTTP de alta y acceso. La política de red del entorno
donde se hizo esto bloquea `*.supabase.co`, así que no se pudo probar contra la
API real. Se sabrá en la primera alta de verdad, una vez desactivada la
confirmación por email.

## Que el juego explique cómo instalarse (16/12)

Miguel mandó el enlace al grupo y se topó con lo que no habíamos previsto: no
sabe qué móvil tiene cada uno, los pasos no son los mismos en iPhone que en
Android, y **si tocas el enlace desde WhatsApp se abre dentro de WhatsApp**,
donde la opción de instalar no existe. Eso le iba a pasar a los cinco y le
convertía a él en el servicio técnico.

Ahora lo explica el propio juego, con los pasos del móvil que lo está
abriendo. Tres reglas para que no moleste: no sale si ya está instalado, no
sale en ordenador, y si dices «ahora no» no vuelve.

**De detectar navegadores metidos dentro de otras apps no me fío** —WhatsApp
en iPhone se presenta casi igual que Safari—, así que no se adivina: se dan
los pasos **y** se avisa de que si esa opción no aparece es que está abierto
dentro de otra aplicación. Cubre los dos casos sin acertar ninguno a ciegas,
que es mejor que una detección que falla la mitad de las veces.

### Y una captura que delató un arreglo que no lo era

La foto se hizo para mirar la barra de instalar, y lo que saltó a la vista fue
otra cosa: **«DESCANSAS ESTA JORNADA» seguía en mayúsculas**, el punto 6 de la
lista de Miguel, que yo había dado por hecho el 9/12.

La nota decía «`.bs-name` en app.css». Toqué `.bs-name`, que efectivamente
existe y efectivamente tenía mayúsculas... pero el titular que gritaba es
`.next-strip .rival`. Las diecisiete baterías pasaron —ninguna mira
mayúsculas— y el cartel siguió una semana ahí.

**La lección:** una nota puede señalar el sitio equivocado, y entonces
arreglar lo que la nota dice no arregla lo que la nota quería. Cuando lo que
se corrige es algo que **se ve**, hay que verlo; pasar las pruebas no es
verlo. Es la tercera vez esta semana que el fallo lo caza una captura y no una
batería, y las tres veces era algo visual.

De paso cayeron los últimos «Liga Fantasy» de la cabecera y el pie, que es
como se llamaba esto antes de ser Liga Dono.


## El icono: un balón no se puede dibujar pequeño (16/12)

Miguel: «el logo me parece un poco raro, parece un balón mal hecho». Tenía
razón, y al buscar el porqué salió algo más útil que el fallo.

**Un balón de fútbol no se deja dibujar a 48 px**, que es como se ve de verdad
en la pantalla de inicio. Es blanco con manchas negras: al encoger, las
manchas se juntan. Se probó el mismo balón con las proporciones arregladas
—pentágono más pequeño, costuras llegando al borde— y **seguía pareciendo un
tapacubos**: las líneas saliendo del centro se leen como radios de una rueda.
No era que estuviera mal dibujado; era que esa idea no funciona a ese tamaño.

Lo que sí funciona es una cara. Se reconoce por pequeña que sea, y tres
manchas negras en el borde bastan para que se lea «balón» y no «pelota de
playa». Divertido y legible a la vez, que era lo difícil.

Se le enseñaron ocho opciones en dos tandas (balón arreglado, escudo con LD,
solo LD, escudo con balón; luego balón con cara, cabra, corona, balón
gritando). Eligió el balón con cara. **Las dos tandas se miraron al tamaño
real antes de enseñárselas** y de ahí salieron los descartes: el balón
gritando tenía la boca pegada a las manchas de abajo y a 58 px era un churro.

### Y de paso, las esquinas blancas

Los iconos se dibujaban con las esquinas ya redondeadas sobre el fondo blanco
de la página, así que **las esquinas salían blancas**, no transparentes.
En iOS no se notaba —redondea por encima—, pero el de 512 es el «maskable» de
Android, que lo recorta con la forma de cada móvil: donde esa forma fuera más
cuadrada que nuestro redondeo, asomaban medialunas blancas.

Ahora los tres salen a sangre, sin redondear: redondea el sistema. Y como el
fichero existía y pesaba lo suyo, ninguna prueba lo veía. `t-pwa.mjs` mira
ahora **el píxel de las cuatro esquinas** de cada icono.

El dibujo vive en `icono/generar.mjs`, dentro del repositorio. El anterior se
hizo en un fichero temporal y se perdió: para cambiar una línea había que
redibujarlo entero.

## El enfrentamiento por categorías, rehecho (16/12)

La pantalla a la que va la gente el lunes tenía que contestar tres preguntas
sin abrir nada: si he ganado, en qué categorías sumo, y **si fue ajustado o
una paliza**. Las dos primeras ya las contestaba. La tercera, no: 865-854 y
14-7 se leían exactamente igual, dos números sueltos y una chapita.

Ahora cada categoría es una fila de dos líneas —cifra, nombre centrado, cifra;
debajo una barra que las dos comparten— y el subpunto lo dice un check al lado
del número que gana, no una etiqueta «+1 RP».

### La barra vuelve, y el argumento que la quitó sigue en pie

Se quitó el 9/12 con el mejor argumento posible, de Pascual: **ganar 18-17
vale exactamente lo mismo que ganar 18-0**, así que la barra daba
protagonismo a una diferencia que no cuenta para nada.

Eso sigue siendo verdad y por eso la barra **no reparte el punto**. El punto
lo adjudica la cuenta y lo dice el check; el ancho solo cuenta cómo de
apretado fue. Son dos preguntas distintas y ahora cada una tiene su respuesta
en la fila. La prueba que lo vigila está en `t-duelo.mjs` y es la más
importante de la batería: **los checks tienen que sumar exactamente el
marcador oficial**, que sale de `fixture_results`. Si algún día el ancho
redondeado decidiera el ganador, un 50,32 % se llevaría el punto al lado
equivocado y no se vería hasta la jornada 6.

El ancho es `100 × izquierda / (izquierda + derecha)` sin redondear: que lo
pinte el navegador. Sin tope, sin mínimo visual para el perdedor y sin eje
central — un 0-7 tiene que verse como un 0-7.

### Un dato que falta no es un cero

`catsFrom` hacía `fr[campo] || 0`, que convierte `null` en cero sin
preguntar. Ahora `valorCat` distingue las dos cosas: un cero es un dato y se
enseña, y un dato que no ha llegado sale como «—», deja la pista vacía y **no
adjudica la categoría a nadie**. Dar una categoría por perdida porque un
número no ha llegado sería inventarse un resultado. En la práctica la vista
siempre devuelve números, así que esto es un cinturón, no un arreglo.

### La raya de la barra se decide midiendo, no en el CSS

Los dos trozos se separan con una raya de 2 px, pero solo si los dos se ven.
Con 865-854 cae casi en el centro y hace falta; con 7-0 no hay nada que
separar; y con 13-1 taparía justo el trozo pequeño, que es el que hay que
poder ver. «Dos píxeles por lado» no se sabe en el CSS: el mismo cruce mide
distinto en un móvil que en un portátil. Lo pone `wireDuelo` después de
pintar, midiendo la barra de verdad.

### Consultas de contenedor, no de ventana

El mismo bloque se pinta en la tarjeta ancha de «Tu cruce» y dentro del
acordeón estrecho de los demás cruces. La ventana no distingue los dos casos
y el contenedor sí, así que `.duelo` se mide a sí mismo. Lo de móvil es la
base y lo de escritorio entra a partir de 480 px **de bloque**: si un
navegador no entendiera `@container`, se queda con la versión estrecha, que
es fea pero no rota.

Por debajo de 310 px el nombre de la categoría se va a su propia línea y las
cifras quedan enfrentadas debajo. Ahí hubo que separar las filas a mano: sin
eso el nombre caía justo debajo de la barra de la fila anterior y parecía
suyo. **Eso no lo cazó ninguna prueba, lo cazó mirar la captura a 320 px.**

### Lo que se quitó, y por qué

- Las chapitas «+1 RP» / «+1 RT»: lo dice el check.
- Los emojis de las ocho categorías, la leyenda de abajo con los cuadraditos
  y el veredicto, y el título «De dónde salen los subpuntos». Todo repetía
  algo que ya estaba dicho más arriba.
- El oro de «el que va ganando» en la cabecera: ahora cada equipo lleva el
  color de su lado —verde a la izquierda, azul a la derecha— y quién ganó lo
  dice el reparto de puntos de liga, escrito en cristiano.
- **«Jornada N» dentro del bloque.** El selector está justo encima
  diciéndolo; con el aviso y la chapa de la cabecera salían CUATRO «Jornada
  1» en la misma pantalla. En su sitio va lo que el selector no dice: si el
  resultado es definitivo o todavía se mueve, que sale de `played` y no de
  `has_data`.

### Lo que se conservó a propósito

Tú siempre a la izquierda —y la etiqueta «casa», que en el playoff decide los
empates—, el desplegable de cada categoría con los jugadores que la sumaron,
el acceso a las dos alineaciones, el selector de jornada y los escudos con su
alternativa cuando no hay ninguno guardado.

### Contraste, medido

Todo el texto pasa de sobra (8,2:1 el peor, el azul ganador) y las cuatro
barras informativas pasan de 3:1 (3,25:1 la verde apagada). **La pista vacía
se queda en 1,97:1** y se ha dejado así a conciencia: es el color que pedía el
encargo y no lleva información sola — cuando la pista está vacía hay dos
ceros o dos rayas en pantalla a 16:1, y la frase hablada lo dice entero.

### Lo que queda abierto

La fila ya no enseña que se pueda abrir. La flecha «▾» era parte de lo que se
quitó y el formato de la fila está cerrado —cifra, nombre, cifra—, así que no
he metido nada por mi cuenta. En ratón se nota al pasar por encima; en móvil,
no. Si molesta, cabe un galón muy tenue a la izquierda del nombre.

### Tres arreglos encima, el mismo día

Miguel preguntó si de verdad había mejorado. Sí, pero en **una** cosa —se ve
si fue ajustado o una paliza, que antes no—, y de paso se habían roto tres.

**1. Se había perdido «¿he ganado?».** Es LA primera pregunta del lunes.
Antes el marcador del ganador iba en dorado y se veía sin leer. Al seguir el
encargo al pie de la letra («no atenúes al equipo según el resultado») el
marcador quedó blanco para los dos y los colores pasaron a decir *en qué lado
está cada uno*, no quién ganó: la respuesta quedó en la línea de 13 px de
abajo, la letra más pequeña del bloque. Ahora el número del ganador va del
color de su lado —no vuelve el dorado, usa los dos colores que el bloque ya
tenía— y el reparto empieza por una palabra: «Ganas», «Pierdes», «Empate».
En tu cruce se te habla a ti; en el de los demás, por el nombre del club.

**2. En pantalla grande los números se quedaban solos.** Medido, no
calculado: **478 px de vacío** entre el «5» y la palabra «Goles» en un
portátil de 1440. El encargo mismo habla de un máximo de 760 px centrado y no
se había aplicado porque el bloque vive dentro de otro. Aplicado: 281 px, y en
el móvil no cambia nada (94). Cuidado con el orden de las reglas — el
`margin:0` de `.duelo-lista` pisaba el `margin-inline:auto` y las filas
salieron pegadas a la izquierda durante un rato.

**3. La fila no enseñaba que se abriera.** La flecha «▾» era parte de lo que
el encargo manda quitar, y con ella se fue la única pista de que pulsando una
categoría ves de qué jugadores sale — que es **la idea que Pascual marcó como
su favorita**. En ratón se notaba al pasar por encima; en un móvil no hay
«pasar por encima». Ahora lleva un galón pequeño y tenue delante del nombre,
igual en las ocho, así que no descoloca unas filas respecto a otras.

Lo que sigue abierto es lo de alrededor, no el bloque: la cabecera del
acordeón de los demás cruces sigue con el diseño viejo y las alineaciones de
debajo también, así que al desplegar se ve la costura. Y las pestañas «Mi
equipo / Rival» del informe de Pascual siguen pendientes: ahora que la parte
de arriba está limpia, las 22 filas de jugadores seguidas se notan el doble.

## El botón de confirmar, roto para quien no tocaba nada (18/12)

Miguel: «a Belén no le deja confirmar alineación». Y era verdad.

Sus datos estaban impecables —once titulares, once clubes distintos, todos
siguen en su club, ninguno dado de baja, la jornada abierta—, así que el fallo
no estaba en ella. **Se cazó reproduciéndolo**: montando en la base falsa su
misma situación (once de la jornada anterior en 5-3-2, confirmado, jornada
nueva abierta), entrando y pulsando el botón. Sale «No se ha podido guardar
la alineación» y no se confirma nada.

La causa, en dos líneas:

```js
if(d.dirty && !await guardarOnce()) return;
if(!d.lineupId){ toast('No se ha podido guardar la alineación.', 'bad'); return; }
```

El borrador que se monta con tu once de la semana anterior nace con
`dirty:false` —nadie ha tocado nada— y con `lineupId:null` —todavía no existe
en la base—. Así que no guardaba, luego no encontraba qué confirmar, y moría.

**Fallaba justo a quien estaba conforme con su equipo.** Quien cambiaba un
solo jugador ponía `dirty` y no lo veía nunca. Por eso Vallecillos confirmó
sin problema el mismo día.

El arreglo es cambiar la pregunta. `dirty` contesta «¿has tocado algo?» y aquí
hace falta otra: «¿hay algo que todavía no está en la base?». Un borrador
recién montado también lo está:

```js
if((d.dirty || !d.lineupId) && !await guardarOnce()) return;
```

### Lo que hay que aprender de esto

Llevaba **nueve días** en pie, desde que se construyó la precarga el 9/12. Y
`t-borrador.mjs` existía desde el primer día: comprobaba que el once se
precarga entero, que la formación se deduce, que el que ya no está en su club
no se arrastra y que **no** queda confirmado solo. Todo correcto. Lo que no
hacía era **pulsar el botón**.

La batería se quedaba en la pantalla y el fallo estaba un clic más allá. Ahora
hay una prueba que entra, no toca nada y confirma — y se ha comprobado que
falla con el código viejo, que es lo único que hace que una prueba de
regresión valga para algo.

### Y una sospecha que conviene decir en voz alta

La precarga se publicó el 9/12 y la jornada 2 cerró el 12. **Belu y Marta no
alinearon aquella jornada** y se dio por hecho que no les había dado tiempo o
no se habían acordado. Es perfectamente posible que lo intentaran y se
comieran esto. No hay manera de demostrarlo, pero sí de no repetirlo.

## Cinco segundos de tope, y una trampa debajo (19-21/12)

Miguel, el viernes por la noche: «pone sin datos el partido del Valencia y
Espanyol, que hace ya rato ha acabado». Y era verdad: el partido terminó sobre
las 18:05 y a las 19:18 el juego seguía diciendo que no había empezado.

La cadena entera, porque ninguna pieza estaba rota por sí sola:

1. El ciclo **sí** lo intentó. Tiene una rama pensada justo para esto: si un
   partido empezó hace más de dos horas y sigue sin figurar como terminado,
   refresca el calendario cada media hora. Saltó a las 19:07.
2. `refrescar_calendario` hace **cuatro llamadas seguidas** —las 380 fechas de
   la temporada, en páginas de 100— y el cliente HTTP corta a los 5 segundos.
   Una se retrasó, se cayó el refresco entero, y se perdió además la cuota de
   las que ya habían salido bien.
3. Sin refresco, la base seguía creyendo que el Valencia no había empezado. Y
   el bucle que carga partidos solo mira los que figuran como terminados. Así
   que no cargó nada, y no por falta de cuota: iban 33 llamadas de 100.

El aviso estaba dado el 15/12 —«ya van cinco veces esta semana, subiría ese
margen la semana que viene»— y se dejó para después por no parecer urgente.
Se cumplió en cuatro días, en día de partido. **Un «esto no corre» que se
cumple en cuatro días no era tal.**

### Y debajo, la trampa

El arreglo obvio era subir el tope, y el primer intento (migración 0068) **no
servía para nada**:

```sql
perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '20000');
```

Parece lo que hay que hacer y se escribe sin problema, pero la extensión
vuelve a poner el tope en cada petición a partir del parámetro
`http.timeout_msec`, **después** de aplicar lo que hayas puesto a mano. Y ese
parámetro vale 0, que para ella significa «usa los 5 segundos de serie». La
línea se escribía y se pisaba acto seguido.

Lo bueno es el parámetro, y va dentro de `app.highlightly`, que es el único
sitio por el que pasan todas las llamadas:

```sql
perform set_config('http.timeout_msec', '20000', true);
```

**Cómo se cazó, que es lo que importa.** Di el 0068 por bueno sin verlo
funcionar: lo probé a mano, la API respondió rápida, salió bien y lo tomé por
arreglado. El fallo volvió al día siguiente a las 11:07 con el mismo «5002
milliseconds» de siempre. Entonces sí se hizo el experimento que lo zanjaba:
poner `http.timeout_msec` a **1 milisegundo** y mirar qué decía el error. Dijo
«timed out after 1 milliseconds» aunque el curlopt pedía 20000 — el parámetro
manda, el curlopt no.

Y la verificación del arreglo se hizo al revés, que es como hay que hacerla:
dejar el tope en 1 ms **antes** de llamar y comprobar que la llamada sale bien
igual, porque la función impone sus 20 segundos por encima. Si hubiera hecho
esto el viernes, no habría habido sábado.

Veinte segundos no es que la API tarde veinte. Es que cuando un día va lenta,
lo que cuesta pasarse de cinco es perder la jornada entera.

### Lo que queda por mejorar, sin prisa

`refrescar_calendario` se baja las 380 fechas de la temporada para enterarse
de cómo van diez partidos. Son cuatro llamadas cada vez y es la razón de que
tarde. Si la API deja pedir una sola ronda, esto baja a una llamada y deja de
ser frágil. **No se tocó en caliente, con la jornada en juego, y a propósito.**

## La pantalla de Alineación, rehecha con campo (21/12)

Llegó un encargo cerrado de Pascual —documento, prototipo y dos capturas— y
se ha implementado sobre la pantalla real. La lista de once filas por puestos
pasa a ser un campo con camisetas, un lateral de sustituciones, la tabla de
las ocho categorías y el calendario de la jornada.

El reparto es el del documento y conviene entenderlo, porque explica por qué
son cuatro bloques y no uno: **el campo contesta «a quién tengo», el lateral
«a quién he cambiado y cuánto me queda», la tabla deja comparar y el
calendario relaciona a cada jugador con su partido.** La lista vieja
contestaba la primera leyendo once filas y ninguna de las otras tres.

### Lo que se construyó

- **El campo**, con la perspectiva del terreno y nada más: los jugadores y
  los textos se dibujan de frente en una capa aparte, porque un nombre
  inclinado no se lee. Cuatro líneas de arriba abajo —delanteros,
  centrocampistas, defensas, portero— y la posición ya dice la demarcación,
  así que no hay etiquetas debajo del nombre.
- **Las camisetas**, por club y por su nombre real, nunca por un número de
  orden. La base guarda los veinte clubes pero no de qué visten, así que la
  tabla de equipaciones vive en `app.js`. Un club que no esté sale con
  camiseta neutra y su nombre escrito: **el color nunca sustituye al texto.**
- **Sale / Entra**, una fila por cambio efectivo, con su aspa para deshacerlo.
- **La tabla de las ocho categorías**, ordenable, con los ceros como 0 y lo
  que falta como raya.
- **Los partidos**, en dos columnas, con tu jugador en verde debajo de su
  club y los dos gestos separados: el centro abre el partido, el nombre abre
  al jugador. Sin botones metidos dentro de botones.

### Lo que no es evidente y conviene que quede escrito

**El contador cuenta jugadores distintos, no clics.** Entran = los del
borrador que no estaban en el once de referencia. Pulsar tres veces el mismo
hueco gasta un cambio, no tres. Hay una prueba de A → B → C → A que lo
sostiene: tiene que acabar en el número de partida y sin filas de sobra.

**El emparejamiento sale-entra es una relación y hay que guardarla cuando
ocurre.** Dos onces, por sí solos, no dicen quién sustituyó a quién. Se
guarda en `d.vinculos`, **por hueco y no por posición en la lista**: al
reordenar o cambiar de formación el índice visual deja de significar nada. Y
cuando B pasa a C, el que salió sigue siendo A, que es a quien devuelve el
aspa.

Al abrir la jornada todavía no hay vínculos, así que se empareja por
demarcación. **Cuando hay varios candidatos de la misma posición, el
emparejamiento es una suposición** — eso es una limitación de verdad y no se
disimula. Lo que el aspa hace —devolver a ese jugador a ese hueco— es
correcto en cualquier caso, que es lo que importa.

**Dos de las ocho categorías no se pueden enseñar.** Puntos por equipo y
portería a cero son del club, no del jugador, y de los clubes no se guarda
histórico. Salen como raya para todos y la pantalla dice por qué. Inventar
una fórmula ahí habría sido lo fácil y lo peor.

**Las tarjetas sí son del jugador, pero el número no son las cartulinas:**
una roja cuenta por tres. Se enseña el valor del juego y el desglose va en el
título, con las mismas palabras que el desglose de la pestaña Jornada.

**Al cambiar de esquema se elige quién sale.** Quedarse con el último de la
lista y no decirlo es lo peor que puede hacer esta pantalla: pasas de 4-3-3 a
3-5-2, pierdes al defensa que más te importaba y te enteras al mirar el
campo, si es que miras. Ahora pregunta, dice cuántos huecos quedarán, y
cancelar devuelve el estado exacto, selector incluido.

**El botón de confirmar ya no sale desactivado.** Se pulsa, dice cuántos
jugadores faltan y te lleva al primer hueco vacío, que es lo que ibas a tener
que buscar de todos modos. Lo que no hace nunca es enviar un once a medias.

### Lo que se separó del ancho del prototipo, y por qué

El documento pide una columna de hasta 1264 px con 32 de margen. El juego
tiene 1180 con 20, y ensancharlo habría movido Inicio, Jornada y
Clasificación, que nadie ha pedido tocar. **Las proporciones de dentro sí son
las del encargo** —1.2fr / 1fr, 48 de separación, campo de 528 de mínimo,
filas de 80, botón de 48— y el propio documento lo permite: «si la navegación
real tiene otra altura, traslada el conjunto».

### Lo que se cayó por el camino

El botón de **quitar jugador** de cada fila ya no existe: el diseño nuevo no
lo tiene y lo que hay en su lugar es el aspa del lateral, que devuelve al
titular anterior en vez de dejar un hueco. Con el once precargado siempre
tienes once, así que vaciar un puesto dejó de hacer falta.

### Lo que queda pendiente, dicho con nombre y apellidos

- **El diálogo de elegir jugador es el de siempre**, no el del documento. El
  que hay funciona, está probado y trae el orden por categoría que pidió
  Pascual en noviembre; el del documento añade una comparación «actual contra
  candidato» antes de sustituir. Rehacerlo en caliente, con la jornada en
  juego, era cambiar una pantalla que la gente usa esta semana.
- **«Deshacer última acción»** (la instantánea completa) no está. El aspa
  deshace cambio a cambio, que es lo que de verdad se usa.
- **Concurrencia entre dos pestañas** no se ha tocado: no hay número de
  versión que comparar. Guardar con la jornada ya cerrada sí se detecta y se
  dice, como antes.
- `pruebas/t-once.mjs` cubre 89 comprobaciones: composición, el contador con
  su A→B→C→A, el tope de siete, deshacer, la tabla con ceros y ausencias, la
  jornada cerrada, el primer once, la jornada saltada y nueve anchos de
  pantalla de 320 a 1440.

## La pantalla de Jornada, rehecha con selector de cruces (21/12)

Segundo encargo cerrado de Pascual, con documento, prototipo y seis
capturas. La pestaña Jornada pasa de «tu cruce arriba y los demás en un
acordeón» a los tres cruces a la izquierda y el elegido a la derecha, con las
dos alineaciones dibujadas en campo y los partidos de Primera plegados al
final.

### La decisión central, y por qué no se toca

**El único número grande de la pantalla es el marcador del cruce.** Los
jugadores que le quedan por jugar a cada equipo van debajo, en texto pequeño
y separados. El documento cuenta que se probó ponerlos como dos cifras
enfrentadas —7 y 5— y que la gente leía un 7–5: un segundo resultado que no
existe. Por eso el enlace de pendientes es texto de 14 px y el marcador es de
48. Hay una prueba que lo vigila: **ninguna cifra grande puede ser otra cosa
que el marcador**, y si apareciera una tercera, salta.

### Lo que no es evidente

**Un jugador está pendiente si su club tiene partido esta jornada y ese
partido no ha terminado.** Cero minutos en un partido acabado NO es estar
pendiente: es no haber jugado. Son dos cosas distintas y la pantalla las dice
distinto, igual que ya hacía la lista de antes.

**Y cuando no le queda nada por jugar a ninguno de los dos, la fila entera
desaparece.** Dos «Sin pendientes» es reservar sitio para contar que no hay
nada que contar. Si solo uno está completo, ése sí lo dice, para que no
parezca que falta el dato.

**Una categoría empatada da un punto a cada uno**, también el 0-0: nuestro
motor cuenta `valor >= valor del rival`. Así que esas filas llevan DOS
checks, no ninguno. El documento lo daba por hipótesis y pedía comprobarlo
contra el motor; comprobado, y las pruebas lo fijan.

**El desglose de una categoría enseña nombre y cifra, como pide el diseño.
Pero el número no son goles**: es el valor ya ponderado, y el gol de un
defensa cuenta 2. Quien ve un 2 habiendo marcado uno piensa que hay un error
—lo señaló Pascual en noviembre—, así que la cuenta entera («1 gol × 2»)
viaja en el título y en el nombre accesible, que es donde cabe sin romper la
fila.

**El chevrón de cada categoría va fuera del cálculo del centro.** Si contara,
la etiqueta se desplazaría a la izquierda y dejaría de estar alineada con el
marcador. Eso obligó a corregir una prueba que daba por cortado un texto que
no lo está: lo que se sale es el chevrón, a propósito, y no hay recorte.

### El campo es el mismo componente que en Alineación

No se ha copiado: sus reglas pasan a valer para las dos pantallas. Lo que
cambia es el apunte de debajo del nombre, que aquí son los minutos de la
jornada —o cuándo juega, o «no jugó»— y sale de `estadoDelJugador`, la misma
cuenta que ya usaba la lista vieja.

### Lo que se apartó del encargo, y por qué

- **La etiqueta «casa» se queda**, aunque el diseño no la lleva. Desde que
  cada uno se ve a sí mismo a la izquierda, el sitio ya no dice quién es
  local, y en el playoff el local se lleva un plus en cada categoría y gana
  los empates. Es una regla del juego que afecta a cómo se lee el resultado.
- **El aviso de «jornada cerrada» deja de salir en esta pantalla.** Lo pide el
  documento y tiene razón: aquí no se edita nada, se consulta, y encima del
  marcador era el primer bloque diciendo algo que no cambia lo que miras. En
  Inicio y en Alineación sigue saliendo.
- **«Portería a 0» pasa a llamarse «Portería a cero»** en todo el juego, que
  es como la llama el documento y como se lee mejor.
- El contenedor sigue siendo el del juego (1180 con 20 de margen) y no el del
  prototipo (1264 con 32), por lo mismo que en Alineación: ensancharlo movía
  las otras tres pantallas.

### Lo que queda pendiente, dicho con nombre y apellidos

- **Concurrencia y respuestas tardías**: el documento pide descartar la
  respuesta de un cruce que ya no está elegido. La pantalla se repinta entera
  al cambiar de cruce y los datos salen de una sola carga por jornada, así que
  no hay dos peticiones compitiendo; pero no hay un número de versión que
  comparar si algún día las hubiera.
- **Los escudos de los clubes reales** en el calendario de Primera son los que
  ya había; el prototipo usa iniciales y no se han tocado.
- `pruebas/t-jornada.mjs` cubre 82 comprobaciones: composición, jerarquía del
  marcador, ejes, cambiar de cruce, el diálogo de pendientes con 0/11/los que
  haya, el desglose, la ficha y ocho anchos de 320 a 1366.

## 22/12 — Faltaban dos jornadas en las cifras de todos

Lo cazó Miguel, con el dato de fuera: «Raphinha lleva en liga 24 goles y a ti
te sale 20, y la mayoría llevan 15 partidos cuando se han jugado 17 y 18».
Tenía razón en todo, y el fallo eran **dos cosas distintas** que sumaban.

**Primera: cuatro partidos sin cargar borraban veinte.** De las rondas 1 a 14
estaban cargadas todas menos cuatro: Rayo–Athletic de la 8, y Celta–Villarreal,
Espanyol–Getafe y Real Sociedad–Sevilla de la 14. `player_season_stats` une
`player_jornada_stats` (las jornadas nuestras) con `app.stats_previas` (el
histórico), pero el histórico lo filtra por `app.rondas_completas`, que solo
deja pasar las rondas en las que **todos** los partidos jugados están
cargados. Con un partido de menos, la ronda entera se cae. Así que cuatro
partidos sin cargar quitaban las rondas 8 y 14 completas a todo el mundo:
12 rondas + 3 jornadas = los 15 partidos que veía Miguel.

El filtro está bien y no se toca: media ronda cargada mentiría más que
ninguna. Lo malo era que no lo decía. Y la causa de fondo es peor: **el ciclo
nunca llama a `app.cargar_historico_tanda`**. Se corría a mano, y lo que se
corre a mano se deja de correr. Llevaba semanas así.

**Segunda: la ronda 23 no es de nadie.** El 2/12 se adelantaron dos partidos
de la ronda 23 —Barcelona–Atlético y Real Sociedad–Real Madrid—, que es
justo la ronda que la liga se salta (15 a 22, luego 24 y 25). El histórico
miraba `between 1 and 14`, un número escrito a mano de cuando la liga
empezaba en la 15; el fantasy solo mira rondas que sean jornada nuestra. Esos
dos partidos no entraban por ningún lado. Por eso Barça, Atlético, Real
Sociedad y Real Madrid tenían un partido menos que el resto, y a Raphinha le
faltaba el gol número 24.

**Lo que se hizo.** Cargar los cuatro que faltaban (`cargar_historico_tanda`,
4 llamadas) y los dos de la ronda 23 (`cargar_historico` a pelo, 2 llamadas).
Después: Raphinha 24 goles y 17 partidos, Mbappé y Oblak 18 —los clubes del
partido adelantado—, 28 llamadas de 100 gastadas. El dato de Miguel, clavado.

**Comprobado que no movió el fantasy.** Las jornadas 1 y 2, que ya estaban
resueltas del todo, salen idénticas antes y después (4-4, 7-4, 7-3, 4-4). Es
que no puede moverlo: `stats_previas` solo alimenta las cifras de temporada,
y `fixture_results` se calcula con `player_jornada_stats`. Pero conviene
verlo, no suponerlo.

**El arreglo de fondo** (migración 0070, pendiente del visto bueno de Miguel)
son dos cambios. Uno: el histórico deja de ir por número y carga **toda ronda
terminada que la liga no use como jornada**, con lo que cubre la 23 y
cualquier otra que se salte, y por construcción no puede contar dos veces.
Dos: un `cron` propio a y 37, `cargar_historico_tanda(3, 40)`, con tope de 40
llamadas —la mitad del tope del ciclo— para que el partido de hoy vaya
siempre primero.
