import XCTest

/// Genera las capturas de la ficha de App Store con el simulador de iOS.
///
/// Apple rechazo la version 1.0 por la regla 2.3.10: las capturas eran de Android
/// (barra de estado y panel de ajustes rapidos de Android). Estas son las de
/// verdad: pantalla completa del simulador (`XCUIScreen.main`), con la barra de
/// estado fijada a 9:41 por `simctl status_bar` desde el flujo
/// `.github/workflows/ios-screenshots.yml`.
///
/// La app arranca en MODO DEMO (`-NEXARA_DEMO 1`): salta login y onboarding y sirve
/// datos ficticios sin red. Identificadores que usa el test (los pone la app):
///
///   tab-inicio  tab-actividades  tab-chat  tab-asistencias  tab-mas (rediseño v2)
///   bell-button (campana)   modulos-clientes (mosaico de «Módulos»)   cabecera-perfil (tu foto)
///
/// Todo lo que no sea imprescindible es TOLERANTE: si un elemento no aparece se
/// anota como omitido, se adjunta el arbol de accesibilidad (`dbg-*`) para
/// depurar y el test sigue con lo que haya. Solo falla si la app ni siquiera
/// llega al shell o si no se pudo hacer ni una captura.
///
/// Salida: cada captura es un adjunto `NN-nombre` (lifetime `.keepAlways`) que el
/// flujo exporta del `.xcresult`. Ademas, si existe la variable
/// `NEXARA_SHOT_DIR` (el flujo la pasa como `TEST_RUNNER_NEXARA_SHOT_DIR`), el PNG
/// se escribe tambien ahi: red de seguridad por si `xcresulttool` cambia de formato.
@MainActor
final class StoreScreenshotsUITests: XCTestCase {

    // MARK: - Estado

    private var app: XCUIApplication!
    private var monitorDeAlertas: NSObjectProtocol?
    private var capturadas: [String] = []
    private var omitidas: [String] = []

    /// Botones que aceptan un permiso del sistema, en espanol de Mexico y en ingles.
    private static let botonesPermitir = [
        "Permitir al usar la app",
        "Permitir mientras se usa la app",
        "Permitir una vez",
        "Permitir",
        "Aceptar",
        "OK",
        "Allow While Using App",
        "Allow Once",
        "Allow"
    ]

    /// Una pestana del `TabView`: identificador que pone la app y etiqueta visible.
    private struct Pestana {
        let id: String
        let etiqueta: String
        /// El mismo destino en la barra superior de escritorio (iPad de 13": sin riel ni barra inferior).
        var escritorio: String? = nil

        static let inicio = Pestana(id: "tab-inicio", etiqueta: "Inicio", escritorio: "escritorio-logo")
        static let actividades = Pestana(id: "tab-actividades", etiqueta: "Actividades", escritorio: "escritorio-actividades")
        static let asistencias = Pestana(id: "tab-asistencias", etiqueta: "Asistencia")
        static let chat = Pestana(id: "tab-chat", etiqueta: "Chat", escritorio: "escritorio-chat")
        static let mas = Pestana(id: "tab-mas", etiqueta: "Módulos", escritorio: "escritorio-buscar")
    }

    // MARK: - Ciclo de vida

    override func setUpWithError() throws {
        try super.setUpWithError()
        continueAfterFailure = false
        XCUIDevice.shared.orientation = .portrait

        // Red de seguridad para permisos (notificaciones, ubicacion...). `simctl privacy`
        // ya concede ubicacion, fotos y microfono; la camara y las notificaciones no se
        // pueden conceder desde fuera y salen como alerta de SpringBoard.
        monitorDeAlertas = addUIInterruptionMonitor(withDescription: "Permisos del sistema") { [weak self] alerta in
            self?.pulsarPermitir(en: alerta) ?? false
        }

        app = XCUIApplication()
        app.launchArguments = [
            "-NEXARA_DEMO", "1",
            "-AppleLanguages", "(es-MX)",
            "-AppleLocale", "es_MX"
        ]
        // Equivale a `-NEXARA_DEMO 1`; por si la app lee el entorno en vez de los argumentos.
        app.launchEnvironment["NEXARA_DEMO"] = "1"
        // Hora de México: el runner de GitHub corre en UTC y, de noche, las actividades de
        // demo «de más tarde hoy» caían pasada la medianoche (03:01, 05:11 en «Después, hoy»).
        app.launchEnvironment["TZ"] = "America/Mexico_City"
        // Hoy a las 09:41, congelado (`DemoClock`): las capturas de tienda salen siempre iguales.
        app.launchEnvironment["NEXARA_DEMO_RELOJ"] = "fijo"
        // Un día hábil fijo (viernes): «hoy» no depende del día en que corra el CI.
        // En el iPad el flujo manda el día de la corrida: su barra de estado enseña la fecha real y debe coincidir.
        app.launchEnvironment["NEXARA_DEMO_DIA"] = ProcessInfo.processInfo.environment["NEXARA_DEMO_DIA"] ?? "2026-12-04"
        app.launch()
    }

