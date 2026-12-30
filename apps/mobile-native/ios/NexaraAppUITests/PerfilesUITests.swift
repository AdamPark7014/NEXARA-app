import XCTest

/// La app de iPhone REAL, sin modo demo, entrando con cada perfil contra la API de este mismo commit y una empresa
/// ficticia (`scripts/perfiles/sembrar.cjs`). El flujo borra la app y el llavero entre una cuenta y otra. La lanza `ios-perfiles.yml`; sin `PERFILES_CUENTAS` no hace nada, para que
/// ningún otro flujo dependa de un servidor. Gemela de `scripts/perfiles/recorrer_android.py`.
///
/// Por perfil: Inicio, Módulos, cada módulo que la app le ofrece (arriba y abajo) y la hoja de su botón principal.
final class PerfilesUITests: XCTestCase {
    var app: XCUIApplication!
    private var carpeta: URL!
    var avisos: [String] = []
    private let entorno = ProcessInfo.processInfo.environment

    /// `tableta` (iPad acostado) o `tableta-vertical`; sin nada, el iPhone.
    private var enTableta: Bool { (entorno["PERFILES_PANTALLA"] ?? "").hasPrefix("tableta") }

    private let malos = ["HTTP 4", "HTTP 5", "Sin permiso", "No tienes permiso", "no puede acceder", "Sesión expirada", "Error del servidor",
                         "Sin conexión", "No se pud", "Reintentar", "Parámetros de la petición", "undefined", "NaN"]
    private let principales = ["Nuev", "Solicitar", "Pedir", "Registrar", "Asignar", "Crear", "Agregar", "Cotizar", "Programar", "Subir", "Alta"]

    func testPerfiles() throws {
        let cuentas = (entorno["PERFILES_CUENTAS"] ?? "").split(separator: " ").map(String.init)
        guard !cuentas.isEmpty, let clave = entorno["PERFILES_CLAVE"], let salida = entorno["PERFILES_SALIDA"] else {
            throw XCTSkip("Solo corre desde ios-perfiles.yml")
        }
        continueAfterFailure = true
        // Modo «tareas»: hace el trabajo del día en vez de abrir cada pantalla (`TareasUITests.swift`).
        let tareas = try entorno["PERFILES_TAREAS"].map(Self.leerTareas)
        for cuenta in cuentas {
            carpeta = URL(fileURLWithPath: salida).appendingPathComponent(cuenta)
            try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
            if let tareas { hacerTareas(cuenta, clave: clave, tareas: tareas[cuenta] ?? []) } else { recorrer(cuenta, clave: clave) }
            try (avisos.joined(separator: "\n") + "\n").write(
                to: URL(fileURLWithPath: salida).appendingPathComponent("avisos-\(cuentas[0]).txt"), atomically: true, encoding: .utf8)
        }
    }

    func prepararApp() {
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(es-MX)", "-AppleLocale", "es_MX", "-nexara.onboarding.completado", "1"]
        app.launchEnvironment["TZ"] = "America/Mexico_City"
        app.launchEnvironment["NEXARA_SIN_GUARDAR_CLAVE"] = "1"
    }

