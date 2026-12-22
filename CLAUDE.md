# Liga Dono

Liga fantasy de La Liga para doce amigos, hecha para Miguel, que no es
programador. Página estática en GitHub Pages hablando con Supabase.

- Juego: https://miguel070426.github.io/Liga-Dono/
- Proyecto Supabase: `kcrxekmsltxtavbujmwq` (`liga-fantasy`)
- El cuaderno largo, con todo el detalle y las decisiones razonadas, está en
  **`supabase/README.md`**. Léelo antes de tocar la base de datos.

## Cómo hablarle a Miguel

En español y sin jerga. Dale la recomendación, no el catálogo de opciones. Si
algo te parece mal, díselo: lo pide expresamente y le sirve. Cuando te
corrija, suele tener razón — conoce el fútbol y conoce a sus amigos.

Comprueba las cosas en vez de suponerlas. Este proyecto ha tenido ya varios
casos de algo que «debería funcionar» y no funcionaba, y se cazaron
ejecutándolo, no leyéndolo.

## Reglas que no se saltan

- **Los códigos de acceso NUNCA se escriben en el repositorio.** Es público y
  su historia es permanente. Viven solo en la base de datos (`leagues.join_code`
  y `leagues.admin_claim_code`). Si hay que decírselos a alguien, por el chat.
- **No publicar con la jornada en juego.** Desde la mañana del viernes en que
  se cierra la jornada hasta que termina de resolverse, no se sube nada a
  `main`. Quien tenga el juego abierto se queda con la versión vieja hasta que
  recargue. Entre semana, con la jornada abierta pero sin partidos, se publica
  sin problema: lo que se evita es tocar el juego con gente dentro mirando
  resultados.
- Rama de trabajo: `claude/game-ui-gameplay-focus-k22mhu`. A `main` solo se
  fusiona para publicar.
- **La cuota de la API no se apura nunca, y menos en día de partido.** Son 100
  llamadas al día y se renuevan a la 01:00 hora española. El 4/12, día del
  estreno, se gastaron las 100 cargando el histórico y esa noche el ciclo se
  quedó sin poder cargar el primer partido de la jornada. El trabajo de fondo
  —histórico, repasos— **siempre** deja margen; `app.cargar_historico_tanda`
  para sola en 75 por eso. Lo urgente es el partido de hoy, nunca lo de hace
  tres meses.
- **Al dato que viene de fuera hay que olerlo, no solo cuadrarlo.** El 8/12 la
  jornada 2 tenía los diez partidos a la misma hora —la API devuelve una fecha
  de relleno hasta que La Liga publica los horarios— y de ahí salía una hora de
  cierre el domingo cuando el primer partido era el viernes. Las baterías
  en verde y la autocomprobación del panel también: ninguna de las dos se
  pregunta si el dato de partida tiene sentido, solo si las cuentas cuadran
  entre sí. Lo cazó Miguel, y eso es exactamente lo que no debe pasar. Cuando
  algo del mundo real entra en la base —horarios, minutos, marcadores—,
  preguntarse si es **verosímil**: diez partidos al mismo minuto no existe, un
  titular sin minutos no existe, un marcador que no se mueve en cuatro horas de
  partido no existe.
- **Comprobar contra la base no sirve si lo que está mal es la base.** Ese
  mismo día le dije a Miguel que la jornada cerraba el viernes, miré la base,
  vi «domingo» y me corregí **en la dirección equivocada**. Él sabía el dato de
  fuera. Cuando un dato se pueda contrastar con el mundo (el calendario real de
  La Liga, lo que dice él), contrastarlo ahí y no solo con lo que tenemos
  guardado.
