// «Ponlo en tu pantalla de inicio», explicado por el propio juego.
//
// Miguel mandó el enlace al grupo y se topó con lo de siempre: no sabe qué
// móvil tiene cada uno, los pasos no son los mismos en iPhone que en Android,
// y **si tocas el enlace desde WhatsApp se abre dentro de WhatsApp**, donde
// esa opción no existe. Eso le convertía a él en el servicio técnico de los
// cinco.
//
// De detectar navegadores metidos dentro de otras apps no nos fiamos:
// WhatsApp en iPhone se presenta casi igual que Safari. Por eso no se adivina
// —se dan los pasos y se avisa de que si no aparece esa opción es que está
// abierto dentro de otra aplicación. Vale para los dos casos sin acertar
// ninguno a ciegas.
import pkg from '/opt/node22/lib/node_modules/playwright/index.js';
const { chromium } = pkg;
import { fichar } from './alta.mjs';
const URL = 'http://127.0.0.1:8791/prueba.html';
const errores = [];
const check = (q, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${q}${extra ? ' · ' + extra : ''}`);
  if(!ok) errores.push(q);
};

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 '
             + '(KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) '
              + 'Chrome/120.0.0.0 Mobile Safari/537.36';
const ORDENADOR = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) '
                + 'Chrome/120.0.0.0 Safari/537.36';

const b = await chromium.launch();

// Entra con una plaza y devuelve lo que diga la barra.
async function mirar(ua, antes){
  const ctx = await b.newContext({ userAgent: ua, viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => errores.push('JS: ' + e.message));
  await p.route('**://highlightly.net/**', r => r.abort());
  if(antes) await p.addInitScript(antes);
  await p.goto(URL);
  await fichar(p, { slot: '1', owner: 'Miguel', club: 'Null City',
                    user: 'miguel', pass: 'contrasena1', join: 'DONO-2026' });
  await p.waitForTimeout(600);
  const v = await p.evaluate(() => {
    const c = document.getElementById('instalarBarra');
    return { sale: !!c && !c.classList.contains('hidden'),
             texto: (c?.textContent || '').replace(/\s+/g, ' ').trim() };
  });
  return { p, ctx, ...v };
}

// ── EN IPHONE: LOS PASOS DE IPHONE ────────────────────────────────────────
const ip = await mirar(IPHONE);
check('en iPhone sale la barra', ip.sale, ip.texto.slice(0, 50));
check('y dice lo de Compartir, que es como se hace en iPhone',
  /Compartir/.test(ip.texto) && /pantalla de inicio/i.test(ip.texto));
check('no le cuenta el menú de Android', !/Instalar aplicación/.test(ip.texto));
check('y da la salida para quien lo haya abierto dentro de WhatsApp',
  /dentro de otra app/i.test(ip.texto) && /Safari/.test(ip.texto),
  ip.texto.slice(-90));
await ip.ctx.close();

// ── EN ANDROID: LOS DE ANDROID ────────────────────────────────────────────
// Sin el aviso de instalar del navegador, que aquí no llega: quedan los pasos
// del menú, que es lo que le va a pasar a quien lo abra dentro de otra app.
const an = await mirar(ANDROID);
check('en Android sale la barra', an.sale, an.texto.slice(0, 50));
check('y dice lo del menú de Chrome', /Instalar aplicación/.test(an.texto));
check('no le cuenta lo de Compartir del iPhone', !/Compartir/.test(an.texto));
check('y también da la salida, con Chrome',
  /dentro de otra app/i.test(an.texto) && /Chrome/.test(an.texto));
await an.ctx.close();

// ── EN ORDENADOR, NADA ────────────────────────────────────────────────────
// No hay pantalla de inicio que valga: sería ruido permanente.
const pc = await mirar(ORDENADOR);
check('en ordenador no sale', !pc.sale, pc.texto.slice(0, 40) || '(nada)');
await pc.ctx.close();

// ── YA INSTALADO: TAMPOCO ─────────────────────────────────────────────────
// A quien ya lo tiene puesto, pedírselo otra vez es tomarle el pelo.
const ya = await mirar(IPHONE, () => {
  Object.defineProperty(navigator, 'standalone', { get: () => true });
});
check('si ya está instalado no vuelve a pedirlo', !ya.sale, ya.texto.slice(0, 40) || '(nada)');
await ya.ctx.close();

// ── «AHORA NO» ES PARA SIEMPRE ────────────────────────────────────────────
const no = await mirar(IPHONE);
await no.p.click('#insNo');
await no.p.waitForTimeout(200);
check('al decir «ahora no» se va',
  await no.p.evaluate(() => document.getElementById('instalarBarra').classList.contains('hidden')));
await no.p.reload();
await no.p.waitForTimeout(900);
const vuelve = await no.p.evaluate(() => {
  const c = document.getElementById('instalarBarra');
  return !!c && !c.classList.contains('hidden');
});
check('y no vuelve a salir al recargar', !vuelve);
await no.ctx.close();

await b.close();
console.log(errores.length ? '\nERRORES: ' + errores.join(' | ') : '\nERRORES: ninguno');
process.exit(errores.length ? 1 : 0);