    // MARK: - Test

    /// La ficha de la tienda 1.5.8 (24-12-2026): las MISMAS ocho pantallas, en el mismo orden, que la de Google Play
    /// (`scripts/store-demo/enmarcar-capturas.py` les pone el mismo titular).
    ///   01 inicio de dirección · 02 asignar con IA · 03 inicio del técnico · 04 actividades del equipo · 05 chat ·
    ///   06 cotizaciones · 07 Módulos · 08 inicio de dirección en oscuro.
    /// Cada bloque relanza el demo con el reloj congelado y SIN la franja «Modo demostración»
    /// (`NEXARA_DEMO_SIN_BANNER`): una captura de tienda no lleva el aviso del demo.
    func testCapturasDeTienda() throws {
        // Dirección: el inicio y «Asignar con IA» ya interpretado.
        guard relanzar(direccion: true, asistente: "propuestas", oscuro: false) else { return }
        capturar(1, "inicio-direccion")
        adjuntarJerarquia("dbg-inicio-direccion")
        // Desde Actividades, como la lámina de Google Play: «Asignar» está fijo arriba. La fila del Inicio va al fondo, el mapa se
        // queda con el deslizamiento y el toque caía en la barra de pestañas. Se captura solo con la hoja abierta.
        let hoja = [
            app.staticTexts.matching(NSPredicate(format: "label == %@", "Asignar con IA")).firstMatch,
            app.buttons.matching(NSPredicate(format: "label == %@", "Cancelar")).firstMatch
        ]
        var abierta = false
        for _ in 0..<3 where !abierta && irAPestana(.actividades) {
            _ = tocarSiExiste([app.descendants(matching: .any).matching(identifier: "actividades-asignar").firstMatch], timeout: 10)
            _ = tocarSiExiste([app.buttons.matching(NSPredicate(format: "label == %@", "Dilo y la IA la arma")).firstMatch], timeout: 4)
            abierta = buscar(hoja, timeout: 6) != nil
        }
        if abierta {
            Thread.sleep(forTimeInterval: 2.5)
            capturar(2, "asignar-con-ia")
        } else {
            omitir("asignar-con-ia: no se abrio la hoja desde «Asignar» en Actividades")
            adjuntarJerarquia("dbg-sin-asistente")
        }

        // Dirección otra vez (la hoja quedó abierta): las actividades del equipo.
        guard relanzar(direccion: true, asistente: nil, oscuro: false) else { return }
        if irAPestana(.actividades) {
            _ = tocarSiExiste([app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Mi equipo")).firstMatch], timeout: 3)
            Thread.sleep(forTimeInterval: 1.5)
            abrirAlLadoEnTableta("Javier Morales")
            capturar(4, "actividades-equipo")
        } else {
            omitir("actividades-equipo: no se encontro la pestana Actividades")
            adjuntarJerarquia("dbg-sin-actividades")
        }

        // Técnico: la actividad de ahora, Módulos, cotizaciones y el chat.
        guard relanzar(direccion: false, asistente: nil, oscuro: false) else { return }
        // En el iPad el Inicio es de cuadros: la actividad de ahora vive en «Resumen».
        let resumen = app.buttons.matching(identifier: "escritorio-resumen").firstMatch
        let raizInicio = tituloActual()
        let enResumen = resumen.exists && tocarSiExiste([resumen], timeout: 3)
        // El mapa ancho del iPad tarda en pintar todos sus mosaicos.
        if enResumen { Thread.sleep(forTimeInterval: 8) }
        capturar(3, "inicio-tecnico")
        if enResumen { volver(a: raizInicio) }

        if irAPestana(.mas) {
            capturar(7, "modulos")
            let raizMas = tituloActual()
            if abrirModuloDelHub("modulos-erp-cotizaciones", "Cotizaciones") {
                abrirAlLadoEnTableta("Clínica Santa Elena")
                capturar(6, "cotizaciones")
                volver(a: raizMas)
            } else {
                omitir("cotizaciones: no se abrio desde «Módulos»")
                adjuntarJerarquia("dbg-sin-cotizaciones")
            }
        } else {
            omitir("modulos / cotizaciones: no se encontro la pestana Módulos")
            adjuntarJerarquia("dbg-sin-mas")
        }

        // El chat va AL FINAL de la sesión del técnico: abrir una conversación la marca como leída y la insignia de la barra
        // bajaría de 4 a 1 en las capturas que vengan después (el número tiene que ser el mismo en todas).
        // En el iPad se estrena la app: con un módulo abierto a dos paneles, la lista del chat no aparecia.
        if enTableta, !relanzar(direccion: false, asistente: nil, oscuro: false) { return }
        if irAPestana(.chat) {
            let tituloChat = tituloActual()
            let deEquipo = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "operaciones")).firstMatch
            let fila = app.descendants(matching: .any)
                .matching(NSPredicate(format: "identifier BEGINSWITH %@ AND identifier != %@", "chat-fila-", "chat-fila-asistente")).firstMatch
            if tocarSiExiste(enTableta ? [deEquipo, fila] : [fila], timeout: 8) {
                Thread.sleep(forTimeInterval: enTableta ? 3 : 1.5)
                capturar(5, "chat")
                volver(a: tituloChat)
            } else {
                omitir("chat: no se encontro una conversacion que abrir")
                // En el iPad la lamina se guarda igual, para ver que habia en pantalla.
                if enTableta { capturar(5, "chat") }
                adjuntarJerarquia("dbg-sin-chat")
            }
        } else {
            omitir("chat: no se encontro la pestana")
        }

        // Dirección en oscuro: el mismo inicio con el tema oscuro.
        if relanzar(direccion: true, asistente: nil, oscuro: true) {
            capturar(8, "inicio-direccion-oscuro")
        }

        let listaCapturadas = capturadas.joined(separator: ", ")
        let listaOmitidas = omitidas.map { "  - \($0)" }.joined(separator: "\n")
        adjuntarTexto(
            "resumen",
            "Capturadas (\(capturadas.count)): \(listaCapturadas)\nOmitidas (\(omitidas.count)):\n\(listaOmitidas)\n"
        )
        XCTAssertFalse(capturadas.isEmpty, "No se pudo hacer ni una sola captura")
    }

