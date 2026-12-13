# OBD-IA — Scanner OBD-II (Web)

App web (Angular, mobile-first) para leer datos OBD-II de un adaptador **ELM327 WiFi** (ej. Kingbolen) desde el navegador del móvil (iPhone/Android) o cualquier dispositivo.

## Importante: limitación WiFi (ELM327)

Los adaptadores OBD **WiFi** exponen un socket **TCP raw** (típico `192.168.0.10:35000`).  
Los navegadores **no pueden abrir TCP raw** (solo HTTP/WebSocket). Por eso:

- **Modo Real (requiere bridge):** la web habla por **WebSocket** a un *bridge* local (`bridge/`) que corre en la misma red que el OBD y reenvía los comandos al socket TCP del ELM327. La app **no usa simulador**: solo muestra respuestas reales del OBD.

> Cuando el iPhone está conectado al WiFi del OBD normalmente **no hay internet**. Por eso lo recomendado es abrir la web **servida por el propio bridge** en `http://<IP-del-equipo>:8080`, no desde Vercel. Si la abres desde Vercel (HTTPS) y el bridge es `ws://`, el navegador lo bloquea por mixed content.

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

El bridge traduce WebSocket (navegador) ↔ TCP (ELM327) **y sirve la web compilada** en el mismo puerto, para que la página sea HTTP y el WebSocket sea del mismo origen.

```bash
# 1) Compila la web (en la raíz)
pnpm install
pnpm build

# 2) Arranca el bridge + web
cd bridge
pnpm install
pnpm start
```

Abre desde el iPhone `http://<IP-del-equipo>:8080` (el bridge imprime las IPs al arrancar). En **Conexión**, la URL del bridge se autodetecta como el mismo origen (`ws://<IP-del-equipo>:8080`).

Variables de entorno (opcionales):

- `BRIDGE_PORT` (default `8080`) — puerto HTTP + WebSocket.
- `BRIDGE_HOST` (default `0.0.0.0`) — interfaz donde escucha.
- `OBD_HOST` (default `192.168.0.10`) — IP del adaptador WiFi (¡no es la del bridge!).
- `OBD_PORT` (default `35000`) — puerto TCP del adaptador.
- `WEB_ROOT` (default `../dist/obd-ia/browser`) — web compilada que sirve.
- `TLS_CERT` / `TLS_KEY` (opcional) — activa HTTPS + `wss://` (ver abajo).

### Usar desde Vercel (HTTPS)

Una página HTTPS **no puede** abrir `ws://` (mixed content). Dos opciones:

1. **Recomendado:** no uses Vercel para el uso real. Abre la web servida por el bridge en `http://<IP-del-equipo>:8080`; funciona incluso sin internet.
2. **Mantener Vercel:** pon el bridge en modo `wss://` con un certificado **de confianza** en el iPhone (un self-signed sin instalar la CA no sirve). Con [mkcert](https://github.com/FiloSottile/mkcert):

   ```bash
   brew install mkcert
   mkcert -install
   mkdir -p bridge/certs
   # Ajusta la IP a la de TU equipo (la que imprime el bridge al arrancar)
   mkcert -cert-file bridge/certs/local.pem -key-file bridge/certs/local-key.pem \
     192.168.0.13 localhost
   # En el iPhone instala $(mkcert -CAROOT)/rootCA.pem y actívalo en
   # Ajustes > General > Información > Ajustes de confianza de certificados.
   TLS_CERT=bridge/certs/local.pem TLS_KEY=bridge/certs/local-key.pem pnpm --dir bridge start
   ```

   Luego en la app (desde Vercel) configura `wss://192.168.0.13:8080`. El certificado debe incluir la IP como SAN.

### Notas de red (iPhone + Kingbolen WiFi)

1. Conecta el iPhone al WiFi del OBD (Kingbolen/ELM327).
2. El bridge debe ejecutarse en un dispositivo que esté en esa misma red y sea alcanzable desde el iPhone (p. ej. un portátil/Raspberry Pi conectado a la red del OBD).
3. Abre la web desde el bridge por HTTP (`http://<IP-del-equipo>:8080`). Así no hay mixed content y no necesitas internet. Si insistes en HTTPS (Vercel), usa `wss://` con certificado de confianza.

## Estructura

- `src/app/core/` — modelos, PIDs OBD-II, transporte WebSocket, `ObdService`.
- `src/app/features/dashboard/` — panel en tiempo real (gauges, DTCs, log).
- `src/app/features/connection/` — configuración de conexión.
- `src/app/shared/gauge/` — componente gauge.
- `bridge/` — bridge Node.js WebSocket↔TCP para el ELM327 WiFi.

## PIDs incluidos (Mode 01)

RPM, velocidad, temperatura refrigerante, temperatura admisión, carga motor, acelerador, nivel combustible, MAF, MAP, ajustes de combustible (STFT/LTFT), avance, tiempo de motor, voltaje ECU, temperatura de aceite y marcha (01A4) cuando el vehículo los soporta.

Al conectar, la app lee los bitmaps `0100/0120/0140/0160/01A0` y **solo sondea los PIDs que la ECU reporta como soportados**, para no perder tiempo en respuestas `NO DATA`. Los valores se actualizan en tiempo real; los PIDs secundarios se refrescan cada 3 ciclos.

## DTCs

- `03` — códigos almacenados
- `07` — códigos pendientes
- `0A` — códigos permanentes
- `04` — borrar códigos almacenados/pendientes (el botón “Borrar”)
