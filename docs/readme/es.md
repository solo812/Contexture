<p align="center"><img src="../../plugins/contexture/skills/setup/inspector/contexture-inspect.svg" width="60" height="60" alt=""></p>
<h1 align="center">Contexture</h1>
<p align="center"><strong>¿Es un error o está previsto que funcione así?</strong></p>
<p align="center">
  <a href="https://discord.gg/JH9fq9tNr"><img alt="Únete a Discord" src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&amp;logo=discord&amp;logoColor=white" height="36"></a>
</p>

<p align="center">
  <sub><a href="../../README.md">English</a> · <strong>Español</strong> · <a href="pt-BR.md">Português (Brasil)</a> · <a href="fr.md">Français</a> · <a href="de.md">Deutsch</a> · <a href="ja.md">日本語</a> · <a href="zh-CN.md">简体中文</a></sub>
</p>

Para responder a una sola consulta de soporte, a menudo hay que buscar una decisión en un ticket antiguo, leer el código y preguntar qué se probó. Contexture reúne las reglas de cada función, las pantallas, el código y las pruebas en un manual que puedes consultar desde el repositorio Git de tu aplicación.

**¿Puede un agente de soporte reembolsar exactamente 500 dólares?** En este ejemplo ficticio, la regla lo permite, pero el código exige la aprobación de un responsable. Ninguna prueba cubre el importe exacto.

![El explorador muestra la discrepancia y el recorrido del reembolso.](../../assets/screenshots/explorer-desktop.png)

**¿Y si subimos el límite a 750 dólares?** En **View impact** puedes distinguir el error actual en 500 dólares de los importes que cambiarían con la nueva regla. La simulación no modifica la aplicación.

![Comparación de los resultados con la regla actual, el código y el límite propuesto.](../../assets/screenshots/explorer-impact.png)

## [Primeros pasos con Contexture](../get-started/es.md)

Fieldwork usa datos ficticios. Puedes probarlo sin un asistente ni una clave de API. No envía correos ni procesa pagos.

Desde la raíz de Contexture, inicia el ejemplo con Docker Compose v2 y verifica ambos productos.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

[Dispatch](http://127.0.0.1:24880/dispatch) · [Billing](http://127.0.0.1:24880/billing)

Pulsa **Save visit** y, con el botón enfocado, **Alt + Shift + C**. La visita se guarda, pero falta el contacto del sitio y se omite la confirmación. Pulsa **Record payment** con los mismos datos. Se pone el recibo en cola porque el contacto de facturación está verificado.

![Sigue una decisión](../../assets/screenshots/fieldwork-dispatch.png)

![En Billing, el inspector muestra por qué se pone el recibo en cola para el contacto de facturación verificado.](../../assets/screenshots/fieldwork-billing.png)

Detén el ejemplo desde la misma carpeta. Los volúmenes conservan los cambios. `docker compose down`

## ¿Qué más podría verse afectado?

En este otro ejemplo ficticio, 52 funciones comparten el código de notificaciones. Al programar una visita se puede enviar una confirmación. Al cancelarla hay que detener los recordatorios pendientes.

![Funciones agrupadas por el comportamiento esperado de las notificaciones.](../../assets/screenshots/explorer-callers.png)

## ¿Qué se ha probado?

En Dispatch, la prueba verifica que se guarde la visita con una advertencia. **Not run** indica que aún no hay un resultado registrado para esta versión.

![El caso de prueba muestra los contactos, la acción y la comprobación en el código.](../../assets/screenshots/fieldwork-test.png)

Con **Report & investigate** puedes enviar el caso al responsable del producto. Verá la decisión vigente y las comprobaciones pendientes.

![Informe sobre la confirmación de una visita pendiente de decisión.](../../assets/screenshots/fieldwork-review.png)

## Elige un asistente de programación

El ejemplo funciona sin asistente. Para tu aplicación, instala la CLI de Codex o Claude Code e inicia sesión. Usa `$contexture:setup` en Codex o `/contexture:contexture` en Claude Code. Para instalar ambos clientes, instala las dos CLI y omite `--codex-only`.

```text
Usa Contexture para rastrear cómo se guarda una reserva. Cita la regla, el código y la prueba del caso de error. Indica qué falta verificar sin modificar archivos.
```

Para conectar tu aplicación, sigue la [guía de instalación](../get-started/es.md). Quienes tengan acceso al repositorio podrán leer los registros y fragmentos de código que añadas a Git.

## Guías y recursos

[Primeros pasos con Contexture](../get-started/es.md) · [Fieldwork](../../examples/monorepo/README.md) · [CLI / MCP](../../contexture-developer-guide.md#cli-mcp-and-http-reference) · [GitHub Releases](https://github.com/solo812/Contexture/releases) · [Contexture Internal Use License](../../LICENSE)

Usa Discussions para preguntas e Issues para errores reproducibles. En [Discord](../community.md#discord) encontrarás la invitación y los canales del proyecto.

[GitHub Discussions](https://github.com/solo812/Contexture/discussions) · [Issues](https://github.com/solo812/Contexture/issues/new/choose) · [CONTRIBUTING](../../CONTRIBUTING.md) · [SECURITY](../../SECURITY.md)