- **Un filtro que descarta lo incompleto esconde lo que falta.** El 22/12
  Miguel vio que Raphinha llevaba 20 goles cuando lleva 24, y que casi todos
  figuraban con 15 partidos cuando se habían jugado 17 y 18. No fallaba
  ninguna cuenta: faltaban **cuatro partidos** de carga —uno de la ronda 8 y
  tres de la 14—, y como `player_season_stats` solo suma las rondas
  **completas**, esas dos rondas se caían **enteras**. Cuatro partidos sin
  cargar borraban veinte. El filtro está bien (media ronda cargada mentiría
  más), pero callaba: nada en el juego decía «faltan dos rondas». Y la causa
  de fondo era que **nadie llamaba nunca al histórico**: el ciclo no lo
  llama, se corría a mano, y lo que se corre a mano se deja de correr.
- **Lo que no es de nadie no lo carga nadie.** El mismo día salió la segunda
  mitad: el 2/12 se adelantaron dos partidos de la **ronda 23**, que la liga
  se salta (va de la 15 a la 22, luego 24 y 25). El histórico solo miraba de
  la 1 a la 14 —un número escrito a mano de cuando la liga empezaba en la
  15— y el fantasy solo mira las rondas que son jornada nuestra. Esos dos
  partidos no eran de nadie y no se cargaron nunca. La regla ya no es un
  número: se carga **toda ronda terminada que la liga no use**, que cubre la
  23 y cualquier otra que se salte. Y nunca puede contar dos veces, porque
  las rondas del fantasy quedan fuera por construcción.
- **Un arreglo no está arreglado hasta que se le ha visto fallar primero.**
  El 19/12 el juego decía «sin datos» de un partido terminado hacía tres
  horas: el refresco del calendario corta a los 5 segundos, se pasó, y sin
  refresco la base no sabía que el partido había acabado. El primer parche
  —`http_set_curlopt('CURLOPT_TIMEOUT_MS', ...)`— **no hacía nada**: la
  extensión vuelve a poner el tope en cada petición desde el parámetro
  `http.timeout_msec`, después de lo que pongas a mano. Lo probé, la API
  respondió rápida, salió bien y lo di por bueno. Volvió a fallar al día
  siguiente. Lo zanjó un experimento: poner el tope a **1 milisegundo** y ver
  que el error decía «1 milliseconds» aunque el curlopt pedía 20000. Y la
  comprobación buena es la de al revés: dejar el tope en 1 ms antes de llamar
  y ver que la llamada sale igual. **Si una prueba no puede fallar, no es una
  prueba.**
- **Un «esto no corre» que se cumple en cuatro días no era tal.** Ese mismo
  tope se avisó el 15/12 («ya van cinco veces esta semana, lo subiría la
  semana que viene») y mordió el 19, en día de partido.
- **Una prueba que no llega a pulsar el botón no prueba el botón.** El 18/12
  Belu no podía confirmar su alineación: el borrador que se monta con tu once
  anterior nace sin cambios pendientes y sin existir en la base, y confirmar
  solo guardaba si había cambios pendientes. Fallaba **justo a quien estaba
  conforme con su equipo** y no tocaba nada, que es el caso más normal; quien
  cambiaba un jugador no lo veía nunca. Nueve días en pie, y `t-borrador.mjs`
  existía: comprobaba que el once se precarga y que no queda confirmado solo,
  pero nunca pulsó Confirmar. Al escribir una batería, recorrer el camino
  **hasta el final**, no hasta la pantalla.
- **La base falsa de `pruebas/` tiene que comportarse como la de verdad**, no
  más generosa. Si la real filtra por permisos o devuelve un campo, la falsa
  también. Esto ha mordido dos veces en tres días: una escondió que el botón
  de confirmar estaba roto al estrenar plaza, y otra que la organización veía
  los onces ajenos. Una base falsa más blanda convierte las pruebas en un
  sello de goma.

## Se pone en la pantalla de inicio (15/12)

Lo pidió Miguel. Con el manifiesto, los iconos de `icono/` y las etiquetas de
iOS, el juego se añade a la pantalla de inicio y abre con icono propio, sin
barra de navegador.

