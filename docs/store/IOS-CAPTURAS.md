# Capturas de App Store (iOS) con el simulador

Apple rechazó 1.0 por la regla 2.3.10 (capturas de Android). Estas salen del simulador de iPhone, en modo demo (`-NEXARA_DEMO 1`: sin login ni red, datos ficticios); el titular y el marco se ponen después, sin tapar la app (2.3.3 permite texto alrededor).

**Lanzar:** pestaña *Actions* > "iOS capturas de App Store (simulador)" > *Run workflow* (input `dispositivos`: `6.9,6.5`, o solo `6.9`), o empujar un tag `ios-screenshots-N`. Tarda del orden de 30-45 min (estimado, sin ejecución real todavía: compila Firebase y arranca simuladores). No necesita secretos.

**Solo unas pantallas de paridad:** en el mismo *Run workflow*, input `pruebas` con los nombres de `ParityScreenshotsUITests` separados por coma (`testReunionesListas,testReunionHojas`). Tarda unos 20 minutos, no cancela ni lo cancela ningún push y solo agrega o cambia sus PNG en `docs/ios-paridad/iphone-69`. El recorrido completo sigue saliendo con cada push a main que toque `apps/mobile-native/ios`; si se corta por tiempo, se guardan las que alcanzó a hacer.

**Dónde quedan:** artefactos `ios-capturas-iphone-69` / `ios-capturas-iphone-65` del run (más `ios-capturas-logs`: `.xcresult`, logs y `debug/` con la jerarquía de accesibilidad), y commit del bot `chore(ios): capturas de tienda [skip ci]` en `docs/store/ios-screenshots/<iphone-69|iphone-65>/NN-nombre.png` (más `LEEME.txt` con dispositivo, runtime y medidas). Solo se commitea un dispositivo si todas sus medidas y el alfa son válidos.

**Orden (8, las mismas que en Google Play):** 01 inicio-direccion, 02 asignar-con-ia, 03 inicio-tecnico, 04 actividades-equipo, 05 chat, 06 cotizaciones, 07 modulos, 08 inicio-direccion-oscuro. Un hueco = paso omitido (mira `resumen` en el `.xcresult`).

**Láminas de la tienda:** `python scripts/store-demo/enmarcar-capturas.py --aparato <iphone-69|iphone-65|ipad-13> --entrada docs/store/ios-screenshots/<aparato> --salida docs/store/app-store/<aparato>` les pone el titular y el marco. `ios-revision.yml` sube las de `docs/store/app-store`; los textos salen de `docs/store/ficha`.

**Medidas que acepta App Store Connect hoy (vertical, PNG/JPEG, sin alfa, 1-10 por tamaño):**
- iPhone 6.9": 1320x2868, 1290x2796 o 1260x2736. Obligatorio; con él Apple escala el resto de iPhone.
- iPhone 6.5": 1284x2778 o 1242x2688. Solo si no subes 6.9".

**Trampas conocidas:**
- El nombre del simulador NO está fijado: `simctl list devicetypes` decide en cada ejecución (el "Pro Max" más nuevo para 6.9"; 14 Plus / 13-12-11 Pro Max para 6.5"). Si la imagen no trae ninguno, esa clase se omite con aviso.
- `simctl privacy` concede ubicación, fotos y micrófono, pero NO cámara ni notificaciones: el test cierra esas alertas con `addUIInterruptionMonitor` y una revisión explícita de SpringBoard.
- Barra de estado fijada a 9:41, batería 100 %, WiFi y cobertura completas (`simctl status_bar override`); apariencia clara.
- ASC rechaza PNG con transparencia: el flujo los aplana sobre blanco (`scripts/flatten_app_icons.swift`) y comprueba `hasAlpha=no` con `sips`.
- El test depende de los identificadores `tab-*`, `bell-button` y `more-button` de la app (con plan B por etiqueta). Si faltan capturas, abre `debug/dbg-*.txt` del artefacto: es el árbol de accesibilidad real.
- El target `NexaraAppUITests` y su esquema salen de `apps/mobile-native/ios/project.yml`; el flujo falla pronto y con mensaje claro si no están.
