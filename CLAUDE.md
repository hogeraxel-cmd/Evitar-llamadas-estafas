# Aló Seguro: notas para Claude

Prototipo de verificación de familiares y detección de estafas telefónicas. Ver `README.md` para qué es y cómo correrlo.

## Datos útiles

- Rama principal: `claude/beautiful-newton-w8yy5x` (no hay `main`).
- Sin dependencias: basta Node 20+. `npm start` (puerto 3000, cambiable con `PORT`) y `npm test`.
- Responder en español. Antes de usar el puerto 3000, revisar que esté libre.
- En PowerShell 5.1, los mensajes de commit con comillas `"` se rompen: usar `git commit -F archivo`.

## Hecho (2026-11-20)

- El servidor no arrancaba en Windows (comparación `import.meta.url` vs `process.argv[1]`). Arreglado en `src/server.js`.
- Si Rosa tocaba dos veces "Verificar a Nico" se creaban dos solicitudes y los números no coincidían. Ahora se reusa la pendiente (`crear()` en `src/verificacion.js`), con prueba.
- Probado en el navegador: verificar con el número correcto, "No soy yo" (Rosa ve "Es una estafa", Camila y Nico ven la alerta alta) y la revisión de mensajes.
- Detector (`src/riesgo.js`): ahora reconoce el trato de "tú" (transfieras, no le digas, dime el código...). "Familiar en apuros o con número nuevo + dinero" es alto aunque no haya urgencia. Las frases seguras ("no necesita pagar") se quitan del texto antes de buscar señales.
- Textos con tildes y sin género fijo; las alertas dicen quién llamó a quién ("alguien llamó a Rosa haciéndose pasar por Nico").

- `npm run red`: servidor abierto al Wi-Fi para probar en celulares. El firewall de Windows ya permite Node (perfil Público).
- Sin HTTPS no existe `crypto.subtle`: el PIN usa un hash simple de respaldo (`public/app.js`).
- Mejoras para adultos mayores en `public/app.js`: baja sola al número y al resultado, cuenta regresiva de 2 min, resultado en palabras ("Cuidado: parece una estafa"), botones bloqueados mientras cargan, mensajes si falla la red, avisos que solo se redibujan si cambian.
- Plan de Firebase en `docs/PLAN-FIREBASE.md`; plan de app Android (aviso con números no guardados) en `docs/PLAN-ANDROID.md`.
- Rosa ahora elige "¿Quién dice ser?" y ve 3 formas de comprobarlo, en este orden (pedido de Axel): 1) verificar con el teléfono del familiar, 2) palabra de la familia, 3) cortar y llamar al número de siempre (enlace `tel:`, marcada como la más segura).
- Si un familiar nunca abrió la app (`usaLaApp`, se marca al consultar `/api/pendientes`), la opción 1 le advierte a Rosa que probablemente no le llegue el aviso.
- Hoy Nico solo ve el pedido con la app abierta (no hay push). El aviso por pasos (push → SMS con enlace → llamada automática → familia; WhatsApp más adelante) está en `docs/PLAN-FIREBASE.md`.
- Verificación: "dígale a quien la llama" y aviso de "si dice que perdió su celular, eso no lo confirma".
- "¿Es una estafa?" ahora es de preguntas Sí/No (`PREGUNTAS` y `analizar({texto, marcadas})` en `src/riesgo.js`); escribir queda en "Prefiero escribirlo".
- Familiares (Nico, Camila) guardan su número de siempre y la palabra de la familia en "Preparar la ayuda para la familia". Los números de la demo son ficticios.

## Hecho (2026-11-24)

