# Plan del piloto con la familia

Objetivo: comprobar, con personas reales y sin riesgo, si Aló Seguro **se entiende y se usa** cuando alguien recibe una
llamada rara, y descubrir qué le cuesta a una persona mayor antes de abrirlo a nadie más.

**No es una prueba técnica.** Eso ya se hizo (ver `CLAUDE.md`). Es una prueba de **comprensión, confianza y hábito**.

## 1. Qué se quiere aprender

1. ¿Una persona mayor, con la app instalada, la abre y la usa **sola** cuando algo le parece raro?
2. ¿Entiende el número, el aviso y qué hacer si "no se confirma"?
3. ¿Al familiar **le llega el aviso a tiempo** y lo atiende? (tiempo, sonido, instalación)
4. ¿Qué pasa si el familiar no responde? ¿La persona mayor corta y llama, como se le indica?
5. ¿Genera una **falsa sensación de seguridad**? (el riesgo principal del producto)
6. ¿Qué parte molesta, asusta o se olvida?

## 2. Quiénes participan

- **Entre 3 y 5 personas** de tu familia, **todas mayores de 18 años**: al menos **1 adulto mayor** que recibe las
  llamadas y **2 familiares** que confirman. Idealmente un segundo adulto mayor.
- Cada uno con **su propio teléfono**. Anotar la marca y el sistema (iPhone o Android).
- Todos **aceptan participar**, tras entender qué se guarda (sección 4).
- Una persona de la familia **administra** el piloto (crea la familia e invita). Puede ser quien lo desarrolla.

## 3. Lista para empezar (qué falta)

Estado al 29 de noviembre de 2026. **No se debe partir con personas reales hasta que lo marcado "Pendiente" en
seguridad y consentimiento esté resuelto.**

### Técnico

| Qué | Estado |
|---|---|
| Flujo completo (pedir, avisar, confirmar, alerta a la familia) | **Hecho.** Probado en la nube con Chrome (Windows) y un iPhone. |
| Avisos push | **Hecho** en Chrome (Windows) y iPhone instalado. **Pendiente:** probar en Android. |
| Consentimiento obligatorio, "Borrar mis datos", borrado automático a 90 días, páginas de privacidad y de ayuda | **Código listo.** Falta **publicarlo** (funciones y sitio) y probarlo en la nube. |
| Diseño pensado para personas mayores (letra legible, modo oscuro, tamaño de letra, botones grandes) | **Hecho.** Falta que lo vea una persona mayor real. |
| Borrar los 2 números de prueba de Firebase | **Pendiente** (hacerlo justo antes de invitar a la familia; desde ahí los SMS son reales y se cobran). |
| Restringir la clave de la app por dominio | **Pendiente** (consola de Google Cloud). |
| Activar App Check | **Pendiente** (también reduce el desafío de imágenes del reCAPTCHA, que molestará a una persona mayor). |
| Presupuesto con aviso por correo | **Hecho** (10.000 CLP; solo avisa, no corta). Revisar los primeros días. |
| Copia de seguridad de la base de datos | **Pendiente de decidir.** En el piloto el riesgo es bajo; basta un respaldo manual semanal. |

### Legal (ver `docs/PREGUNTAS-ABOGADO.md`)

| Qué | Estado |
|---|---|
| Política de privacidad y condiciones | **Borrador** en la app. Faltan responsable y contacto, y la revisión de un abogado. |
| Respuestas del bloque A del abogado | **Pendiente.** |
| Hoja de consentimiento impresa | **Borrador** abajo (sección 4). |

### Operación

| Qué | Estado |
|---|---|
| Lista de participantes, teléfonos y roles | Pendiente |
| Guion del simulacro y hoja de observación | Abajo (secciones 5 y 6) |
| Quién da soporte y cómo se le llama | Pendiente |

## 4. Consentimiento informado (borrador para revisar con el abogado)

Cada participante recibe y firma una hoja **antes** de crear su cuenta. Además, la app pide aceptar las condiciones al
ingresar (queda registrada la versión y la fecha).

> **Participación en el piloto de Aló Seguro**
>
> Aló Seguro es una aplicación en prueba que ayuda a comprobar si quien llama por teléfono y dice ser un familiar lo es
> de verdad. Usted es libre de participar o dejar de hacerlo en cualquier momento.
>
> **Qué guardamos:** su nombre, su número de teléfono, a qué familia pertenece, las verificaciones que haga o reciba, y los
> avisos de la familia. **No** escuchamos sus llamadas, no leemos sus mensajes ni vemos sus contactos.
>
> **Quién lo ve:** su familia ve su nombre y su teléfono. Cada verificación la ven solo las dos personas que participan.
> La persona que administra el servicio puede ver los datos solo por razones técnicas.
>
> **Cuánto tiempo:** las verificaciones y los avisos se borran solos a los 90 días. Puede **borrar todos sus datos cuando
> quiera** desde la aplicación («Más opciones», «Mi cuenta»), o pedírselo a [persona de contacto].
>
> **Importante:** Aló Seguro es una ayuda, **no una garantía**. Ante cualquier duda, corte y llame usted a su familiar al
> número de siempre. Nunca transfiera dinero ni entregue claves ni códigos por teléfono.
>
> Declaro que soy mayor de 18 años, que entendí lo anterior y que acepto participar.
>
> Nombre: ______________________  Fecha: ____________  Firma: ______________________

## 5. Cómo se hace (guion)

### Semana 0. Preparación (quien administra)

