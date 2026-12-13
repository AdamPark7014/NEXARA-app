# Conexión con los equipos de Integra (guardada el 13-12-2026)

Adam (13-12-2026): «antes de quitar nada, guarda en local, en el repo de NEXARA, todo lo de la conexión con los
dispositivos de integra… y documenta cómo funciona para conectarlo después en app».

Esto se guardó antes de retirar `core.nexara.com.mx` e `integra.nexara.com.mx` del proxy. El código sigue en el repo
y sigue corriendo dentro de la API de app; lo que se fue es solo el nombre `integra.` en el proxy.

## Qué hay y dónde

| Qué | Dónde |
| --- | --- |
| Código de la API (buzón de avisos, sincronización, video, agentes edge) | `apps/api/src/integra/`, `apps/api/src/hikvision-isapi/`, `hikvision-artemis/`, `hikvision-hct/` |
| Tablas (`integra_*`, 21) | `apps/api/prisma/schema.prisma` y migraciones `2026082…_integra_*` a `20260905110000_integra_detection_profiles` |
| Pantallas compartidas | `apps/web/lib/integra-shared/` |
| Scripts para leer y reapuntar equipos | `apps/api/scripts/integra-leer-equipos.cjs`, `integra-recablear-equipos.cjs`, `scripts/integra-doctor.ps1` |
| Video (go2rtc), semilla | `deploy/go2rtc/go2rtc.yaml` (la viva está en el servidor, `/var/lib/nexara/go2rtc/go2rtc.yaml`) |
| Agentes edge y WireGuard | `deploy/edge/server-setup.sh`, `deploy/edge/wg-reconcile.sh` |
| Decisiones | `docs/ADR-0017` a `ADR-0021`, `docs/INTEGRA-*.md` |
| **Copia privada (no se sube a GitHub; el repo es público)** | `docs/integra-dispositivos/privado/` (en `.gitignore`) y la misma copia en `C:\dev\secrets\nexara\integra-dispositivos\` |

La copia privada trae:

- `integra-credenciales.json`: el sitio «Oficinas NEXARA» (host `http://192.168.9.34`, proveedor ISAPI) con su usuario y
  contraseña ya descifrados. En la base van cifrados (AES-256-GCM, `integra-secrets.ts`) con `INTEGRA_SECRETS_KEY`.
- `env-integra.txt`: las variables `INTEGRA_*`, `GO2RTC_*` y `OFFICES_HIK_*` de `deploy/.env.nexara` del servidor,
  incluida `INTEGRA_SECRETS_KEY` (sin ella no se descifra lo de la base).
- `go2rtc.yaml`: la configuración viva de go2rtc, con las direcciones RTSP de las cámaras (llevan credenciales).
- `integra-tablas.dump`: `pg_dump -Fc -t 'integra_*'` de producción (21 tablas: 1 sitio, 27 equipos, 17 cámaras,
  4 puertas, 19 personas, 22,605 avisos). Se restaura con `pg_restore --data-only` sobre una base con las migraciones.
- `traefik-config-antes.tgz`: `/opt/traefik/config` y `/opt/traefik/platform` tal como estaban antes del retiro.

Respaldo completo de la base del mismo momento, en el servidor:
`/root/respaldos-predeploy/nexara-20261213-antes-retiro-core-integra.dump` (174 MB, 3,565 entradas).
Todo lo anterior también en el servidor en `/root/retiro-core-integra-20261213/`.

## Cómo funciona

**Red.** Los equipos están en la oficina, LAN `192.168.9.0/24` (cámaras PoE del grabador en `192.168.254.x`). El
servidor llega a esa LAN por WireGuard `wg-oficina` (UDP 51821, regla `ip rule 5200 → tabla 199`), con Tailscale de
respaldo. La API los lee desde el contenedor `nexara-api`.

