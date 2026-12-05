import Foundation

/// Lo que el Perfil v2 le pide a la API además del perfil de siempre (`MyProfileRepository`).
///
/// | Bloque              | Fuente                                                                      |
/// |---------------------|-----------------------------------------------------------------------------|
/// | Tu semana           | `GET attendance/range?from&to` (lo propio: `days` en la raíz)               |
/// | Tus aprobaciones    | `GET workflow/mi-firma` (API v2 §2): lo que decidí, por semana              |
/// | Cuando no esté      | `GET workflow/delegaciones/mias` (API v2 §1), ver `DelegacionesRepository`  |
///
/// Las cifras vienen de la API y no se recalculan aquí. Donde falta el dato la pantalla no lo pinta (misma regla
/// que Android: sin dato no se inventa una frase).
final class PerfilV2Repository {
    static let shared = PerfilV2Repository()
    private init() {}

    /// Los días de lunes a viernes de la semana de `hoy` (zona de México), con los minutos que checó cada uno.
    func semana(hoy: Date = NxClock.now) async throws -> [PerfilV2Rules.DiaAsistencia] {
        let lunes = PerfilV2Rules.lunesDe(hoy)
        let viernes = NxFormat.calendar.date(byAdding: .day, value: 4, to: lunes) ?? lunes
        let rango = try await ConsoleRepository.shared.attendanceRangeItem(
            from: NxFormat.apiDay(lunes),
            to: NxFormat.apiDay(viernes),
            hierarchy: false
        )
        return PerfilV2Rules.diasDeRango(rango.raw)
    }

    /// Lo que decidí en el flujo de aprobaciones, por semana. Sin parámetros la API manda las 8 semanas que
    /// terminan hoy; el perfil usa la de esta semana y la anterior para las cifras y todas para las barras.
    /// Cualquier sesión de personal puede pedirlo: quien no aprueba recibe todo en ceros (y el bloque no se pinta).
    func miFirma(desde: String? = nil, hasta: String? = nil) async throws -> MiFirma {
        var consulta: [String: String] = [:]
        if let desde, !desde.isEmpty { consulta["desde"] = desde }
        if let hasta, !hasta.isEmpty { consulta["hasta"] = hasta }
        let data = try await ApiClient.shared.get("workflow/mi-firma", query: consulta)
        return try Self.leerMiFirma(data)
    }

