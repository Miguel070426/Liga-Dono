// Que el juego se pueda poner en la pantalla de inicio.
//
// Lo pidió Miguel el 15/12. Con esto abre como una aplicación: icono propio,
// sin barra de navegador y a pantalla completa.
//
// **Y a propósito NO lleva service worker.** Un service worker guarda el
// juego dentro del móvil y lo sirve desde ahí. Este proyecto ya se quemó una
// vez con una versión vieja pegada en un teléfono —un manager creó dos
// cuentas a medias porque su JavaScript viejo hablaba con la base nueva—, y
// un fallo dentro de un service worker es peor: se queda clavado y no se
// puede arreglar desde el servidor, porque es él quien sirve la versión rota.
//
// Por eso esta batería vigila las dos mitades: que lo de instalar esté bien
// puesto, y que no se haya colado un service worker sin pensarlo.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
import { readFileSync, existsSync } from 'node:fs';
const URL = 'http://127.0.0.1:8791/prueba.html';
const errores = [];
const check = (q, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${q}${extra ? ' · ' + extra : ''}`);
  if(!ok) errores.push(q);
};

// ── EL MANIFIESTO ─────────────────────────────────────────────────────────
const raiz = '/home/user/Liga-Dono/';
check('hay manifiesto', existsSync(raiz + 'manifest.json'));
let man = {};
try { man = JSON.parse(readFileSync(raiz + 'manifest.json', 'utf8')); }
catch(e){ errores.push('el manifiesto no es JSON válido: ' + e.message); }

check('abre como aplicación, sin barra de navegador',
  man.display === 'standalone', man.display);
check('tiene nombre', !!man.name, man.name);
// Sin `start_url` relativo, al instalarla desde GitHub Pages el icono abriría
// la raíz del dominio y no el juego.
check('arranca en el juego, no en la raíz del dominio',
  man.start_url === './', man.start_url);
check('y el color de fondo es el del juego',
  man.background_color === '#0d2018' && man.theme_color === '#0d2018');

// ── LOS ICONOS EXISTEN DE VERDAD ──────────────────────────────────────────
// Un manifiesto que apunta a un icono que no está deja el móvil poniendo una
// captura de la página como icono, que es peor que no tener manifiesto.
for(const ic of (man.icons || []))
  check(`el icono ${ic.sizes} está en su sitio`, existsSync(raiz + ic.src), ic.src);
check('hay un icono grande para Android', (man.icons || []).some(i => i.sizes === '512x512'));
check('y uno «maskable», que es el que Android recorta sin comérselo',
  (man.icons || []).some(i => (i.purpose || '').includes('maskable')));
check('el icono de iPhone está', existsSync(raiz + 'icono/icono-apple-180.png'));

// ── LA PÁGINA LO ENLAZA ───────────────────────────────────────────────────
const html = readFileSync(raiz + 'index.html', 'utf8');
check('la página enlaza el manifiesto', /<link[^>]+rel="manifest"/.test(html));
check('y el icono de iPhone, que iOS no saca del manifiesto',
  /rel="apple-touch-icon"/.test(html));
check('iOS sabe que abre a pantalla completa',
  /apple-mobile-web-app-capable"\s+content="yes"/.test(html));
check('el título ya no dice 12 managers', !/12 Managers/.test(html));

// ── Y NADIE HA METIDO UN SERVICE WORKER ───────────────────────────────────
check('no hay fichero de service worker',
  !existsSync(raiz + 'sw.js') && !existsSync(raiz + 'service-worker.js'));
check('ni el juego registra ninguno',
  !/serviceWorker\s*\.\s*register/.test(readFileSync(raiz + 'app.js', 'utf8')));

// ── EL BOTÓN DE RECARGAR ──────────────────────────────────────────────────
// En modo aplicación no hay barra de navegador: sin esto, quien se quede con
// una versión vieja no tiene manera de salir.
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on('pageerror', e => errores.push('JS: ' + e.message));
await p.route('**://highlightly.net/**', r => r.abort());
await p.goto(URL);
await p.waitForTimeout(700);
const pie = await p.evaluate(() => ({
  texto: document.getElementById('footNote')?.textContent.replace(/\s+/g, ' ').trim() || '',
  boton: !!document.getElementById('recargarBtn')
}));
check('el pie trae botón de recargar', pie.boton, '«' + pie.texto + '»');
check('y dice qué versión llevas puesta', /versión \d{8}/.test(pie.texto), '«' + pie.texto + '»');

// Y la copia de dentro del acceso. Es la que de verdad importa: si una
// versión vieja impide entrar, el pie de abajo queda tapado por el acceso y
// no se puede ni tocar. Subir el pie por encima no vale — tapa el botón de
// fichar plaza, probado y comprobado.
const gate = await p.evaluate(() => {
  const g = document.getElementById('gatePie');
  if(!g) return null;
  const r = g.getBoundingClientRect();
  const b = document.getElementById('recargarGate');
  const br = b?.getBoundingClientRect();
  // ¿Está de verdad al alcance del dedo, o lo tapa algo?
  const encima = br ? document.elementFromPoint(br.left + br.width/2, br.top + br.height/2) : null;
  return { texto: g.textContent.replace(/\s+/g, ' ').trim(),
           visible: r.width > 0 && r.height > 0,
           alcanzable: !!b && !!encima && (encima === b || b.contains(encima)) };
});
check('la pantalla de acceso también trae su botón de recargar', !!gate && gate.visible,
  gate ? '«' + gate.texto + '»' : '(no está)');
check('y se puede pulsar, no lo tapa nada', !!gate && gate.alcanzable);

// Que recargue de verdad, con la hora pegada para que el móvil vaya a buscar
// la página en vez de darte la que tenía guardada. Se prueba con el botón de
// dentro del acceso, que es el que está a mano con la pantalla de acceso
// puesta; el de abajo queda detrás, y así tiene que ser.
if(gate && gate.alcanzable){
  await p.click('#recargarGate');
  await p.waitForTimeout(800);
  check('al pulsarlo recarga forzando la página nueva',
    /\?r=\d+/.test(p.url()), p.url().split('/').pop());
}

// ── LAS ESQUINAS DEL ICONO ────────────────────────────────────────────────
// Los tres iconos salen sin redondear a propósito: las esquinas las redondea
// el sistema (iOS siempre, y Android recorta el de 512 con la forma que use
// cada móvil). Lo que no puede pasar es que salgan BLANCAS, que es como
// estuvieron: se dibujaban ya redondeadas sobre el fondo blanco de la página
// y quedaba una medialuna blanca en cada esquina. No lo caza ninguna otra
// prueba, porque el fichero existe y pesa lo suyo. Solo se ve mirando el
// píxel, y por eso se mira aquí.
const esquinas = await p.evaluate(async rutas => {
  const fuera = {};
  for(const ruta of rutas){
    const img = new Image();
    img.src = ruta;
    await img.decode();
    const lienzo = document.createElement('canvas');
    lienzo.width = img.width; lienzo.height = img.height;
    const ctx = lienzo.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
    fuera[ruta] = [px(0, 0), px(img.width - 1, 0),
                   px(0, img.height - 1), px(img.width - 1, img.height - 1)];
  }
  return fuera;
}, ['icono/icono-192.png', 'icono/icono-512.png', 'icono/icono-apple-180.png']);

for(const [ruta, cuatro] of Object.entries(esquinas))
  check(`las esquinas de ${ruta.split('/').pop()} son verde noche, no blancas`,
    cuatro.every(([r, g, az, opaco]) => opaco === 255 &&
      Math.abs(r - 13) < 6 && Math.abs(g - 32) < 6 && Math.abs(az - 24) < 6),
    'esquina: ' + JSON.stringify(cuatro[0]));

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