    private func recorrer(_ cuenta: String, clave: String) {
        prepararApp()
        abrir()
        capturar("00-acceso")
        guard entrar(cuenta, clave: clave) else {
            capturar("00-sin-entrar")
            avisos.append("\(cuenta): no pudo entrar")
            return
        }
        // Reabrir quita cualquier hoja del sistema que haya quedado encima de la entrada.
        abrir()
        _ = (enTableta ? app.buttons["escritorio-buscar"] : pestana("tab-inicio", "Inicio")).waitForExistence(timeout: 20)
        Thread.sleep(forTimeInterval: 4)
        capturar("00-inicio")
        guardarArbol("arbol-inicio")
        for n in 1...2 { app.swipeUp(); capturar("00-inicio-\(n)") }
        if enTableta { recorrerPestanasDeTableta(cuenta) }

        abrir()
        capturar("00-reabierta")
        guard irAModulos() else {
            guardarArbol("arbol-reabierta")
            avisos.append("\(cuenta): no llegó a Módulos")
            return
        }
        capturar("01-modulos")
        var claves = cuadros()
        for n in 1...3 {
            app.swipeUp()
            Thread.sleep(forTimeInterval: 1)
            let nuevas = cuadros().filter { !claves.contains($0) }
            if nuevas.isEmpty { break }
            claves += nuevas
            capturar("01-modulos-\(n)")
        }
        // «Mi perfil» se abre con tu foto de la cabecera.
        let foto = app.descendants(matching: .any).matching(identifier: enTableta ? "escritorio-perfil" : "cabecera-perfil").firstMatch
        abrir()
        if enTableta || irAModulos(), foto.waitForExistence(timeout: 6) {
            foto.tap()
            Thread.sleep(forTimeInterval: 4)
            capturar("90-perfil")
            for n in 1...2 { app.swipeUp(); capturar("90-perfil-\(n)") }
        } else {
            avisos.append("\(cuenta): no abrió Mi perfil")
        }
        for (i, id) in claves.enumerated() {
            abrir()
            guard irAModulos(), tocarCuadro(id) else { avisos.append("\(cuenta): no abrió \(id)"); continue }
            Thread.sleep(forTimeInterval: 4)
            let nombre = String(format: "%02d-%@", i + 2, id.replacingOccurrences(of: "modulos-", with: "").replacingOccurrences(of: "/", with: "-"))
            capturar(nombre)
            if let boton = botonPrincipal() {
                boton.tap()
                Thread.sleep(forTimeInterval: 2.5)
                capturar("\(nombre)-accion")
                // «¿Quién va?» salió vacía en Android y nadie la había abierto aquí.
                let personas = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Elegir personas")).firstMatch
                if personas.exists, personas.isHittable {
                    personas.tap()
                    Thread.sleep(forTimeInterval: 3)
                    capturar("\(nombre)-personas")
                }
                let cancelar = app.buttons.matching(NSPredicate(format: "label IN %@", ["Cancelar", "Cerrar"])).firstMatch
                if cancelar.exists, cancelar.isHittable { cancelar.tap(); Thread.sleep(forTimeInterval: 1) }
            }
            guard app.state == .runningForeground else { avisos.append("\(cuenta): la app no quedó al frente en \(id)"); continue }
            if enTableta { capturarDetalle(nombre) } else {
                app.swipeUp()
                capturar("\(nombre)-abajo")
            }
        }
    }

    // MARK: - Tableta

    /// Lo que en el teléfono son pestañas, en la tableta se abre desde Inicio o desde la barra de arriba.
    private func recorrerPestanasDeTableta(_ cuenta: String) {
        // «Resumen» ya no es un cuadro: sus datos van en el propio Inicio, que ya se captura.
        let paradas = [("actividades", ["escritorio-actividades", "escritorio-vertiente-operativo"]),
                       ("asistencia", ["escritorio-asistencia"]), ("chat", ["escritorio-chat"])]
        for (i, parada) in paradas.enumerated() {
            abrir()
            guard parada.1.contains(where: tocarCuadro) else { avisos.append("\(cuenta): Inicio de tableta no trae \(parada.0)"); continue }
            Thread.sleep(forTimeInterval: 4)
            let nombre = "00-\(i + 4)-\(parada.0)"
            capturar(nombre)
            capturarDetalle(nombre)
        }
    }

    /// Toca el primer renglón de la lista, para ver la lista y el detalle.
    private func capturarDetalle(_ nombre: String) {
        let ancho = app.frame.width
        let renglon = app.buttons.allElementsBoundByIndex.prefix(60).first { b in
            let f = b.frame
            return f.minY > 200 && f.width > ancho / 4 && (50...210).contains(f.height) && b.isHittable
                && !principales.contains { b.label.hasPrefix($0) }
        }
        guard let renglon else { return }
        renglon.tap()
        Thread.sleep(forTimeInterval: 4)
        capturar("\(nombre)-detalle")
    }

    // MARK: - Sesión

    func abrir() {
        if enTableta { XCUIDevice.shared.orientation = entorno["PERFILES_PANTALLA"] == "tableta" ? .landscapeLeft : .portrait }
        if app.state != .notRunning { app.terminate() }
        app.launch()
        if !app.wait(for: .runningForeground, timeout: 30) { app.activate() }
        Thread.sleep(forTimeInterval: 5)
        permitir()
    }

    /// Las hojas de permisos son del sistema: se aceptan como lo haría la persona.
    func permitir() {
        let sistema = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        // «Guardar contraseña» es del sistema y apaga la pantalla de atrás: era la «pantalla gris» de las capturas.
        for dueno in [sistema, app!] {
            let no = dueno.buttons.matching(NSPredicate(format: "label IN %@", ["Ahora no", "Not Now"])).firstMatch
            if no.exists { no.tap(); Thread.sleep(forTimeInterval: 1) }
        }
        for _ in 0..<3 {
            let si = sistema.buttons.matching(NSPredicate(format: "label IN %@", ["Permitir", "Permitir al usar la app", "OK", "Allow", "Allow While Using App"])).firstMatch
            guard si.exists else { return }
            si.tap()
            Thread.sleep(forTimeInterval: 1)
        }
    }