**NO lleva service worker, y no es un olvido.** Un service worker guarda el
juego en el móvil y lo sirve desde ahí; un fallo dentro de él se queda clavado
en el teléfono de la gente y no se arregla desde el servidor, porque es él
quien sirve la versión rota. Este proyecto ya perdió un día por una versión
vieja pegada a un móvil. Si algún día se pone: mirando primero a la red,
cayendo al caché solo si no hay, y **jamás** guardando respuestas de Supabase.

**Y lo que el modo aplicación se lleva por delante:** sin barra de navegador
no hay botón de recargar. Por eso el pie dice la versión y trae un «Recargar»,
y hay **una copia dentro de la pantalla de acceso** — si la versión vieja
impide entrar, el pie de abajo queda detrás del acceso y no se puede tocar.
Subir el pie con `z-index` no vale: tapa el botón de fichar plaza y tira
catorce baterías. Probado.

## Dónde está cada cosa

- `app.js` — el juego entero (pantallas, panel de dirección, playoffs).
  El enfrentamiento por categorías vive en `dueloHtml` y lo vigila
  `pruebas/t-duelo.mjs`. **La barra proporcional NO reparte el punto**: eso
  lo hace la cuenta y lo dice el check, porque ganar 18-17 vale lo mismo que
  ganar 18-0. La prueba que lo sostiene es que los checks sumen exactamente
  el marcador de `fixture_results`.
  La pantalla de Alineación es `renderPlantilla` + `campoHtml` /
  `cambiosHtml` / `statsOnceHtml`, y la vigila `pruebas/t-once.mjs`. Dos
  cosas que no se tocan sin pensarlo: **el contador cuenta jugadores
  distintos, no clics** (pulsar tres veces el mismo hueco gasta un cambio), y
  **la pareja sale-entra se guarda en `d.vinculos` por hueco**, porque dos
  onces por sí solos no dicen quién sustituyó a quién.
  La pantalla de Jornada es `renderJornada` + `heroHtml` /
  `filaCategoriaHtml` / `campoJornadaHtml`, y la vigila `pruebas/t-jornada.mjs`.
  Tres cosas que no se tocan sin pensarlo: **el único número grande es el
  marcador** (los pendientes puestos como dos cifras enfrentadas se leían como
  un segundo resultado), **un jugador está pendiente si su partido no ha
  terminado** —cero minutos en un partido acabado es otra cosa—, y **una
  categoría empatada da un punto a cada uno**, también el 0-0.
- `db.js` — todo lo que habla con Supabase.
- `pruebas/` — veinte baterías con Playwright contra una base falsa.
  Se arranca con `bash pruebas/sitio.sh` y se pasan con `node pruebas/t-*.mjs`.
  **Pásalas todas antes de publicar.**

## Decidido el 27/11: la liga va a ser de 6

Miguel no llega a doce. La liga será de **6 managers, ida y vuelta (10
jornadas), con playoff al que pasan los 4 primeros**. Total 16 jornadas, de la
14 de Primera a la 30 más o menos.

| Fase | Quién juega | Jornadas |
|---|---|---|
| Liga regular | los 6, ida y vuelta | 10 |
| Ronda 1 | 1º-4º · 2º-3º · 5º-6º | 3 |
| Ronda 2 | Final (ganadores) · 3º y 4º puesto (perdedores) | 3 |

Reglas que decidió él el 27/11, y que no se tocan sin preguntarle:

- **La ventaja de campo en el playoff son dos cosas, y se quedan las dos:** el
  local recibe el plus en cada categoría (+1 gol, +1 asist, +2 tarjetas,
  +3 pts equipo, +2 portería a 0, +3 faltas, +45 min, +2 tiros), **y** si aun
  así los subpuntos quedan empatados, el partido lo gana el local. Como los
  partidos 1 y 3 son en casa del mejor clasificado, quedar primero premia. Con
  esto ninguna serie puede quedarse sin ganador.