    /// Relanza el demo con el rol, el asistente y el tema pedidos (siempre sin la franja del demo) y espera al shell.
    private func relanzar(direccion: Bool, asistente: String?, oscuro: Bool) -> Bool {
        app.terminate()
        for clave in ["NEXARA_DEMO_CEO", "NEXARA_DEMO_ASISTENTE", "NEXARA_DEMO_TEMA"] {
            app.launchEnvironment.removeValue(forKey: clave)
        }
        app.launchEnvironment["NEXARA_DEMO_SIN_BANNER"] = "1"
        if direccion { app.launchEnvironment["NEXARA_DEMO_CEO"] = "1" }
        if let asistente { app.launchEnvironment["NEXARA_DEMO_ASISTENTE"] = asistente }
        if oscuro { app.launchEnvironment["NEXARA_DEMO_TEMA"] = "oscuro" }
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "La app no llego a primer plano")
        despejarAlertas()
        guard buscar(elementosDePestana(.inicio), timeout: 30) != nil else {
            adjuntarJerarquia("dbg-sin-shell")
            XCTFail("No aparece la barra de pestanas: el modo demo no llego al shell")
            return false
        }
        Thread.sleep(forTimeInterval: 2)
        return true
    }

    /// Abre un módulo de «Módulos» (deslizando si hace falta) y comprueba que se abrio ESE: el titulo de la barra es
    /// su nombre. Si cayo en otro, vuelve y sigue buscando.
    private func abrirModuloDelHub(_ id: String, _ etiqueta: String) -> Bool {
        let raiz = tituloActual()
        for _ in 0..<8 {
            guard let fila = buscar(renglonDelHub(id, etiqueta: etiqueta), timeout: 1) else {
                app.swipeUp()
                Thread.sleep(forTimeInterval: 0.5)
                continue
            }
            guard fila.isHittable else {
                if fila.frame.minY < 160 { app.swipeDown() } else { app.swipeUp() }
                Thread.sleep(forTimeInterval: 0.5)
                continue
            }
            tocar(fila)
            Thread.sleep(forTimeInterval: 1.5)
            if tituloActual() == etiqueta || (enTableta && app.navigationBars[etiqueta].exists) { return true }
            volver(a: raiz)
        }
        return false
    }

    // MARK: - Captura

    /// Hace la captura numerada `NN-nombre` y la deja como adjunto del resultado.
    private func capturar(_ numero: Int, _ nombre: String) {
        despejarAlertas()
        esperarSinCarga()
        let prefijo = numero < 10 ? "0\(numero)" : "\(numero)"
        let etiqueta = "\(prefijo)-\(nombre)"
        let pantalla = XCUIScreen.main.screenshot()

        let adjunto = XCTAttachment(screenshot: pantalla)
        adjunto.name = etiqueta
        adjunto.lifetime = .keepAlways
        add(adjunto)
        guardarEnDisco(pantalla, etiqueta)
        capturadas.append(etiqueta)
    }

    /// Copia el PNG a la carpeta que indique `NEXARA_SHOT_DIR` (si existe). Es una
    /// red de seguridad: un fallo aqui no rompe nada.
    private func guardarEnDisco(_ pantalla: XCUIScreenshot, _ etiqueta: String) {
        guard let ruta = ProcessInfo.processInfo.environment["NEXARA_SHOT_DIR"], !ruta.isEmpty else { return }
        let carpeta = URL(fileURLWithPath: ruta, isDirectory: true)
        try? FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
        try? pantalla.pngRepresentation.write(to: carpeta.appendingPathComponent("\(etiqueta).png"))
    }

    private func omitir(_ motivo: String) {
        omitidas.append(motivo)
        print("LAMINA OMITIDA: \(motivo)")
    }

    private func adjuntarTexto(_ nombre: String, _ texto: String) {
        let adjunto = XCTAttachment(string: texto)
        adjunto.name = nombre
        adjunto.lifetime = .keepAlways
        add(adjunto)
    }

    /// Arbol de accesibilidad de la pantalla actual: dice que identificadores
    /// existen de verdad cuando algo no se encuentra.
    private func adjuntarJerarquia(_ nombre: String) {
        adjuntarTexto(nombre, app.debugDescription)
    }

    // MARK: - Navegacion

    /// Toca la pestana y espera a que termine la animacion. `false` si no existe.
    private func irAPestana(_ pestana: Pestana) -> Bool {
        tocarSiExiste(elementosDePestana(pestana), timeout: 6)
    }

    /// Por identificador (lo que pone la app) y, como plan B, por la etiqueta visible.
    /// La barra inferior es la NATIVA del sistema desde la Ola 1 (19-12-2026): sus pestañas salen en `app.tabBars`
    /// (el plan B por etiqueta); el identificador `tab-<clave>` queda para el riel de pantallas anchas.
    /// En el iPad de 13" no hay pestañas: Inicio, Chat y Módulos se abren desde la barra superior (`escritorio-…`).
    private func elementosDePestana(_ pestana: Pestana) -> [XCUIElement] {
        let deEscritorio = pestana.escritorio.map { [app.buttons.matching(identifier: $0).firstMatch] } ?? []
        return deEscritorio + [
            app.buttons.matching(identifier: pestana.id).firstMatch,
            app.descendants(matching: .any).matching(identifier: pestana.id).firstMatch,
            app.tabBars.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", pestana.etiqueta)).firstMatch
        ]
    }

    private func botonCampana() -> [XCUIElement] {
        [
            app.descendants(matching: .any).matching(identifier: "bell-button").firstMatch,
            app.navigationBars.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Notificaciones")).firstMatch
        ]
    }

    /// Un renglón del hub «Módulos» por identificador y, como plan B, por su etiqueta.
    private func renglonDelHub(_ id: String, etiqueta: String) -> [XCUIElement] {
        [
            app.descendants(matching: .any).matching(identifier: id).firstMatch,
            app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch,
            app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch
        ]
    }

    private func botonesCerrar() -> [XCUIElement] {
        ["Cerrar", "Listo", "Hecho"].map {
            app.buttons.matching(NSPredicate(format: "label == %@", $0)).firstMatch
        }
    }

    /// Primera fila de una lista o primera tarjeta-boton de un ScrollView.
    private func primeraFila() -> [XCUIElement] {
        [
            app.cells.firstMatch,
            app.scrollViews.buttons.firstMatch,
            app.scrollViews.otherElements.buttons.firstMatch
        ]
    }

    /// Titulo de la barra de navegacion visible ("" si no hay). Sirve para saber si
    /// una pulsacion navego de verdad o no hizo nada.
    private func tituloActual() -> String {
        let barra = app.navigationBars.firstMatch
        return barra.exists ? barra.identifier : ""
    }

    /// Abre la primera fila y devuelve `true` solo si la pantalla cambio.
    private func abrirPrimeraFila() -> Bool {
        let antes = tituloActual()
        guard tocarSiExiste(primeraFila(), timeout: 6) else { return false }
        let limite = Date().addingTimeInterval(4)
        while Date() < limite {
            if tituloActual() != antes { return true }
            Thread.sleep(forTimeInterval: 0.3)
        }
        return false
    }

    private var enTableta: Bool { app.buttons.matching(identifier: "escritorio-logo").firstMatch.exists }

    /// En el iPad la lista lleva su detalle al lado: se abre un renglón para que la lámina no salga con medio panel vacío.
    private func abrirAlLadoEnTableta(_ texto: String) {
        guard enTableta else { return }
        let renglon = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", texto)).firstMatch
        if tocarSiExiste([renglon], timeout: 5) {
            Thread.sleep(forTimeInterval: 2.5)
        } else {
            omitir("detalle al lado: no se encontro «\(texto)»")
        }
    }

    /// Vuelve a la pantalla raiz (la que tenia ese titulo): boton de cerrar, boton
    /// de atras de la barra, o deslizar desde el borde izquierdo.
    private func volver(a tituloRaiz: String) {
        for intento in 0..<3 {
            if tituloActual() == tituloRaiz { return }
            despejarAlertas()
            switch intento {
            case 0:
                if !tocarSiExiste(botonesCerrar(), timeout: 1, pausa: 0.4) {
                    let atras = app.navigationBars.buttons.firstMatch
                    if atras.exists { tocar(atras) }
                }
            case 1:
                deslizarAtras()
            default:
                let atras = app.navigationBars.buttons.firstMatch
                if atras.exists { tocar(atras) }
            }
            Thread.sleep(forTimeInterval: 0.8)
        }
    }

    /// Cierra el hub «Módulos» o las notificaciones (pantallas completas con «Cerrar»)
    /// y espera a que vuelva la pantalla de debajo.
    private func cerrarPantallaModal() {
        if !tocarSiExiste(botonesCerrar(), timeout: 3) {
            deslizarAtras()
            Thread.sleep(forTimeInterval: 0.8)
        }
        // La campana de la pantalla de debajo vuelve a existir cuando el modal se fue.
        _ = buscar(botonCampana(), timeout: 4)
    }

    private func deslizarAtras() {
        let inicio = app.coordinate(withNormalizedOffset: CGVector(dx: 0.01, dy: 0.5))
        let fin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5))
        inicio.press(forDuration: 0.05, thenDragTo: fin)
    }

    // MARK: - Busqueda y toques tolerantes

    /// Primer elemento que exista de la lista; consulta cada 0,25 s hasta agotar el tiempo.
    private func buscar(_ candidatos: [XCUIElement], timeout: TimeInterval) -> XCUIElement? {
        let limite = Date().addingTimeInterval(timeout)
        repeat {
            for candidato in candidatos where candidato.exists {
                return candidato
            }
            Thread.sleep(forTimeInterval: 0.25)
        } while Date() < limite
        return nil
    }

    /// Toca el primer candidato que exista y espera a que acabe la animacion.
    /// Devuelve `false` (sin fallar el test) si ninguno existe.
    @discardableResult
    private func tocarSiExiste(_ candidatos: [XCUIElement], timeout: TimeInterval = 6, pausa: TimeInterval = 0.8) -> Bool {
        despejarAlertas()
        guard let elemento = buscar(candidatos, timeout: timeout) else { return false }
        tocar(elemento)
        Thread.sleep(forTimeInterval: pausa)
        return true
    }

    /// `tap()` falla el test si el elemento no es «hittable»; tocar por coordenada no.
    private func tocar(_ elemento: XCUIElement) {
        if elemento.isHittable {
            elemento.tap()
        } else {
            elemento.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
    }

    /// Espera (poco) a que desaparezcan los indicadores de carga.
    private func esperarSinCarga(_ segundos: TimeInterval = 5) {
        let limite = Date().addingTimeInterval(segundos)
        while Date() < limite {
            if app.activityIndicators.count == 0 { return }
            Thread.sleep(forTimeInterval: 0.3)
        }
    }

    // MARK: - Alertas del sistema

    /// Acepta cualquier alerta de SpringBoard que este delante. El monitor de
    /// interrupciones solo salta cuando una interaccion queda bloqueada; esta
    /// comprobacion explicita cubre el resto (p. ej. antes de capturar).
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
}
