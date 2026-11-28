# Etapa 2: Firebase (reglas, funciones y pruebas)

Pasos 2 y 3 de `../docs/PLAN-FIREBASE.md`. Esta carpeta es independiente de la app actual
(la raíz sigue sin dependencias y `npm test` allá no la toca, salvo una prueba que lee `firebase.json`).

```bash
cd firebase
npm install
npm test          # levanta el emulador de Firestore, corre 33 pruebas y lo apaga
npm run build:web # empaqueta la app web para Firebase en ../public/backend-firebase.js
npm run e2e       # 3 navegadores contra los emuladores (login, familia, verificacion); necesita Playwright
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

## Aún no está

Push (paso 6) y SMS o llamada automática (paso 7). El ingreso con reCAPTCHA real y el hosting **no se han probado contra la nube**: los emuladores no cargan reCAPTCHA. La app web y el hosting no están publicados todavía.