**Equipos (al 13-12, todos en línea):** grabador `.34` (cabecera del sitio), 4 terminales de acceso
(`.160` Sala de Juntas, `.161` Acceso Privados, `.162` Gerencia, `.163` Acceso General) y cámaras `.171`–`.179` más
las cuatro PoE `192.168.254.2/.3/.10/.11`. Protocolo ISAPI con autenticación Digest (`hikvision-isapi/digest.ts`).

**Dos sentidos:**

1. *La API pregunta* (sigue vivo): tareas programadas dentro de `nexara-api`:
   - `integra-reconciliar-espejo` cada 15 min (`integra-sync.service.ts`): copia equipos, cámaras, puertas y personas a
     las tablas espejo. Último: 13-12 07:45 UTC, bien.
   - `integra-precalentado-streams` cada 10 min y `integra-sondeo-capacidades` (`integra-warmup.service.ts`).
   - Foto de cámara: go2rtc `/api/frame.jpeg?src=cam_192_168_9_34_<canal>01` (`IntegraMediaService.fotoDeCamara`).
     No pedir `/ISAPI/.../picture` por el túnel: se atora.
2. *Los equipos avisan* (callado desde el 15-11-2026): cada equipo tiene en `/ISAPI/Event/notification/httpHosts` una
   URL `http://<host>/api/integra/hik/<siteId>/<token>`. El token se guarda solo como hash (`pushTokenHash`). Llega a
   `integra-push.controller.ts` (POST/PUT), se interpreta en `integra-push.parse.ts` y se guarda en
   `integra_push_events`. Los equipos apuntaban a `integra.nexara.com.mx`; al salir ese nombre del DNS (14-11) dejaron
   de llegar avisos (último: 15-11 00:07 UTC). El grabador manda `Host: 5.78.215.109` y solo habla HTTP.

**Proxy.** El aviso entra por HTTP:80 con `Host` `api.nexara.com.mx` o la IP, router `integra-hik-push-http`, y el
middleware `integra-hik-host` reescribe el `Host` a uno que la API acepta (`isHostAllowed`). **No quitar esa
reescritura:** sin ella la API contesta 400 con 2 strikes y al tercero bloquea 1 h la IP de la oficina.

**Video en el navegador.** go2rtc (`nexara-go2rtc`) no tiene autenticación propia. Antes se publicaba solo bajo
`integra.nexara.com.mx/go2rtc/...`, con `forwardAuth` a `/api/integra/media/authz` (`go2rtc-autorizacion.ts`) y
`stripPrefix /go2rtc`, y solo las rutas de reproducción (nunca `/api/streams` ni `/api/config`, que filtran RTSP).

## Para conectarlo después en app

1. Proxy: publicar las mismas rutas de go2rtc bajo `app.nexara.com.mx/go2rtc/...` con los dos middlewares de arriba
   (el bloque está en `privado/traefik-config-antes.tgz`, router `integra-go2rtc`) y poner
   `GO2RTC_PUBLIC_URL=https://app.nexara.com.mx/go2rtc` (hoy sigue en `integra.`). Cambiar el origen por omisión de
   `go2rtc-autorizacion.ts:46` e `integra-edge.install.ts:16`.
2. Avisos: con el OK de Adam y alguien en la oficina, `integra-leer-equipos.cjs` (solo lee) y luego
   `integra-recablear-equipos.cjs` en simulación, un equipo con `--ip=` y después los demás. Reapunta a
   `api.nexara.com.mx` conservando el token. Al primer 401 parar (a los 5 el equipo se bloquea 30 min).
3. Revisar que lleguen filas nuevas a `integra_push_events`. Una tabla en cero sin gente en la oficina no es falla.
4. Pantallas: la consola vieja vivía en `/integra/...`; en app todo va bajo `/erp` (regla de Adam).

Más contexto en la memoria compartida: `integra-eventos-sin-gente-y-nvr`, `integra-fotos-camaras-reloj-nvr`,
`integra-muro-video-transporte`.
