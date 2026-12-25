# Nexara para computadora

Programa de Windows que abre la plataforma (`app.nexara.com.mx`) en su propia ventana. No tiene pantallas de negocio
propias: cada mejora de la web llega sola. Aquí solo vive lo que un navegador haría por fuera: ventana y barra, avisos de
Windows, contador en la barra de tareas, compartir pantalla, descargas, pantalla sin conexión y actualizaciones.

- `src/principal.js`: la app. `src/reglas.js`: decisiones puras, con pruebas (`npm test`).
- `instalador/`: lo que ve la persona al instalar (WPF, .NET que Windows ya trae). Lleva adentro el paquete de
  electron-builder y lo corre en silencio; las actualizaciones usan ese mismo paquete directo. Para ver el diseño sin
  compilar la app: corre el flujo «Escritorio · Windows» con `solo_diseno`.
- `scripts/imagenes.py`: íconos e imágenes del instalador.
- Probar contra otra dirección (solo sin instalar): `NEXARA_ORIGEN=http://localhost:3000 npm start`.

## Sacar una versión

1. Sube `version` en `package.json` y manda a `main`. El flujo «Escritorio · Windows» compila, instala en un Windows
   limpio, toma capturas, desinstala y deja un **borrador** de versión en GitHub (`escritorio-vX.Y.Z`).
2. Con el visto bueno de Adam se publica ese borrador. Desde ese momento es lo que baja
   `app.nexara.com.mx/descargas/windows` y lo que reciben las computadoras que ya lo tienen.

Los enlaces de descarga apuntan a la última versión publicada del repo: no publiques ahí versiones de otra cosa.
Si el repo se hace privado, hay que cambiar a dónde apuntan en `apps/web/next.config.js`.

## Instalación en varias computadoras

`Nexara-Instalador.exe /S` instala sin preguntas para la persona que inició sesión; `/S /allusers`, para todas (pide
permiso de administrador).

## Firma

El instalador sale sin firma: Windows avisa «editor desconocido» la primera vez. La firma o la tienda las decide Adam.