- Etapa 2, pasos 2 y 3 del plan, en `firebase/` (independiente de la raíz): reglas de seguridad, lógica sobre Firestore y funciones, con 29 pruebas en el emulador (`cd firebase && npm install && npm test`; necesita Java). Detalle y decisiones en el final de `docs/PLAN-FIREBASE.md`.
- La app web actual sigue usando `src/server.js` (sin Firebase). Falta el paso 5 (cambiar `fetch('/api/...')` por el SDK).
- Si se vuelve a tocar el login: un intento previo de cuentas con token y `datos.json` se descartó a favor de Firebase Auth (estaba en la rama local `respaldo-cuentas-y-sesiones`, no subida).

## Firebase (2026-11-25)

- Proyecto creado por Axel: ID `alo-seguro`, plan Blaze con presupuesto de 10.000 CLP (solo avisa, no corta el gasto), Authentication por teléfono habilitado con SMS solo a Chile y dos números de prueba (borrarlos antes de usar con familia real), app web `alo-seguro-web` registrada. `firebase/.firebaserc` apunta a ese proyecto.
- Firestore está en Santiago (`southamerica-west1`). Reglas e índices ya publicados (2026-11-25). Funciones: Node 20 fue retirado por Google el 2026-10-30, el proyecto ahora usa `nodejs22` (`firebase/firebase.json`, `functions/package.json`); Las 8 funciones están publicadas (2026-11-25): 7 en Santiago y `vencerVerificaciones` en `southamerica-east1` (Cloud Scheduler no existe en west1). Quedó una copia vieja e inerte de `vencerVerificaciones` en west1 (el CLI no la puede borrar porque falla al borrar su reloj); se borra a mano en Cloud Run si se quiere. Falta mirar los registros de `vencerVerificaciones` en la consola: no se ha comprobado que corra bien.
- El `apiKey` de la app web es público por diseño, pero con el login por SMS se puede abusar: antes de publicar, restringir la clave por dominio en Google Cloud y activar App Check.

## Hecho (2026-11-28)

- Pasos 4 y 5 de `docs/PLAN-FIREBASE.md` hechos y probados **en emuladores** (no en la nube): la app usa un `backend` intercambiable (`public/backend-local.js` o `public/backend-firebase.js`; selector en `public/config.js`). `app.js` ya no hace `fetch` directo.
- `public/backend-firebase.js` es un **archivo generado** (esbuild) desde `firebase/web/backend-firebase.js` y se guarda en git. Regenerar con `cd firebase && npm run build:web` si cambian `firebase/web/`, `firebase/functions/src/textos.js` o `src/riesgo.js`.
- Para probar con Firebase real en tu PC: `npm start` y abrir `http://localhost:3000/?firebase=1` (`?local=1` vuelve al modo local). `?emulador=1` usa emuladores.
- `firebase/e2e/e2e.cjs` (`npm run e2e`, necesita Playwright y Java): 3 navegadores, login por teléfono, familia, invitación, verificación, alerta. Pasa limpio.
- Política de contenido (CSP) en `src/server.js` (`politicaCSP`) y en `firebase/firebase.json` (hosting): una prueba exige que sean idénticas. Permite `*.googleapis.com`, `*.cloudfunctions.net`, `*.run.app` y reCAPTCHA; `style-src` lleva `'unsafe-inline'` por reCAPTCHA.
- `public/config.js` lleva el `firebaseConfig` del proyecto (público por diseño; el repo es público).
- Pruebas: raíz 31 (`npm test`), `firebase/` 33 (`cd firebase && npm test`, necesita Java; ahora 44, ver abajo).

## Hecho (2026-11-28, noche)

- **Probado contra la nube real por Axel**: ingreso con número de prueba en `localhost` (`?firebase=1`) y en el sitio publicado, crear familia, invitar, unirse con código, verificación con final exitoso y final "No estoy hablando con...", alerta visible para toda la familia.
- **Hosting publicado: `https://alo-seguro.web.app`** (`npx firebase deploy --only hosting`, desde `firebase/`). El reCAPTCHA y la CSP funcionan en el sitio real. El navegador ofrece "Install" (PWA).
- La CLI no publica carpetas fuera de `firebase/`: un `predeploy` copia `public/` a `firebase/hosting/` (ignorado en git).
- Anotado para después: las alertas se acumulan para siempre (mostrar solo las recientes o permitir descartar); el pie de página dice "Prototipo de pruebas. Sin datos reales." (cambiar antes de usar con una familia real).