    func entrar(_ cuenta: String, clave: String) -> Bool {
        let otra = app.buttons["Entrar con otra cuenta"]
        if otra.exists { otra.tap() }
        let correo = app.textFields.firstMatch, contrasena = app.secureTextFields.firstMatch
        guard correo.waitForExistence(timeout: 15), contrasena.exists else { return false }
        correo.tap()
        if let previo = correo.value as? String, previo.contains("@"), previo != "nombre@nexara.com.mx" {
            correo.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: previo.count))
        }
        correo.typeText("\(cuenta)@nexara.com.mx")
        contrasena.tap()
        contrasena.typeText(clave + "\n")
        // Guardar contraseña, Face ID y la bienvenida: lo que salga antes de la casa.
        for _ in 0..<12 {
            Thread.sleep(forTimeInterval: 2)
            permitir()
            if pestana("tab-inicio", "Inicio").exists || app.buttons["escritorio-buscar"].exists { Thread.sleep(forTimeInterval: 4); permitir(); return true }
            let paso = app.buttons.matching(NSPredicate(format: "label IN %@", ["Ahora no", "Omitir", "Saltar", "Más tarde", "Not Now", "Comenzar"])).firstMatch
            if paso.exists, paso.isHittable { paso.tap() }
        }
        return false
    }

    // MARK: - Módulos

    private func pestana(_ id: String, _ etiqueta: String) -> XCUIElement {
        let propia = app.descendants(matching: .any).matching(identifier: id).firstMatch
        return propia.exists ? propia : app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", etiqueta)).firstMatch
    }

    private func irAModulos() -> Bool {
        let buscador = app.buttons["escritorio-buscar"]
        // En tableta, ya dentro de Módulos, el buscador de arriba no sale: la pantalla trae el suyo.
        if enTableta, !buscador.exists, !cuadros().isEmpty { return true }
        let boton = buscador.exists ? buscador : pestana("tab-mas", "Módulos")
        guard boton.waitForExistence(timeout: 10) else { return false }
        boton.tap()
        Thread.sleep(forTimeInterval: 2)
        return true
    }

    private func cuadros() -> [String] {
        let todos = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'modulos-'"))
        var vistos: [String] = []
        for e in todos.allElementsBoundByIndex {
            let id = e.identifier
            let ajeno = ["modulos-editar", "modulos-ayuda", "modulos-elegir", "modulos-favorito-", "modulos-buscar", "modulos-buscando", "modulos-vertiente-"].contains { id.hasPrefix($0) }
            if !ajeno, !vistos.contains(id) { vistos.append(id) }
        }
        return vistos
    }

    private func tocarCuadro(_ id: String) -> Bool {
        for _ in 0..<7 {
            let cuadro = app.descendants(matching: .any).matching(identifier: id).firstMatch
            if cuadro.exists, cuadro.isHittable, cuadro.frame.maxY < app.frame.height - 100 { cuadro.tap(); return true }
            app.swipeUp()
            Thread.sleep(forTimeInterval: 0.6)
        }
        return false
    }

    private func botonPrincipal() -> XCUIElement? {
        for palabra in principales {
            // «Nueva conversación» es del chat, que sigue vivo en su pestaña: tocarlo sacaba del módulo.
            let b = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label != 'Nueva conversación'", palabra)).firstMatch
            // Preguntar `isHittable` a un botón sin tamaño o fuera de la pantalla tumba el recorrido entero (iPad, 30-12).
            if b.exists, !b.frame.isEmpty, app.frame.intersects(b.frame), b.isHittable { return b }
        }
        return nil
    }

    // MARK: - Captura

    /// Vistas con su marco y su ventana: dice por qué una pantalla sale vacía aunque sus textos existan.
    private func guardarArbol(_ nombre: String) {
        try? app.debugDescription.write(to: carpeta.appendingPathComponent("\(nombre).txt"), atomically: true, encoding: .utf8)
    }

    private func rotulos(de nodo: XCUIElementSnapshot) -> [String] {
        let propio = [.staticText, .button].contains(nodo.elementType) && !nodo.label.isEmpty ? [nodo.label] : []
        return propio + nodo.children.flatMap { rotulos(de: $0) }
    }

    func capturar(_ nombre: String) {
        Thread.sleep(forTimeInterval: 1)
        permitir()
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: carpeta.appendingPathComponent("\(nombre).png"))
        // De una sola foto del árbol: leer elemento por elemento truena si la pantalla cambia a la mitad (un reloj, un aviso).
        let textos = (try? app.snapshot()).map { Array(rotulos(de: $0).prefix(220)) } ?? []
        try? textos.joined(separator: "\n").write(to: carpeta.appendingPathComponent("\(nombre).txt"), atomically: true, encoding: .utf8)
        let hallados = textos.filter { t in malos.contains { t.contains($0) } }
        if !hallados.isEmpty { avisos.append("\(carpeta.lastPathComponent)/\(nombre): \(Array(Set(hallados)).prefix(4))") }
    }
}
