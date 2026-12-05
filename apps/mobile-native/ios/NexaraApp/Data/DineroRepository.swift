import Foundation

/// «Dinero» (FIN-11) en el teléfono: la única fuente de caja, por cobrar y por pagar. Espejo de
/// `apps/api/src/accounting/dinero/dinero.controller.ts` y de `DineroApi.kt` / `DineroInicioRules.kt` de Android.
///
/// | Pantalla                    | Endpoint                | Permiso (cualquiera)                                            |
/// |-----------------------------|-------------------------|-----------------------------------------------------------------|
/// | Dinero del Inicio (director)| `GET accounting/dinero` | `contabilidad.view` · `contabilidad.manage` · `accounting.view` |
///
/// Es la misma cuenta que usan la web, el tablero ejecutivo y el resumen de las 8:00 (`armarDinero`): la app NO suma
/// ni resta nada, solo pinta lo que el servidor ya contó. Sin el permiso el servidor contesta 403 y el bloque no
/// sale (sin error visible). Sin conexión tampoco sale: una cifra de dinero de hace tres horas, presentada como la
/// de ahora, es peor que no tener cifra (por eso no se lee de la caché sin conexión).
///
/// Forma del JSON (todo en PESOS con decimales, no en centavos; número o texto):
/// `{ hoy, caja { total, cuentas[] }, porCobrar, porPagar { proveedores, nomina, gastos, viaticos, total },
///    capitalDeTrabajo, flujo13[], alerta }`. El flujo a 13 semanas es una PROYECCIÓN, no un histórico, y no se
/// declara aquí.

// MARK: - DTO

/// `GET accounting/dinero`. Todo anulable: un campo raro deja la cifra fuera, no tumba el bloque. Los importes se
/// guardan ya en centavos (sin pasar por `Double` más allá de la lectura).
struct DineroResumen: Decodable, Equatable {
    struct PorPagar: Equatable {
        var proveedoresCentavos: Int? = nil
        var nominaCentavos: Int? = nil
        var gastosCentavos: Int? = nil
        var viaticosCentavos: Int? = nil
        var totalCentavos: Int? = nil
    }

    var hoy: String?
    var cajaCentavos: Int?
    /// Cuántas cuentas de banco suman la caja.
    var cuentas: Int
    var porCobrarCentavos: Int?
    var porPagar: PorPagar
    var capitalDeTrabajoCentavos: Int?
    /// «La caja no alcanza la semana del 2026-12-14»; nil si el flujo no se pone en rojo.
    var alerta: String?

    init(
        hoy: String? = nil,
        cajaCentavos: Int? = nil,
        cuentas: Int = 0,
        porCobrarCentavos: Int? = nil,
        porPagar: PorPagar = PorPagar(),
        capitalDeTrabajoCentavos: Int? = nil,
        alerta: String? = nil
    ) {
        self.hoy = hoy
        self.cajaCentavos = cajaCentavos
        self.cuentas = cuentas
        self.porCobrarCentavos = porCobrarCentavos
        self.porPagar = porPagar
        self.capitalDeTrabajoCentavos = capitalDeTrabajoCentavos
        self.alerta = alerta
    }

    private enum CodingKeys: String, CodingKey {
        case hoy, caja, porCobrar, porPagar, capitalDeTrabajo, alerta
    }

    private enum CajaKeys: String, CodingKey {
        case total, cuentas
    }

    private enum PorPagarKeys: String, CodingKey {
        case proveedores, nomina, gastos, viaticos, total
    }

