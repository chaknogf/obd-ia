# OBD-IA — Scanner OBD-II (Web)

App web (Angular, mobile-first) para leer datos OBD-II de un adaptador **ELM327 WiFi** (ej. Kingbolen) desde el navegador del móvil (iPhone/Android) o cualquier dispositivo.

## Importante: limitación WiFi (ELM327)

Los adaptadores OBD **WiFi** exponen un socket **TCP raw** (típico `192.168.0.10:35000`).  
Los navegadores **no pueden abrir TCP raw** (solo HTTP/WebSocket). Por eso:

- **Modo Real (requiere bridge):** la web habla por **WebSocket** a un *bridge* local (`bridge/`) que corre en la misma red que el OBD y reenvía los comandos al socket TCP del ELM327. La app **no usa simulador**: solo muestra respuestas reales del OBD.

> Cuando el iPhone está conectado al WiFi del OBD normalmente **no hay internet**. Abre la web antes (con internet) y/o sírvela en la red local junto al bridge. Si sirves la web por HTTPS (Vercel) y el bridge es `ws://` local, el navegador puede bloquearlo por mixed content; para uso real lo más fiable es HTTP local o `wss://`.

## Requisitos

- Node + `pnpm`

## Desarrollo

```bash
pnpm install
pnpm start
```

Abre `http://localhost:4200`.

## Build

```bash
pnpm run build
```

Salida: `dist/obd-ia/browser`.

## Deploy en Vercel

El repo incluye `vercel.json` (SPA rewrite a `index.html`).

- Build command: `pnpm run build`
- Output directory: `dist/obd-ia/browser`

El despliegue en Vercel sirve la UI. La conexión real solo funciona cuando el navegador puede alcanzar el **bridge WebSocket** en tu red local (misma red del OBD).

## Bridge (conexión real al OBD WiFi)

El bridge traduce WebSocket (navegador) ↔ TCP (ELM327).

```bash
cd bridge
pnpm install
pnpm start
```

Variables de entorno (opcionales):

- `BRIDGE_PORT` (default `8080`) — puerto WebSocket que consume la web.
- `OBD_HOST` (default `192.168.0.10`) — IP del adaptador WiFi.
- `OBD_PORT` (default `35000`) — puerto TCP del adaptador.

Luego en la app, en **Conexión**, pon la URL del bridge, por ejemplo `ws://192.168.0.10:8080` (o la IP del equipo donde corre el bridge).

### Notas de red (iPhone + Kingbolen WiFi)

1. Conecta el iPhone al WiFi del OBD (Kingbolen/ELM327).
2. El bridge debe ejecutarse en un dispositivo que esté en esa misma red y sea alcanzable desde el iPhone (p. ej. un portátil/Raspberry Pi conectado a la red del OBD). 
3. Por seguridad el navegador exige contexto seguro para algunas APIs; el WebSocket a una IP local (`ws://`) funciona desde una página servida por HTTP local/localhost. Si sirves la web desde HTTPS (Vercel) y el bridge es `ws://` (inseguro), el navegador puede bloquearlo (mixed content). Para uso real, lo más fiable es servir la web y el bridge en la **misma red local** (HTTP) o usar `wss://` con certificado.

## Estructura

- `src/app/core/` — modelos, PIDs OBD-II, transporte WebSocket, `ObdService`.
- `src/app/features/dashboard/` — panel en tiempo real (gauges, DTCs, log).
- `src/app/features/connection/` — configuración de conexión.
- `src/app/shared/gauge/` — componente gauge.
- `bridge/` — bridge Node.js WebSocket↔TCP para el ELM327 WiFi.

## PIDs incluidos (Mode 01)

RPM, velocidad, temperatura refrigerante, temperatura admisión, carga motor, acelerador, nivel combustible, MAF + voltaje (ATRV) y lectura/borrado de DTCs (Mode 03/04).
