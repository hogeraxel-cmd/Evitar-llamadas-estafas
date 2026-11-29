# Preguntas para el abogado: Aló Seguro

Documento para preparar la reunión con un abogado chileno (idealmente con experiencia en datos personales y
tecnología). Cada pregunta trae **por qué la hacemos** y **qué cambia en la app según la respuesta**, para que
la consulta sirva para decidir y no solo para opinar.

> **Aviso:** quien redactó esto no es abogado. Las leyes mencionadas son las que creemos relevantes; **el abogado
> debe confirmar cuáles aplican y qué dicen hoy**. Hay datos que no pudimos verificar en el texto oficial.

## Cómo usarlo

1. Lleve la sección **1** (qué es y qué datos maneja) como resumen de una página.
2. Parta por el **bloque A**: sin esas respuestas no conviene empezar el piloto con la familia.
3. Pida al final los **documentos de la sección 4**.

---

## 1. Resumen del producto (para entregar al abogado)

**Qué es.** Una aplicación web instalable (PWA) que ayuda a adultos mayores a comprobar si quien los llama y dice ser
un familiar lo es de verdad. La persona toca el nombre del familiar; al teléfono real del familiar le llega un aviso con
un número para confirmar, y si no es él, se avisa a toda la familia. Hoy es un **piloto con la propia familia del
desarrollador**, gratuito, sin fines comerciales todavía.

**Qué NO hace.** No accede a las llamadas, ni a mensajes, contactos, micrófono, cámara ni ubicación. No graba ni
transcribe. El detector "¿Fue una estafa?" funciona **dentro del teléfono**: lo que la persona toca o escribe no se
envía ni se guarda.

**Quiénes participan.** Una "familia" (grupo cerrado, por invitación): quien la crea (administrador), el adulto mayor
y otros familiares. Solo mayores de 18 años.

### Datos que se tratan

| Dato | Para qué | Quién lo ve | Cuánto se guarda |
|---|---|---|---|
| Número de teléfono | Ingresar con código por SMS; que la familia pueda llamar a esa persona ("número de siempre") | La persona y su familia | Mientras exista la cuenta |
| Nombre (y parentesco, ej. "Rosa (abuela)") y rol (adulto mayor / familiar) | Identificar a cada persona | Su familia | Mientras exista la cuenta |
| Nombre de la familia; quién es administrador | Organizar el grupo | Su familia | Mientras exista la familia |
| "Palabra de la familia" (clave de seguridad) | Segunda forma de comprobar a un familiar | Su familia | Mientras exista |
| Verificaciones: quién pidió, a quién, número, resultado, hora | Funcionamiento central | Solo las 2 personas que participan | **90 días**, luego se borran solas |
| Alertas de la familia (texto que nombra a las personas) | Avisar de un intento de estafa | Su familia | **90 días**, luego se borran solas |
| Identificador del teléfono para notificaciones (token) | Enviar avisos aunque la app esté cerrada | Solo su dueño | Hasta que desactive los avisos o borre la cuenta |
| Versión de las condiciones aceptadas y fecha | Prueba de consentimiento | Su dueño | Mientras exista la cuenta |
| Registros técnicos de las funciones (sin datos personales) | Seguridad y diagnóstico | Quien administra el servicio | Según el proveedor |

### Proveedores y ubicación

Todo corre sobre **Google (Firebase)**: autenticación por SMS, base de datos (Firestore, **Santiago**), funciones
(Santiago y São Paulo), mensajería de notificaciones, reCAPTCHA (anti-abuso) y alojamiento de la página. Google puede
procesar datos fuera de Chile. El desarrollador puede ver los datos en la consola, **solo por razones técnicas**.

### Controles que ya existen

Acceso separado por familia; solo las funciones del servidor escriben datos; invitaciones de un solo uso que vencen en
24 horas; límite de intentos para adivinar códigos; consentimiento obligatorio y versionado; **botón "Borrar mis datos y
salir"** que elimina cuenta, perfil, verificaciones y alertas de esa persona; borrado automático a 90 días.

### Planes futuros (por eso preguntamos desde ya)

1. Venta o convenio con **municipalidades** (estadísticas agregadas de estafas a adultos mayores de su comuna).
2. Venta a **bancos o cooperativas** como beneficio para clientes mayores.
3. Un **asistente que atiende llamadas de desconocidos** (desvío de llamadas, posible transcripción): hoy **no existe**,
   está en pausa hasta tener estas respuestas.

---

## 2. Preguntas