- En la **liga regular** el 4-4 sigue siendo empate, con su punto para cada uno.
- **Los tres partidos de cada serie se juegan siempre**, aunque vaya 2-0. Así
  cada ronda son 3 jornadas fijas y el calendario no depende de resultados.
- El 5º y el 6º terminan tres jornadas antes: juegan su cruce durante las
  semifinales y ahí acaba su temporada.

## Decidido el 5/12: hay que jugar para puntuar (desde la jornada 2)

Lo vio Miguel: de las ocho categorías, seis se quedan a cero solas si su
jugador no juega, pero **puntos por equipo y portería a cero son del club, no
del jugador**, así que un lesionado en la grada te las seguía dando enteras.
Son dos de ocho: una cuarta parte del juego la cobrabas sin que tu hombre
pisara el campo.

| Categoría | Qué hace falta |
|---|---|
| Puntos por equipo | jugar **al menos un minuto** |
| Portería a 0 | jugar **al menos 20 minutos** (entrar antes del 70) |
| Las otras seis | nada nuevo |

Dos umbrales distintos a propósito, y la razón es suya: los puntos del equipo
son el resultado del partido —estuviste o no estuviste— y la portería a cero
es algo que se sostiene durante el partido, y el que entra en el 88 no ha
sostenido nada. Comprobado que la API no devuelve nunca más de 90 minutos, así
que «20 minutos» y «entrar antes del 70» son exactamente la misma regla.

**Entra en la jornada 2, no antes.** Se decidió con la jornada 1 en juego y los
onces bloqueados desde el viernes: había doce jugadores de clubes sin jugar que
no son titulares fijos, cuatro de ellos del mismo manager, y uno —Logan Costa,
3 partidos de 13— con su partido empezado mientras se hablaba de esto.
Estrenar una regla buena quitándole puntos a alguien a mitad de partido la
convierte en una discusión sobre cómo entró, no sobre lo que dice.

**Construido y publicado el 8/12** (migraciones 0060-0062). Desde cuándo vale
la regla **no está clavado en el código**: vive en `leagues.minutos_desde`,
que para esta liga es 2 y para una liga nueva es 1 — así una liga que empiece
de cero tiene la regla desde el primer día en vez de heredar un «desde la 2»
que nadie pidió. `fixture_results` y `standings` son vistas y no hay nada
guardado, así que sin esa columna el cambio habría reescrito la jornada 1.

Está en cuatro sitios y los cuatro tienen que decir lo mismo: `slot_contrib`
(la autoridad), `aporteDe` en `app.js` (que repite la cuenta para el
desglose), la prueba «jugador que no jugó no puntúa» de
`app.comprobar_jornada`, y `pruebas/t-minutos.mjs`. Si la base y el juego
dejaran de coincidir, el desglose no cuadraría con el resultado oficial y el
juego lo dice solo.

Y una trampa que mordió al construirlo: **`leagues` reparte permisos columna
a columna**, así que `minutos_desde` nació invisible para los jugadores y el
arranque habría fallado entero. Toda columna nueva de `leagues` necesita su
`grant select (columna) ... to authenticated`.

**La liga arranca el viernes 4 de diciembre a las 21:00.** El 27/11 solo
había 2 de 6 plazas fichadas, así que Miguel decidió retrasarla una semana
para hacerlo con tiempo. La jornada 1 se movió de la ronda 14 a la 15 y el
resto corrió una posición. No se perdió nada: los 30 partidos siguen igual y
el once que ya había guardado un manager sigue valiendo.

**El calendario de la liga regular ya está construido y verificado** (30
partidos, 10 jornadas, rondas 15-22, 24 y 25 de Primera). Lo hacen `app.rueda(n)`
—pura, sin tablas, probada con 4/6/8/10/12— y `public.generar_calendario()`,
que **borra el calendario entero** y por eso se niega si hay una sola jornada
jugada.