## Hecho (2026-11-28, avisos push)

- Paso 6 (avisos push) escrito y probado **sin entrega real**: funciones `registrarPush`/`quitarPush`, `crearVerificacion` avisa al familiar y `responderVerificacion` a la familia (solo alertas altas), todo con FCM inyectado. `firebase/web/messaging-sw.js` genera `public/firebase-messaging-sw.js` (`npm run build:web` genera ambos bundles; los dos se guardan en git).
- Tokens en `usuarios/{uid}.tokensPush` (solo los lee su dueño). `vapidKey` pública en `public/config.js`.
- Pruebas nuevas: `firebase/` 44 (`npm test`), `npm run e2e:push` (proceso de avisos) y `npm run e2e:avisos` (tarjeta en 4 estados). La entrega real NO está probada: falta publicar funciones y hosting y probar con un teléfono o navegador real.
- Para publicar: `cd firebase && npx firebase deploy --only functions` y luego `npx firebase deploy --only hosting`.

## Hecho (2026-11-29, diagnóstico de avisos push)

- **Probado por Axel contra la nube**: activar avisos funciona (queda el token en `usuarios/{uid}.tokensPush`) y la función envía: el registro de `crearVerificacion` muestra `{"evento":"push","aceptados":1,"rechazados":0}`. La notificación NO apareció en Windows en esa prueba.
- Causa probable: Google NO muestra la notificación si hay una pestaña de la app visible en ese navegador (se la pasa a la página con `onMessage`) y antes la página no hacía nada. Ahora la página la muestra si no tiene el foco (`escucharConLaAppAbierta` en `firebase/web/backend-firebase.js`). El formato del aviso está compartido en `firebase/web/aviso.js`.
- Chrome **no permite notificaciones en incógnito**: Camila (quien recibe) va en ventana normal y Rosa en incógnito.
- Botón nuevo "Probar un aviso ahora" en la tarjeta de avisos: muestra una notificación local (no pasa por Google) para separar "el navegador/Windows no la muestra" de "no llega".
- Sin probar con un navegador real: que el aviso se vea tras estos cambios, y la ruta de "app abierta sin foco" (el mensaje reenviado por el SDK).

## Hecho (2026-11-29, avisos push funcionando)

- **Verificado por Axel con el sitio publicado y la nube real (Chrome en Windows)**: (1) "Probar un aviso ahora" muestra la notificación, (2) con la pestaña de Camila abierta pero sin foco llega "Rosa está verificando una llamada", (3) con la pestaña cerrada también llega.
- Lo que bloqueaba la prueba era Windows: las notificaciones de Chrome estaban desactivadas en Configuración > Sistema > Notificaciones. Si alguien no recibe avisos, revisar eso primero, y que no esté el modo No molestar / Concentración.
- Todavía sin probar: tocar la notificación y que abra la app; el aviso de "alerta de estafa" a la familia; celulares reales (Android, iPhone instalada en pantalla de inicio).

## Hecho (2026-11-29, iPhone)

- **Verificado por Axel en un iPhone real** (app agregada a la pantalla de inicio desde Safari, ingresada como Camila, avisos activados): con la app cerrada llega la notificación "Rosa está verificando una llamada", al tocarla abre la app, se elige el número y en el PC de Rosa sale "Camila confirmó". El flujo completo funciona en un teléfono real.
- La notificación llegó **sin sonido**: en iPhone depende del interruptor de silencio, de Concentración/No molestar y de Ajustes > Notificaciones > Aló Seguro > Sonidos. Una PWA no puede saltarse el modo silencio ni hacer una alerta fuerte (eso exige app nativa con alertas críticas).

