import XCTest

/// Recorre TODAS las pantallas de la app en modo demo y deja una captura de cada
/// una, para compararlas con la app Android (la referencia de diseño y funciones).
///
/// No son capturas de tienda: las de App Store salen de `StoreScreenshotsUITests`.
/// Estas las genera `.github/workflows/ios-screenshots.yml` en cada push a `main`
/// que toque `apps/mobile-native/ios/` y el bot las deja en
/// `docs/ios-paridad/iphone-69/NN-nombre.png` para revisarlas sin Mac.
///
/// Numeración (04-12, ronda 2): el recorrido principal numera solo, de 01 a ~32; cada prueba de abajo
/// arranca en el número que dice su `numero = N` y sigue, SIN HUECOS ni repetidas:
///   33-34 herramientas de dirección · 35-39 herramientas del personal y «Pedir herramienta» · 40 quien administra
///   41-42 almacén · 43-46 pagos · 47-49 «¿Qué sigue?» y proyecto · 50-51 comida · 52-54 «Mi día» y salida
///   55-57 flotilla · 58-59 inicio de dirección · 60-61 festivos · 62-66 gasolina y regreso
///   67-69 estados vacíos · 70-72 estados cargando · 73-84 dirección v2 (asignar con IA, aprobación, búsqueda, cotización).
///   85-87 acciones de la ficha de cotización · 88-91 «Nueva cotización» · 100 en adelante: las pantallas v2 en oscuro (`NEXARA_DEMO_TEMA=oscuro`).
///   200 en adelante: recibos de nómina (Mi perfil, detalle, firma, «Semana» de dirección).
///   300 en adelante: el Perfil premium (tarjeta, Mis números, Mis accesos, Avisos, Seguridad, Dispositivos, Apariencia, Ayuda, Privacidad).
/// El iPhone es solo vertical (Info.plist): no hay capturas horizontales.
/// Reloj: todas arrancan con `NEXARA_DEMO_RELOJ=fijo` (hoy a las 09:41, congelado; ver `DemoClock`).
///
/// Identificadores que usa (los pone la app):
///   tab-inicio  tab-actividades  tab-chat  tab-asistencias  tab-mas
///   bell-button   cabecera-perfil  modulos-clientes  modulos-<clave del módulo>
///
/// Igual que la de tienda, todo es TOLERANTE: lo que no aparece se anota como
/// omitido (con el árbol de accesibilidad adjunto) y el recorrido sigue.
@MainActor
final class ParityScreenshotsUITests: XCTestCase {

    private var app: XCUIApplication!
    private var monitorDeAlertas: NSObjectProtocol?
    private var capturadas: [String] = []
    private var omitidas: [String] = []
    private var numero = 0

    private static let botonesPermitir = [
        "Permitir al usar la app", "Permitir mientras se usa la app", "Permitir una vez",
        "Permitir", "Aceptar", "OK", "Allow While Using App", "Allow Once", "Allow"
    ]

    /// Módulos de «Módulos» en el orden del hub de Android. Los que la app aún no
    /// muestre se anotan como omitidos. Almacén y Herramientas no van aquí: los capturan sus pruebas por rol
    /// (33 a 42) y aquí salían idénticas (28 = 41, 29 = 33) y con números repetidos.
    private static let modulosDelHub: [(clave: String, etiqueta: String, archivo: String)] = [
        ("erp-cotizaciones", "Cotizaciones", "cotizaciones"),
        ("erp-proyectos", "Proyectos", "proyectos"),
        ("kpis-equipo", "Desempeño", "desempeno"),
        ("erp-aprobaciones", "Aprobaciones", "aprobaciones"),
        ("erp-vehiculos", "Vehículos", "vehiculos"),
        ("erp-gastos", "Gastos", "gastos"),
        ("erp-pagos-empleados", "Nómina", "nomina"),
        ("viatics", "Viáticos", "viaticos")
    ]

    override func setUpWithError() throws {
        try super.setUpWithError()
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait
        monitorDeAlertas = addUIInterruptionMonitor(withDescription: "Permisos del sistema") { [weak self] alerta in
            self?.pulsarPermitir(en: alerta) ?? false
        }
        app = XCUIApplication()
        app.launchArguments = ["-NEXARA_DEMO", "1", "-AppleLanguages", "(es-MX)", "-AppleLocale", "es_MX"]
        app.launchEnvironment["NEXARA_DEMO"] = "1"
        app.launchEnvironment["TZ"] = "America/Mexico_City"
        // Hoy a las 09:41, congelado: entradas 08:5x, juntas sin empalmar y cronómetros quietos (`DemoClock`).
        app.launchEnvironment["NEXARA_DEMO_RELOJ"] = "fijo"
        // Un día hábil fijo (viernes): «hoy» no depende del día en que corra el CI.
        app.launchEnvironment["NEXARA_DEMO_DIA"] = "2026-12-04"
        app.launch()
    }