Prioridad: **A** = antes del piloto familiar · **B** = antes de abrirlo a más gente o cobrar · **C** = antes de retomar la
telefonía · **D** = operación del piloto.

### Bloque A. Antes del piloto con la familia

**A1. ¿Me aplica la ley de datos personales en un piloto con mi propia familia?** ¿O rige una excepción por tratamiento
de carácter personal o doméstico, dado que yo opero la plataforma y puedo ver los datos?
- *Por qué:* decide cuánto de lo demás hay que cumplir ya. Si opero un servicio que guarda datos de personas, podría ser
  "responsable" aunque sea gratis y entre familiares.
- *Qué cambia:* si no aplica, bastan avisos simples. Si aplica, hay que cumplir las respuestas de A2 a A9.

**A2. Si aplica, ¿soy "responsable" o "encargado" del tratamiento, y cuál es la base de licitud de cada dato?**
- *Por qué:* determina mis obligaciones y quién responde ante un reclamo.
- *Qué cambia:* los textos de la política de privacidad y los contratos.

**A3. ¿Es válido el consentimiento que pido hoy?** Se obtiene con una pantalla en lenguaje simple y una casilla
("Entiendo y acepto…, soy mayor de 18 años"), y queda registrado con versión y fecha. ¿Debe ser expreso, previo,
informado y por escrito? ¿Necesito algo adicional para las personas mayores?
- *Por qué:* es la base de todo el piloto. Si el formato no basta, hay que cambiarlo.
- *Qué cambia:* la pantalla "Antes de empezar" y un posible formulario firmado en papel.

**A4. Adultos mayores que no manejan la app o con deterioro cognitivo:** ¿puede un hijo aceptar por ellos? ¿Se necesita
poder, representación o autorización escrita? ¿Cómo documento que la persona entendió?
- *Por qué:* en la práctica muchos hijos configurarán la app "para" sus padres. Ingresan con el teléfono de la madre.
- *Qué cambia:* si solo vale el consentimiento de la propia persona, la app debe pedirlo en su pantalla y yo debo
  documentarlo en persona. Si hay una persona representada, se necesita otro camino.

**A5. Menores de edad:** el producto dice "solo mayores de 18". ¿Es suficiente una casilla? ¿Qué pasa si un nieto
menor usa el teléfono de un adulto?
- *Por qué:* el régimen de datos de menores es más estricto.
- *Qué cambia:* cómo se declara y verifica la edad.

**A6. Datos entre miembros de la familia:** cada persona ve el nombre y teléfono de las demás, y las alertas mencionan
nombres. ¿Basta el consentimiento individual de cada una? ¿Hace falta una autorización específica para compartir el
número con la familia?
- *Por qué:* es comunicación de datos entre personas distintas.
- *Qué cambia:* la redacción de las condiciones y si el número es opcional.

**A7. Información al titular:** ¿qué debe decir como mínimo la política de privacidad, y está bien el borrador
(`public/privacidad.html`)? ¿Qué datos del responsable y de contacto hay que publicar?
- *Por qué:* hoy esos datos están como "por definir" en la página.
- *Qué cambia:* el texto final y el consentimiento.

**A8. Derechos de las personas** (acceso, rectificación, supresión, oposición, portabilidad): ¿plazos, forma de ejercerlos
y qué debo conservar aunque pidan borrar? ¿Basta el botón "Borrar mis datos y salir"? ¿Es razonable borrar
verificaciones y alertas a los 90 días? ¿Debo poder entregar una copia de sus datos?
- *Por qué:* hoy borra todo lo de la persona sin conservar nada; quizá hay deberes de conservación o de entrega.
- *Qué cambia:* el plazo de retención, un botón de "Descargar mis datos" o un correo de contacto.

**A9. Proveedores extranjeros (Google/Firebase):** ¿qué debo documentar por usar un proveedor fuera de Chile?
¿Basta aceptar los términos de Google o hace falta un contrato de encargo propio? ¿Debe informarse al usuario?
- *Por qué:* hay transferencia internacional (por ejemplo, los SMS y las notificaciones).
- *Qué cambia:* la política de privacidad y la elección de regiones.

**A10. Seguridad y brechas:** ¿qué medidas mínimas y qué registro debo llevar? Ante una filtración, ¿a quién y en qué
plazo se avisa (personas y autoridad)? ¿Está operativa la Agencia de Protección de Datos?
- *Por qué:* hay datos de personas vulnerables y con teléfono.
- *Qué cambia:* un protocolo escrito de incidentes y alertas de monitoreo.