    /// Una cuenta de banco: solo se cuenta, su detalle no se pinta.
    private struct CuentaDeCaja: Decodable {}

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        var caja: Int? = nil
        var cuentas = 0
        if let cajaC = try? c.nestedContainer(keyedBy: CajaKeys.self, forKey: .caja) {
            caja = leerImporteDinero(cajaC, .total)
            cuentas = (try? cajaC.decode([CuentaDeCaja].self, forKey: .cuentas))?.count ?? 0
        }
        var porPagar = PorPagar()
        if let pagarC = try? c.nestedContainer(keyedBy: PorPagarKeys.self, forKey: .porPagar) {
            porPagar = PorPagar(
                proveedoresCentavos: leerImporteDinero(pagarC, .proveedores),
                nominaCentavos: leerImporteDinero(pagarC, .nomina),
                gastosCentavos: leerImporteDinero(pagarC, .gastos),
                viaticosCentavos: leerImporteDinero(pagarC, .viaticos),
                totalCentavos: leerImporteDinero(pagarC, .total)
            )
        }
        let hoyTexto = try? c.decode(String.self, forKey: .hoy)
        let alertaCruda = try? c.decode(String.self, forKey: .alerta)
        let alertaLimpia = alertaCruda?.trimmingCharacters(in: .whitespacesAndNewlines)
        self.init(
            hoy: hoyTexto,
            cajaCentavos: caja,
            cuentas: cuentas,
            porCobrarCentavos: leerImporteDinero(c, .porCobrar),
            porPagar: porPagar,
            capitalDeTrabajoCentavos: leerImporteDinero(c, .capitalDeTrabajo),
            alerta: (alertaLimpia?.isEmpty ?? true) ? nil : alertaLimpia
        )
    }
}

/// Importe del servidor (número JSON o texto) → centavos; nil si no se entiende, para no pintar un cero que
/// nadie contó. El redondeo es el del servidor (`Math.round(n * 100)`).
private func leerImporteDinero<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ key: K) -> Int? {
    if let numero = try? c.decode(Double.self, forKey: key), numero.isFinite {
        return Dinero.deApi(numero)
    }
    if let texto = try? c.decode(String.self, forKey: key) {
        return DineroApi.centavos(texto)
    }
    return nil
}

// MARK: - Reglas

/// Quién ve el dinero, qué parte de `GET accounting/dinero` se pinta y cómo se lee. Sin pantalla:
/// `InicioDirectorV2Tests`.
enum DineroInicioRules {
    /// Los tres permisos que abren `GET accounting/dinero` (`DineroController`): basta uno.
    static let permisos: Set<String> = ["contabilidad.view", "contabilidad.manage", "accounting.view"]

    /// Superadmin pasa el `RbacGuard`; el resto necesita uno de `permisos`. Sin permiso el bloque no sale. Es una
    /// pista para no pedirlo en vano; quien manda es el 403 del servidor.
    static func puedeVer(_ user: SessionUser?) -> Bool {
        guard let user else { return false }
        if user.isClient || user.isBranchUser { return false }
        if user.isSuperAdmin { return true }
        return user.permissions.contains { permiso in
            permisos.contains(permiso.trimmingCharacters(in: .whitespaces).lowercased())
        }
    }

    /// Lo que se pinta: tres cifras en centavos, cuántas cuentas hay en caja y de qué se compone lo por pagar.
    struct Resumen: Equatable {
        let cajaCentavos: Int
        let porCobrarCentavos: Int
        let porPagarCentavos: Int
        let cuentas: Int
        /// «La caja no alcanza la semana del 2026-12-14», tal cual la manda el servidor.
        let alerta: String?
        /// Lo que suma el por pagar, de mayor a menor: «Proveedores», «Nómina», «Gastos», «Viáticos».
        let componentesPorPagar: [String]
    }