    /// Inicio de dirección general (CEO) en demo: canvas «App · Inicio CEO». Va con número 91+ para
    /// no pisar las capturas del recorrido.
    func testInicioDireccion() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_CEO"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-direccion-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo de dirección")
            return
        }
        Thread.sleep(forTimeInterval: 2)
        numero = 57
        capturar("inicio-direccion")
        deslizarYCapturar("inicio-direccion-abajo")
    }

    /// «Cargar gasolina» y «Regreso del vehículo» (mockups `AppGasolina` y `AppRegreso`). Las fotos
    /// las pone el modo demo y la lectura sale de `fxTicketLeido`/`fxTableroLeido`. Capturas 62 a 66.
    func testGasolinaYRegreso() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-mas", "Módulos") else {
            adjuntarJerarquia("dbg-vehiculos-sin-shell")
            XCTFail("No se llegó a «Módulos» en el demo")
            return
        }
        guard tocarRenglonDelHub("modulos-erp-vehiculos", "Vehículos") else {
            adjuntarJerarquia("dbg-vehiculos-sin-fila")
            XCTFail("No se abrió «Vehículos» desde «Módulos»")
            return
        }
        numero = 61

        guard tocarSiExiste(textoTocable("Cargar gasolina"), timeout: 10) else {
            adjuntarJerarquia("dbg-sin-cargar-gasolina")
            XCTFail("No está el botón «Cargar gasolina»")
            return
        }
        Thread.sleep(forTimeInterval: 1)
        capturar("gasolina-vacia")
        // La primera foto pregunta si se puede leer con IA. Ese aviso es el que pide Apple.
        tocar(app.buttons["Foto del ticket"])
        let aviso = app.alerts.firstMatch
        if aviso.waitForExistence(timeout: 5) {
            capturar("aviso-ia")
            tocar(aviso.buttons["Permitir"])
        } else {
            omitir("aviso-ia: no apareció el aviso de IA")
            adjuntarJerarquia("dbg-sin-aviso-ia")
        }
        usarFotoDemo("ticket")
        tomarFotoDemo(app.buttons["Foto del tablero"], "tablero")
        Thread.sleep(forTimeInterval: 1.5)
        capturar("gasolina-leida")
        // La hoja única (`NxSheet`) cierra con «Cancelar» arriba a la izquierda; con datos pregunta antes de salir.
        _ = tocarSiExiste(textoTocable("Cancelar"), timeout: 3)
        _ = tocarSiExiste(textoTocable("Salir sin guardar"), timeout: 3)
        Thread.sleep(forTimeInterval: 1)

        guard tocarSiExiste(textoTocable("Registrar regreso"), timeout: 8) else {
            adjuntarJerarquia("dbg-sin-regreso")
            XCTFail("No está el botón «Registrar regreso»")
            return
        }
        for slot in ["Frente", "Trasera", "Lateral izq.", "Lateral der.", "Interior frente", "Interior atrás"] {
            let casilla = app.buttons["Tomar foto: \(slot)"]
            var vueltas = 0
            while !(casilla.exists && casilla.isHittable), vueltas < 4 {
                app.swipeUp()
                Thread.sleep(forTimeInterval: 0.4)
                vueltas += 1
            }
            tomarFotoDemo(casilla, slot)
        }
        guard tocarSiExiste(textoTocable("Continuar"), timeout: 5) else {
            adjuntarJerarquia("dbg-sin-continuar")
            XCTFail("No está «Continuar» tras las seis fotos")
            return
        }
        Thread.sleep(forTimeInterval: 1)
        capturar("regreso-sin-foto")
        tomarFotoDemo(app.buttons["Foto del tablero"], "tablero del regreso")
        Thread.sleep(forTimeInterval: 1.5)
        capturar("regreso-leido")
    }

    /// Ola 3: «Mi día» sin entrada, la hoja «¿Cerrar tu jornada?» y «¿Fue un error?». Las fotos las pone el modo
    /// demo. Capturas 52 a 54 (la jornada abierta es la misma pantalla de `01-inicio`: ya no se repite).
    func testTerminarJornada() throws {
        // El demo ya arranca con la jornada abierta (la persona entró hace unas horas): para ver y tocar
        // «Registrar entrada» se relanza SIN entrada (`NEXARA_DEMO_SIN_ENTRADA=1`).
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_SIN_ENTRADA"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-salida-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 51
        capturar("mi-dia-sin-entrada")

        guard tocarSiExiste(textoTocable("Registrar entrada"), timeout: 8) else {
            adjuntarJerarquia("dbg-salida-sin-entrada")
            XCTFail("No está el botón «Registrar entrada» en «Mi día»")
            return
        }
        registrarConFotoDemo("entrada")
        Thread.sleep(forTimeInterval: 1.5)

        // Con el reloj congelado una entrada recién registrada daría «09:41 a 09:41 · 0 min» al salir. La salida se
        // captura con la jornada abierta de siempre (entrada 08:52, 49 min): se relanza el demo normal.
        app.terminate()
        app.launchEnvironment.removeValue(forKey: "NEXARA_DEMO_SIN_ENTRADA")
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-salida-sin-shell-2")
            XCTFail("No aparece la barra de pestañas en el demo")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)

        // Va más abajo que el mapa «A dónde vas»: sin bajar, el toque por coordenada caía en el mapa y abría Mapas.
        let terminar = app.buttons.matching(NSPredicate(format: "label == %@", "Terminar jornada")).firstMatch
        var bajadas = 0
        while !(terminar.exists && terminar.isHittable), bajadas < 6 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            bajadas += 1
        }
        guard tocarSiExiste([terminar], timeout: 8) else {
            adjuntarJerarquia("dbg-salida-sin-boton")
            XCTFail("No está «Terminar jornada» en «Mi día»")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        capturar("hoja-terminar-jornada")

        // La acción de la hoja única va arriba a la derecha y se llama «Cerrar jornada».
        guard tocarSiExiste(textoTocable("Salir sin terminarla"), timeout: 4) || tocarSiExiste(textoTocable("Cerrar jornada"), timeout: 8) else {
            adjuntarJerarquia("dbg-salida-sin-confirmar")
            XCTFail("No está «Cerrar jornada» en la hoja")
            return
        }
        registrarConFotoDemo("salida")
        Thread.sleep(forTimeInterval: 1.5)
        capturar("mi-dia-deshacer-salida")
    }

    /// La checada de «Mi día»: en el demo la cámara ya trae la foto; solo falta confirmarla.
    private func registrarConFotoDemo(_ nombre: String) {
        let registrar = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Registrar con esta foto")).firstMatch
        guard registrar.waitForExistence(timeout: 10) else {
            omitir("checada de \(nombre): no aparece «Registrar con esta foto»")
            return
        }
        tocar(registrar)
    }

    /// «¿Qué sigue?», un proyecto abierto y la foto de la comida (Ola 6 y app por rol). Capturas 47 a 51.
    func testQueSigueProyectoYComida() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_QUE_SIGUE"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-por-rol-sin-shell")
            XCTFail("No se llegó a «Mi día»")
            return
        }
        Thread.sleep(forTimeInterval: 2)
        numero = 46
        // Con agenda del día, «¿Qué sigue?» ya no se repite (capataz 13-12): la sección visible es «Mis pendientes».
        let queSigue = app.staticTexts["Mis pendientes"]
        var vueltas = 0
        while !(queSigue.exists && queSigue.isHittable), vueltas < 6 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            vueltas += 1
        }
        if queSigue.exists {
            capturar("que-sigue")
        } else {
            adjuntarJerarquia("dbg-sin-que-sigue")
            omitir("que-sigue: no aparece en «Mi día»")
            numero = 47
        }

        guard irA("tab-mas", "Módulos") else {
            XCTFail("No se llegó a «Módulos»")
            return
        }
        if tocarRenglonDelHub("modulos-erp-proyectos", "Proyectos") {
            Thread.sleep(forTimeInterval: 1.5)
            let tarjeta = app.descendants(matching: .any).matching(identifier: "proyecto-tarjeta").firstMatch
            if tarjeta.waitForExistence(timeout: 8) {
                tocar(tarjeta)
                Thread.sleep(forTimeInterval: 1.5)
                capturar("proyecto-detalle")
                // El proyecto ya no tiene pestañas: el cronograma y lo demás van abajo, en la misma pantalla.
                app.swipeUp()
                Thread.sleep(forTimeInterval: 1.0)
                capturar("proyecto-cronograma")
            } else {
                adjuntarJerarquia("dbg-sin-tarjeta-proyecto")
                omitir("proyecto-detalle: no aparece la tarjeta")
            }
        } else {
            omitir("proyecto-detalle: no está en «Módulos»")
        }

        numero = 49
        guard irA("tab-asistencias", "Asistencia") else {
            omitir("comida-lugar: no se llegó a Asistencia")
            return
        }
        guard tocarSiExiste(textoTocable("Comidas"), timeout: 6),
              tocarSiExiste(textoTocable("Salir a comer"), timeout: 8) else {
            adjuntarJerarquia("dbg-sin-salir-a-comer")
            omitir("comida-lugar: no aparece «Salir a comer»")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        capturar("comida-lugar")
        if tocarSiExiste(textoTocable("No estoy en oficina"), timeout: 5) {
            capturar("comida-fuera-de-oficina")
        }
    }

    /// Vehículos del CEO (`NEXARA_DEMO_CEO=1`): la flotilla y la ficha, sin «Solicitar» ni «Salida».
    /// Capturas 55 a 57.
    func testFlotillaDireccion() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_CEO"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-mas", "Módulos") else {
            adjuntarJerarquia("dbg-flotilla-sin-shell")
            XCTFail("No se llegó a «Módulos» en el demo de dirección")
            return
        }
        guard tocarRenglonDelHub("modulos-erp-vehiculos", "Vehículos") else {
            adjuntarJerarquia("dbg-flotilla-sin-fila")
            XCTFail("No se abrió «Vehículos» desde «Módulos»")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 54
        capturar("flotilla-direccion")
        XCTAssertFalse(app.buttons["Solicitar"].exists, "El CEO no debe ver «Solicitar»")
        XCTAssertFalse(app.buttons["Registrar salida"].exists, "El CEO no debe ver «Registrar salida»")
        // La misma unidad sale dos veces: arriba quién la trae (abre el préstamo) y en «Flotilla» su ficha.
        tocar(app.staticTexts["Ford Ranger"].firstMatch)
        XCTAssertTrue(buscar(textoTocable("Reportar problema"), timeout: 8) != nil, "Tocar un vehículo prestado no abrió su préstamo")
        _ = tocarSiExiste([app.buttons["Cerrar"].firstMatch], timeout: 4)
        let vehiculo = app.descendants(matching: .any).matching(identifier: "flotilla-unidad-11").firstMatch
        var vueltas = 0
        while !(vehiculo.exists && vehiculo.isHittable), vueltas < 6 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            vueltas += 1
        }
        guard vehiculo.exists else {
            adjuntarJerarquia("dbg-flotilla-sin-vehiculo")
            XCTFail("«Flotilla» no lista la unidad")
            return
        }
        capturar("flotilla-lista")
        tocar(vehiculo)
        XCTAssertTrue(app.staticTexts["En qué se va cada kilómetro"].waitForExistence(timeout: 8), "No se abrió la ficha")
        Thread.sleep(forTimeInterval: 0.5)
        capturar("flotilla-ficha")
    }

    /// En el demo la cámara ya trae una foto de muestra: solo falta «Usar esta foto».
    private func tomarFotoDemo(_ casilla: XCUIElement, _ nombre: String) {
        guard casilla.waitForExistence(timeout: 5) else {
            omitir("foto de \(nombre): no aparece la casilla")
            adjuntarJerarquia("dbg-sin-casilla-\(nombre)")
            return
        }
        tocar(casilla)
        usarFotoDemo(nombre)
    }

    private func usarFotoDemo(_ nombre: String) {
        let usar = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Usar esta foto")).firstMatch
        guard usar.waitForExistence(timeout: 8) else {
            omitir("foto de \(nombre): no aparece «Usar esta foto»")
            adjuntarJerarquia("dbg-sin-usar-\(nombre)")
            return
        }
        tocar(usar)
        Thread.sleep(forTimeInterval: 1)
    }

    /// Festivo de ley que no le toca (mockup de festivos, tablero «App · quien descansa»):
    /// `NEXARA_DEMO_FESTIVO=descansa`. Captura 60.
    func testFestivoDescansa() throws {
        capturarFestivo("descansa", titulo: "Hoy descansas", numeroPrevio: 59)
    }

    /// Festivo trabajado con horario propio (tablero «App · a quien le toca laborar»):
    /// `NEXARA_DEMO_FESTIVO=labora`, sin entrada todavía (el botón «Registrar entrada»). Captura 61.
    func testFestivoLabora() throws {
        capturarFestivo("labora", titulo: "Hoy te toca de 10:00 a 14:00", numeroPrevio: 60)
    }

    /// Relanza el demo con el festivo pedido, espera su título en «Mi día» y captura
    /// `NN-festivo-<modo>`. Si el título no aparece, adjunta el árbol y captura igual.
    private func capturarFestivo(_ modo: String, titulo: String, numeroPrevio: Int) {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_FESTIVO"] = modo
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-festivo-\(modo)-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo del festivo (\(modo))")
            return
        }
        let encabezado = app.staticTexts.matching(NSPredicate(format: "label == %@", titulo)).firstMatch
        if buscar([encabezado], timeout: 15) == nil {
            adjuntarJerarquia("dbg-festivo-\(modo)-sin-titulo")
        }
        Thread.sleep(forTimeInterval: 1)
        numero = numeroPrevio
        capturar("festivo-\(modo)")
    }

    func testRecorridoDeParidad() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-sin-shell")
            XCTFail("No aparece la barra de pestañas: el modo demo no llegó al shell")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)

        capturar("inicio")
        deslizarYCapturar("inicio-abajo")

        // La campana vive solo en Inicio (una sola cabecera por pestaña raíz): ahí se abre la bandeja.
        let raizInicio = tituloActual()
        if tocarSiExiste(notificaciones(), timeout: 4) {
            capturar("notificaciones")
            volver(a: raizInicio)
        } else {
            omitir("notificaciones: no hay bell-button en Inicio")
        }

        if irA("tab-actividades", "Actividades") {
            capturar("actividades")
            // El chip lleva su cuenta: «Mi equipo, 9».
            if tocarSiExiste([app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Mi equipo")).firstMatch], timeout: 3) {
                capturar("actividades-equipo")
                _ = tocarSiExiste(textoTocable("Mías"), timeout: 3)
            } else {
                omitir("actividades-equipo: no hay «Mi equipo»")
            }
            let raiz = tituloActual()
            if abrirPrimeraFila([app.buttons["actividad-detalle"].firstMatch] + primeraFila()) {
                // El detalle abre en Evidencias si la actividad está en curso: se toca «Detalle» para que
                // la captura 05 sea de verdad la pestaña Detalle (antes salía igual a la 06).
                Thread.sleep(forTimeInterval: 0.8)
                _ = tocarSiExiste(textoTocable("Detalle"), timeout: 4)
                capturar("detalle-actividad")
                if tocarSiExiste(textoTocable("Evidencias"), timeout: 3) { capturar("detalle-evidencias") }
                if tocarSiExiste(textoTocable("Historial"), timeout: 3) { capturar("detalle-historial") }
                volver(a: raiz)
            } else {
                omitir("detalle-actividad: no se abrió ninguna tarjeta")
            }
        } else {
            omitir("actividades: no hay pestaña")
        }

        if irA("tab-asistencias", "Asistencia") {
            capturar("asistencias")
            deslizarYCapturar("asistencias-abajo")
            if tocarSiExiste(textoTocable("Comidas"), timeout: 3) { capturar("asistencias-comidas") }
            if tocarSiExiste(textoTocable("Trayectoria"), timeout: 3) { capturar("asistencias-trayectoria") }
        } else {
            omitir("asistencias: no hay pestaña")
        }

        if irA("tab-chat", "Chat") {
            // La conversación la captura `testChatConversacion` (82): aquí salía idéntica (14 = 82).
            capturar("chat")
        } else {
            omitir("chat: no hay pestaña")
        }

        guard irA("tab-mas", "Módulos") else {
            omitir("mas: no hay pestaña")
            cerrarRecorrido()
            return
        }
        capturar("mas")
        deslizarYCapturar("mas-abajo")
        let raizMas = tituloActual()

        abrirPerfilDesdeModulos(nombre: "mi-perfil", raiz: raizMas, conScroll: true)
        abrirDelHub("modulos-clientes", "Clientes", nombre: "clientes", raiz: raizMas, conScroll: false)
        for modulo in Self.modulosDelHub {
            abrirDelHub("modulos-\(modulo.clave)", modulo.etiqueta, nombre: modulo.archivo, raiz: raizMas, conScroll: true)
        }

        cerrarRecorrido()
    }

    // MARK: - App por rol (capturas 60 a 75)

    /// Facturación: la lista, una factura a parcialidades con su pago y el alta.
    func testFacturacion() throws {
        guard abrirModulo("invoicing", "Facturación", rol: nil) else { return }
        numero = 179
        capturar("facturas")
        if tocarSiExiste(textoTocable("Nueva factura"), timeout: 4) {
            capturar("nueva-factura")
            _ = tocarSiExiste(textoTocable("Cancelar"), timeout: 4)
        } else {
            omitir("nueva-factura: no está el «+»")
        }
        guard tocarSiExiste(textoTocable("Plaza del Valle"), timeout: 6) else {
            adjuntarJerarquia("dbg-sin-factura")
            XCTFail("No se abre la factura de Plaza del Valle")
            return
        }
        capturar("factura")
        deslizarYCapturar("factura-abajo")
    }

    /// Herramientas de dirección: préstamos de toda la empresa e inventario, sin escáner ni kit.
    func testHerramientasDireccion() throws {
        guard abrirModulo("erp-herramientas", "Herramientas", rol: nil) else { return }
        numero = 32
        capturar("herramientas-direccion")
        XCTAssertFalse(escaner().exists, "Dirección no debe ver el escáner")
        XCTAssertFalse(pastilla("Mi kit").first?.exists ?? false, "Dirección no debe ver «Mi kit»")
        XCTAssertFalse(app.buttons["Pedir herramienta"].exists, "Dirección no pide préstamos")
        if tocarSiExiste(pastilla("Inventario"), timeout: 4) {
            capturar("herramientas-direccion-inventario")
        } else {
            omitir("herramientas-direccion-inventario: no está la pastilla")
        }
    }

    /// Herramientas del personal: su kit, sus préstamos y «Pedir herramienta», sin escáner.
    func testHerramientasPersonalYPedirPrestamo() throws {
        guard abrirModulo("erp-herramientas", "Herramientas", rol: "personal") else { return }
        numero = 34
        capturar("herramientas-personal")
        XCTAssertFalse(escaner().exists, "El personal no debe ver el escáner")
        guard tocarSiExiste(textoTocable("Pedir herramienta"), timeout: 8) else {
            adjuntarJerarquia("dbg-sin-pedir-prestamo")
            XCTFail("No está el botón «Pedir herramienta»")
            return
        }
        capturar("pedir-prestamo")
        guard tocarSiExiste(textoTocable("Elige la herramienta"), timeout: 5) else {
            omitir("pedir-prestamo: no está el campo de la herramienta")
            return
        }
        // El del selector: debajo sigue el formulario, con su propio campo «Qué vas a hacer con ella».
        let buscador = app.textFields.matching(
            NSPredicate(format: "placeholderValue == %@ OR label == %@", "Nombre, modelo o serie", "Nombre, modelo o serie")
        ).firstMatch
        guard buscador.waitForExistence(timeout: 5) else {
            adjuntarJerarquia("dbg-sin-buscador-de-herramienta")
            XCTFail("«Elige la herramienta» no abrió su buscador")
            return
        }
        tocar(buscador)
        buscador.typeText("zzz")
        Thread.sleep(forTimeInterval: 1.5)
        capturar("pedir-prestamo-sin-resultados")
        tocar(buscador)
        for _ in 0..<3 { buscador.typeText(XCUIKeyboardKey.delete.rawValue) }
        buscador.typeText("taladro")
        Thread.sleep(forTimeInterval: 1.5)
        capturar("pedir-prestamo-resultados")
        if tocarSiExiste(textoTocable("Taladro percutor"), timeout: 4) {
            capturar("pedir-prestamo-formulario")
        } else {
            omitir("pedir-prestamo-formulario: no salió el resultado")
        }
    }

    /// Herramientas de quien administra: escáner arriba, por aprobar, préstamos e inventario. Sus pestañas de
    /// préstamos e inventario son las mismas que las de dirección (33-34): aquí solo se captura la pantalla que
    /// las distingue, la del escáner. Captura 40.
    func testHerramientasAdministra() throws {
        guard abrirModulo("erp-herramientas", "Herramientas", rol: "ivan") else { return }
        numero = 39
        capturar("herramientas-administra")
        XCTAssertTrue(escaner().waitForExistence(timeout: 5), "Quien administra debe ver el escáner")
    }

    /// Almacén de dirección: existencias y movimientos con quién los hizo, sin escáner.
    func testAlmacenDireccion() throws {
        guard abrirModulo("erp-almacen", "Almacén", rol: nil) else { return }
        numero = 40
        capturar("almacen-direccion")
        XCTAssertFalse(escaner().exists, "Dirección no debe ver el escáner")
        if tocarSiExiste(pastilla("Movimientos"), timeout: 4) {
            capturar("almacen-direccion-movimientos")
        } else {
            omitir("almacen-direccion-movimientos: no está la pastilla")
        }
    }

    /// Pagos: registrar, confirmar con a quién y cuánto, y la fila ya pagada. Capturas 43 a 46.
    func testPagosRegistrarYConfirmar() throws {
        guard abrirModulo("erp-pagos-empleados", "Nómina", rol: nil) else { return }
        numero = 42
        // «Registrar pago» (el «+» de la barra) y «Marcar pagado» solo existen en «Lista de pagos».
        _ = tocarSiExiste(textoTocable("Lista de pagos"), timeout: 6)
        capturar("pagos")
        if tocarSiExiste(textoTocable("Registrar pago"), timeout: 6) {
            capturar("pagos-registrar")
            // La hoja única (`NxSheet`) trae «Cancelar» arriba a la izquierda: se toca sin subir. Si algún día
            // quedara fuera de la pantalla, se sube hasta verlo: tocarlo sin subir no cierra la hoja y el
            // siguiente toque caería dentro de ella.
            let cancelar = app.buttons["Cancelar"].firstMatch
            var subidas = 0
            while !(cancelar.exists && cancelar.isHittable), subidas < 4 {
                app.swipeUp()
                Thread.sleep(forTimeInterval: 0.4)
                subidas += 1
            }
            tocar(cancelar)
            Thread.sleep(forTimeInterval: 1)
        } else {
            omitir("pagos-registrar: no está el botón")
        }
        let marcar = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Marcar pagado")).firstMatch
        var vueltas = 0
        while !(marcar.exists && marcar.isHittable), vueltas < 4 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            vueltas += 1
        }
        guard marcar.exists else {
            adjuntarJerarquia("dbg-sin-marcar-pagado")
            XCTFail("No está «Marcar pagado» en ningún borrador")
            return
        }
        tocar(marcar)
        let alerta = app.alerts.firstMatch
        guard alerta.waitForExistence(timeout: 5) else {
            adjuntarJerarquia("dbg-sin-confirmacion")
            XCTFail("Marcar pagado no pidió confirmación")
            return
        }
        capturar("pagos-confirmar-pagado")
        tocar(alerta.buttons["Sí, marcar pagado"])
        Thread.sleep(forTimeInterval: 1.5)
        capturar("pagos-marcado")
    }

    /// Relanza el demo con el rol pedido y abre un módulo de «Módulos». Si no llega, el fallo ya quedó dicho.
    private func abrirModulo(_ clave: String, _ etiqueta: String, rol: String?) -> Bool {
        app.terminate()
        if let rol { app.launchEnvironment["NEXARA_DEMO_ROL"] = rol }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-mas", "Módulos") else {
            adjuntarJerarquia("dbg-\(clave)-sin-shell")
            XCTFail("No se llegó a «Módulos» en el demo")
            return false
        }
        guard tocarRenglonDelHub("modulos-\(clave)", etiqueta) else {
            adjuntarJerarquia("dbg-\(clave)-sin-fila")
            XCTFail("No se abrió «\(etiqueta)» desde «Módulos»")
            return false
        }
        Thread.sleep(forTimeInterval: 1.5)
        return true
    }

    /// El botón del escáner único, junto al campo del código.
    private func escaner() -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Escanear ")).firstMatch
    }

    /// Una pastilla con cuenta («Inventario · 9»): se busca por cómo empieza.
    private func pastilla(_ texto: String) -> [XCUIElement] {
        [app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", texto)).firstMatch]
    }

    // MARK: - Estados vacío y cargando (capturas 67 a 72)

    /// Demo con las listas vacías (`NEXARA_DEMO_VACIO=1`): el estado vacío de Mis actividades, de las
    /// notificaciones y de Clientes. Capturas 67 a 69.
    func testEstadosVacios() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_VACIO"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-vacios-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo vacío")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 66
        // La campana vive solo en Inicio: ahí se abre la bandeja (vacía).
        let raizInicio = tituloActual()
        if tocarSiExiste(notificaciones(), timeout: 4) {
            Thread.sleep(forTimeInterval: 1.5)
            capturar("notificaciones-vacio")
            volver(a: raizInicio)
        } else {
            omitir("notificaciones-vacio: no hay bell-button en Inicio")
        }
        if irA("tab-actividades", "Actividades") {
            Thread.sleep(forTimeInterval: 1.5)
            capturar("actividades-vacio")
        } else {
            omitir("actividades-vacio: no hay pestaña")
        }
        if irA("tab-mas", "Módulos") {
            subirAlPrincipio()
            if tocarRenglonDelHub("modulos-clientes", "Clientes") {
                Thread.sleep(forTimeInterval: 1.5)
                capturar("clientes-vacio")
            } else {
                omitir("clientes-vacio: no se abrió desde «Módulos»")
            }
        } else {
            omitir("notificaciones-vacio y clientes-vacio: no hay «Módulos»")
        }
    }

    /// Demo lento (`NEXARA_DEMO_LENTO=1`): las lecturas de esas listas tardan 40 s, así el esqueleto de carga
    /// queda en pantalla. Capturas 70 a 72.
    func testEstadosCargando() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_LENTO"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-cargando-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo lento")
            return
        }
        Thread.sleep(forTimeInterval: 1)
        numero = 69
        let raizInicio = tituloActual()
        if tocarSiExiste(notificaciones(), timeout: 4) {
            Thread.sleep(forTimeInterval: 1)
            capturar("cargando-notificaciones")
            volver(a: raizInicio)
        } else {
            omitir("cargando-notificaciones: no hay bell-button en Inicio")
        }
        if irA("tab-actividades", "Actividades") {
            Thread.sleep(forTimeInterval: 1)
            capturar("cargando-actividades")
        } else {
            omitir("cargando-actividades: no hay pestaña")
        }
        if irA("tab-mas", "Módulos") {
            subirAlPrincipio()
            if tocarRenglonDelHub("modulos-clientes", "Clientes") {
                Thread.sleep(forTimeInterval: 1)
                capturar("cargando-clientes")
            } else {
                omitir("cargando-clientes: no se abrió desde «Módulos»")
            }
        } else {
            omitir("cargando-notificaciones y cargando-clientes: no hay «Módulos»")
        }
    }

    // MARK: - Recorrido

    private func cerrarRecorrido() {
        let resumen = "Capturadas (\(capturadas.count)): \(capturadas.joined(separator: ", "))\n"
            + "Omitidas (\(omitidas.count)):\n" + omitidas.map { "  - \($0)" }.joined(separator: "\n") + "\n"
        adjuntarTexto("resumen", resumen)
        XCTAssertFalse(capturadas.isEmpty, "No se pudo hacer ni una captura")
    }

    /// Abre un renglón del hub (desplazándose si hace falta), captura arriba y abajo y vuelve.
    /// «Mi perfil» se abre con tu foto de la cabecera (en Módulos ya no hay renglón de cuenta).
    private func abrirPerfilDesdeModulos(nombre: String, raiz: String, conScroll: Bool) {
        subirAlPrincipio()
        let avatar = app.descendants(matching: .any).matching(identifier: "cabecera-perfil").firstMatch
        guard tocarSiExiste([avatar, app.buttons["Tu perfil"]], timeout: 6, pausa: 1.5) else {
            omitir("\(nombre): no se abrió desde la foto de «Módulos»")
            return
        }
        capturar(nombre)
        if conScroll { deslizarYCapturar("\(nombre)-abajo") }
        volver(a: raiz)
    }

    private func abrirDelHub(_ id: String, _ etiqueta: String, nombre: String, raiz: String, conScroll: Bool) {
        subirAlPrincipio()
        guard tocarRenglonDelHub(id, etiqueta) else {
            omitir("\(nombre): no se abrió desde «Módulos»")
            return
        }
        capturar(nombre)
        if conScroll { deslizarYCapturar("\(nombre)-abajo") }
        volver(a: raiz)
    }

    /// Toca el renglón del hub y COMPRUEBA que se abrió esa pantalla (el título de la barra es el nombre del
    /// módulo). Antes, un renglón tapado por la barra inferior se tocaba por coordenada y caía en el de al
    /// lado: «Herramientas» salía igual a «Almacén». Si se abre otra cosa, vuelve y sigue buscando.
    private func tocarRenglonDelHub(_ id: String, _ etiqueta: String) -> Bool {
        let raiz = tituloActual()
        for _ in 0..<8 {
            guard let fila = buscar(renglon(id, etiqueta), timeout: 1) else {
                app.swipeUp()
                Thread.sleep(forTimeInterval: 0.5)
                continue
            }
            guard fila.isHittable else {
                // Fuera de la pantalla o tapada: arriba de la barra se baja, abajo se sube.
                if fila.frame.minY < 160 { app.swipeDown() } else { app.swipeUp() }
                Thread.sleep(forTimeInterval: 0.5)
                continue
            }
            tocar(fila)
            Thread.sleep(forTimeInterval: 1.2)
            if tituloActual() == etiqueta { return true }
            volver(a: raiz)
        }
        return false
    }

    private func subirAlPrincipio() {
        for _ in 0..<3 {
            app.swipeDown()
            Thread.sleep(forTimeInterval: 0.3)
        }
    }

    /// Y del primer texto que está dentro del scroll: baja o sube cuando la pantalla se desplaza.
    private func posicionDeReferencia() -> CGFloat? {
        let texto = app.scrollViews.firstMatch.descendants(matching: .staticText).firstMatch
        guard texto.exists else { return nil }
        return texto.frame.minY
    }

    /// Desliza una pantalla hacia arriba y captura solo si el contenido SE DESPLAZÓ de verdad (más de
    /// 120 pt). Comparar las imágenes no servía: el cronómetro de Inicio cambia cada segundo y salía una
    /// segunda captura casi idéntica a la primera (02 ≈ 01, 34 ≈ 33).
    private func deslizarYCapturar(_ nombre: String) {
        let antesY = posicionDeReferencia()
        let antes = XCUIScreen.main.screenshot().pngRepresentation
        // Dos deslizadas: una sola dejaba la segunda captura casi igual a la primera (91 ≈ 92).
        app.swipeUp()
        Thread.sleep(forTimeInterval: 0.5)
        app.swipeUp()
        Thread.sleep(forTimeInterval: 0.8)
        let despuesY = posicionDeReferencia()
        let seDesplazo: Bool
        if let antesY, let despuesY {
            seDesplazo = abs(despuesY - antesY) > 120
        } else {
            seDesplazo = antes != XCUIScreen.main.screenshot().pngRepresentation
        }
        if seDesplazo {
            capturar(nombre)
        } else {
            omitir("\(nombre): no hay más contenido debajo")
        }
        app.swipeDown()
        app.swipeDown()
        app.swipeDown()
        Thread.sleep(forTimeInterval: 0.5)
    }

    // MARK: - Captura

    private func capturar(_ nombre: String) {
        despejarAlertas()
        esperarSinCarga()
        numero += 1
        let etiqueta = String(format: "%02d-%@", numero, nombre)
        let pantalla = XCUIScreen.main.screenshot()
        let adjunto = XCTAttachment(screenshot: pantalla)
        adjunto.name = etiqueta
        adjunto.lifetime = .keepAlways
        add(adjunto)
        if let ruta = ProcessInfo.processInfo.environment["NEXARA_SHOT_DIR"], !ruta.isEmpty {
            let carpeta = URL(fileURLWithPath: ruta, isDirectory: true)
            try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
            try? pantalla.pngRepresentation.write(to: carpeta.appendingPathComponent("\(etiqueta).png"))
        }
        capturadas.append(etiqueta)
    }

    private func omitir(_ motivo: String) {
        omitidas.append(motivo)
        adjuntarJerarquia("dbg-\(omitidas.count)")
    }

    private func adjuntarTexto(_ nombre: String, _ texto: String) {
        let adjunto = XCTAttachment(string: texto)
        adjunto.name = nombre
        adjunto.lifetime = .keepAlways
        add(adjunto)
    }

    private func adjuntarJerarquia(_ nombre: String) {
        adjuntarTexto(nombre, app.debugDescription)
    }

    // MARK: - Elementos

    private func pestana(_ id: String, _ etiqueta: String) -> [XCUIElement] {
        [
            app.descendants(matching: .any).matching(identifier: id).firstMatch,
            app.tabBars.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch,
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch
        ]
    }

    private func irA(_ id: String, _ etiqueta: String) -> Bool {
        tocarSiExiste(pestana(id, etiqueta), timeout: 6)
    }

    private func notificaciones() -> [XCUIElement] {
        [
            app.descendants(matching: .any).matching(identifier: "bell-button").firstMatch,
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Notificaciones")).firstMatch
        ]
    }

    private func renglon(_ id: String, _ etiqueta: String) -> [XCUIElement] {
        [
            app.descendants(matching: .any).matching(identifier: id).firstMatch,
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch,
            app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch
        ]
    }

    /// Una pestaña interna, un segmento o un botón por su texto visible.
    private func textoTocable(_ texto: String) -> [XCUIElement] {
        [
            app.buttons.matching(NSPredicate(format: "label == %@", texto)).firstMatch,
            app.segmentedControls.buttons.matching(NSPredicate(format: "label == %@", texto)).firstMatch,
            app.staticTexts.matching(NSPredicate(format: "label == %@", texto)).firstMatch
        ]
    }

    private func primeraFila() -> [XCUIElement] {
        [app.cells.firstMatch, app.scrollViews.buttons.firstMatch, app.scrollViews.otherElements.buttons.firstMatch]
    }

    private func tituloActual() -> String {
        let barra = app.navigationBars.firstMatch
        return barra.exists ? barra.identifier : ""
    }

    private func abrirPrimeraFila(_ candidatos: [XCUIElement]? = nil) -> Bool {
        let antes = tituloActual()
        guard tocarSiExiste(candidatos ?? primeraFila(), timeout: 6) else { return false }
        let limite = Date().addingTimeInterval(4)
        while Date() < limite {
            if tituloActual() != antes { return true }
            Thread.sleep(forTimeInterval: 0.3)
        }
        return false
    }

    private func volver(a raiz: String) {
        for intento in 0..<3 {
            if tituloActual() == raiz { return }
            despejarAlertas()
            switch intento {
            case 0:
                let cerrar = ["Cerrar", "Listo", "Hecho"].map {
                    app.buttons.matching(NSPredicate(format: "label == %@", $0)).firstMatch
                }
                if !tocarSiExiste(cerrar, timeout: 1, pausa: 0.4) {
                    let atras = app.navigationBars.buttons.firstMatch
                    if atras.exists { tocar(atras) }
                }
            case 1:
                let inicio = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
                inicio.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)))
            default:
                let atras = app.navigationBars.buttons.firstMatch
                if atras.exists { tocar(atras) }
            }
            Thread.sleep(forTimeInterval: 0.8)
        }
    }

    // MARK: - Toques tolerantes

    private func buscar(_ candidatos: [XCUIElement], timeout: TimeInterval) -> XCUIElement? {
        let limite = Date().addingTimeInterval(timeout)
        repeat {
            for candidato in candidatos where candidato.exists { return candidato }
            Thread.sleep(forTimeInterval: 0.25)
        } while Date() < limite
        return nil
    }

    /// «Asignar con IA» vive más abajo en el Inicio: hay que deslizar hasta tenerlo libre de la barra de pestañas.
    /// El deslizamiento lento arrancaba sobre el mapa y no movía la página: el toque caía en la pestaña Chat (28-12-2026).
    @discardableResult
    private func dejarALaVista(_ elemento: XCUIElement) -> Bool {
        let alto = app.frame.height
        for _ in 0..<6 {
            guard elemento.exists else { return false }
            let y = elemento.frame.midY
            if y > 110 && y < alto - 170 { return true }
            if y >= alto - 170 { app.swipeUp() } else { app.swipeDown() }
            Thread.sleep(forTimeInterval: 0.8)
        }
        guard elemento.exists else { return false }
        return elemento.frame.midY > 110 && elemento.frame.midY < alto - 170
    }

    @discardableResult
    private func tocarSiExiste(_ candidatos: [XCUIElement], timeout: TimeInterval = 6, pausa: TimeInterval = 0.8) -> Bool {
        despejarAlertas()
        guard let elemento = buscar(candidatos, timeout: timeout) else { return false }
        tocar(elemento)
        Thread.sleep(forTimeInterval: pausa)
        return true
    }

    private func tocar(_ elemento: XCUIElement) {
        if elemento.isHittable {
            elemento.tap()
        } else {
            elemento.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
    }

    private func esperarSinCarga(_ segundos: TimeInterval = 5) {
        let limite = Date().addingTimeInterval(segundos)
        while Date() < limite {
            if app.activityIndicators.count == 0 { return }
            Thread.sleep(forTimeInterval: 0.3)
        }
    }

    // MARK: - Alertas del sistema

    private func despejarAlertas() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for _ in 0..<3 {
            let alerta = springboard.alerts.firstMatch
            guard alerta.exists, pulsarPermitir(en: alerta) else { return }
            Thread.sleep(forTimeInterval: 0.6)
        }
    }

    private func pulsarPermitir(en alerta: XCUIElement) -> Bool {
        for nombre in Self.botonesPermitir {
            let boton = alerta.buttons[nombre]
            if boton.exists {
                boton.tap()
                return true
            }
        }
        let cualquiera = alerta.buttons.firstMatch
        if cualquiera.exists {
            cualquiera.tap()
            return true
        }
        return false
    }

    // MARK: - Dirección v2 (04-12): asignar con IA, aprobación, búsqueda de Módulos y ficha de cotización
    //   73-75 «Asignar con IA» (propuestas · escuchando · sin IA) · 76 hoja de aprobación · 77 búsqueda de Módulos
    //   78-80 ficha de cotización (etapas · partidas · historial)

    /// Hoja «Asignar con IA y por voz» en el Inicio de dirección, ya interpretada (dos propuestas editables).
    func testAsignarConIaPropuestas() throws {
        abrirAsignarConIa(modo: "propuestas", base: 72, nombre: "asignar-ia-propuestas")
    }

    /// Cliente nuevo de quien no puede darlo de alta: un solo tipo y el botón «Solicitar a…» (450-451).
    func testAsignarConIaSolicitar() throws {
        abrirAsignarConIa(modo: "solicitar", base: 449, nombre: "asignar-ia-solicitar")
        let solicitar = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Solicitar")).firstMatch
        // El botón vive fijo abajo: se desliza siempre, para enseñar el final de la tarjeta.
        for _ in 0..<2 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.8)
        }
        XCTAssertTrue(solicitar.exists, "La propuesta no trae el botón «Solicitar a…»")
        capturar("asignar-ia-solicitar-abajo")
    }

    /// La misma hoja grabando en manos libres (ondas en vivo y candado), sin abrir el micrófono real.
    func testAsignarConIaEscuchando() throws {
        abrirAsignarConIa(modo: "escuchando", base: 73, nombre: "asignar-ia-escuchando")
    }

    /// La IA no responde: mensaje en español y salida al formulario normal.
    func testAsignarConIaSinIa() throws {
        abrirAsignarConIa(modo: "sinia", base: 74, nombre: "asignar-ia-sin-ia")
    }

    /// La hoja recién abierta: micrófono grande (mantener para hablar, candado para manos libres) y el campo de texto.
    func testAsignarConIaInicio() throws {
        abrirAsignarConIa(modo: "", base: 83, nombre: "asignar-ia-inicio")
    }

    /// Baja hasta «Asignar con IA» en el Inicio de dirección, lo toca y comprueba que la hoja abrió de verdad.
    private func abrirHojaDeAsignar() -> Bool {
        let boton = app.descendants(matching: .any).matching(identifier: "asistente-boton").firstMatch
        guard boton.waitForExistence(timeout: 10), dejarALaVista(boton) else {
            adjuntarJerarquia("dbg-asignar-ia-sin-boton")
            XCTFail("No se pudo dejar a la vista el botón «Asignar» del Inicio de dirección")
            return false
        }
        tocar(boton)
        // Cualquier pieza de la hoja vale; el botón que la abre no es una de ellas.
        let pieza = app.descendants(matching: .any).matching(
            NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "asistente-", "asistente-boton")
        ).firstMatch
        guard pieza.waitForExistence(timeout: 10) else {
            adjuntarJerarquia("dbg-asignar-ia-sin-hoja")
            XCTFail("Tocar «Asignar» no abrió la hoja «Asignar con IA»")
            return false
        }
        return true
    }

    private func abrirAsignarConIa(modo: String, base: Int, nombre: String) {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_CEO"] = "1"
        if !modo.isEmpty { app.launchEnvironment["NEXARA_DEMO_ASISTENTE"] = modo }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-asignar-ia-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo de dirección")
            return
        }
        Thread.sleep(forTimeInterval: 2)
        guard abrirHojaDeAsignar() else { return }
        // Sin lo que promete el nombre de la captura, la prueba falla: antes pasaba con una foto del Chat.
        let esperado: String
        switch modo {
        case "propuestas", "solicitar": esperado = "asistente-propuesta-"
        case "escuchando": esperado = "asistente-grabando"
        case "sinia": esperado = "asistente-formulario-normal"
        default: esperado = "asistente-microfono"
        }
        let contenido = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@", esperado)).firstMatch
        guard contenido.waitForExistence(timeout: 12) else {
            adjuntarJerarquia("dbg-\(nombre)-sin-contenido")
            XCTFail("La hoja «Asignar con IA» abrió, pero no enseña «\(esperado)»")
            return
        }
        Thread.sleep(forTimeInterval: 1)
        numero = base
        capturar(nombre)
    }

    /// «Asignar actividad» con el formulario normal (18-12-2026): persona → Área → Tipo → equipos → equipo extra
    /// con la carga de hoy. 160-166. Se llega por «Asignar con el formulario normal» de la hoja sin IA.
    func testAsignarActividadPorAreaYTipo() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_CEO"] = "1"
        app.launchEnvironment["NEXARA_DEMO_ASISTENTE"] = "sinia"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-asignar-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo de dirección")
            return
        }
        Thread.sleep(forTimeInterval: 2)
        guard abrirHojaDeAsignar() else { return }
        guard tocarSiExiste([
            app.descendants(matching: .any).matching(identifier: "asistente-formulario-normal").firstMatch,
            app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "formulario normal")).firstMatch
        ], timeout: 10) else {
            adjuntarJerarquia("dbg-asignar-sin-formulario-normal")
            XCTFail("No está «Asignar con el formulario normal»")
            return
        }
        numero = 159
        capturar("asignar-persona")
        guard tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Diego")).firstMatch], timeout: 10) else {
            adjuntarJerarquia("dbg-asignar-sin-persona")
            XCTFail("No sale Diego en «¿A quién se la asignas?»")
            return
        }
        Thread.sleep(forTimeInterval: 3)
        capturar("asignar-area")
        guard tocarSiExiste([app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Proyectos")).firstMatch], timeout: 10) else {
            adjuntarJerarquia("dbg-asignar-sin-area")
            XCTFail("No sale el área Proyectos")
            return
        }
        // Los tipos salen debajo de las áreas: se baja hasta verlos (la lista solo pinta lo que está a la vista).
        let instalacion = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Instalación")).firstMatch
        for _ in 0..<5 where !(instalacion.exists && instalacion.isHittable) {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.8)
        }
        capturar("asignar-tipo")
        guard tocarSiExiste([instalacion], timeout: 10) else {
            adjuntarJerarquia("dbg-asignar-sin-tipo")
            XCTFail("No sale el tipo Instalación")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        capturar("asignar-tipo-elegido")
        for nombre in ["asignar-equipo-extra", "asignar-equipos", "asignar-datos"] {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 1)
            capturar(nombre)
        }
    }

    /// Inicio de dirección: toca la primera aprobación y captura su hoja (monto, quién lo pide, Aprobar y Rechazar).
    func testAprobacionDeDireccion() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_CEO"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-aprobacion-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo de dirección")
            return
        }
        Thread.sleep(forTimeInterval: 2)
        let espera = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@", "inicio-director-espera-")).firstMatch
        var vueltas = 0
        while !(espera.exists && espera.isHittable), vueltas < 3 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.5)
            vueltas += 1
        }
        guard espera.exists else {
            adjuntarJerarquia("dbg-aprobacion-sin-fila")
            XCTFail("No hay filas de «Esperan tu aprobación» en el Inicio de dirección")
            return
        }
        tocar(espera)
        Thread.sleep(forTimeInterval: 1.2)
        numero = 75
        capturar("aprobacion-hoja")
    }

    /// Módulos: la búsqueda global con resultados de módulos, personas, clientes y cotizaciones.
    func testModulosBusqueda() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-mas", "Módulos") else {
            adjuntarJerarquia("dbg-modulos-busqueda-sin-shell")
            XCTFail("No se llegó a «Módulos» en el demo")
            return
        }
        // Ola 1 (19-12): la búsqueda de Módulos es `.searchable` (campo nativo del sistema) y ya no lleva el identificador
        // propio `modulos-buscar`; se busca primero por él y, si no está, el campo de búsqueda de la pantalla.
        let campoPropio = app.descendants(matching: .any).matching(identifier: "modulos-buscar").firstMatch
        let campo = campoPropio.waitForExistence(timeout: 3) ? campoPropio : app.searchFields.firstMatch
        guard campo.waitForExistence(timeout: 6) else {
            adjuntarJerarquia("dbg-modulos-busqueda-sin-campo")
            XCTFail("No está el campo de búsqueda de Módulos")
            return
        }
        tocar(campo)
        campo.typeText("co")
        Thread.sleep(forTimeInterval: 2)
        numero = 76
        capturar("modulos-busqueda")
    }

    /// Ficha de cotización v2: «Etapas» por omisión, luego «Partidas» e «Historial».
    func testCotizacionEtapas() throws {
        guard abrirModulo("erp-cotizaciones", "Cotizaciones", rol: nil) else { return }
        Thread.sleep(forTimeInterval: 1)
        // Las cifras de arriba también son botones (filtran): se abre una cotización de la lista.
        guard abrirPrimeraFila([app.buttons.matching(identifier: "cotizacion-fila").firstMatch]) else {
            adjuntarJerarquia("dbg-cotizacion-sin-fila")
            XCTFail("No se abrió ninguna cotización")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 77
        capturar("cotizacion-etapas")
        if tocarSiExiste(textoTocable("Partidas"), timeout: 4) {
            capturar("cotizacion-partidas")
        } else {
            omitir("cotizacion-partidas: no hay «Partidas»")
        }
        if tocarSiExiste(textoTocable("Historial"), timeout: 4) {
            capturar("cotizacion-historial")
        } else {
            omitir("cotizacion-historial: no hay «Historial»")
        }
        cerrarRecorrido()
    }

    /// Chat v2: una conversación (burbujas, tarjeta de cotización accionable, nota de voz) y la hoja «+» de mosaicos.
    /// Capturas 82 y 83.
    func testChatConversacion() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-chat", "Chat") else {
            adjuntarJerarquia("dbg-chat-conversacion-sin-shell")
            XCTFail("No se llegó a «Chat» en el demo")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        let fila = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "chat-fila-", "chat-fila-asistente")).firstMatch
        guard tocarSiExiste([fila], timeout: 8) else {
            adjuntarJerarquia("dbg-chat-conversacion-sin-fila")
            XCTFail("No hay conversaciones en la lista de Chat")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 81
        capturar("chat-conversacion")
        let mas = app.descendants(matching: .any).matching(identifier: "chat-mas").firstMatch
        if tocarSiExiste([mas], timeout: 4) {
            Thread.sleep(forTimeInterval: 0.8)
            capturar("chat-adjuntar")
        } else {
            omitir("chat-adjuntar: no hay botón «+»")
        }
        cerrarRecorrido()
    }

    /// Chat premium (maqueta aprobada 19-12-2026): la lista con «Fijados» y «Recientes», el menú de mantener pulsado un
    /// mensaje (reacciones y acciones), la hoja «Reenviar» y la hoja «Adjuntar o ligar» con «Ubicación». Capturas 190 a 194.
    func testChatPremium() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-chat", "Chat") else {
            adjuntarJerarquia("dbg-chat-premium-sin-shell")
            XCTFail("No se llegó a «Chat» en el demo")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 189
        capturar("chat-premium-lista")
        let fila = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "chat-fila-", "chat-fila-asistente")).firstMatch
        guard tocarSiExiste([fila], timeout: 8) else {
            adjuntarJerarquia("dbg-chat-premium-sin-fila")
            XCTFail("No hay conversaciones en la lista de Chat")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        capturar("chat-premium-conversacion")
        // Mantener pulsado un mensaje: la barra de reacciones y las acciones.
        let mensaje = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@", "chat-mensaje-")).firstMatch
        if buscar([mensaje], timeout: 6) != nil {
            mensaje.press(forDuration: 0.8)
            Thread.sleep(forTimeInterval: 0.8)
            capturar("chat-premium-menu")
            let reenviar = app.descendants(matching: .any).matching(identifier: "chat-menu-reenviar").firstMatch
            if tocarSiExiste([reenviar], timeout: 4) {
                Thread.sleep(forTimeInterval: 1)
                capturar("chat-premium-reenviar")
                let cerrar = app.buttons.matching(NSPredicate(format: "label == %@ OR label == %@", "Cerrar", "Cancelar")).firstMatch
                _ = tocarSiExiste([cerrar], timeout: 3)
            } else {
                omitir("chat-premium-reenviar: el menú no ofreció «Reenviar»")
            }
        } else {
            omitir("chat-premium-menu: no hay mensajes en la conversación")
        }
        let mas = app.descendants(matching: .any).matching(identifier: "chat-mas").firstMatch
        if tocarSiExiste([mas], timeout: 4) {
            Thread.sleep(forTimeInterval: 0.8)
            capturar("chat-premium-adjuntar")
        } else {
            omitir("chat-premium-adjuntar: no hay botón «+»")
        }
        cerrarRecorrido()
    }

    /// Lo que el chat aprendió de WhatsApp (Adam, 27-12-2026): la @, deslizar un mensaje para ver su info, tocar el
    /// encabezado para ver la info del grupo y lo que se ha compartido. Capturas 270 a 273.
    func testChatInfo() throws {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-chat", "Chat") else {
            adjuntarJerarquia("dbg-chat-info-sin-shell")
            XCTFail("No se llegó a «Chat» en el demo")
            return
        }
        let por = { (id: String) in self.app.descendants(matching: .any).matching(identifier: id).firstMatch }
        let fila = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "chat-fila-", "chat-fila-asistente")).firstMatch
        guard tocarSiExiste([fila], timeout: 8) else {
            adjuntarJerarquia("dbg-chat-info-sin-fila")
            XCTFail("No hay conversaciones en la lista de Chat")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 269
        if tocarSiExiste([por("chat-campo-mensaje")], timeout: 4) {
            app.typeText("@")
            XCTAssertTrue(por("chat-lista-arroba").waitForExistence(timeout: 4), "Al escribir @ no salió la lista de personas")
            capturar("chat-arroba")
            app.typeText(XCUIKeyboardKey.delete.rawValue)
        } else {
            omitir("chat-arroba: no hay campo de mensaje")
        }
        let mensajes = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "chat-mensaje-"))
        if buscar([mensajes.firstMatch], timeout: 6) != nil {
            // El primero de la lista es el más viejo y suele quedar arriba, fuera de la pantalla: se usa el último que se ve
            // entre el encabezado y el campo de escribir. Se arrastra por puntos porque una burbuja corta no da el recorrido.
            let arriba = por("chat-encabezado").frame.maxY
            let abajo = por("chat-campo-mensaje").frame.minY
            let visible = mensajes.allElementsBoundByIndex.last { $0.frame.width > 0 && $0.frame.midY > arriba + 10 && $0.frame.midY < abajo - 10 }
            guard let visible else {
                adjuntarJerarquia("dbg-chat-info-sin-mensaje-visible")
                XCTFail("Hay mensajes, pero ninguno a la vista para deslizar")
                return
            }
            let marco = visible.frame
            let origen = app.coordinate(withNormalizedOffset: .zero)
            let inicio = origen.withOffset(CGVector(dx: marco.maxX - 12, dy: marco.midY))
            inicio.press(forDuration: 0.05, thenDragTo: origen.withOffset(CGVector(dx: max(marco.maxX - 172, 4), dy: marco.midY)))
            XCTAssertTrue(por("chat-info-mensaje").waitForExistence(timeout: 4), "Deslizar a la izquierda no abrió la info del mensaje")
            Thread.sleep(forTimeInterval: 0.8)
            capturar("chat-info-mensaje")
            let cerrar = app.buttons.matching(NSPredicate(format: "label == %@ OR label == %@", "Cerrar", "Listo")).firstMatch
            if !tocarSiExiste([cerrar], timeout: 3) { app.swipeDown(velocity: .fast) }
            Thread.sleep(forTimeInterval: 0.8)
        } else {
            omitir("chat-info-mensaje: no hay mensajes en la conversación")
        }
        guard tocarSiExiste([por("chat-encabezado")], timeout: 4) else {
            XCTFail("El encabezado de la conversación no se puede tocar")
            return
        }
        XCTAssertTrue(por("chat-info").waitForExistence(timeout: 4), "Tocar el encabezado no abrió la info")
        Thread.sleep(forTimeInterval: 0.8)
        capturar("chat-info")
        if tocarSiExiste([por("chat-info-compartido")], timeout: 4) {
            Thread.sleep(forTimeInterval: 0.8)
            capturar("chat-compartido")
        } else {
            omitir("chat-compartido: la info no lo ofreció")
        }
        cerrarRecorrido()
    }

    // MARK: - Acciones de la ficha de cotización (05-12)
    //   81 «Otras acciones» · 85-87 hojas «Pasar a un compañero» (sin elegir y elegido) y «Descartar»

    /// Ficha de un borrador: la lista «Otras acciones» y las hojas de pasar a un compañero y descartar. Capturas 81 y 85 a 87.
    func testCotizacionAcciones() throws {
        guard abrirModulo("erp-cotizaciones", "Cotizaciones", rol: nil) else { return }
        Thread.sleep(forTimeInterval: 1)
        let fila = app.descendants(matching: .any).matching(identifier: "cotizacion-fila").firstMatch
        guard abrirPrimeraFila([fila]) else {
            adjuntarJerarquia("dbg-acciones-sin-fila")
            XCTFail("No se abrió ninguna cotización")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        let pasar = app.descendants(matching: .any).matching(identifier: "cotizacion-accion-pasar").firstMatch
        var vueltas = 0
        while !(pasar.exists && pasar.isHittable), vueltas < 6 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.5)
            vueltas += 1
        }
        guard pasar.exists else {
            adjuntarJerarquia("dbg-acciones-sin-lista")
            XCTFail("No aparece «Otras acciones» en la ficha de un borrador")
            return
        }
        numero = 80
        capturar("cotizacion-acciones")
        tocar(pasar)
        Thread.sleep(forTimeInterval: 2)
        numero = 84
        capturar("cotizacion-pasar-companero")
        let companero = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Mariana")).firstMatch
        if tocarSiExiste([companero], timeout: 4) {
            capturar("cotizacion-pasar-elegido")
        } else {
            omitir("cotizacion-pasar-elegido: no aparece un compañero para elegir")
        }
        // De vuelta a la ficha para abrir «Descartar».
        _ = tocarSiExiste(textoTocable("Cancelar"), timeout: 3)
        let descartar = app.descendants(matching: .any).matching(identifier: "cotizacion-accion-descartar").firstMatch
        if tocarSiExiste([descartar], timeout: 4) {
            Thread.sleep(forTimeInterval: 1)
            numero = 86
            capturar("cotizacion-descartar")
        } else {
            omitir("cotizacion-descartar: no aparece la acción")
        }
        cerrarRecorrido()
    }

    /// «Nueva cotización» desde el iPhone (07-12): la hoja vacía, el padrón, buscar en lo ya cotizado y el borrador con
    /// sus totales del servidor. Capturas 88 a 91.
    func testNuevaCotizacion() throws {
        guard abrirModulo("erp-cotizaciones", "Cotizaciones", rol: nil) else { return }
        let nueva = app.buttons.matching(identifier: "add-button").firstMatch
        guard tocarSiExiste([nueva, app.buttons.matching(NSPredicate(format: "label == %@", "Nueva cotización")).firstMatch], timeout: 6) else {
            adjuntarJerarquia("dbg-nueva-cotizacion-sin-boton")
            XCTFail("No aparece «Nueva cotización» en la barra de Cotizaciones")
            return
        }
        Thread.sleep(forTimeInterval: 1.2)
        numero = 87
        capturar("nueva-cotizacion")
        let cliente = app.descendants(matching: .any).matching(identifier: "nueva-cotizacion-cliente").firstMatch
        if tocarSiExiste([cliente, textoTocable("Elegir cliente")[0]], timeout: 4) {
            Thread.sleep(forTimeInterval: 1.2)
            capturar("nueva-cotizacion-cliente")
            let hotel = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Hotel Casa Azul")).firstMatch
            if !tocarSiExiste([hotel], timeout: 4) {
                omitir("nueva-cotizacion: no aparece «Hotel Casa Azul» en el padrón comercial")
                _ = tocarSiExiste(textoTocable("Cancelar"), timeout: 2)
            }
        } else {
            omitir("nueva-cotizacion-cliente: no aparece «Elegir cliente»")
        }
        let agregar = app.descendants(matching: .any).matching(identifier: "nueva-cotizacion-agregar-partida").firstMatch
        guard tocarSiExiste([agregar], timeout: 4) else {
            omitir("nueva-cotizacion-partida: no aparece «Agregar la primera partida»")
            cerrarRecorrido()
            return
        }
        Thread.sleep(forTimeInterval: 1)
        let campo = app.textFields.matching(NSPredicate(format: "placeholderValue BEGINSWITH %@", "Busca")).firstMatch
        let buscador = campo.exists ? campo : app.textFields.element(boundBy: max(app.textFields.count - 1, 0))
        if buscador.exists {
            tocar(buscador)
            buscador.typeText("cable")
            Thread.sleep(forTimeInterval: 1.5)
            let primera = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Cable UTP Cat6")).firstMatch
            if tocarSiExiste([primera], timeout: 4) {
                Thread.sleep(forTimeInterval: 0.6)
                capturar("nueva-cotizacion-buscar-partida")
            } else {
                omitir("nueva-cotizacion-buscar-partida: no salió «Cable UTP Cat6»")
            }
        } else {
            omitir("nueva-cotizacion-buscar-partida: no hay buscador")
        }
        _ = tocarSiExiste(textoTocable("Listo"), timeout: 3)
        Thread.sleep(forTimeInterval: 1.5)
        numero = 90
        capturar("nueva-cotizacion-borrador")
        cerrarRecorrido()
    }

    // MARK: - Oscuro (05-12): las pantallas v2 con el tema oscuro forzado (`NEXARA_DEMO_TEMA=oscuro`)
    //   100-114 el técnico · 120-123 la dirección · 130-131 la flotilla · 135 asignar con IA
    //   La app de iPhone es solo vertical (Info.plist: Portrait): no hay variante horizontal que capturar.

    private func lanzarOscuro(direccion: Bool, clave: String) -> Bool {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_TEMA"] = "oscuro"
        if direccion { app.launchEnvironment["NEXARA_DEMO_CEO"] = "1" }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-oscuro-\(clave)-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo oscuro (\(clave))")
            return false
        }
        Thread.sleep(forTimeInterval: 2)
        return true
    }

    /// Técnico en oscuro: inicio, actividades, chat, Módulos y los módulos v2 (perfil, cotizaciones y su ficha,
    /// aprobaciones, vehículos).
    func testOscuroTecnico() throws {
        guard lanzarOscuro(direccion: false, clave: "tecnico") else { return }
        numero = 99
        capturar("oscuro-inicio")
        deslizarYCapturar("oscuro-inicio-abajo")
        if irA("tab-actividades", "Actividades") {
            capturar("oscuro-actividades")
        } else {
            omitir("oscuro-actividades: no hay pestaña")
        }
        if irA("tab-chat", "Chat") {
            capturar("oscuro-chat")
        }
        guard irA("tab-mas", "Módulos") else {
            omitir("oscuro-modulos: no hay pestaña")
            cerrarRecorrido()
            return
        }
        capturar("oscuro-modulos")
        let raizMas = tituloActual()
        abrirPerfilDesdeModulos(nombre: "oscuro-perfil", raiz: raizMas, conScroll: false)
        // Cotizaciones y su ficha.
        subirAlPrincipio()
        if tocarRenglonDelHub("modulos-erp-cotizaciones", "Cotizaciones") {
            capturar("oscuro-cotizaciones")
            let raizCot = tituloActual()
            let fila = app.descendants(matching: .any).matching(identifier: "cotizacion-fila").firstMatch
            if abrirPrimeraFila([fila]) {
                Thread.sleep(forTimeInterval: 1.5)
                capturar("oscuro-cotizacion-ficha")
                deslizarYCapturar("oscuro-cotizacion-ficha-abajo")
                volver(a: raizCot)
            } else {
                omitir("oscuro-cotizacion-ficha: no se abrió ninguna cotización")
            }
            volver(a: raizMas)
        } else {
            omitir("oscuro-cotizaciones: no se abrió desde «Módulos»")
        }
        abrirDelHub("modulos-erp-aprobaciones", "Aprobaciones", nombre: "oscuro-aprobaciones", raiz: raizMas, conScroll: true)
        abrirDelHub("modulos-erp-vehiculos", "Vehículos", nombre: "oscuro-vehiculos", raiz: raizMas, conScroll: true)
        // La conversación va al final: abrirla marca el canal como leído y la insignia del Chat bajaría de 4 a 1 en las
        // capturas que vinieran después.
        if irA("tab-chat", "Chat") {
            let raiz = tituloActual()
            let filaDeChat = app.descendants(matching: .any)
                .matching(NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "chat-fila-", "chat-fila-asistente")).firstMatch
            if abrirPrimeraFila([filaDeChat]) {
                Thread.sleep(forTimeInterval: 0.8)
                capturar("oscuro-chat-conversacion")
                volver(a: raiz)
            } else {
                omitir("oscuro-chat-conversacion: no se abrió ningún canal")
            }
        }
        cerrarRecorrido()
    }

    /// Dirección en oscuro: inicio y la hoja de aprobar (con la primera aprobación del inicio).
    func testOscuroDireccion() throws {
        guard lanzarOscuro(direccion: true, clave: "direccion") else { return }
        numero = 119
        capturar("oscuro-inicio-direccion")
        deslizarYCapturar("oscuro-inicio-direccion-abajo")
        let espera = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@", "inicio-director-espera-")).firstMatch
        var vueltas = 0
        while !(espera.exists && espera.isHittable), vueltas < 3 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.5)
            vueltas += 1
        }
        if espera.exists {
            tocar(espera)
            Thread.sleep(forTimeInterval: 1.2)
            capturar("oscuro-aprobacion-hoja")
        } else {
            omitir("oscuro-aprobacion-hoja: no hay filas de «Esperan tu aprobación»")
        }
        cerrarRecorrido()
    }

    /// El mapa grande del equipo (Adam, 24-12-2026): se abre al tocar el mapa de Inicio, con todos, y al tocar a alguien
    /// dibuja su recorrido de hoy. Capturas 330 a 332.
    func testMapaDelEquipo() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_CEO"] = "1"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-mapa-sin-shell")
            XCTFail("No aparece la barra de pestañas en el demo de dirección")
            return
        }
        Thread.sleep(forTimeInterval: 2)
        numero = 329
        let mapa = app.descendants(matching: .any).matching(identifier: "inicio-director-mapa-equipo").firstMatch
        var vueltas = 0
        while !(mapa.exists && mapa.isHittable), vueltas < 5 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.5)
            vueltas += 1
        }
        guard mapa.exists else {
            adjuntarJerarquia("dbg-sin-mapa-equipo")
            XCTFail("El inicio de dirección no tiene el mapa del equipo")
            return
        }
        capturar("inicio-mapa-equipo")
        // Un arrastre lento que empieza sobre el mapa mueve la página: el mapa no se queda con el dedo.
        let antesDeArrastrar = mapa.frame.minY
        let dedo = mapa.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        dedo.press(forDuration: 0.05, thenDragTo: dedo.withOffset(CGVector(dx: 0, dy: -160)), withVelocity: .slow, thenHoldForDuration: 0.1)
        Thread.sleep(forTimeInterval: 0.5)
        XCTAssertGreaterThan(antesDeArrastrar - mapa.frame.minY, 60, "Arrastrar desde el mapa no mueve la página")
        app.swipeDown()
        Thread.sleep(forTimeInterval: 0.8)
        tocar(mapa)
        let cerrar = app.buttons.matching(identifier: "mapa-equipo-cerrar").firstMatch
        XCTAssertTrue(cerrar.waitForExistence(timeout: 8), "Tocar el mapa no abrió el mapa grande")
        Thread.sleep(forTimeInterval: 4)
        capturar("mapa-equipo-todos")
        let persona = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "mapa-equipo-persona-")).firstMatch
        if persona.waitForExistence(timeout: 5) {
            tocar(persona)
            XCTAssertTrue(app.buttons["Ver su día"].waitForExistence(timeout: 5), "Tocar a la persona no mostró su recorrido")
            Thread.sleep(forTimeInterval: 4)
            capturar("mapa-equipo-recorrido")
        } else {
            XCTFail("El mapa grande no lista a nadie")
        }
        cerrarRecorrido()
    }

    /// La flotilla del CEO en oscuro: la lista y la ficha de una unidad.
    func testOscuroFlotilla() throws {
        guard lanzarOscuro(direccion: true, clave: "flotilla"), irA("tab-mas", "Módulos") else {
            adjuntarJerarquia("dbg-oscuro-flotilla-sin-modulos")
            XCTFail("No se llegó a «Módulos» en el demo oscuro de dirección")
            return
        }
        guard tocarRenglonDelHub("modulos-erp-vehiculos", "Vehículos") else {
            adjuntarJerarquia("dbg-oscuro-flotilla-sin-fila")
            XCTFail("No se abrió «Vehículos» desde «Módulos»")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        numero = 129
        capturar("oscuro-flotilla")
        let vehiculo = app.descendants(matching: .any).matching(identifier: "flotilla-unidad-11").firstMatch
        var vueltas = 0
        while !(vehiculo.exists && vehiculo.isHittable), vueltas < 6 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            vueltas += 1
        }
        guard vehiculo.exists else {
            omitir("oscuro-flotilla-ficha: no aparece el vehículo")
            cerrarRecorrido()
            return
        }
        tocar(vehiculo)
        if app.staticTexts["En qué se va cada kilómetro"].waitForExistence(timeout: 8) {
            Thread.sleep(forTimeInterval: 0.5)
            capturar("oscuro-flotilla-ficha")
        } else {
            omitir("oscuro-flotilla-ficha: no se abrió la ficha")
        }
        cerrarRecorrido()
    }

    /// «Asignar con IA y por voz» ya interpretado, en oscuro. Captura 135.
    func testOscuroAsignarConIa() throws {
        app.launchEnvironment["NEXARA_DEMO_TEMA"] = "oscuro"
        abrirAsignarConIa(modo: "propuestas", base: 134, nombre: "oscuro-asignar-ia")
    }

    // MARK: - Llamadas y videollamadas (16-12-2026)
    //   150 entrante · 151 en curso (voz) · 152 videollamada en mosaico · 153-154 «Agregar o pasar» y «Presentar primero / Pasar directo»
    //   155 menú «Opciones» del chat con «Llamar» / «Videollamada» (claro) · 156 lo mismo en oscuro · 157 reunión con «Entrar a la videollamada»
    //   167 reunión con minuta y alguien esperando afuera · 168 «Detalles» · 169-171 la llamada del cliente desde su portal
    //   172-173 invitar a un cliente a la reunión · 174-175 su resumen · 176-177 el portal con la invitación y «Llamar»
    // La llamada de muestra la pinta `LlamadasCentro.arrancarDemoSiToca()` con `NEXARA_DEMO_LLAMADA`; sin red ni LiveKit.

    private func abrirLlamadaDemo(_ modo: String) -> Bool {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_LLAMADA"] = modo
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        let colgar = app.buttons.matching(NSPredicate(format: "label == %@ OR label == %@", "Colgar", "Rechazar")).firstMatch
        guard colgar.waitForExistence(timeout: 30) else {
            adjuntarJerarquia("dbg-llamada-\(modo)")
            omitir("llamada-\(modo): no apareció la pantalla de llamada")
            return false
        }
        Thread.sleep(forTimeInterval: 1.2)
        return true
    }

    func testLlamadaEntranteYEnCurso() throws {
        numero = 149
        if abrirLlamadaDemo("entrante") { capturar("llamada-entrante") } else { numero += 1 }
        if abrirLlamadaDemo("curso") { capturar("llamada-en-curso") } else { numero += 1 }
        if abrirLlamadaDemo("video") { capturar("llamada-video-mosaico") } else { numero += 1 }
        cerrarRecorrido()
    }

    func testLlamadaAgregarPersona() throws {
        numero = 152
        guard abrirLlamadaDemo("agregar") else { cerrarRecorrido(); return }
        // «Pasar llamada a…»: el equipo por área y quién está libre; al elegir a alguien salen la nota y los dos botones.
        let fila = app.buttons.matching(identifier: "colega-fila").firstMatch
        guard fila.waitForExistence(timeout: 10) else {
            adjuntarJerarquia("dbg-llamada-pasar")
            omitir("llamada-agregar: no se abrió «Pasar llamada a…»")
            cerrarRecorrido()
            return
        }
        Thread.sleep(forTimeInterval: 0.8)
        capturar("llamada-agregar-o-pasar")
        tocar(fila)
        let presentar = app.buttons.matching(NSPredicate(format: "label == %@", "Presentar primero")).firstMatch
        if presentar.waitForExistence(timeout: 5), presentar.isEnabled {
            Thread.sleep(forTimeInterval: 0.6)
            capturar("llamada-presentar-o-directo")
        } else {
            omitir("llamada-presentar: «Presentar primero» no se activó")
        }
        cerrarRecorrido()
    }

    func testLlamadaConMinutaYSalaDeEspera() throws {
        numero = 166
        guard abrirLlamadaDemo("sala") else { cerrarRecorrido(); return }
        capturar("llamada-sala-de-espera")
        let detalles = app.descendants(matching: .any).matching(identifier: "llamada-detalles").firstMatch
        if tocarSiExiste([detalles], timeout: 5, pausa: 1.2) {
            capturar("llamada-detalles")
        } else {
            omitir("llamada-detalles: no está el botón «Detalles»")
        }
        cerrarRecorrido()
    }

    /// «Llamar a NEXARA» vista por el cliente: contesta el asistente, lo comunica y habla con una persona.
    func testLlamadaDelCliente() throws {
        app.launchEnvironment["NEXARA_DEMO_ROL"] = "cliente"
        numero = 168
        if abrirLlamadaDemo("cliente") { capturar("cliente-asistente") } else { numero += 1 }
        if abrirLlamadaDemo("cliente-comunicando") { capturar("cliente-comunicando") } else { numero += 1 }
        if abrirLlamadaDemo("cliente-hablando") { capturar("cliente-hablando") } else { numero += 1 }
        cerrarRecorrido()
    }

    /// Abre «Reuniones» desde «Módulos» y se queda en la agenda.
    private func abrirReuniones(rol: String? = nil, tema: String? = nil) -> Bool {
        if let tema { app.launchEnvironment["NEXARA_DEMO_TEMA"] = tema }
        guard abrirModulo("reuniones", "Reuniones", rol: rol) else { return false }
        guard buscar([identificador("reunion-ahora")], timeout: 10) != nil else {
            omitir("reuniones: no cargó la agenda")
            return false
        }
        return true
    }

    private func pestanaDeReuniones(_ nombre: String) -> Bool { tocarSiExiste(textoTocable(nombre), timeout: 6, pausa: 1.5) }

    /// Baja hasta que se vea y lo toca.
    private func bajarYTocar(_ id: String, pausa: TimeInterval = 1.5) -> Bool {
        let elemento = identificador(id)
        _ = buscar([elemento], timeout: 6)
        for _ in 0..<6 where !(elemento.exists && elemento.isHittable) {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.5)
        }
        guard tocarSiExiste([elemento], timeout: 2, pausa: pausa) else {
            omitir("\(id): no está")
            return false
        }
        return true
    }

    private func abrirReunionDemo(_ id: Int, en pestana: String) -> Bool {
        guard abrirReuniones(), pestana == "Agenda" || pestanaDeReuniones(pestana) else { return false }
        return bajarYTocar("reunion-fila-\(id)")
    }

    private func cerrarHoja() {
        _ = tocarSiExiste(textoTocable("Cancelar") + textoTocable("Cerrar"), timeout: 3, pausa: 1.2)
    }

    func testReunionInvitarCliente() throws {
        numero = 171
        guard abrirReunionDemo(9043, en: "Agenda") else { cerrarRecorrido(); return }
        guard bajarYTocar("reunion-invitar-cliente") else { cerrarRecorrido(); return }
        tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Hotel Casa Azul")).firstMatch])
        capturar("reunion-invitar-cliente")
        let mandar = app.buttons.matching(NSPredicate(format: "label == %@", "Invitar a Hotel Casa Azul")).firstMatch
        if tocarSiExiste([mandar], timeout: 5, pausa: 1.5) {
            capturar("reunion-cliente-invitado")
        } else {
            omitir("reunion-cliente-invitado: no se activó «Invitar a…»")
        }
        cerrarRecorrido()
    }

    func testReunionResumenParaElCliente() throws {
        numero = 173
        guard abrirReunionDemo(9034, en: "Minutas") else { cerrarRecorrido(); return }
        // De una que ya pasó, el resumen para el cliente va con sus datos, que se abren al tocarlos.
        _ = bajarYTocar("reunion-datos")
        let revisar = identificador("reunion-resumen-cliente")
        for _ in 0..<4 where !(revisar.exists && revisar.isHittable) {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.5)
        }
        guard revisar.exists, revisar.isHittable else {
            omitir("reunion-resumen-cliente: no salió el resumen")
            cerrarRecorrido()
            return
        }
        capturar("reunion-resumen-cliente")
        if tocarSiExiste([revisar], timeout: 5, pausa: 1.2) { capturar("reunion-resumen-revisar") }
        cerrarRecorrido()
    }

    /// El portal de servicio como lo ve la cuenta de un cliente: la videollamada de hoy arriba y «Llamar» en Mensajes.
    func testPortalServicioLlamadas() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_ROL"] = "cliente"
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        numero = 175
        let invitacion = app.descendants(matching: .any).matching(identifier: "portal-invitaciones").firstMatch
        guard buscar([invitacion], timeout: 30) != nil else {
            omitir("portal-servicio: no se abrió el portal o no salió la invitación")
            cerrarRecorrido()
            return
        }
        Thread.sleep(forTimeInterval: 1.2)
        capturar("portal-servicio-invitacion")
        let mensajes = app.tabBars.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Mensajes")).firstMatch
        let llamar = app.descendants(matching: .any).matching(identifier: "portal-llamar").firstMatch
        if tocarSiExiste([mensajes], timeout: 6, pausa: 1.5), buscar([llamar], timeout: 8) != nil {
            capturar("portal-servicio-mensajes-llamar")
        } else {
            omitir("portal-servicio-mensajes: no está «Llamar»")
        }
        cerrarRecorrido()
    }

    /// Una cadena con 48 sucursales: la lista con su buscador y la sucursal del ticket nuevo.
    func testBuscarSucursal() throws { recorrerBuscarSucursal(base: 300, sufijo: "") }

    func testBuscarSucursalOscuro() throws {
        app.launchEnvironment["NEXARA_DEMO_TEMA"] = "oscuro"
        recorrerBuscarSucursal(base: 320, sufijo: "-oscuro")
    }

    private func recorrerBuscarSucursal(base: Int, sufijo: String) {
        guard abrirModulo("erp-servicios", "Servicios", rol: nil) else { return }
        numero = base
        _ = tocarSiExiste(textoTocable("Clientes"), timeout: 8, pausa: 1.5)
        guard tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Tiendas Ejemplo")).firstMatch], timeout: 8, pausa: 1.5) else {
            adjuntarJerarquia("dbg-buscar-sucursal-sin-cliente")
            return XCTFail("No se abrió el cliente con muchas sucursales")
        }
        // El ticket primero: el «+» de la ficha depende de la pestaña, y abre en Tickets.
        if tocarSiExiste([identificador("servicio-cliente-nuevo")], timeout: 6, pausa: 1.5) {
            capturar("servicios-ticket-nuevo\(sufijo)")
            if tocarSiExiste([app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND NOT (label BEGINSWITH %@)", "Sucursal", "Sucursales")).firstMatch], timeout: 6, pausa: 1.5) {
                capturar("servicios-elegir-sucursal\(sufijo)")
                buscarSucursal("1063")
                capturar("servicios-elegir-sucursal-numero\(sufijo)")
                if tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "1063 · ")).firstMatch], timeout: 5, pausa: 1.5) {
                    capturar("servicios-ticket-con-sucursal\(sufijo)")
                } else { omitir("servicios-ticket-con-sucursal: no salió la 1063") }
            } else { omitir("servicios-elegir-sucursal: no está el campo") }
            cerrarHoja()
        } else { omitir("servicios-ticket-nuevo: no está el «+»") }
        if tocarSiExiste(textoTocable("Sucursales"), timeout: 6, pausa: 1.5) {
            capturar("servicios-sucursales\(sufijo)")
            buscarSucursal("estacion")
            capturar("servicios-sucursales-nombre\(sufijo)")
            buscarSucursal("zzz")
            capturar("servicios-sucursales-ninguna\(sufijo)")
            buscarSucursal("1063")
            if tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "1063 · ")).firstMatch], timeout: 5, pausa: 1.5) {
                app.swipeUp()
                Thread.sleep(forTimeInterval: 1)
                capturar("servicios-sucursal-ficha\(sufijo)")
                if tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Sin acceso al portal")).firstMatch], timeout: 5, pausa: 2) {
                    capturar("servicios-sucursal-acceso\(sufijo)")
                } else { omitir("servicios-sucursal-acceso: no está el renglón") }
                cerrarHoja()
            } else { omitir("servicios-sucursal-ficha: no salió la 1063") }
        } else { omitir("servicios-sucursales: no está la pestaña") }
        cerrarRecorrido()
    }

    /// Agrega al buscador de sucursales lo escrito, borrando antes lo que tuviera.
    private func buscarSucursal(_ texto: String) {
        let campo = app.textFields.matching(NSPredicate(format: "placeholderValue == %@ OR label == %@", "Número o nombre", "Número o nombre")).firstMatch
        guard buscar([campo], timeout: 6) != nil else { return omitir("buscar «\(texto)»: no está el campo") }
        campo.tap()
        if let previo = campo.value as? String, previo != "Número o nombre" {
            campo.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: previo.count))
        }
        campo.typeText(texto)
        Thread.sleep(forTimeInterval: 1)
    }

    private func menuDeLlamarEnChat(_ nombre: String) {
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-chat", "Chat") else {
            omitir("\(nombre): no se llegó a «Chat»")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        let fila = app.descendants(matching: .any)
            .matching(NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "chat-fila-", "chat-fila-asistente")).firstMatch
        guard tocarSiExiste([fila], timeout: 8) else {
            omitir("\(nombre): no hay conversaciones")
            return
        }
        // Llamar y videollamada van a la vista en la barra de arriba (Adam 18-12-2026), ya no dentro de «Opciones».
        guard app.buttons["chat-llamar"].waitForExistence(timeout: 8),
              app.buttons["chat-videollamada"].exists else {
            adjuntarJerarquia("dbg-\(nombre)")
            omitir("\(nombre): no están los íconos de llamar y videollamada")
            return
        }
        Thread.sleep(forTimeInterval: 0.8)
        capturar(nombre)
    }

    func testLlamarDesdeChat() throws {
        numero = 154
        menuDeLlamarEnChat("chat-menu-llamar")
        cerrarRecorrido()
    }

    func testLlamarDesdeChatOscuro() throws {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_TEMA"] = "oscuro"
        app.launch()
        numero = 155
        menuDeLlamarEnChat("oscuro-chat-menu-llamar")
        cerrarRecorrido()
    }

    func testReunionConVideollamada() throws {
        numero = 156
        if abrirReunionDemo(9043, en: "Agenda") { capturar("reunion-con-videollamada") }
        cerrarRecorrido()
    }

    // MARK: - Reuniones (capturas 400 en adelante; 440 en adelante, en oscuro)

    /// La agenda con lo que está pasando, las minutas, las llamadas y los acuerdos que siguen abiertos.
    func testReunionesListas() throws {
        numero = 399
        guard abrirReuniones() else { cerrarRecorrido(); return }
        capturar("reuniones-agenda")
        deslizarYCapturar("reuniones-agenda-abajo")
        subirAlPrincipio()
        if pestanaDeReuniones("Minutas") { capturar("reuniones-minutas") }
        if pestanaDeReuniones("Llamadas") {
            capturar("reuniones-llamadas")
            XCTAssertEqual(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", "reunion-fila-")).count, 0,
                           "En «Llamadas» siguen los renglones de la pestaña anterior")
            if tocarSiExiste([identificador("llamada-fila-800")], timeout: 5, pausa: 1.5) {
                capturar("reuniones-llamada")
                cerrarHoja()
            }
        }
        let abiertos = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "acuerdos abiertos")).firstMatch
        if tocarSiExiste([abiertos], timeout: 5, pausa: 1.5) { capturar("reuniones-acuerdos-abiertos") } else { omitir("acuerdos abiertos: no está la cifra") }
        cerrarRecorrido()
    }

    /// Una minuta por aprobar: lo que se dijo, a quién le toca, aprobar, deshacer y la aprobada.
    func testReunionPorAprobar() throws {
        numero = 409
        guard abrirReunionDemo(9038, en: "Minutas") else { cerrarRecorrido(); return }
        guard buscar([identificador("reunion-aprobar")], timeout: 10) != nil else {
            omitir("reunion-por-aprobar: no salió «Aprobar y repartir»")
            cerrarRecorrido()
            return
        }
        capturar("reunion-por-aprobar")
        deslizarYCapturar("reunion-por-aprobar-abajo")
        // Falta decir a quién le toca uno: al aprobar se abre solo.
        if tocarSiExiste([identificador("reunion-aprobar")], timeout: 4, pausa: 1.5) { capturar("reunion-a-quien-le-toca") }
        _ = tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Fernanda Cruz")).firstMatch], timeout: 5, pausa: 1.5)
        if tocarSiExiste([identificador("reunion-aprobar")], timeout: 4, pausa: 1), buscar([identificador("reunion-deshacer")], timeout: 4) != nil {
            capturar("reunion-repartiendo")
            _ = tocarSiExiste([identificador("reunion-deshacer")], timeout: 2, pausa: 1.5)
            if tocarSiExiste([identificador("reunion-aprobar")], timeout: 6) {
                // Los 10 segundos para arrepentirse y lo que tarda en repartirse.
                Thread.sleep(forTimeInterval: 14)
                subirAlPrincipio()
                capturar("reunion-aprobada")
                deslizarYCapturar("reunion-aprobada-abajo")
            }
        } else {
            omitir("reunion-repartiendo: no empezó la cuenta")
        }
        cerrarRecorrido()
    }

    /// Las hojas de una reunión: la minuta completa, editarla, pasar lista, los invitados y un acuerdo a mano.
    func testReunionHojas() throws {
        numero = 419
        guard abrirReunionDemo(9038, en: "Minutas") else { cerrarRecorrido(); return }
        if bajarYTocar("reunion-minuta-completa") {
            capturar("reunion-minuta-completa")
            cerrarHoja()
        }
        if bajarYTocar("reunion-editar-minuta") {
            capturar("reunion-editar-minuta")
            cerrarHoja()
        }
        if bajarYTocar("reunion-datos") { capturar("reunion-datos") }
        if bajarYTocar("reunion-pasar-lista") {
            capturar("reunion-pasar-lista")
            cerrarHoja()
        }
        if bajarYTocar("reunion-invitados") {
            capturar("reunion-invitados")
            cerrarHoja()
        }
        cerrarRecorrido()
    }

    /// Grabar la que está pasando y convocar una nueva.
    func testReunionGrabarYConvocar() throws {
        numero = 429
        guard abrirReuniones() else { cerrarRecorrido(); return }
        if tocarSiExiste([identificador("reuniones-nueva")], timeout: 5, pausa: 1.5) {
            capturar("reunion-nueva")
            deslizarYCapturar("reunion-nueva-abajo")
        }
        guard abrirReuniones(), tocarSiExiste([identificador("reuniones-grabar")], timeout: 5, pausa: 1.5) else {
            omitir("reunion-quienes-estan: no está «Grabar»")
            cerrarRecorrido()
            return
        }
        for nombre in ["Mariana López", "Diego Ramírez"] {
            _ = tocarSiExiste([app.buttons.matching(NSPredicate(format: "label CONTAINS %@", nombre)).firstMatch], timeout: 5)
        }
        capturar("reunion-quienes-estan")
        _ = tocarSiExiste([app.buttons.matching(NSPredicate(format: "label == %@", "Empezar a grabar")).firstMatch], timeout: 4, pausa: 3)
        if buscar([identificador("reunion-concluir")], timeout: 10) != nil {
            capturar("reunion-grabando")
        } else {
            omitir("reunion-grabando: no empezó a grabar")
        }
        cerrarRecorrido()
    }

    /// Lo mismo en oscuro, y como la ve alguien de campo (no convoca ni conduce).
    func testReunionesOscuroYDeCampo() throws {
        numero = 439
        if abrirReuniones(tema: "oscuro") {
            capturar("oscuro-reuniones-agenda")
            if pestanaDeReuniones("Llamadas") { capturar("oscuro-reuniones-llamadas") }
            if pestanaDeReuniones("Minutas") {
                capturar("oscuro-reuniones-minutas")
                if bajarYTocar("reunion-fila-9038") {
                    capturar("oscuro-reunion-por-aprobar")
                    deslizarYCapturar("oscuro-reunion-por-aprobar-abajo")
                }
            }
        }
        app.launchEnvironment["NEXARA_DEMO_TEMA"] = nil
        if abrirReuniones(rol: "personal") {
            capturar("campo-reuniones-agenda")
            if pestanaDeReuniones("Minutas"), bajarYTocar("reunion-fila-9035") { capturar("campo-reunion-aprobada") }
        }
        cerrarRecorrido()
    }

    // MARK: - Recibos de nómina (capturas 200 en adelante)

    /// Relanza el demo y abre «Mi perfil» con el avatar de «Módulos» (en la v2 ya no hay renglón con ese título).
    private func abrirMiPerfil(rol: String? = nil) -> Bool {
        app.terminate()
        if let rol { app.launchEnvironment["NEXARA_DEMO_ROL"] = rol }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llegó a primer plano")
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-mas", "Módulos") else {
            adjuntarJerarquia("dbg-perfil-sin-shell")
            XCTFail("No se llegó a «Módulos» en el demo")
            return false
        }
        let avatar = app.descendants(matching: .any).matching(identifier: "cabecera-perfil").firstMatch
        guard tocarSiExiste([avatar, app.buttons["Tu perfil"]], timeout: 8, pausa: 1.5) else {
            adjuntarJerarquia("dbg-perfil-sin-avatar")
            XCTFail("No se abrió «Mi perfil» desde el avatar de «Módulos»")
            return false
        }
        return true
    }

    /// Recibos de nómina firmados (20-12): «Mis recibos de nómina» desde Mi perfil, el detalle del que está por
    /// firmar, la hoja de firma (con un trazo), el recibo ya firmado y, en «Semana» de dirección, el estado del recibo
    /// de cada persona. Capturas 200 en adelante.
    func testRecibosNomina() throws {
        guard abrirMiPerfil() else { return }
        numero = 199
        let fila = app.descendants(matching: .any).matching(identifier: "perfil-recibos-nomina").firstMatch
        var subidas = 0
        while !(fila.exists && fila.isHittable), subidas < 6 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            subidas += 1
        }
        guard fila.exists else {
            adjuntarJerarquia("dbg-sin-fila-recibos")
            XCTFail("Mi perfil no trae «Mis recibos de nómina»")
            return
        }
        capturar("recibos-perfil-fila")
        tocar(fila)
        Thread.sleep(forTimeInterval: 1.5)
        capturar("recibos-lista")
        guard abrirPrimeraFila() else {
            adjuntarJerarquia("dbg-recibos-sin-fila")
            XCTFail("No se abrió ningún recibo")
            return
        }
        Thread.sleep(forTimeInterval: 1.5)
        capturar("recibo-detalle")
        deslizarYCapturar("recibo-detalle-abajo")
        let firmar = app.descendants(matching: .any).matching(identifier: "recibo-firmar").firstMatch
        var vueltas = 0
        while !(firmar.exists && firmar.isHittable), vueltas < 4 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            vueltas += 1
        }
        if firmar.exists {
            tocar(firmar)
            Thread.sleep(forTimeInterval: 1.2)
            capturar("recibo-firma-hoja")
            let lienzo = app.descendants(matching: .any).matching(identifier: "recibo-lienzo").firstMatch
            if lienzo.waitForExistence(timeout: 4) {
                let inicio = lienzo.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: 0.6))
                inicio.press(forDuration: 0.05, thenDragTo: lienzo.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.3)))
                lienzo.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.3))
                    .press(forDuration: 0.05, thenDragTo: lienzo.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.65)))
                _ = tocarSiExiste([app.descendants(matching: .any).matching(identifier: "recibo-acepto").firstMatch], timeout: 3)
                capturar("recibo-firma-trazada")
                if tocarSiExiste([app.buttons.matching(identifier: "recibo-firmar-confirmar").firstMatch], timeout: 3, pausa: 2.5) {
                    capturar("recibo-firmado")
                } else {
                    omitir("recibo-firmado: no se pudo confirmar la firma")
                }
            } else {
                omitir("recibo-firma-trazada: no apareció el lienzo")
            }
        } else {
            omitir("recibo-firma-hoja: no hay «Firmar de conformidad»")
        }
        // Dirección: «Semana» muestra el estado del recibo de cada persona y, sin recibo, «Emitir recibo».
        guard abrirModulo("erp-pagos-empleados", "Nómina", rol: nil) else { return }
        _ = tocarSiExiste(textoTocable("Semana"), timeout: 6)
        capturar("recibos-semana-estado")
        let sinRecibo = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Luis Fernando Torres")).firstMatch
        if tocarSiExiste([sinRecibo], timeout: 5, pausa: 1.5) {
            capturar("recibos-emitir")
        } else {
            omitir("recibos-emitir: no se encontró a Luis Fernando Torres en «Semana»")
        }
        cerrarRecorrido()
    }

    // MARK: - Pago por periodo y vacaciones (capturas 340 en adelante)

    /// «Pagar» con los periodos de la semana, la quincena y el mes, la hoja de una persona con su asistencia, y el calendario de
    /// «Vacaciones y permisos» de dirección. Es tolerante: lo que no aparece se apunta como omitido.
    func testPagarPeriodoYVacaciones() throws {
        guard abrirModulo("erp-pagos-empleados", "Nómina", rol: nil) else { return }
        numero = 339
        capturar("nomina-pagar")
        for periodo in ["Quincena", "Mes"] {
            // El tipo de periodo se elige en el menú de las fechas.
            _ = tocarSiExiste([app.buttons["nomina-periodo"]], timeout: 4)
            if tocarSiExiste(textoTocable(periodo), timeout: 4, pausa: 1.5) {
                capturar("nomina-pagar-\(periodo.lowercased())")
            } else {
                omitir("nomina-pagar-\(periodo.lowercased()): no está el periodo")
            }
        }
        let persona = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Javier Morales Ortega")).firstMatch
        if tocarSiExiste([persona], timeout: 5, pausa: 1.5) {
            capturar("nomina-pagar-persona")
            app.swipeUp()
            capturar("nomina-pagar-persona-abajo")
        } else {
            omitir("nomina-pagar-persona: no se encontró a Javier Morales Ortega")
        }
        guard abrirMiPerfil(rol: "personal") else { return }
        let acceso = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Vacaciones y permisos")).firstMatch
        var subidas = 0
        while !(acceso.exists && acceso.isHittable), subidas < 4 {
            app.swipeUp()
            subidas += 1
        }
        if tocarSiExiste([acceso], timeout: 4, pausa: 1.5) {
            capturar("vacaciones-mias")
        } else {
            omitir("vacaciones-mias: no está el acceso en el perfil")
        }
        cerrarRecorrido()
    }

    // MARK: - «Corregir» (capturas 370 en adelante)

    /// La hoja de «Corregir» en la jornada, la comida y una pieza de kit. Es tolerante: lo que no aparece se apunta como omitido.
    func testCorregir() throws {
        numero = 369
        if irAAsistencias(rol: "personal") {
            capturarCorregir("asistencia", archivo: "corregir-jornada")
        }
        guard abrirModulo("erp-herramientas", "Herramientas", rol: "ivan") else { return }
        guard tocarSiExiste(pastilla("Kits"), timeout: 5) else {
            omitir("corregir-kit: no está la pastilla «Kits»")
            cerrarRecorrido()
            return
        }
        capturar("kits-por-persona")
        if tocarSiExiste(textoTocable("Pinza amperimétrica") + textoTocable("Multímetro"), timeout: 4, pausa: 1.5) {
            capturar("kit-pieza")
            capturarCorregir("kit", archivo: "corregir-kit")
        } else {
            omitir("corregir-kit: no se encontró una pieza")
        }
        cerrarRecorrido()
    }

    private func irAAsistencias(rol: String) -> Bool {
        app.terminate()
        app.launchEnvironment["NEXARA_DEMO_ROL"] = rol
        app.launch()
        despejarAlertas()
        guard buscar(pestana("tab-inicio", "Inicio"), timeout: 30) != nil, irA("tab-asistencias", "Asistencia") else {
            omitir("corregir-jornada: no se llegó a «Asistencia»")
            return false
        }
        Thread.sleep(forTimeInterval: 1.5)
        return true
    }

    private func capturarCorregir(_ modulo: String, archivo: String) {
        let boton = identificador("corregir-\(modulo)")
        var subidas = 0
        while !(boton.exists && boton.isHittable), subidas < 4 {
            app.swipeUp()
            subidas += 1
        }
        guard tocarSiExiste([boton], timeout: 4, pausa: 1.5) else {
            omitir("\(archivo): no está el botón")
            return
        }
        capturar(archivo)
    }

    // MARK: - Perfil premium (capturas 300 en adelante)

    /// El Perfil premium (20-12): la tarjeta con la foto y sus chips, «Mis números» del mes, «Mis accesos», y cada pantalla de
    /// «Preferencias»: Avisos (con la hoja de la hora de «No molestar»), Seguridad (con «Cambiar contraseña» y su error junto al
    /// campo, y «Dispositivos con sesión» con la confirmación de cerrar), Apariencia, Ayuda y Privacidad. Con un rol de campo
    /// (`personal`): dirección no se mide y no trae «Mis números». Capturas 300 en adelante. Sin Mac no se corrió: es tolerante.
    func testPerfilPremium() throws {
        guard abrirMiPerfil(rol: "personal") else { return }
        numero = 299
        capturar("perfil-premium-arriba")
        if tocarSiExiste([identificador("perfil-cambiar-foto")], timeout: 4, pausa: 1.0) {
            capturar("perfil-foto-opciones")
            _ = tocarSiExiste([app.buttons["Cancelar"]], timeout: 3)
        } else {
            omitir("perfil-foto-opciones: no se encontró el botón de la cámara")
        }
        deslizarYCapturar("perfil-premium-abajo")

        // Avisos y «No molestar».
        if abrirPreferencia("perfil-pref-avisos") {
            capturar("perfil-avisos")
            if tocarSiExiste([identificador("perfil-no-molestar-desde")], timeout: 4, pausa: 1.2) {
                capturar("perfil-avisos-hora")
                _ = tocarSiExiste([app.buttons["Cancelar"]], timeout: 3)
            } else {
                omitir("perfil-avisos-hora: la demo no trajo avisos")
            }
            volverAtras()
        } else {
            omitir("perfil-avisos: no se abrió «Avisos»")
        }

        // Seguridad: contraseña y dispositivos.
        if abrirPreferencia("perfil-pref-seguridad") {
            capturar("perfil-seguridad")
            if tocarSiExiste([identificador("perfil-cambiar-contrasena")], timeout: 4, pausa: 1.2) {
                capturar("perfil-contrasena-hoja")
                escribirContrasena("perfil-contrasena-actual", "incorrecta1")
                escribirContrasena("perfil-contrasena-nueva", "Nueva2026x")
                escribirContrasena("perfil-contrasena-confirmar", "Nueva2026x")
                capturar("perfil-contrasena-llena")
                if tocarSiExiste(textoTocable("Cambiar"), timeout: 3, pausa: 1.5) {
                    capturar("perfil-contrasena-error-actual")
                } else {
                    omitir("perfil-contrasena-error-actual: no se pudo tocar «Cambiar»")
                }
                _ = tocarSiExiste(textoTocable("Cancelar"), timeout: 3)
            } else {
                omitir("perfil-contrasena-hoja: no se abrió «Cambiar contraseña»")
            }
            if tocarSiExiste([identificador("perfil-dispositivos")], timeout: 4, pausa: 1.5) {
                capturar("perfil-dispositivos")
                if tocarSiExiste([identificador("perfil-dispositivo-cerrar-7002")], timeout: 4, pausa: 1.0) {
                    capturar("perfil-dispositivo-confirmar")
                    _ = tocarSiExiste([app.buttons["Cancelar"]], timeout: 3)
                } else {
                    omitir("perfil-dispositivo-confirmar: no hay un equipo que cerrar")
                }
                volverAtras()
            } else {
                omitir("perfil-dispositivos: no se abrió «Dispositivos con sesión»")
            }
            volverAtras()
        } else {
            omitir("perfil-seguridad: no se abrió «Seguridad»")
        }

        // Apariencia, Ayuda y Privacidad.
        for (id, nombre) in [
            ("perfil-pref-apariencia", "perfil-apariencia"),
            ("perfil-pref-ayuda", "perfil-ayuda"),
            ("perfil-pref-privacidad", "perfil-privacidad"),
        ] {
            if abrirPreferencia(id) {
                capturar(nombre)
                volverAtras()
            } else {
                omitir("\(nombre): no se abrió desde «Preferencias»")
            }
        }
        cerrarRecorrido()
    }

    private func identificador(_ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }

    /// Baja por «Mi perfil» hasta que la fila de «Preferencias» se pueda tocar y la abre.
    private func abrirPreferencia(_ id: String) -> Bool {
        let fila = identificador(id)
        var vueltas = 0
        while !(fila.exists && fila.isHittable), vueltas < 8 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.4)
            vueltas += 1
        }
        guard fila.exists, fila.isHittable else { return false }
        tocar(fila)
        Thread.sleep(forTimeInterval: 1.2)
        return true
    }

    private func escribirContrasena(_ id: String, _ texto: String) {
        let campo = app.secureTextFields.matching(identifier: id).firstMatch
        guard campo.waitForExistence(timeout: 3) else {
            omitir("\(id): no apareció el campo de contraseña")
            return
        }
        tocar(campo)
        campo.typeText(texto)
    }

    /// «Atrás» de la barra de navegación; si la barra no lo tiene a la mano, el deslizamiento desde el borde izquierdo.
    private func volverAtras() {
        let atras = app.navigationBars.buttons.firstMatch
        if atras.exists, atras.isHittable {
            atras.tap()
        } else {
            let inicio = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
            inicio.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: 0.5)))
        }
        Thread.sleep(forTimeInterval: 0.8)
    }
}
