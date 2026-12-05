import Foundation

/// Un valor de `parametros` en `GET me/navigation` (ola 2 de «módulos por perfil», PAR-03 y PAR-07): texto
/// («10:00») o número (500, 0.6). La API manda el de la empresa o, sin fila, el de fábrica.
enum ParametroValor: Codable, Equatable {
    case texto(String)
    case numero(Double)

    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let n = try? c.decode(Double.self) {
            self = .numero(n)
        } else {
            self = .texto(try c.decode(String.self))
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        switch self {
        case .texto(let t): try c.encode(t)
        case .numero(let n): try c.encode(n)
        }
    }

    /// Un valor suelto del JSON que dejó `JSONSerialization` (`NSNumber` o `String`); lo demás no es un parámetro.
    static func desde(_ crudo: Any?) -> ParametroValor? {
        if let texto = crudo as? String { return .texto(texto) }
        if let numero = crudo as? NSNumber { return .numero(numero.doubleValue) }
        return nil
    }
}

/// Los parámetros de la empresa que la app usa sin red: radio de la zona, tamaño y calidad de foto, lote de
/// evidencias, hora de entrada y salida. Vienen en `GET me/navigation` → `parametros` y se guardan en la sesión.
/// Cada lectura trae su valor fijo de siempre como respaldo: sin dato, fuera de rango o con el tipo equivocado
/// (una versión vieja de la API, una empresa sin filas) la app se porta igual que antes.
///
/// Reglas: la API decide los rangos (`apps/api/src/parametros/catalogo.ts`); aquí se repiten solo para no creer un
/// valor absurdo. Sin Foundation extra ni red: se prueba en `ParametrosEmpresaTests`.
struct ParametrosEmpresa: Equatable {
    // MARK: Respaldos (lo que estaba fijo en el código)

    static let radioGeocercaPorOmision = 500
    static let radioSitioPorOmision = 300
    static let fotoMaxPxPorOmision = 1280
    static let fotoCalidadPorOmision = 0.6
    /// La bandeja de iOS siempre mandó 50 por lote (la API de fábrica acepta hasta 100).
    static let loteMaxPorOmision = 50
    static let jornadaEntradaPorOmision = "10:00"
    static let jornadaSalidaPorOmision = "18:00"
    static let graciaMinPorOmision = 15

    // MARK: Claves (las del catálogo de la API)

    enum Clave {
        static let radioGeocerca = "actividades.radio_geocerca_m"
        static let radioSitio = "asistencia.radio_sitio_m"
        static let fotoMaxPx = "evidencias.foto_max_px"
        static let fotoCalidad = "evidencias.foto_calidad"
        static let loteMax = "evidencias.lote_max"
        static let jornadaEntrada = "jornada.entrada"
        static let jornadaSalida = "jornada.salida"
        static let graciaMin = "jornada.gracia_min"
    }

    let valores: [String: ParametroValor]

    init(_ valores: [String: ParametroValor]? = nil) {
        self.valores = valores ?? [:]
    }

    /// Los de la sesión en curso: lo último que dijo la API (guardado en el llavero con la sesión).
    static var actual: ParametrosEmpresa {
        ParametrosEmpresa(SessionStore.shared.currentUser?.parametros)
    }

    /// Lee `parametros` de la respuesta de `me/navigation` ya decodificada. Lo que no es texto ni número se ignora;
    /// sin objeto `parametros` (API vieja) devuelve nil y la sesión conserva lo que tenía.
    static func valores(desdeRespuesta map: [String: Any]) -> [String: ParametroValor]? {
        guard let crudos = map["parametros"] as? [String: Any] else { return nil }
        var salida: [String: ParametroValor] = [:]
        for (clave, crudo) in crudos {
            if let valor = ParametroValor.desde(crudo) { salida[clave] = valor }
        }
        return salida
    }

    // MARK: Lecturas con respaldo

    private func numero(_ clave: String) -> Double? {
        switch valores[clave] {
        case .numero(let n)?:
            return n.isFinite ? n : nil
        case .texto(let t)?:
            let limpio = t.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")
            guard let n = Double(limpio), n.isFinite else { return nil }
            return n
        case nil:
            return nil
        }
    }

    func entero(_ clave: String, porOmision: Int, rango: ClosedRange<Int>) -> Int {
        guard let n = numero(clave), n == n.rounded(), n >= Double(rango.lowerBound), n <= Double(rango.upperBound) else {
            return porOmision
        }
        return Int(n)
    }

    func decimal(_ clave: String, porOmision: Double, rango: ClosedRange<Double>) -> Double {
        guard let n = numero(clave), rango.contains(n) else { return porOmision }
        return n
    }

    /// «HH:mm» en 24 h; cualquier otra cosa regresa el respaldo.
    func hora(_ clave: String, porOmision: String) -> String {
        guard case .texto(let crudo)? = valores[clave] else { return porOmision }
        let partes = crudo.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: ":")
        guard partes.count == 2, let h = Int(partes[0]), let m = Int(partes[1]),
              (0...23).contains(h), (0...59).contains(m), partes[1].count == 2 else { return porOmision }
        return String(format: "%02d:%02d", h, m)
    }

    /// Radio de la zona de una actividad (m): quien la inicia debe terminarla dentro de él.
    var radioGeocercaM: Int {
        entero(Clave.radioGeocerca, porOmision: Self.radioGeocercaPorOmision, rango: 100...5000)
    }

    /// Radio del sitio al registrar entrada o salida (m). La API lo aplica; la app lo muestra.
    var radioSitioM: Int {
        entero(Clave.radioSitio, porOmision: Self.radioSitioPorOmision, rango: 50...2000)
    }

    /// Lado mayor al que se reduce cada foto antes de subirla (px).
    var fotoMaxPx: Int {
        entero(Clave.fotoMaxPx, porOmision: Self.fotoMaxPxPorOmision, rango: 640...4096)
    }

    /// Calidad JPEG (0.3 a 1).
    var fotoCalidad: Double {
        decimal(Clave.fotoCalidad, porOmision: Self.fotoCalidadPorOmision, rango: 0.3...1)
    }

    /// Cuántas evidencias se aprueban de una vez en la bandeja.
    var loteMax: Int {
        entero(Clave.loteMax, porOmision: Self.loteMaxPorOmision, rango: 10...500)
    }

    /// Hora de entrada de la empresa («10:00»): la que se propone cuando no se conoce la de quien ejecuta.
    var jornadaEntrada: String {
        hora(Clave.jornadaEntrada, porOmision: Self.jornadaEntradaPorOmision)
    }

    /// Hora de salida de la empresa («18:00»): la hora límite que se propone al entregar «a más tardar».
    var jornadaSalida: String {
        hora(Clave.jornadaSalida, porOmision: Self.jornadaSalidaPorOmision)
    }

    /// Minutos después de la entrada que aún no son retardo. El retardo lo calcula la API; la app solo lo dice.
    var graciaMin: Int {
        entero(Clave.graciaMin, porOmision: Self.graciaMinPorOmision, rango: 0...60)
    }
}
