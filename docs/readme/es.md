<p align="center">
  <img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="64" height="64" alt="">
</p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>Una forma mejor de compartir contexto entre personas e IA</strong></p>
<p align="center">
  Sustituye los archivos de contexto dispersos por un único manual de producto vivo en Git.<br>
  Las personas lo leen en la aplicación en ejecución, los agentes de programación lo leen por MCP y las reglas importantes quedan protegidas frente a cambios accidentales.<br>
  Reglas de negocio, funciones, pantallas, código y pruebas, enlazados entre sí.
</p>
<p align="center">
  <a href="#empieza-en-tres-pasos"><img alt="Instalar Contexture" src="https://img.shields.io/badge/Instalar%20Contexture-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://contexture.tools/es/get-started/"><img alt="Documentación" src="https://img.shields.io/badge/Documentaci%C3%B3n-285DCD?style=for-the-badge" height="30"></a>
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Únete a Discord" src="https://img.shields.io/badge/%C3%9Anete%20a%20Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="30"></a>
  <a href="#contribuir"><img alt="Se aceptan PR" src="https://img.shields.io/badge/PRs-bienvenidos-122D70?style=for-the-badge" height="30"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <strong>Español</strong> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>


<p align="center">
  <a href="../../assets/diagrams/before-after.svg"><img src="../../assets/diagrams/before-after.svg" width="820" alt="Antes: las reglas están repartidas en siete archivos Markdown, los agentes de programación actúan según lo que leen y un cambio de regla no intencionado se pierde en un pull request de 15 204 líneas. Después, con Contexture: una regla bloqueada obliga al agente a pedir permiso y una persona aprueba o rechaza, mientras que un cambio en una regla sin bloquear sigue adelante y se muestra a título informativo."></a>
</p>

## El problema

A medida que los equipos delegan más trabajo en agentes de IA, **lo que se entrega solo es tan bueno como el contexto que lo respalda**. Antes de que nadie modifique el software, una persona o un agente tiene que conocer las reglas de negocio, las funciones, los flujos de la interfaz y los cambios recientes.

Hoy ese contexto vive en **decenas de archivos Markdown y HTML** repartidos por el repositorio, más alguna hoja de cálculo y lo que alguien tenga en la cabeza. Empieza siendo una ayuda y acaba siendo un lastre:

- **Nadie puede leerlo.** Encontrar un párrafo y comprobar si sigue siendo cierto lleva más tiempo que hacer el cambio. Los archivos largos se leen en diagonal y las excepciones se pasan por alto.
- **Se olvida.** Las personas y los agentes dejan de actualizar los archivos. Las copias de una misma regla divergen y la documentación que falta es invisible.
- **El contexto desactualizado hace daño.** El siguiente agente toma un archivo obsoleto como la verdad y construye con total seguridad el comportamiento equivocado.
- **Los agentes cargan demasiado o demasiado poco.** Leen archivos enteros, gastan tokens en detalles irrelevantes y una sesión nueva pasa por alto la excepción que un compañero ignoró ayer.
- **Nada está conectado.** Una regla no apunta a la pantalla que rige, al código que la aplica ni a la prueba que la demuestra. Nadie puede decir con certeza qué hace un botón.
- **Nada está protegido.** Una regla crítica es un párrafo más dentro de un archivo. Un agente puede cambiar el comportamiento que hay detrás y quien revisa no tiene una forma sencilla de notarlo.

## Qué te ofrece Contexture

Contexture genera y mantiene **un único manual de producto compartido en Git**, formado por registros estructurados y enlazados en lugar de prosa suelta. Los responsables de producto escriben las reglas en lenguaje natural. Los desarrolladores las conectan con el código y las pruebas. Los agentes de IA recuperan exactamente los registros que necesita cada tarea, en cada sesión.

<p align="center">
  <a href="../../assets/diagrams/one-guide.svg"><img src="../../assets/diagrams/one-guide.svg" width="820" alt="Los archivos de contexto dispersos, desactualizados y duplicados se sustituyen por un único manual de producto de Contexture en Git. Enlaza operaciones de negocio, funciones y reglas de negocio con pantallas, código, pruebas y carencias. La aplicación en ejecución, el portal y el agente de programación leen el mismo registro."></a>
