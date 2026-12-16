// Genera los tres iconos de la pantalla de inicio. Se ejecuta a mano cuando
// cambia el dibujo:  node icono/generar.mjs  (desde la raíz del proyecto).
//
// El dibujo es un balón con cara, y la cara no es un capricho. Un balón a
// pelo NO se puede dibujar a 48 px, que es el tamaño al que se ve de verdad:
// es blanco con manchas negras, las manchas se juntan y acaba pareciendo un
// tapacubos. Se probó, y parecía un tapacubos. Una cara, en cambio, se
// reconoce por pequeña que sea, y las tres manchas del borde son las que
// dicen «balón» y no «pelota de playa».
//
// Los tres salen SIN esquinas redondeadas, a propósito. Las redondea el
// sistema: iOS siempre, y Android recorta el de 512 con la forma que use
// cada móvil. Si se las ponemos nosotros salen dos redondeos, uno dentro de
// otro, y encima las esquinas quedaban blancas —el fondo de la página— que
// es como estaban hasta hoy.
//
// Y el dibujo tiene que caber en el círculo central: Android recorta el
// icono «maskable» a un círculo del 80% del lado. El balón mide 166 de
// radio sobre 205 disponibles, así que no se le come nada.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
const V = '#0d2018', O = '#e8b84b', B = '#f1f5f2';

const svg = lado => `
<svg xmlns="http://www.w3.org/2000/svg" width="${lado}" height="${lado}" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${V}"/>
  <circle cx="256" cy="256" r="156" fill="${B}"/>
  <g fill="${V}">
    <path d="M256 100 L300 130 L284 178 L228 178 L212 130 Z"/>
    <path d="M118 318 L150 286 L196 310 L186 362 L132 358 Z"/>
    <path d="M394 318 L362 286 L316 310 L326 362 L380 358 Z"/>
  </g>
  <circle cx="218" cy="238" r="25" fill="${V}"/>
  <circle cx="294" cy="238" r="25" fill="${V}"/>
  <circle cx="227" cy="229" r="9" fill="${B}"/>
  <circle cx="303" cy="229" r="9" fill="${B}"/>
  <path d="M212 294 Q256 334 300 294" fill="none" stroke="${V}"
        stroke-width="19" stroke-linecap="round"/>
  <circle cx="256" cy="256" r="156" fill="none" stroke="${O}" stroke-width="20"/>
</svg>`;

const b = await chromium.launch();
for (const [nombre, lado] of [
  ['icono-192.png', 192], ['icono-512.png', 512], ['icono-apple-180.png', 180]
]) {
  const p = await b.newPage({ viewport: { width: lado, height: lado } });
  await p.setContent(`<body style="margin:0;background:${V}">${svg(lado)}</body>`);
  await p.screenshot({ path: 'icono/' + nombre });
  await p.close();
  console.log(nombre, lado + 'x' + lado);
}
await b.close();