**A11. Términos y condiciones y Ley del Consumidor:** ¿aplica la ley de consumo a un servicio gratuito de piloto? ¿Es
válida una cláusula que diga "es una ayuda, no una garantía" frente a adultos mayores? ¿Cómo evito cláusulas abusivas y
publicidad engañosa (frases como "protege" o "evita estafas")?
- *Por qué:* la gente podría confiar en la app y bajar la guardia.
- *Qué cambia:* los textos de la app, la portada y la guía "Cómo usarla".

**A12. Responsabilidad si algo sale mal:** si Rosa transfiere dinero después de un "verificado" (por ejemplo, porque un
delincuente tenía el teléfono de su nieto), ¿qué responsabilidad civil o penal podría tener el desarrollador? ¿Conviene
un seguro?
- *Por qué:* el producto trata de prevenir pérdidas económicas; un fallo puede causar un daño.
- *Qué cambia:* advertencias visibles ("si dice que perdió el celular, eso no lo confirma"), el piloto más acotado.

**A13. Estado actual de la Ley 21.719:** ¿se pospuso su entrada en vigor? ¿Qué rige mientras tanto (Ley 19.628)?
- *Por qué:* leímos fechas distintas (1 de diciembre de 2026, con un proyecto para postergarla).
- *Qué cambia:* qué obligaciones aplican en el piloto.

### Bloque B. Antes de abrirlo a más gente o de cobrar

**B1. Forma jurídica:** ¿persona natural con inicio de actividades o sociedad (SpA)? ¿Qué conviene antes de cobrar o
firmar con una municipalidad o un banco?
- *Por qué:* quién firma y quién responde.
- *Qué cambia:* los datos del responsable en la política.

**B2. Propiedad intelectual:** ¿está disponible la marca "Aló Seguro" en INAPI? ¿Qué licencia pongo al código, que hoy
está en un repositorio público? ¿Hay algo que cumplir por las librerías usadas (ej. la tipografía Atkinson Hyperlegible
con licencia abierta OFL)?
- *Por qué:* evitar conflictos con la marca y con terceros.
- *Qué cambia:* hacer privado el repositorio, añadir una licencia o cambiar el nombre.

**B3. Cobro a familias:** boleta o factura, contrato de adhesión, retracto, suscripción recurrente, cambios de precio.
- *Qué cambia:* los términos y el flujo de pago.

**B4. Municipalidades:** ¿cómo se contrata legalmente (compra ágil, trato directo, licitación; Ley 19.886)? ¿Quién es
responsable de los datos (la municipalidad) y quién encargado (yo)? ¿Qué contrato de tratamiento firmo? ¿Pueden pedirme
listas de adultos mayores? ¿Qué se considera "anónimo" para las estadísticas por sector (hoy: mínimo 10 personas por
grupo)? ¿Aplica transparencia (Ley 20.285)?
- *Por qué:* es el segundo cliente que imaginamos y hay datos de personas mayores.
- *Qué cambia:* la arquitectura de la vista municipal (solo agregados) y los contratos.

**B5. Bancos:** ¿qué debo cumplir para ser su proveedor (CMF, externalización de servicios, RAN 20-7; Ley 21.521; Ley
20.009)? ¿Qué pasa con el secreto bancario si el banco comparte datos de clientes?
- *Qué cambia:* auditorías, seguros, cláusulas de subcontratistas.

**B6. Evaluación de impacto, delegado de protección de datos y registro de actividades:** ¿son obligatorios para este
tipo de servicio (personas vulnerables, a escala)? ¿Desde qué umbral?
- *Qué cambia:* documentos y responsables a designar.

**B7. Decisiones automatizadas:** el detector de señales de estafa y la verificación, ¿se consideran decisiones
automatizadas con efectos sobre la persona? ¿Hay un derecho a intervención humana?
- *Qué cambia:* cómo se explican los resultados ("lo que nos hizo dudar") y la opción de llamar a la familia.

**B8. Accesibilidad:** ¿qué exige la normativa de inclusión (Ley 20.422) a un servicio digital pensado para adultos
mayores y personas con discapacidad?
- *Qué cambia:* ajustes de diseño y una declaración de accesibilidad.

**B9. Requerimientos de autoridades:** si la PDI o la Fiscalía piden datos de una familia, ¿qué debo exigir y cómo
responder? ¿Conviene ofrecer a la persona una forma de exportar las alertas como evidencia para denunciar?
- *Qué cambia:* un procedimiento y quizá una función de exportación.

**B10. Ciberseguridad (Ley 21.663):** ¿me alcanzan las obligaciones del marco de ciberseguridad o de reporte de
incidentes?
- *Qué cambia:* si hay que reportar a la autoridad.

