# Primeros pasos con Contexture

Contexture guarda el manual del producto en el repositorio Git de la aplicación. Compara las decisiones con el código y las pruebas desde el portal, la aplicación o tu asistente. Fieldwork usa datos ficticios y no envía correos ni procesa pagos.

[English](README.md) · **Español** · [Português (Brasil)](pt-BR.md) · [Français](fr.md) · [Deutsch](de.md) · [日本語](ja.md) · [简体中文](zh-CN.md)

## 1. Prepara tu equipo

Abre una terminal con Git y acceso al repositorio. Para ver las aplicaciones necesitas Docker con BuildKit y Compose v2. Si ya tienes una copia, empieza en la raíz de Contexture.

```sh
git clone https://github.com/solo812/Contexture.git
cd Contexture
```

Sin Docker, usa Node.js 22.14 o posterior para comprobar los dos manuales. Deben pasar las pruebas y aparecer dos productos sin cambios. Esta opción no inicia el portal.

```sh
(cd examples/monorepo && node --test apps/*/Features/*/tests/*.test.mjs && node scripts/prepare.mjs)
```

## 2. Inicia Fieldwork

Desde la raíz de Contexture, inicia el ejemplo con Docker Compose v2 y verifica ambos productos.

```sh
cd examples/monorepo
docker compose up --build --wait
docker compose exec -T contexture node /verify.mjs
```

## 3. Sigue una decisión

1. [Dispatch](http://127.0.0.1:24880/dispatch) — Pulsa **Save visit** y, con el botón enfocado, **Alt + Shift + C**. La visita se guarda, pero falta el contacto del sitio y se omite la confirmación.
2. [Billing](http://127.0.0.1:24880/billing) — Pulsa **Record payment** con los mismos datos. Se pone el recibo en cola porque el contacto de facturación está verificado.

![Sigue una decisión](../../assets/screenshots/fieldwork-dispatch.png)

[Product explorer](http://127.0.0.1:24881/) — Elige Dispatch o Billing.

Detén el ejemplo desde la misma carpeta. Los volúmenes conservan los cambios.

```sh
docker compose down
cd ../..
```

## 4. Elige un asistente de programación

El ejemplo funciona sin asistente. Para tu aplicación, instala la CLI de Codex o Claude Code e inicia sesión. Usa `$contexture:setup` en Codex o `/contexture:contexture` en Claude Code. Para instalar ambos clientes, instala las dos CLI y omite `--codex-only`.

## 5. Conecta tu aplicación

Necesitas Node.js 22.14+, npm, Python 3, Rust 1.92+, Cargo y un enlazador. Desde la raíz de Contexture, sustituye la ruta por la raíz de otro repositorio Git de confianza con al menos un commit.

```sh
CTX="$PWD"
APP="/absolute/path/to/your-app"
export CONTEXTURE_HOST_ROOT="$APP"
git -C "$APP" rev-parse --show-toplevel
```

Comprueba la raíz. Adapta las claves y las carpetas `src` y `tests`. El comando escribe en `contexture/`. Quienes tengan acceso al repositorio podrán leer los registros que añadas a Git.

```sh
node "$CTX/plugins/contexture/skills/contexture-maintain/scripts/apply.mjs" \
  --root "$APP" --repo my-suite --product bookings --include src --include tests
"$CTX/contexture.rebuild.sh" --dry-run
```

Revisa el plan y elige alojamiento nativo o Docker. Guarda el estado privado fuera de Git. Comprueba el producto antes de enviar la pregunta en el chat del asistente.

```sh
"$CTX/contexture.rebuild.sh" --setup --codex-only
cd "$APP"
export CONTEXTURE_PRODUCT=bookings
"$HOME/.config/contexture/bin/contexture" status --root "$APP"
```

**Codex / Claude Code**

```text
Usa Contexture para rastrear cómo se guarda una reserva. Cita la regla, el código y la prueba del caso de error. Indica qué falta verificar sin modificar archivos.
```

## Ayuda

Si falla el inicio, ejecuta `docker compose ps -a` en `examples/monorepo`. Si los puertos están ocupados, cambia `FIELDWORK_APP_PORT` y `FIELDWORK_PORT` antes de iniciar el ejemplo.

Usa Discussions para preguntas e Issues para errores reproducibles. En [Discord](../community.md#discord) encontrarás la invitación y los canales del proyecto.

[Guías y recursos](../README.md) · [Fieldwork](../../examples/monorepo/README.md) · [GitHub Discussions](https://github.com/solo812/Contexture/discussions)