    static func leerMiFirma(_ data: Data) throws -> MiFirma {
        do {
            return try JSONDecoder().decode(MiFirma.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}

// MARK: - «Tu firma» (`GET workflow/mi-firma`)

private extension KeyedDecodingContainer {
    func valorTexto(_ key: Key) -> String? {
        if let texto = try? decodeIfPresent(String.self, forKey: key) { return texto }
        if let numero = try? decodeIfPresent(Int.self, forKey: key) { return String(numero) }
        return nil
    }

    /// Un entero, llegue como número, como número con decimales vacíos o como texto.
    func valorEntero(_ key: Key) -> Int? {
        if let numero = try? decodeIfPresent(Int.self, forKey: key) { return numero }
        if let numero = try? decodeIfPresent(Double.self, forKey: key), numero.isFinite, abs(numero) < 1e12 {
            return Int(numero.rounded())
        }
        if let texto = try? decodeIfPresent(String.self, forKey: key) {
            return Int(texto.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return nil
    }

    /// Dinero en pesos: número, o texto («184500.50», como sale un decimal de la base).
    func valorDecimal(_ key: Key) -> Double? {
        if let numero = try? decodeIfPresent(Double.self, forKey: key), numero.isFinite { return numero }
        if let texto = try? decodeIfPresent(String.self, forKey: key),
           let numero = Double(texto.trimmingCharacters(in: .whitespacesAndNewlines)), numero.isFinite {
            return numero
        }
        return nil
    }
}

/// Una semana (lunes a domingo) de lo que decidí; también la forma de `totales` (todo el rango).
struct MiFirmaSemana: Codable, Equatable {
    /// El lunes, `AAAA-MM-DD` (México). Vacío en `totales`.
    var semana: String
    /// El domingo, `AAAA-MM-DD`.
    var hasta: String
    var aprobadas: Int
    var rechazadas: Int
    /// Suma en pesos de lo aprobado; lo que está en otra moneda no se suma (`otraMoneda`).
    var montoAprobado: Double
    var montoRechazado: Double
    /// Decisiones sin importe (cierres de actividad).
    var sinMonto: Int
    var otraMoneda: Int
    /// De las decididas, cuántas fueron «en nombre de» quien delegó.
    var enNombreDe: Int
    /// Personas distintas cuya solicitud aprobé.
    var personasDestrabadas: Int
    /// Cuánto llevaba cada paso esperando mi decisión; `nil` sin decisiones.
    var esperaPromedioHoras: Double?

    init(
        semana: String = "",
        hasta: String = "",
        aprobadas: Int = 0,
        rechazadas: Int = 0,
        montoAprobado: Double = 0,
        montoRechazado: Double = 0,
        sinMonto: Int = 0,
        otraMoneda: Int = 0,
        enNombreDe: Int = 0,
        personasDestrabadas: Int = 0,
        esperaPromedioHoras: Double? = nil
    ) {
        self.semana = semana
        self.hasta = hasta
        self.aprobadas = aprobadas
        self.rechazadas = rechazadas
        self.montoAprobado = montoAprobado
        self.montoRechazado = montoRechazado
        self.sinMonto = sinMonto
        self.otraMoneda = otraMoneda
        self.enNombreDe = enNombreDe
        self.personasDestrabadas = personasDestrabadas
        self.esperaPromedioHoras = esperaPromedioHoras
    }

    private enum CodingKeys: String, CodingKey {
        case semana, hasta, aprobadas, rechazadas, montoAprobado, montoRechazado
        case sinMonto, otraMoneda, enNombreDe, personasDestrabadas, esperaPromedioHoras
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.semana = String((c.valorTexto(.semana) ?? "").prefix(10))
        self.hasta = String((c.valorTexto(.hasta) ?? "").prefix(10))
        self.aprobadas = max(0, c.valorEntero(.aprobadas) ?? 0)
        self.rechazadas = max(0, c.valorEntero(.rechazadas) ?? 0)
        self.montoAprobado = max(0, c.valorDecimal(.montoAprobado) ?? 0)
        self.montoRechazado = max(0, c.valorDecimal(.montoRechazado) ?? 0)
        self.sinMonto = max(0, c.valorEntero(.sinMonto) ?? 0)
        self.otraMoneda = max(0, c.valorEntero(.otraMoneda) ?? 0)
        self.enNombreDe = max(0, c.valorEntero(.enNombreDe) ?? 0)
        self.personasDestrabadas = max(0, c.valorEntero(.personasDestrabadas) ?? 0)
        self.esperaPromedioHoras = c.valorDecimal(.esperaPromedioHoras)
    }
}

/// Una semana que se lee sin tumbar a las demás.
private struct MiFirmaSemanaTolerante: Decodable {
    let valor: MiFirmaSemana?

    init(from decoder: Decoder) throws {
        valor = try? MiFirmaSemana(from: decoder)
    }
}

/// `GET workflow/mi-firma`: las semanas del rango (de la más antigua a la más reciente) y el total.
struct MiFirma: Codable, Equatable {
    var desde: String
    var hasta: String
    /// De dónde salen las decisiones; hoy solo `["workflow"]` (gastos y viáticos directos no entran todavía).
    var fuentes: [String]
    /// `true` si había más de 5,000 decisiones y se dejaron fuera las más antiguas.
    var truncado: Bool
    var semanas: [MiFirmaSemana]
    var totales: MiFirmaSemana?

    init(
        desde: String = "",
        hasta: String = "",
        fuentes: [String] = ["workflow"],
        truncado: Bool = false,
        semanas: [MiFirmaSemana] = [],
        totales: MiFirmaSemana? = nil
    ) {
        self.desde = desde
        self.hasta = hasta
        self.fuentes = fuentes
        self.truncado = truncado
        self.semanas = semanas
        self.totales = totales
    }

    private enum CodingKeys: String, CodingKey { case desde, hasta, fuentes, truncado, semanas, totales }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        self.desde = String((c.valorTexto(.desde) ?? "").prefix(10))
        self.hasta = String((c.valorTexto(.hasta) ?? "").prefix(10))
        let lasFuentes: [String]? = try? c.decodeIfPresent([String].self, forKey: .fuentes)
        self.fuentes = lasFuentes ?? []
        let truncadas: Bool? = try? c.decodeIfPresent(Bool.self, forKey: .truncado)
        self.truncado = truncadas ?? false
        let crudas: [MiFirmaSemanaTolerante]? = try? c.decodeIfPresent([MiFirmaSemanaTolerante].self, forKey: .semanas)
        self.semanas = (crudas ?? []).compactMap { $0.valor }
        self.totales = try? c.decodeIfPresent(MiFirmaSemana.self, forKey: .totales)
    }
}
