import XCTest

/// Las tareas del día de cada perfil, hechas tocando la app de iPhone real: dice cuáles se completan y en qué paso se atoran.
/// Las tareas son las mismas que hace Android (`scripts/perfiles/tareas.py`, que aquí llegan como JSON), así que una que solo
/// se logra en un teléfono es una diferencia entre las dos apps. La llama `PerfilesUITests` con `ios-perfiles.yml` en modo «tareas».
/// Una tarea atorada es un hallazgo, no una falla de la corrida.
extension PerfilesUITests {
    struct Tarea: Decodable {
        let nombre: String
        let pasos: [[String]]
        /// El simulador no tiene cámara: lo que la dispara se prueba en Android.
        var pideCamara: Bool { pasos.contains { $0.count > 1 && $0[1].contains("Obturador") } }
    }

    private struct Nodo {
        let rotulos: [String]
        let marco: CGRect
        let id: String
        let esCampo: Bool
        let esTocable: Bool
    }

    static func leerTareas(_ ruta: String) throws -> [String: [Tarea]] {
        try JSONDecoder().decode([String: [Tarea]].self, from: Data(contentsOf: URL(fileURLWithPath: ruta)))
    }

    func hacerTareas(_ cuenta: String, clave: String, tareas: [Tarea]) {
        prepararApp()
        abrir()
        guard entrar(cuenta, clave: clave) else {
            capturar("00-sin-entrar")
            avisos.append("ATORADA   \(cuenta) · no pudo entrar")
            return
        }
        for (n, tarea) in tareas.enumerated() {
            if tarea.pideCamara {
                avisos.append("SIN CAMARA \(cuenta) · \(tarea.nombre)")
                continue
            }
            abrir()
            let atorado = tarea.pasos.firstIndex { !hacer($0) }
            capturar(String(format: "%02d-%@", n + 1, Self.archivo(tarea.nombre)))
            let renglon = atorado.map { "ATORADA   \(cuenta) · \(tarea.nombre) · paso \($0 + 1) de \(tarea.pasos.count): \(tarea.pasos[$0])" }
                ?? "LISTA     \(cuenta) · \(tarea.nombre)"
            avisos.append(renglon)
            print(renglon)
        }
    }

    private static func archivo(_ nombre: String) -> String {
        let plano = nombre.folding(options: .diacriticInsensitive, locale: Locale(identifier: "es_MX")).lowercased()
        return String(plano.map { $0.isLetter || $0.isNumber ? $0 : "-" }.prefix(34))
    }

    /// Devuelve si el paso se pudo. Los pasos se explican en `scripts/perfiles/tareas.py`.
    private func hacer(_ paso: [String]) -> Bool {
        guard paso.count > 1 else { return false }
        let que = paso[0], patron = paso[1]
        switch que {
        case "si":
            if let nodo = elegir(visibles(), patron) { tocar(nodo) }
            return true
        case "ve":
            Thread.sleep(forTimeInterval: 2)
            return hallar(patron) != nil
        case "no":
            for _ in 0..<4 {
                Thread.sleep(forTimeInterval: 2)
                if elegir(visibles(), patron) == nil { return true }
            }
            return false
        case "escribe":
            guard paso.count > 2, let nodo = hallar(patron, campo: true) else { return false }
            tocar(nodo)
            guard app.keyboards.firstMatch.waitForExistence(timeout: 4) else { return false }
            app.typeText(paso[2])
            Thread.sleep(forTimeInterval: 1)
            return true
        default:
            guard let nodo = hallar(patron, ultimo: que == "abajo") else { return false }
            tocar(nodo)
            return true
        }
    }

    // MARK: - Buscar y tocar