1. Resolver los pendientes de la sección 3 (seguridad y consentimiento).
2. Imprimir la hoja de consentimiento y la guía de `public/ayuda.html` (tiene letra grande).
3. Revisar que la app esté publicada y que cada teléfono tenga conexión.

### Día 1. Instalación en persona (30 a 40 minutos por persona)

Siempre **en persona y con el teléfono de cada uno**:

1. Explicar con palabras simples qué hace y qué **no** hace la app. Entregar la hoja y resolver dudas. Firma.
2. **Instalar:** en iPhone, Safari, «Compartir» y «Agregar a inicio de pantalla» (y abrirla desde ese ícono). En Android,
   Chrome y «Instalar app».
3. Ingresar con el número y el código por SMS. Aceptar las condiciones.
4. Crear la familia (quien administra) y **unir a los demás con el código de invitación** (un código por persona).
5. Los **familiares**: guardar su número de siempre, elegir la palabra de la familia (en persona, no por mensaje) y **activar
   los avisos** con "Probar un aviso ahora". Comprobar que suena. En iPhone, revisar el interruptor de silencio.
6. Los **adultos mayores**: practicar una vez con alguien al lado. Dejarles la guía impresa.

### Semanas 1 a 3. Uso y simulacros

- **Tres simulacros**, uno por semana, sin avisar la hora. Un familiar llama a la persona mayor, **dice ser otro familiar**,
  inventa una emergencia y pide una transferencia. No se usa dinero real y no se piden claves reales.
  Se observa, sin ayudar, qué hace la persona.
- Entre simulacros, que la familia use el aviso normalmente y cuente qué pasó.
- Cada vez que se use "de verdad", anotar qué ocurrió (hoja de observación).

### Semana 3. Cierre

1. Reunión con cada participante (10 a 15 minutos): qué le gustó, qué le costó, qué cambiaría, si la usaría de verdad.
2. Decidir: continuar, ajustar o detener. Si alguien quiere salir, **borrar sus datos en el momento**.

## 6. Qué anotar y medir

Por cada simulacro o uso real (hoja de observación):

| Medida | Cómo |
|---|---|
| ¿Abrió la app sola? | Sí o no; cuánto tardó desde que sonó el teléfono |
| ¿Eligió a la persona correcta y entendió el número? | Sí o no |
| Tiempo hasta confirmar o hasta cortar | Segundos |
| ¿Le llegó el aviso al familiar? ¿Sonó? ¿En cuánto tiempo? | Sí o no; segundos |
| ¿Qué hizo cuando no se confirmó? | Cortó y llamó / siguió hablando / otra cosa |
| ¿Transfirió o dio un dato aunque la app no confirmara? | **Si ocurre una vez, es una alarma.** |
| Qué dudas o confusiones hubo, con sus palabras | Texto libre |
| ¿Se sintió más segura o confiada de lo que corresponde? | Observación |
| Problemas técnicos | Texto libre, con hora |

**Qué sería un buen resultado:** la persona abre la app sola en la mayoría de los simulacros, **corta y llama** cuando no se
confirma, y el aviso llega al familiar en menos de unos 20 segundos.

## 7. Cuándo detener el piloto

Detener y revisar si ocurre cualquiera de estas:

- Alguien **transfiere dinero o entrega un dato** pese a que la app no confirmó.
- Un **incidente con datos** (por ejemplo, alguien ve lo que no debería).
- Una persona mayor queda **asustada o estresada** por la app.
- Un participante quiere salir: se detiene **para esa persona**, y sus datos se borran de inmediato.
- Gastos inesperados (aviso del presupuesto).

## 8. Límites que hay que decir a la familia desde el día 1

- **No escucha las llamadas:** no avisa sola. La persona (o su familia) debe abrir la app cuando algo le parezca raro.
- **No es una garantía.** Lo más seguro siempre es **cortar y llamar usted** al número de siempre.
- Si quien llama dice que **perdió su celular** o que **no puede tocar el número**, eso **no confirma nada**.
- Un familiar solo recibe el aviso si **tiene los avisos activados** y el teléfono con conexión. En **iPhone** hay que instalar
  la app y a veces el aviso llega **sin sonido** (depende del modo silencio).
- Es un **prototipo**: puede fallar o cambiar.

## 9. Riesgos conocidos

| Riesgo | Qué lo reduce |
|---|---|
| Falsa sensación de seguridad | Textos que insisten en cortar y llamar; los simulacros miden este punto |
| Un delincuente con acceso al teléfono del familiar | PIN para abrir el aviso; avisos solo a cuentas de la familia; en el futuro, huella o rostro |
| Aviso que no llega (silencio, sin conexión, iPhone sin instalar) | "Probar un aviso", instrucciones de instalación y la opción "cortar y llamar" siempre visible |
| El desafío de imágenes del reCAPTCHA confunde a una persona mayor | El piloto se instala **en persona**; después, App Check |
| Abuso de SMS desde fuera | SMS solo a Chile, límite diario, presupuesto con aviso; falta restringir la clave y App Check |
| Datos de personas vulnerables | Consentimiento, borrado a pedido y a 90 días, acceso separado por familia, revisión legal |

## 10. Después del piloto

Con los resultados, decidir en este orden:

1. ¿Se entiende? Ajustar textos y pantallas.
2. ¿Llega el aviso? Si no, el siguiente paso es el escalamiento por SMS o llamada para quien no tiene la app (ver
   `docs/PLAN-FIREBASE.md`).
3. ¿Se usaría de verdad? Ese resultado, junto con las respuestas del abogado, decide si se ofrece a municipalidades o bancos.