**El playoff sigue siendo el de doce** y no se ha tocado: `generate_brackets()`
busca al 7º y al 8º. Ahora avisa en cristiano en vez de reventar, pero hay que
generalizarlo antes de febrero. Los subpuntos del playoff se cargan a mano
desde el panel; nadie los calcula solo.

## RECORDARLE A MIGUEL (lo pidió él)

1. **El panel de ajustes de la liga.** Lo aplazó el 27/11 pero quiere que se
   lo recuerdes. Son dos piezas:
   - *Ahora, cuando él diga:* generador de calendario para N equipos, con ida
     o ida y vuelta. Es lo que desbloquea arrancar. Media sesión. Lo caro son
     las pruebas: hay que verificar con 4, 6, 8, 10 y 12 equipos que nadie se
     enfrenta a sí mismo, que nadie juega dos veces la misma jornada, que
     todos se cruzan con todos las veces que toca y que casa/fuera está
     repartido. Un fallo aquí no se ve hasta la jornada 6.
   - *En enero:* el playoff flexible y la pantalla de ajustes. Si se hace un
     botón de regenerar calendario, va con cerrojo: se niega si hay una sola
     jornada jugada. Ese botón borra la liga.
2. **El ciclo se cree que la última jornada es la 11** (`if j >= 11` en
   `app.ciclo`), de cuando la liga era de doce. Ahora la última es la 10. No
   rompe nada, pero al acabar la liga regular se quedaría enseñando una
   jornada 11 vacía. Se arregla junto con el playoff.
3. ~~**Una alineación de relleno.**~~ **Hecho el 9/12.** Al abrir una jornada
   nueva se parte del último once válido, **como borrador y sin confirmar**:
   nadie queda alineado por la espalda. El que ya no está en su club no se
   arrastra y su hueco se queda vacío, que es donde hay que mirar. La
   formación se deduce de las posiciones del once anterior. Lo pidió Miguel en
   noviembre, lo propuso Pascual por su cuenta en diciembre y la regla de
   minutos lo volvió urgente. Lo vigila `pruebas/t-borrador.mjs`.

   **El respaldo automático está hecho** (14/12, migraciones 0066-0067). Lo
   decidió Miguel el mismo día, después de que Belu y Marta no alinearan en
   la jornada 2 e fueran camino de 8-0 y 8-1: «si no se confirma alineación
   se mantenga la de la semana anterior, si no va a ser malo para el juego».
   Aquella vez se les copió a mano como excepción, con aviso para los seis.

   `app.repetir_once_de_quien_no_alineo` lo hace solo, llamada desde el ciclo
   **antes del bucle que carga partidos**. Lo delicado es *cuándo*, no *qué*:
   copiado el lunes, con los resultados encima de la mesa, no es a ciegas por
   mucho que el once se copie tal cual. Así que solo actúa en dos ventanas, y
   fuera de ellas se niega aunque se la llame a mano:

   - la jornada sigue abierta y falta **menos de dos horas** para el cierre
     —da toda la semana para hacerlo uno mismo y el juego entra al final—, o
   - la jornada ya cerró pero **no se ha cargado ni un partido**.

   Comprobado en los dos sentidos: con la jornada 2 y nueve partidos cargados
   devuelve 0, y fingiendo que la 3 cerraba copió los seis onces con sus
   formaciones. La prueba del segundo caso va dentro de un bloque que termina
   en `RAISE` para que se deshaga sola y no toque datos de verdad.

   Y queda el botón «rellénamelo» que completa los huecos. Si se hace, el
   azar tiene que ser **de verdad al azar**: si el botón monta el mejor once
   posible, quien se lo curra sale perdiendo frente a quien pulsa un botón.