**B11. Notificaciones y mensajes:** los SMS de ingreso y las notificaciones, ¿requieren consentimiento específico o
caen en reglas de comunicaciones comerciales? (No son publicitarios).
- *Qué cambia:* el aviso al activar las notificaciones.

**B12. Almacenamiento en el dispositivo:** la app guarda datos en el propio teléfono (sesión, PIN, preferencias). ¿Debe
informarse o pedir consentimiento?
- *Qué cambia:* una línea en la política.

### Bloque C. Antes de retomar el asistente de llamadas (hoy en pausa)

**C1. Desvío de llamadas y número virtual:** ¿qué autorización exige Subtel (Ley 18.168, servicios complementarios, Ley
21.729 de registro de usuarios)? ¿Basta un proveedor ya autorizado?
- *Por qué:* hoy no sabemos si se necesita autorización propia.

**C2. Atender y transcribir llamadas de terceros:** el Código Penal (art. 161-A) y la Constitución protegen las
comunicaciones privadas. La interpretación dominante sanciona a terceros ajenos a la conversación, pero hay opiniones
contrarias. ¿Un asistente que contesta por el titular es un participante o un tercero? ¿Qué aviso debe oír quien llama
y basta con eso?
- *Qué cambia:* si el producto es viable, o solo con transcripción sin audio, o no.

**C3. Datos de quien llama:** la transcripción incluye datos de un tercero. ¿Qué derechos tiene y cómo se informan?

**C4. Llamadas de emergencia, contactos y falsos positivos:** ¿hay obligaciones al interceptar o desviar llamadas?
¿Qué responsabilidad hay si se bloquea una llamada legítima (por ejemplo, del médico)?

### Bloque D. Operación del piloto con la familia

**D1. Documento de consentimiento:** ¿conviene una hoja firmada, o basta el consentimiento registrado en la app? ¿Me puede
entregar una plantilla (hay un borrador en `docs/PLAN-PILOTO.md`)?

**D2. Retiro del consentimiento:** ¿qué procedimiento debo ofrecer y en qué plazo debo cumplirlo?

**D3. Uso de los resultados del piloto:** ¿puedo usar datos agregados o anonimizados del piloto para mejorar el
producto, o para mostrar resultados a municipalidades y bancos? ¿Requiere consentimiento adicional?

**D4. Testimonios y observación:** durante el piloto observaremos cómo usan la app y tomaremos notas. ¿Necesito consentimiento
para anotar, grabar o citar a las personas (incluso entre familiares)?

---

## 3. Qué queremos decidir al salir de la reunión

1. ¿**Se puede empezar el piloto familiar** ya, con qué condiciones mínimas?
2. ¿Qué texto final lleva la **política de privacidad** y quién aparece como responsable?
3. ¿Cuál es el **formato válido del consentimiento** (incluido el de personas mayores)?
4. ¿Qué **plazo de retención** y qué mecanismo de **borrado y descarga** hay que ofrecer?
5. ¿Qué hacer con **proveedores extranjeros** y con el **protocolo de brechas**?
6. ¿Qué **forma jurídica** conviene antes de tocar a una municipalidad o a un banco?
7. ¿Está **viable el asistente de llamadas** y bajo qué condiciones?

## 4. Documentos que conviene pedir al abogado

- Política de privacidad definitiva (reemplaza el borrador de `public/privacidad.html`).
- Términos y condiciones de uso.
- Formulario de consentimiento informado, versión impresa para el piloto.
- Protocolo de respuesta a incidentes y brechas.
- Registro de actividades de tratamiento, y evaluación de impacto si corresponde.
- Modelo de contrato de encargo de tratamiento (municipalidades y bancos).
- Informe breve sobre la telefonía (C1 a C4).

## 5. Qué hay que cambiar en la app según lo que responda

| Si el abogado dice… | Cambiar |
|---|---|
| Se necesita consentimiento por escrito o con representante | Pantalla "Antes de empezar" y hoja impresa del piloto |
| Hay que ofrecer descarga de datos | Nueva función "Descargar mis datos" |
| La retención debe ser otra | `DIAS_RETENCION` en `firebase/functions/src/logica.js` y los 90 días de la página de privacidad (una prueba los mantiene iguales) |
| Cambia el texto del consentimiento | Subir `VERSION_CONSENTIMIENTO` en `firebase/functions/src/textos.js`: todos deberán aceptar de nuevo |
| El responsable es una empresa | Completar los datos de la página de privacidad |
| Se pide más que "mayor de 18" | Verificación de edad al ingresar |