</p>

Juntas, estas piezas dan a tu equipo una forma más clara de entender el producto hoy y de conservar ese conocimiento a medida que cambia:

| | Qué obtienes | Cómo |
|---|---|---|
| **Organizado** | Un único lugar para saber qué hace el producto y por qué | Registros tipados y enlazados con identificadores estables siguen el eje **operación de negocio → función → regla de negocio**. De él cuelgan pantallas, cálculos, rutas de código, pruebas, integraciones, carencias y tareas pendientes. |
| **Legible** | Cualquiera encuentra la respuesta sin leer código | Pasa el cursor sobre una página, pestaña, tarjeta o botón de la aplicación en ejecución para ver las reglas que hay detrás. Explora y busca en todo el manual desde el portal. |
| **Al día** | El manual avanza al ritmo del código | Los registros se versionan junto con el código que describen. Una actualización opcional se ejecuta tras cada commit, los agentes actualizan los registros afectados por su diff y las discrepancias pasan a una persona. |
| **Listo para agentes** | Los agentes parten de los datos correctos | Un servidor MCP de solo lectura devuelve un resumen breve con las reglas relevantes, excepciones, carencias, rutas de código y la siguiente prueba que conviene ejecutar. |
| **Protegido** | Las reglas críticas no cambian por accidente | Bloquea una regla y cualquier edición de un agente sobre ella o sobre el código que la implementa se detiene para revisión. Solo una persona puede aprobarla. |
| **Revisable** | El trabajo de la IA se comprueba más rápido | Un cambio propuesto indica qué cambia, por qué y a quién afecta. La redacción exacta, los archivos y las evidencias de prueba están a un clic. |

### Un registro en tres lugares

| Dónde | Para quién | Qué ocurre |
|---|---|---|
| 🔍 **En tu aplicación en ejecución** | Todo el mundo | Activa las pistas de contexto, pasa el cursor sobre cualquier página, pestaña, tarjeta o botón y lee las reglas, funciones y pruebas que hay detrás. Sin rebuscar entre archivos. |
| 🗂️ **En el portal** | Producto, soporte, QA y partes interesadas | Explora, busca y edita todo el manual como si fuera documentación, y sigue los enlaces de las operaciones a las reglas, al código compartido y a las pruebas. |
| 🤖 **En tu agente de programación** | Codex, Claude Code, Gemini CLI | Un servidor MCP integrado de solo lectura devuelve un resumen breve: las reglas relevantes, excepciones, carencias, rutas de código y la siguiente prueba que conviene ejecutar. |

**Un registro, una identidad, tres lectores.** Un responsable de producto, un desarrollador y un agente que parten de la misma pantalla llegan a la misma regla y a la misma carencia conocida. Ahora todos pueden señalar la misma acción y hablar de ella con las mismas palabras.

### Por qué supera a una carpeta de archivos de contexto

| | Markdown y HTML dispersos | Contexture |
|---|---|---|
| **Estructura** | Prosa libre, con un estilo distinto por autor | Registros tipados y enlazados con identificadores estables |
| **Encontrar una respuesta** | Grep, lectura en diagonal y suerte | Búsqueda por pregunta en lenguaje natural, ID de regla, dirección de página o ruta de archivo |
| **Legible para personas** | Solo si sabes dónde mirar | Un portal y pistas en la misma pantalla que ya conoces |
| **Contexto para agentes** | Archivos enteros y tokens desperdiciados | Un resumen acotado, con todas las evidencias si se piden |
| **Decidido, implementado y probado** | Mezclado en un mismo párrafo | Tres hechos separados: una regla aprobada puede seguir mostrando una prueba que falla |
| **Conocimiento que falta** | Invisible | Se muestra claramente como «aún no documentado» y nunca se rellena con suposiciones |
| **Mantenerlo al día** | Se desactualiza sin que nadie lo note | Actualización opcional tras cada commit; las discrepancias van a una bandeja de revisión |
| **Información desactualizada** | El siguiente agente la toma como cierta | Las evidencias se vuelven a comprobar cuando cambia su origen y una persona resuelve la diferencia |
| **Reglas críticas** | Un párrafo más que cualquiera puede sobrescribir | Se pueden bloquear y exigen una aprobación humana firmada antes de que un agente las cambie |
| **Revisar el trabajo de la IA** | Leer el diff y adivinar la intención | La propuesta indica qué cambia, por qué y a quién afecta |