## Hecho (2026-11-29, preparación del piloto)

- **Rediseño completo** de la app (CSS nuevo, `public/iconos.css` generado por `firebase/scripts/generar-iconos-css.mjs`, tipografía en `public/fonts/`, `public/texto.js` para el tamaño de letra). Clases: `.logo` (marca del encabezado), `.persona`, `.panel-numero`, `.estado` (+ícono), `details.mas`, `.alertas`. La clase `.marca` es solo la casilla "Sí" de las preguntas.
- **Consentimiento** (`VERSION_CONSENTIMIENTO` en `firebase/functions/src/textos.js`), `aceptarCondiciones`, **`eliminarCuenta`** (botón "Borrar mis datos y salir") y **`limpiarAntiguos`** (90 días). Detalle en `firebase/README.md`.
- Páginas `public/ayuda.html` y `public/privacidad.html` (**borrador**: responsable y contacto "por definir"; no inventar ni poner el correo personal de Axel).
- `docs/PREGUNTAS-ABOGADO.md` (preguntas con su porqué y qué cambia) y `docs/PLAN-PILOTO.md` (checklist, guion, métricas, criterios de parada, borrador de consentimiento).
- Pruebas: raíz 33, `firebase/` 54 (`npm test`), más `npm run e2e`, `e2e:push`, `e2e:avisos` y `e2e:texto` (esta última encontró y arregló un desborde de la cuadrícula de números en pantallas de 320 px).
- **Falta publicar** funciones (`aceptarCondiciones`, `eliminarCuenta`, `limpiarAntiguos` son nuevas) y hosting. Hasta publicar las funciones, quien ingrese en el sitio publicado con la versión nueva verá errores al crear familia, porque la versión vieja de las funciones no pide ni guarda el consentimiento (publicar funciones ANTES que el hosting).

## Pendientes

- **Etapa 1**: probar con celulares reales en la casa (`npm run red`), idealmente con una persona mayor de verdad, y anotar qué le cuesta.
- **Etapa 2**: seguir `docs/PLAN-FIREBASE.md`. Proyecto, reglas y funciones ya publicados (2026-11-25). Pasos 2 a 5 listos y probados en emulador; falta probar el ingreso contra la nube (ver abajo) y publicar el sitio.
- **Probar en celulares** el sitio `https://alo-seguro.web.app` con dos dispositivos (uno por persona), instalarlo con "Agregar a la pantalla de inicio" y anotar qué cuesta. En iPhone solo funciona instalada desde Safari.
- Antes de usar con familia real (ver `docs/PLAN-PILOTO.md`, sección 3): borrar los números de prueba, restringir la clave por dominio, activar App Check, respuestas del bloque A del abogado, completar responsable y contacto en la página de privacidad.
- **Probar los avisos push en celulares reales** (en Chrome de escritorio ya funcionan). Android: Chrome, instalar la app. iPhone: solo con la app agregada a la pantalla de inicio (iOS 16.4+). Si no llegan: ver Windows/No molestar (escritorio), registros de `crearVerificacion` y que la API de Firebase Cloud Messaging V1 esté habilitada.
- Escalamiento por SMS/llamada si el familiar no responde ni tiene la app (paso 7).
- Probar el detector con más mensajes reales de estafas en Chile (WhatsApp, "su cuenta será bloqueada", encomiendas retenidas).
- Huella/rostro en vez del PIN y telefonía (revisión legal).

## Hecho (2026-11-29, ícono)

- Nuevo ícono: auricular blanco con insignia de visto verde sobre azul marino (#14305A). Archivos: `public/icon.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` (con margen seguro), `apple-touch-icon.png`, y el SVG del encabezado en `public/index.html`. Caché del service worker: `alo-seguro-v7`. Falta publicar el hosting.