    /// Busca en lo que se ve y, si no está, baja. Con `ultimo`, el que quede más abajo (el botón que repite el título de su hoja).
    private func hallar(_ patron: String, ultimo: Bool = false, campo: Bool = false) -> Nodo? {
        var antes: [String] = []
        // Si nada cambió puede ser que siga cargando: se espera dos veces antes de darlo por perdido.
        var esperas = 2
        for _ in 0..<12 {
            permitir()
            let nodos = visibles()
            if let nodo = elegir(nodos, patron, ultimo: ultimo, campo: campo) { return nodo }
            let ahora = nodos.flatMap(\.rotulos)
            if ahora == antes {
                guard esperas > 0 else { return nil }
                esperas -= 1
                Thread.sleep(forTimeInterval: 3)
                continue
            }
            antes = ahora
            bajar()
        }
        return nil
    }

    private func elegir(_ nodos: [Nodo], _ patron: String, ultimo: Bool = false, campo: Bool = false) -> Nodo? {
        guard let regla = try? NSRegularExpression(pattern: patron) else { return nil }
        var hay = nodos.filter { nodo in
            nodo.rotulos.contains { regla.firstMatch(in: $0, range: NSRange($0.startIndex..., in: $0)) != nil }
        }
        // El rótulo de un campo puede ser también un texto suelto: para escribir, primero el campo; para tocar, primero el botón.
        let propios = hay.filter { campo ? $0.esCampo : $0.esTocable }
        if !propios.isEmpty { hay = propios }
        return ultimo
            ? hay.max { $0.marco.minY < $1.marco.minY }
            : hay.min { $0.marco.width * $0.marco.height < $1.marco.width * $1.marco.height }
    }

    /// Lo que se puede tocar ahora: dentro de la pantalla y sin quedar debajo de la barra de pestañas ni del teclado.
    private func visibles() -> [Nodo] {
        guard let raiz = try? app.snapshot() else { return [] }
        var todos: [Nodo] = []
        recoger(raiz, en: &todos)
        let pantalla = app.frame
        let teclado = app.keyboards.firstMatch
        var fondo = pantalla.maxY
        if teclado.exists { fondo = min(fondo, teclado.frame.minY) }
        let barra = todos.filter { $0.id.hasPrefix("tab-") }.map(\.marco.minY).min() ?? pantalla.maxY
        return todos.filter { nodo in
            let centro = CGPoint(x: nodo.marco.midX, y: nodo.marco.midY)
            let limite = nodo.id.hasPrefix("tab-") ? fondo : min(fondo, barra)
            return nodo.marco.height > 1 && nodo.marco.width > 1 && pantalla.contains(centro) && centro.y > 40 && centro.y < limite
        }
    }

    private func recoger(_ nodo: XCUIElementSnapshot, en salida: inout [Nodo]) {
        let campos: [XCUIElement.ElementType] = [.textField, .textView, .secureTextField, .searchField]
        let tocables: [XCUIElement.ElementType] = [.button, .switch, .cell, .link, .menuItem, .segmentedControl]
        if nodo.elementType == .keyboard { return }
        let rotulos = [nodo.label, nodo.placeholderValue ?? "", nodo.value as? String ?? ""].filter { !$0.isEmpty }
        if !rotulos.isEmpty, nodo.elementType != .application, nodo.elementType != .window {
            salida.append(Nodo(rotulos: rotulos, marco: nodo.frame, id: nodo.identifier,
                               esCampo: campos.contains(nodo.elementType), esTocable: tocables.contains(nodo.elementType)))
        }
        for hijo in nodo.children { recoger(hijo, en: &salida) }
    }

    private func tocar(_ nodo: Nodo) {
        punto(nodo.marco.midX, nodo.marco.midY).tap()
        Thread.sleep(forTimeInterval: 2.5)
        permitir()
    }

    private func punto(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x - app.frame.minX, dy: y - app.frame.minY))
    }

    /// Arrastra en la mitad de arriba, para no empezar encima del teclado.
    private func bajar() {
        let ancho = app.frame.width, alto = app.frame.height
        punto(ancho * 0.5, alto * 0.52).press(forDuration: 0.05, thenDragTo: punto(ancho * 0.5, alto * 0.18))
        Thread.sleep(forTimeInterval: 1)
    }
}