## Cómo funciona

1. **Instala** con un solo comando en el repositorio de tu aplicación. Contexture ejecuta el portal y la API en local con Docker y registra el plugin en tu agente de programación.
2. **Documenta.** Pide a tu agente que documente una acción, una pantalla o un área completa. Rastrea la interfaz hasta el backend, encuentra las pruebas y propone registros. Tú los revisas antes de que se escriba nada.
3. **Haz commit.** Los registros son JSON dentro de `contexture/` en tu repositorio, así que el conocimiento se revisa, se versiona y se ramifica junto con el código que describe. No incluye secretos ni datos de clientes.
4. **Úsalo en todas partes.** Activa las pistas en tu build de desarrollo, explora el portal y deja que cada sesión de agente obtenga un resumen acotado por MCP.
5. **Mantenlo vivo.** A medida que el producto cambia, los agentes actualizan solo los registros afectados por su diff. Las discrepancias entre la aplicación y el manual pasan a revisión y decide una persona. **Los agentes nunca pueden aprobar una regla de negocio.**

Contexture es **local primero** y funciona con **cualquier stack**: el inspector es JavaScript puro sobre HTML, solo se carga en builds de desarrollo y nunca llega a producción. Tu aplicación funciona exactamente igual con Contexture detenido.

## Empieza en tres pasos

Contexture se instala en **el repositorio Git de tu aplicación**. No necesitas clonar este repositorio.

**Necesitas:** Node.js 22.14+, Docker (Compose v2), Git y, de forma opcional, Codex, Claude Code o Gemini CLI con la sesión iniciada para usar agentes.

**1. Instala.** Desde la raíz de tu aplicación, con Docker en marcha:

```bash
npx @solo812/contexture install
```

Pulsa Intro para aceptar el nombre de la carpeta como nombre de la aplicación. Cuando veas **ready at http://127.0.0.1:4780**, abre esa dirección.

**2. Compruébalo.**

```bash
npx @solo812/contexture doctor
```

**3. Documenta tu primera función.** Vuelve a abrir tu agente de programación en el repositorio de la aplicación y pídele:

```text
Usa Contexture para documentar la acción Save booking. Rastrea el botón hasta
el backend y encuentra las pruebas que la cubren. Muéstrame los cambios
propuestos antes de escribir nada.
```

Revisa los registros, haz commit de `contexture/` y tus compañeros tendrán el mismo manual con el mismo comando.