4. **El diario estadístico.** Idea suya, aparcada el 3/12 hasta después de la
   jornada 1. Un «parte» de frases sacadas de los números: «Belu gana su
   tercera seguida», «Pascual ha ganado la categoría de goles en las tres
   jornadas», «Jesús lleva dos sin ganar un subpunto». Encaja bien en este
   juego porque cada jornada reparte ocho categorías, que son ocho hilos de
   los que tirar, y porque de lunes a viernes aquí no hay nada que hacer.

   Reglas que ya están decididas y no hay que volver a discutir:
   - **Ninguna frase se inventa.** Cada una sale de una cuenta. Una sola
     frase falsa tumba el invento entero.
   - **Sin adjetivos.** «Jesús lleva dos jornadas sin ganar un subpunto» pica
     solo. En cuanto el juego dice «desastroso», deja de ser un periódico y
     pasa a reírse de alguien, y ese alguien se va.
   - **Automático y para todos**, no solo en el panel: si depende de que
     Miguel lo copie cada lunes, a la tercera semana se muere.
   - **NO va como bloque en Inicio.** Se le enseñó una maqueta el 3/12 y la
     rechazó, con razón: Inicio ya lleva el aviso, el club con cuatro
     cuadros, el último cruce y la cabeza de la tabla, y un bloque más obliga
     a hacer scroll para ver lo tuyo. Los sitios que quedan por explorar son
     la pestaña Jornada —donde va la gente el lunes y donde el parte encaja
     por tema— o una sola frase suelta en Inicio, sin tarjeta ni iconos.
   - Las rachas necesitan 3 jornadas para existir. Con una sola jornada ya
     funcionan «ganó siete de ocho categorías», «el único que ganó la de
     portería a cero» y «el cruce más apretado».

   Y antes de construir nada: comprobar que con seis equipos salen historias
   distintas cada semana y no siempre la misma.
5. ~~**La fila de elegir jugador, a dos líneas (opción A).**~~ **Hecha el
   10/12**, junto con el buscador ordenable, porque es la misma pantalla.
   Nombre arriba, «club · 🏠 rival» en la segunda y los números en la tercera.
   Con la letra forzada a 15-16 px no se corta ninguna.

   **La duda que quedaba abierta ya tiene respuesta, y es la contraria de la
   que temíamos:** se usa el mismo estilo en los dos sitios. En el buscador la
   fila mide 67 px, pero en tu propia alineación se queda en 51, así que el
   once entero **crece 22 px, no los 150 que calculamos**. Medido con las once
   filas llenas, no estimado.

   **Y el buscador ya se ordena por categoría**, que es lo que pidió Pascual y
   lo que cierra tu propio argumento: como no existe un número que resuma a un
   jugador cuando hay ocho categorías, que cada uno ordene por la que busca.
   Son seis de las ocho; puntos por equipo y portería a cero son del club y
   del histórico de los clubes no se guarda nada. El número de la categoría
   elegida sale resaltado. Lo vigila `pruebas/t-buscador.mjs`.

6. ~~**Quitar las mayúsculas del titular del hero.**~~ **Hecho de verdad el
   16/12.** El 9/12 lo di por hecho y **no lo estaba**: la nota apuntaba a
   `.bs-name` y el que gritaba era `.next-strip .rival`. Toqué el selector de
   la nota, las baterías pasaron —ninguna mira mayúsculas— y «DESCANSAS ESTA
   JORNADA» siguió una semana más ahí. Lo delató una captura hecha para otra
   cosa. **Lección: una nota puede señalar el sitio equivocado; cuando se
   arregla algo que se ve, hay que verlo.** Lo de las ocho categorías sí
   estaba bien y era además la causa de que «Puntos por equipo» y «Minutos
   jugados» se cortaran.
7. Pendientes suyos en Supabase: borrar las dos cuentas de prueba sueltas
   (`uprueba@` y `zz-prueba-longitud@`) y activar la protección de contraseñas
   filtradas (*Authentication → Sign In / Providers*, no *Database → Policies*).
