# Etapa 2: Firebase (reglas, funciones y pruebas)

Pasos 2 y 3 de `../docs/PLAN-FIREBASE.md`. Esta carpeta es independiente de la app actual
(la raíz sigue sin dependencias y `npm test` allá no la toca, salvo una prueba que lee `firebase.json`).

```bash
cd firebase
npm install
npm test          # levanta el emulador de Firestore, corre 54 pruebas y lo apaga
npm run build:web # empaqueta la app web para Firebase en ../public/backend-firebase.js
npm run e2e       # 3 navegadores contra los emuladores (login, familia, verificacion); necesita Playwright
npm run e2e:push  # el proceso de avisos push recibe un mensaje y pide mostrar la notificacion correcta
npm run e2e:avisos # la tarjeta "Avisos en este telefono" en sus 4 estados
npm run e2e:texto  # con la letra "muy grande" y en 320 px nada se sale de la pantalla
```

Necesita Java (para el emulador) y Node 20+. No hace falta cuenta ni proyecto de Firebase: usa el proyecto de prueba `demo-alo-seguro`.

## Qué hay

- `firestore.rules`: el celular solo lee; todo lo que escribe cambia por funciones.
- `functions/src/logica.js`: la lógica de `../src/verificacion.js` sobre Firestore (familias, invitaciones, verificaciones, alertas, vencimiento).
- `functions/index.js`: las funciones que la app llamará y la tarea que vence verificaciones cada minuto.
- `test/reglas.test.js` (reglas) y `test/logica.test.js` (lógica), ambos contra el emulador.

## La app web con Firebase

La app (`../public`) habla con sus datos a través de un `backend`: `backend-local.js` (el servidor de siempre, sin login) o `backend-firebase.js` (login por teléfono, Firestore y funciones). El segundo se **empaqueta** desde `web/backend-firebase.js` con `npm run build:web` y el resultado (`../public/backend-firebase.js`) **se guarda en git**, así que no hace falta compilar para usarlo. Hay que volver a compilar y subir el archivo si cambia `web/`, `functions/src/textos.js` o `../src/riesgo.js`.

- En tu computador: `npm start` (en la raíz) y abre `http://localhost:3000/?firebase=1` para usar tu proyecto real, o `?local=1` para volver al modo de siempre. Se recuerda la última elección.
- `?emulador=1` (solo en localhost, con los emuladores encendidos: `npm run emuladores`) usa un proyecto de prueba aparte, sin tocar la nube. Con los emuladores, el código de cada SMS aparece en `http://127.0.0.1:9099/emulator/v1/projects/demo-alo-seguro/verificationCodes`.
- En el sitio publicado (`*.web.app`) siempre usa Firebase.
- El detector de estafas corre en el teléfono: el texto de la llamada no se envía a ningún servidor.

Publicar la app en internet (HTTPS, necesario para probar en celulares): `npx firebase deploy --only hosting`.
Firebase solo publica carpetas dentro de `firebase/`, así que antes de publicar `scripts/preparar-hosting.mjs` (declarado como `predeploy`) copia `../public` a `firebase/hosting/` (no se guarda en git). Si cambió `web/`, ejecuta antes `npm run build:web`.
Las cabeceras de seguridad de esa publicación están en `firebase.json`; una prueba verifica que sean idénticas a las del servidor local.

## Avisos push (paso 6)

- Cada teléfono que activa los avisos guarda su token en `usuarios/{uid}.tokensPush` (máx. 5 por persona). Ese documento **solo lo lee su dueño**: la familia no ve los tokens de los demás (hay una prueba de reglas).
- Al **pedir una verificación**, la función `crearVerificacion` avisa al familiar. Solo la primera vez (si Rosa toca dos veces, no se vuelve a molestar). El aviso no incluye el número.
- Al **confirmarse una estafa** ("No estoy hablando con…"), suena el teléfono de toda la familia menos el de quien respondió. Las verificaciones confirmadas, equivocadas o vencidas **no** hacen sonar a nadie.
- Los mensajes son solo de **datos**; `firebase-messaging-sw.js` (generado desde `web/messaging-sw.js`) decide cómo mostrarlos, con `tag` para que el mismo pedido no suene dos veces y `TTL` de 120 s (un pedido vence a los 2 minutos).
- Si FCM falla o un token ya no existe, la verificación sigue igual y el token muerto se borra.
- Requiere la API **Firebase Cloud Messaging API (V1)** habilitada en el proyecto (suele venir activa) y la clave pública `vapidKey` en `../public/config.js`.
- En iPhone solo funciona con la app **agregada a la pantalla de inicio** (iOS 16.4 o más nuevo).

## Piloto: consentimiento, borrar datos y retención

- **Consentimiento:** `crearFamilia` y `unirse` exigen la versión vigente (`VERSION_CONSENTIMIENTO` en `functions/src/textos.js`) y la guardan en `usuarios/{uid}.consentimiento` con la fecha. Quien ya tenía cuenta la acepta con `aceptarCondiciones` al volver a entrar. **Si se cambia el texto, hay que subir la versión** y todos deberán aceptar de nuevo; una prueba exige que `public/privacidad.html` mencione la misma versión.
- **Borrar la cuenta (`eliminarCuenta`):** borra el perfil, los avisos, las verificaciones en que participó y las alertas que nacieron de ellas (mencionan nombres), las invitaciones que creó y la cuenta de acceso. Si era la última persona, desaparece la familia; si administraba y quedan otros, pasa a la más antigua. Se puede repetir si se interrumpe a medias.
- **Retención (`limpiarAntiguos`):** una vez al día (03:30, hora de Santiago) borra verificaciones y alertas de más de `DIAS_RETENCION` (90) días. Una prueba exige que la página de privacidad diga los mismos días.
- Las funciones nuevas hay que publicarlas: `npx firebase deploy --only functions` y `--only hosting`. Con `limpiarAntiguos` quedan 2 tareas programadas (Cloud Scheduler gratuito hasta 3 por cuenta).

## Aún no está

SMS o llamada automática si el familiar no responde ni tiene la app (paso 7). La entrega real de los avisos push no se ha probado: ver más arriba qué sí se probó. El ingreso con reCAPTCHA real y el hosting **no se han probado contra la nube**: los emuladores no cargan reCAPTCHA. La app web y el hosting no están publicados todavía.