[Guía de instalación completa](../get-started/es.md) · [Instalar sin npm](../manual-install.md) · [Iniciar, detener y actualizar](../operations.md) · [Prueba la demo de Fieldwork](../../examples/monorepo/README.md#run-the-whole-example) · [Guía para desarrolladores](../../contexture-developer-guide.md)

## Mira qué hace una acción

En este ejemplo ficticio, un comprador quiere visitar una vivienda mañana a las 10:00. Hoy son las 10:00. **¿Por qué el agente no puede reservar esa hora?**

Usa el interruptor para **activar o desactivar las pistas de contexto**. Pasa el cursor sobre los anuncios para ver las reglas de todo el grupo, o inspecciona **Schedule a showing** en una sola tarjeta. El inspector nombra la regla **Minimum notice**, muestra que el producto y la regla no coinciden y enlaza con el código y las pruebas.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-inspector.png"><img src="../../assets/screenshots/oceanside-real-estate-inspector.png" width="720" alt="Ilustración con los marcadores de Contexture en la navegación, la búsqueda, el grupo de anuncios y cada una de las tres viviendas. El inspector explica la regla de 24 horas de antelación."></a>
</p>

<p align="center"><sub>Esta ilustración muestra todos los puntos de inspección a la vez. En la aplicación, pasa el cursor para ver cada icono. Selecciona la imagen para ampliarla.</sub></p>

### ¿Qué comprueba el servidor?

El calendario puede ocultar una hora válida antes de que la solicitud llegue al servidor. La regla **Minimum notice** conecta esa hora con el código de reservas y sus pruebas.

<p align="center">
  <a href="https://contexture.tools/showcases/#a-showing-exactly-24-hours-away"><img src="../../assets/screenshots/oceanside-real-estate-backend.png" width="720" alt="La API de reservas rechaza 23 horas de antelación con HTTP 422 y acepta exactamente 24 con HTTP 200."></a>
</p>

La API de reservas rechaza 23 horas de antelación con HTTP 422 y acepta exactamente 24 con HTTP 200.

[Probar los tres horarios](https://contexture.tools/showcases/#a-showing-exactly-24-hours-away) · Ver el código [Node](../../examples/real-estate/apps/node/api/tours.mjs) / [Python](../../examples/real-estate/apps/python/tours.py) · [Prueba del límite](../../tests/consumer-journey.test.mjs)

## Protege las reglas que importan

La mayoría de las reglas deben seguir siendo fáciles de editar. Unas pocas no deben cambiar nunca por accidente: **bloquéalas**. A partir de ese momento, cualquier edición de un agente sobre la regla o sobre los archivos que la implementan se detiene y el agente propone el cambio en su lugar. Una persona lee la propuesta en lenguaje de negocio y la aprueba o la rechaza.

Una regla sin bloquear sigue su curso. El agente la cambia cuando hace falta, la nueva redacción queda registrada como una revisión de la regla y tú la verificas después en **Review changes**, con la redacción actual y la propuesta una junto a la otra.

<p align="center">
  <a href="../../assets/diagrams/rule-protection.svg"><img src="../../assets/diagrams/rule-protection.svg" width="820" alt="Un agente intenta editar una regla bloqueada o un archivo que la implementa. La edición se detiene y el agente recibe un enlace a la revisión de la regla. El agente propone qué cambia, por qué y a quién afecta. Una persona aprueba o rechaza y firma con una clave privada. El trabajo aprobado continúa durante un máximo de 24 horas y la CI puede auditar el resultado. Si la regla no está bloqueada, la edición sigue adelante, la nueva redacción se registra con su motivo y el responsable compara después la redacción actual y la propuesta en Review changes."></a>
</p>

**Solo las reglas bloqueadas necesitan aprobación.** Elige **Lock** para proteger una regla frente a cambios accidentales. **Unlock** permite que la regla evolucione. Ninguna de las dos acciones requiere clave.

El agente se detiene antes de editar un archivo protegido. Compara las dos versiones y revisa las consecuencias antes de aprobar o rechazar el cambio. [Oceanside Realty · Docker Compose](../../examples/real-estate/README.md)

<a href="../../assets/screenshots/oceanside-realty-map.png"><img alt="Mapa del producto" src="../../assets/screenshots/oceanside-realty-map.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-rule.png"><img alt="Regla de negocio bloqueada" src="../../assets/screenshots/oceanside-realty-rule.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-review.png"><img alt="Revisión de la regla" src="../../assets/screenshots/oceanside-realty-review.png" width="350"></a>

<a href="../../assets/screenshots/oceanside-realty-blade.png"><img alt="Inspector" src="../../assets/screenshots/oceanside-realty-blade.png" width="350"></a>
<a href="../../assets/screenshots/oceanside-realty-generated.png"><img alt="Pruebas" src="../../assets/screenshots/oceanside-realty-generated.png" width="350"></a>

## Dentro del portal de Contexture

El inspector responde preguntas mientras usas la aplicación. En el portal escribes las reglas, ves dónde se aplican y revisas los cambios propuestos. Selecciona cualquier captura para ampliarla.

### Encuentra la regla detrás de un flujo de trabajo

En **Business Operations**, filtra por área funcional, rol o pantalla para encontrar **Book a visit**. Abre **Minimum notice** en **Business rules** para ver la redacción aprobada y todas las operaciones que rige.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-operations.png"><img src="../../assets/screenshots/oceanside-real-estate-operations.png" width="350" alt="Oceanside Real Estate · Operaciones de negocio"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-business-rules.png"><img src="../../assets/screenshots/oceanside-real-estate-business-rules.png" width="350" alt="Oceanside Real Estate · Reglas de negocio"></a><br>
  <sub>Operaciones de negocio &nbsp; · &nbsp; Reglas de negocio</sub>
</p>

### Descubre a qué más afecta un cambio

**Screens and placements** conecta **My listings** con el flujo de reserva. **Feature explorer** muestra que programar y reprogramar una visita comparten las mismas dos reglas. Un cambio en el plazo de antelación necesita pruebas para ambos casos.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-screens.png"><img src="../../assets/screenshots/oceanside-real-estate-screens.png" width="350" alt="Oceanside Real Estate · Pantallas y componentes"></a>
  <a href="../../assets/screenshots/oceanside-real-estate-features.png"><img src="../../assets/screenshots/oceanside-real-estate-features.png" width="350" alt="Oceanside Real Estate · Explorador de funciones"></a><br>
  <sub>Pantallas y componentes &nbsp; · &nbsp; Explorador de funciones</sub>
</p>

### Pide a un agente que revise un cambio

En **Agent tasks**, redacta una pregunta sobre acortar el plazo de antelación y adjunta el registro **Minimum notice** para incluir sus evidencias. Con un proveedor configurado, ejecuta la tarea una vez o cada vez que cambie el registro y, después, revisa el resultado.

<p align="center">
  <a href="../../assets/screenshots/oceanside-real-estate-tasks.png"><img src="../../assets/screenshots/oceanside-real-estate-tasks.png" width="460" alt="Oceanside Real Estate · Tareas para agentes"></a><br>
  <sub>Tareas para agentes</sub>
</p>

### Tu agente, ya informado

El plugin inicia un [servidor Model Context Protocol (MCP)](../../contexture-developer-guide.md#cli-mcp-and-http-reference) local de solo lectura. Pregunta a tu agente de programación:

> *¿Qué funciones usan la regla de antelación mínima y qué pruebas las cubren?*

Encuentra por sí solo los registros relevantes, los fragmentos de código y las evidencias de prueba, sin que tengas que buscar archivos ni pegarlos en un prompt. Las personas gestionan los registros y revisan los cambios en el portal.

## Documentación que evoluciona sola

Imagina que el equipo reduce la antelación mínima de 24 horas a 12. Un responsable de producto actualiza **Minimum notice** una sola vez. Quien abra **Schedule a showing** o **Reschedule a showing** sigue el enlace hasta la misma decisión. Un desarrollador revisa ambos calendarios y un agente de programación usa esa regla para proponer pruebas para el nuevo límite.

Con la actualización automática activada, cada commit actualiza los enlaces entre reglas, código y pruebas. Cuando la aplicación y el manual no coinciden, cualquiera que inspeccione la función puede marcar la diferencia para revisarla. El equipo decide si cambia el comportamiento o la regla.

## Qué incluye

### Para responsables de producto, partes interesadas y equipos no técnicos

Todo se crea y se gestiona directamente en el producto. Sin escribir código.

| Función | Qué ganas |
|---|---|
| **Áreas funcionales y funciones** | Agrupa funciones relacionadas y ve dónde las usan las personas. |
| **Operaciones de negocio** | Describe cada flujo de trabajo: quién lo realiza, cómo empieza, cómo termina y cómo falla. |
| **Reglas de negocio** | Escribe una regla una sola vez con un ID estable y enlázala a todas las funciones que rige. |
| **Bloqueo y aprobación de reglas** | Bloquea una regla crítica y aprueba o rechaza cada cambio propuesto con una decisión firmada y un historial. |
| **Integraciones con terceros** | Explica qué datos recibe un servicio y qué pasa si falla. |
| **Pantallas y cálculos** | Entiende para qué sirve cada página y pestaña y cómo se obtiene cada número que muestra. |
| **Pistas de contexto en la aplicación** | Activa las pistas para ver las reglas detrás de una pantalla, una sección o un botón. |
| **Bandeja de revisión** | Compara el comportamiento notificado con la regla acordada y aprueba la redacción exacta de un cambio. |
| **Carencias, tareas pendientes e ideas** | Guarda las preguntas abiertas junto a la función a la que pertenecen, no en un gestor aparte que nadie lee. |

### Para desarrolladores y agentes de programación

| Función | Qué ganas |
|---|---|
| **Reglas aprobadas como punto de partida** | Los agentes parten de reglas aprobadas y excepciones conocidas en lugar de deducirlas del código. |
| **Servidor MCP integrado** | Los agentes buscan en el espacio de trabajo actual por pregunta, ID de regla, dirección de página o ruta de archivo. |
| **Contexto compartido entre agentes** | Codex, Claude Code y Gemini CLI reciben las mismas decisiones, referencias al código y pruebas. |
| **Protección antes de editar** | Si un agente compatible intenta escribir en los archivos de una regla bloqueada, se detiene y recibe un enlace a la revisión. Una auditoría de publicación detecta lo que se le escape a un hook local. |
| **Inspector de desarrollo** | Rastrea una página, vista, componente o región hasta sus reglas, su ruta de llamadas y sus pruebas mientras usas la aplicación. |
| **Documentación automática** | Activa el [hook post-commit](../../contexture-developer-guide.md#plugin-and-skills-index) opcional para [actualizar la documentación de referencia](../../contexture-developer-guide.md#what-every-refresh-generates) después de cada commit. |
| **Diagramas de arquitectura y de secuencia** | Explora la estructura del sistema y genera diagramas a partir de pasos documentados y llamadas rastreadas. |
| **Impacto de los cambios** | Ve todas las funciones que llaman a una función compartida antes de editarla. |
| **Cobertura de pruebas** | Descubre qué reglas tienen pruebas y dónde una regresión podría pasar desapercibida. |
| **Tareas para agentes** | Con un proveedor configurado, solicita análisis bajo demanda o cuando cambie un registro. |

### De un solo desarrollador a una gran organización

| Quién lo usa | Cómo ayuda el contexto compartido |
|---|---|
| **Desarrollador independiente** | Retoma el trabajo donde lo dejaste, incluso en una sesión de IA completamente nueva. Tus decisiones y pruebas se quedan con el código. |
| **Equipo pequeño** | Da a producto, ingeniería y soporte un único lugar donde consultar el comportamiento esperado y resolver informes contradictorios. |
| **Gran organización** | Mantén separadas las reglas de cada producto, rastrea el código compartido entre funciones e incorpora equipos nuevos con manuales versionados en Git. |

## Contexture se desarrolla con Contexture

El desarrollo de Contexture funciona bajo su propia instancia de Contexture. El manual de producto en [`contexture/`](../../contexture/products/contexture/) recoge las reglas, funciones, pruebas y decisiones de este código, y los agentes de programación las consultan antes de editar. Una regla bloqueada detiene la edición del código que la implementa hasta que el responsable la aprueba. Las decisiones de implementación quedan registradas para que el responsable las revise después.

## Contribuir

**¡Se aceptan PR!** Si alguna vez has perdido una tarde por culpa de un archivo de contexto desactualizado, ven a ayudarnos a construir algo mejor.

- 🐛 ¿Has encontrado un error? [Abre una issue](https://github.com/solo812/Contexture/issues/new/choose) con una reproducción mínima que use datos ficticios.
- 💡 ¿Tienes una idea? Abre un hilo en [Discussions](https://github.com/solo812/Contexture/discussions) o saluda en [Discord](https://discord.gg/JH9fq9tNr).
- 🔧 ¿Listo para programar? Lee [CONTRIBUTING.md](../../CONTRIBUTING.md), elige una issue y abre una pull request contra `main`. La documentación, las traducciones, los ejemplos y las integraciones con nuevos stacks son excelentes primeras contribuciones.

[Haz una pregunta](https://github.com/solo812/Contexture/discussions) · [Informa de un problema de seguridad](../../SECURITY.md) · [Versiones](https://github.com/solo812/Contexture/releases)

---

<p align="center"><sub>© 2026 solo812 · <a href="../../LICENSE">AGPL-3.0-only</a></sub></p>
<p align="center"><sub>Para licencias comerciales, colaboraciones u otras consultas de negocio, escribe a <a href="mailto:contexture812@gmail.com">contexture812@gmail.com</a>.</sub></p>
