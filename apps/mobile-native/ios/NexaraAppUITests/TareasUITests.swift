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
        var valor: String? = nil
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
            Averia.hallazgos = []
            let desde = Averia.envios().count
            let atorado = intentar(tarea.pasos)
            if Averia.carpeta != nil {
                Averia.poner("bien")
                Averia.hallazgos += Averia.dobles(desde: desde)
            }
            capturar(String(format: "%02d-%@", n + 1, Self.archivo(tarea.nombre)))
            let renglon = atorado.map { "ATORADA   \(cuenta) · \(tarea.nombre) · paso \($0 + 1) de \(tarea.pasos.count): \(tarea.pasos[$0])" }
                ?? "LISTA     \(cuenta) · \(tarea.nombre)"
            avisos.append(renglon)
            avisos += Averia.hallazgos.map { "          · \($0)" }
            print(renglon, Averia.hallazgos)
        }
    }

    private static func archivo(_ nombre: String) -> String {
        let plano = nombre.folding(options: .diacriticInsensitive, locale: Locale(identifier: "es_MX")).lowercased()
        return String(plano.map { $0.isLetter || $0.isNumber ? $0 : "-" }.prefix(34))
    }

    /// El paso donde se atoró, o nada. En «verifica», si no se ve a la primera, vuelve a entrar a la pantalla.
    private func intentar(_ pasos: [[String]]) -> Int? {
        for (i, paso) in pasos.enumerated() {
            guard paso.first == "verifica" else {
                if hacer(paso) { continue }
                return i
            }
            let comprueba = pasos.indices.filter { $0 > i }
            if comprueba.allSatisfy({ hacer(pasos[$0]) }) { return nil }
            let llegar = pasos.filter { $0.first != "averia" }.prefix(Int(paso[1]) ?? 1)
            abrir()
            for p in llegar { _ = hacer(p) }
            let mal = comprueba.first { !hacer(pasos[$0]) }
            if mal == nil { Averia.hallazgos.append("solo se ve al volver a entrar") }
            return mal
        }
        return nil
    }

    /// Devuelve si el paso se pudo. Los pasos se explican en `scripts/perfiles/tareas.py` y `fallas.py`.
    private func hacer(_ paso: [String]) -> Bool {
        guard paso.count > 1 else { return false }
        let que = paso[0], patron = paso[1]
        switch que {
        case "averia":
            Averia.antes = patron == "caido" ? Set(visibles().flatMap(\.rotulos)) : patron == "lecturas" ? [] : Averia.antes
            Averia.poner(patron)
            return true
        case "dice":
            permitir()
            // El aviso puede tardar un poco más que el toque: antes de darlo por callado se mira otra vez.
            var textos = visibles().flatMap(\.rotulos)
            if !Averia.avisa(textos) {
                Thread.sleep(forTimeInterval: 2)
                textos += visibles().flatMap(\.rotulos)
            }
            Averia.dice(textos, viva: app.state == .runningForeground)
            return true
        case "galeria":
            // El simulador ya trae fotos.
            return true
        case "mantiene":
            guard let nodo = hallar(patron, ultimo: true) else { return false }
            punto(nodo.marco.midX, nodo.marco.midY).press(forDuration: 0.9)
            Thread.sleep(forTimeInterval: 2)
            return true
        case "espera":
            Thread.sleep(forTimeInterval: Double(patron) ?? 1)
            return true
        case "repuesta":
            if let queda = visibles().flatMap(\.rotulos).first(where: { Averia.feo($0) || Averia.hay("no se pud|reintentar|volver a intentar", $0) }) {
                Averia.hallazgos.append("NO SE REPONE al volver el servidor: \(queda.prefix(140))")
            }
            return true
        case "otra":
            return elegir(visibles(), patron) == nil || hacer(Array(paso.dropFirst(2)))
        case "doble":
            guard paso.count > 2, let nodo = hallar(paso[2], ultimo: patron == "abajo") else { return false }
            punto(nodo.marco.midX, nodo.marco.midY).doubleTap()
            Thread.sleep(forTimeInterval: 1)
            return true
        case "si":
            let nodos = visibles()
            // Con tercer dato: si eso ya se ve, el toque anterior bastó y repetirlo cerraría la hoja.
            if let nodo = elegir(nodos, patron), paso.count < 3 || elegir(nodos, paso[2]) == nil {
                tocar(nodo)
                // «Ver los N» desaparece al abrir la lista. Si sigue ahí, el toque se perdió: se repite una vez y se anota.
                if patron.hasPrefix("^Ver los"), let sigue = elegir(visibles(), patron) {
                    Averia.hallazgos.append("«\(sigue.rotulos.first ?? patron)» no respondió al primer toque")
                    tocar(sigue)
                }
            }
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
            // Lo escrito tiene que haber quedado. Se compara el largo: el corrector pone acentos.
            guard let quedo = elegir(visibles(), patron, campo: true), quedo.esCampo, let valor = quedo.valor else { return true }
            guard valor.count * 2 >= paso[2].count else {
                print("ESCRITURA PERDIDA: «\(valor)» en vez de «\(paso[2])»")
                return false
            }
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

    /// `ventana` es lo que deja ver la lista donde vive: lo que quedó bajo el pie fijo de una hoja no se puede tocar.
    private func recoger(_ nodo: XCUIElementSnapshot, en salida: inout [Nodo], ventana: CGRect? = nil) {
        let campos: [XCUIElement.ElementType] = [.textField, .textView, .secureTextField, .searchField]
        let tocables: [XCUIElement.ElementType] = [.button, .switch, .cell, .link, .menuItem, .segmentedControl]
        if nodo.elementType == .keyboard { return }
        let rotulos = [nodo.label, nodo.placeholderValue ?? "", nodo.value as? String ?? ""].filter { !$0.isEmpty }
        let centro = CGPoint(x: nodo.frame.midX, y: nodo.frame.midY)
        if !rotulos.isEmpty, nodo.elementType != .application, nodo.elementType != .window, ventana?.contains(centro) ?? true {
            salida.append(Nodo(rotulos: rotulos, marco: nodo.frame, id: nodo.identifier,
                               esCampo: campos.contains(nodo.elementType), esTocable: tocables.contains(nodo.elementType),
                               valor: nodo.value as? String))
        }
        let dentro = nodo.elementType == .scrollView ? (ventana.map { $0.intersection(nodo.frame) } ?? nodo.frame) : ventana
        for hijo in nodo.children { recoger(hijo, en: &salida, ventana: dentro) }
    }

    private func tocar(_ nodo: Nodo) {
        punto(nodo.marco.midX, nodo.marco.midY).tap()
        // Un aviso de error dura poco: con una falla puesta se mira enseguida.
        Thread.sleep(forTimeInterval: ["caido", "perdida", "corte"].contains(Averia.modo) ? 1.2 : 2.5)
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

/// Le dice a `scripts/perfiles/averias.py` qué falla toca y anota lo que se vio mal. Gemelo de `Averia` en `tareas_android.py`.
private enum Averia {
    static let carpeta = ProcessInfo.processInfo.environment["PERFILES_AVERIAS"].map { URL(fileURLWithPath: $0) }
    static var numero = 0
    static var modo = "bien"
    static var antes: Set<String> = []
    static var hallazgos: [String] = []

    struct Envio: Decodable {
        let metodo: String
        let ruta: String
        let huella: String
        let estado: Int
        let repetida: Bool
    }

    static func poner(_ nuevo: String) {
        numero += 1
        modo = nuevo
        // Cada cuenta es otra corrida: la hora evita que se repita el número.
        try? "\(Int(Date().timeIntervalSince1970))-\(numero) \(nuevo)".write(to: carpeta!.appendingPathComponent("averia"), atomically: true, encoding: .utf8)
    }

    static func hay(_ patron: String, _ texto: String) -> Bool {
        texto.range(of: patron, options: [.regularExpression, .caseInsensitive]) != nil
    }

    static func feo(_ t: String) -> Bool {
        hay(#"HTTP|\b50\d\b|Gateway|<html|Exception|JSON|Unexpected|\bnull\b|undefined|failed|timeout|Internal|Unauthorized|stream"#, t)
    }

    static func avisa(_ textos: [String]) -> Bool {
        textos.contains { !antes.contains($0) && hay("no se pud|no pudimos|sin conexi|sin señal|sin internet|intenta|vuelve a|en (el|tu) teléfono|se enviar|por enviar|no respond|no contest", $0) }
    }

    static func dice(_ textos: [String], viva: Bool) {
        var vistos = antes
        let nuevos = textos.filter { vistos.insert($0).inserted }
        if !viva {
            hallazgos.append("SE CERRÓ con \(modo)")
        } else if let malo = nuevos.first(where: feo) {
            hallazgos.append("SE LEE FEO con \(modo): \(malo.prefix(140))")
        } else if !avisa(textos) {
            hallazgos.append("NO AVISA con \(modo): \(nuevos.prefix(9).map { String($0.prefix(60)) })")
        }
    }

    static func envios() -> [Envio] {
        guard let carpeta, let texto = try? String(contentsOf: carpeta.appendingPathComponent("envios.jsonl"), encoding: .utf8) else { return [] }
        return texto.split(separator: "\n").compactMap { try? JSONDecoder().decode(Envio.self, from: Data($0.utf8)) }
    }

    static func dobles(desde: Int) -> [String] {
        let hechos = envios().dropFirst(desde).filter { $0.metodo == "POST" && $0.estado < 300 && !$0.repetida }
        return Dictionary(grouping: hechos) { $0.ruta + " " + $0.huella }.values.filter { $0.count > 1 }
            .map { "SALIÓ \($0.count) VECES: POST \($0[0].ruta)" }
    }
}
