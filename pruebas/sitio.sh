#!/bin/sh
# Monta el sitio de pruebas: el juego real con la capa falsa delante.
#
# No se copia nada: se sirve el propio repositorio, así que es imposible que
# una prueba pase contra una versión vieja del juego. La anterior sí copiaba,
# y una vez se quedó con un app.js de dos días antes sin que nadie lo notara.
set -e
RAIZ=$(cd "$(dirname "$0")/.." && pwd)

# prueba.html es index.html con la capa falsa cargada antes que app.js, y con
# un ?v= NUEVO en cada arranque: así el navegador no guarda nada entre pruebas
# y, a la vez, la página sigue teniendo versión como la de verdad.
#
# Antes se quitaban los ?v= del todo, y eso hacía el sitio de pruebas más
# pobre que el real: el pie, que enseña qué versión llevas puesta, salía
# siempre vacío y no había manera de comprobarlo.
V=$(date +%Y%m%d%H%M%S)
sed -e "s|<script type=\"module\" src=\"app.js?v=[0-9]*\"></script>|<script src=\"pruebas/falsa.js\"></script>\n<script type=\"module\" src=\"app.js?v=$V\"></script>|" \
    -e "s|app.css?v=[0-9]*|app.css?v=$V|" \
    "$RAIZ/index.html" > "$RAIZ/prueba.html"

grep -q 'pruebas/falsa.js' "$RAIZ/prueba.html" || { echo 'ERROR: prueba.html no carga la capa falsa'; exit 1; }
grep -q 'claimEscudo'       "$RAIZ/prueba.html" || { echo 'ERROR: prueba.html no trae el selector de escudo'; exit 1; }
echo "sitio de pruebas listo en $RAIZ/prueba.html"