    /// nil cuando el servidor no mandó ninguna de las tres cifras: sin dato no se inventa un bloque.
    static func resumen(_ dto: DineroResumen?) -> Resumen? {
        guard let dto else { return nil }
        let caja = dto.cajaCentavos
        let cobrar = dto.porCobrarCentavos
        let pagar = dto.porPagar.totalCentavos
        if caja == nil && cobrar == nil && pagar == nil { return nil }
        let partes: [(nombre: String, centavos: Int?)] = [
            (nombre: "Proveedores", centavos: dto.porPagar.proveedoresCentavos),
            (nombre: "Nómina", centavos: dto.porPagar.nominaCentavos),
            (nombre: "Gastos", centavos: dto.porPagar.gastosCentavos),
            (nombre: "Viáticos", centavos: dto.porPagar.viaticosCentavos),
        ]
        var presentes: [(nombre: String, centavos: Int, orden: Int)] = []
        for (orden, parte) in partes.enumerated() {
            if let centavos = parte.centavos, centavos > 0 {
                presentes.append((nombre: parte.nombre, centavos: centavos, orden: orden))
            }
        }
        // De mayor a menor; a igualdad, el orden de siempre.
        presentes.sort { x, y in
            x.centavos != y.centavos ? x.centavos > y.centavos : x.orden < y.orden
        }
        return Resumen(
            cajaCentavos: caja ?? 0,
            porCobrarCentavos: cobrar ?? 0,
            porPagarCentavos: pagar ?? 0,
            cuentas: dto.cuentas,
            alerta: dto.alerta,
            componentesPorPagar: presentes.map { $0.nombre }
        )
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// «La caja no alcanza la semana del 2026-12-14» → «La caja no alcanza la semana del 14 dic». Un texto sin fecha
    /// (o con una fecha imposible) se deja como lo escribió el servidor.
    static func alertaLegible(_ alerta: String?) -> String? {
        guard let texto = alerta?.trimmingCharacters(in: .whitespacesAndNewlines), !texto.isEmpty else { return nil }
        guard let regex = try? NSRegularExpression(pattern: "(\\d{4})-(\\d{2})-(\\d{2})") else { return texto }
        let original = texto as NSString
        var resultado = texto
        let coincidencias = regex.matches(in: texto, range: NSRange(location: 0, length: original.length))
        // De atrás hacia adelante: reemplazar una fecha no mueve las que quedan antes.
        for coincidencia in coincidencias.reversed() {
            guard coincidencia.numberOfRanges == 4,
                  let mes = Int(original.substring(with: coincidencia.range(at: 2))), (1...12).contains(mes),
                  let dia = Int(original.substring(with: coincidencia.range(at: 3))), (1...31).contains(dia),
                  let rango = Range(coincidencia.range, in: resultado) else { continue }
            resultado.replaceSubrange(rango, with: "\(dia) \(meses[mes - 1])")
        }
        return resultado
    }

    /// «1 cuenta» · «3 cuentas» · «sin cuentas».
    static func textoCuentas(_ n: Int) -> String {
        switch n {
        case ..<1: return "sin cuentas"
        case 1: return "1 cuenta"
        default: return "\(n) cuentas"
        }
    }

    /// De qué está hecho lo por pagar, para el pie: «proveedores y nómina», «nómina, gastos y 1 más»; «nada
    /// pendiente» si no hay nada.
    static func textoPorPagar(_ componentes: [String]) -> String {
        switch componentes.count {
        case 0: return "nada pendiente"
        case 1: return componentes[0].lowercased()
        case 2: return "\(componentes[0].lowercased()) y \(componentes[1].lowercased())"
        default: return "\(componentes[0].lowercased()), \(componentes[1].lowercased()) y \(componentes.count - 2) más"
        }
    }

    /// Pesos para una celda angosta: «$297,134» hasta antes del millón y «$1.25 M» desde ahí (sin centavos: es un
    /// resumen). Negativos con el signo antes del «$»: «-$12,300».
    static func compacto(_ centavos: Int) -> String {
        let signo = centavos < 0 ? "-" : ""
        let pesos = abs(centavos) / 100
        if pesos < 1_000_000 { return "\(signo)$\(NxFormat.integer(pesos))" }
        // Centésimas de millón, la mitad hacia arriba: 1,250,000 → 125 → «1.25»; 2,000,000 → 200 → «2».
        let centesimas = (pesos + 5_000) / 10_000
        let enteros = centesimas / 100
        let resto = centesimas % 100
        let cifra: String
        if resto == 0 {
            cifra = "\(enteros)"
        } else if resto % 10 == 0 {
            cifra = "\(enteros).\(resto / 10)"
        } else {
            let relleno = resto < 10 ? "0" : ""
            cifra = "\(enteros).\(relleno)\(resto)"
        }
        return "\(signo)$\(cifra) M"
    }
}

// MARK: - Repositorio

/// `GET accounting/dinero`. Solo lectura y SIN caché sin conexión (ver arriba).
final class DineroRepository {
    static let shared = DineroRepository()
    private init() {}

    /// ¿Esta sesión puede pedirlo? Una pista para no llamar en vano; quien manda es el 403 del servidor.
    func puedeVer() -> Bool {
        DineroInicioRules.puedeVer(SessionStore.shared.currentUser)
    }

    func resumen() async throws -> DineroResumen {
        // Sin señal no se enseña la cifra guardada de otro rato: falla y el bloque no sale.
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get("accounting/dinero")
        do {
            return try JSONDecoder().decode(DineroResumen.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }
}
