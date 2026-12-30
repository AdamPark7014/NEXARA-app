import Foundation

// MARK: - Cotizaciones v2 (dirección v2, punto 7): reglas puras
//
// Lo que la lista nueva decide sin pintar nada: los periodos fijos «Esta semana» / «Antes», el monto de la fila
// sin «MXN» (la moneda se dice una vez, arriba), las dos cifras de la tira, qué fila se puede deslizar y lo que
// lee VoiceOver. Todo cuelga de `CotizacionesRules` (extensión, sin tocar sus reglas ni sus pruebas) y no usa
// SwiftUI: `CotizacionesV2Tests`. Espejo de `CotizacionesRules.porSemana` y compañía de Android.

extension CotizacionesRules {

    // MARK: Secciones

    /// En qué sección vive una cotización (Adam, 30-12-2026): el módulo las trae todas, divididas; cada sala, solo las
    /// suyas. La decide el servidor (`seccion-cotizacion.ts`). Espejo de `CotizacionesRules.Area` de Android.
    enum Area: String, CaseIterable, Identifiable {
        case sinDestino = "SIN_DESTINO"
        case proyecto = "PROYECTO"
        case servicio = "SERVICIO"
        case operativo = "OPERATIVO"

        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .sinDestino: return "Sin destino"
            case .proyecto: return "Proyectos"
            case .servicio: return "Servicios"
            case .operativo: return "Comercial"
            }
        }

        /// Las que se pueden elegir: «Sin destino» es la falta de todas.
        static let elegibles: [Area] = [.proyecto, .servicio, .operativo]

        /// Una sección que la app no conoce no se pierde: cae en «Sin destino».
        static func de(_ valor: String?) -> Area {
            Area(rawValue: (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()) ?? .sinDestino
        }
    }

    /// Un encabezado de la lista con sus filas: una sección o un periodo.
    struct GrupoDeLista: Identifiable {
        let titulo: String
        let filas: [CotizacionResumen]

        var id: String { titulo }
    }

    /// Las de una sección; `nil` = todas.
    static func deArea(_ filas: [CotizacionResumen], _ area: Area?) -> [CotizacionResumen] {
        guard let area else { return filas }
        return filas.filter { Area.de($0.seccion) == area }
    }

    static func conteosPorArea(_ filas: [CotizacionResumen]) -> [Area: Int] {
        Dictionary(grouping: filas, by: { Area.de($0.seccion) }).mapValues(\.count)
    }

    /// Con todas a la vista se dividen por sección, sin las vacías; dentro de una, por semana.
    static func grupos(_ filas: [CotizacionResumen], area: Area?, hoy: Dia = CotizacionesRules.hoyEnMexico()) -> [GrupoDeLista] {
        if area != nil {
            return porSemana(filas, hoy: hoy).map { GrupoDeLista(titulo: $0.seccion.titulo, filas: $0.filas) }
        }
        return Area.allCases.compactMap { a in
            let suyas = deArea(filas, a)
            return suyas.isEmpty ? nil : GrupoDeLista(titulo: "\(a.etiqueta) · \(suyas.count)", filas: suyas)
        }
    }

    static func avisoDeArea(_ area: Area) -> String { "Ahora es de \(area.etiqueta)." }

    // MARK: Periodos

    /// Los dos encabezados fijos de la lista.
    enum Seccion: Int, CaseIterable {
        case estaSemana
        case antes

        var titulo: String {
            switch self {
            case .estaSemana: return "Esta semana"
            case .antes: return "Antes"
            }
        }
    }

    /// Un periodo con sus cotizaciones, en el orden en que llegaron.
    struct GrupoPorSemana: Identifiable {
        let seccion: Seccion
        let filas: [CotizacionResumen]

        var id: Int { seccion.rawValue }
    }

    private static let calendarioDeSemana: Calendar = {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = zonaMexico
        return calendario
    }()

    /// El lunes de la semana de `hoy` (los domingos cuentan para la semana que termina).
    static func lunesDeLaSemana(_ hoy: Dia) -> Dia {
        guard let fecha = calendarioDeSemana.date(
            from: DateComponents(year: hoy.anio, month: hoy.mes, day: hoy.dia, hour: 12)
        ) else { return hoy }
        // 1 = domingo … 7 = sábado → lunes 0, martes 1 … domingo 6.
        let weekday = calendarioDeSemana.component(.weekday, from: fecha)
        let atras = (weekday + 5) % 7
        guard let lunes = calendarioDeSemana.date(byAdding: .day, value: -atras, to: fecha) else { return hoy }
        let c = calendarioDeSemana.dateComponents([.year, .month, .day], from: lunes)
        return Dia(anio: c.year ?? hoy.anio, mes: c.month ?? hoy.mes, dia: c.day ?? hoy.dia)
    }

    /// El día que dice en qué va la cotización: cuándo salió si ya se envió; cuándo se creó si sigue en
    /// borrador (la misma fecha que `fechaTexto` escribe en el detalle).
    static func diaDeReferencia(_ row: CotizacionResumen) -> Dia? {
        if estadoDe(row) == .borrador { return dia(row.createdAt) }
        return dia(row.sentAt) ?? dia(row.createdAt)
    }

    /// «Esta semana» (de lunes a hoy, en México) o «Antes». Sin fecha legible cae en «Antes».
    static func seccionDe(_ row: CotizacionResumen, hoy: Dia = CotizacionesRules.hoyEnMexico()) -> Seccion {
        guard let referencia = diaDeReferencia(row) else { return .antes }
        return referencia >= lunesDeLaSemana(hoy) ? .estaSemana : .antes
    }

    /// Los periodos en orden y sin los vacíos; dentro de cada uno se respeta el orden recibido.
    static func porSemana(_ filas: [CotizacionResumen], hoy: Dia = CotizacionesRules.hoyEnMexico()) -> [GrupoPorSemana] {
        var grupos: [GrupoPorSemana] = []
        for seccion in Seccion.allCases {
            let propias = filas.filter { seccionDe($0, hoy: hoy) == seccion }
            if !propias.isEmpty {
                grupos.append(GrupoPorSemana(seccion: seccion, filas: propias))
            }
        }
        return grupos
    }

    // MARK: Dinero

    /// El monto de la fila SIN «MXN»: la moneda se dice una vez arriba de la lista («Montos en MXN»). Otra
    /// moneda sí se nombra («$1,200.00 USD»), y sin cifra legible va «—».
    static func montoDeFila(_ row: CotizacionResumen) -> String {
        let partes = montoPartes(row)
        guard let moneda = partes.moneda, moneda != "MXN" else { return partes.monto }
        return "\(partes.monto) \(moneda)"
    }

    /// ¿Todas están en pesos (o sin moneda, que es lo mismo)? Entonces la lista dice «Montos en MXN» una sola vez.
    static func todasEnPesos(_ filas: [CotizacionResumen]) -> Bool {
        filas.allSatisfy { fila in
            let moneda = (fila.currency ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
            return moneda.isEmpty || moneda == "MXN"
        }
    }

    /// Una cifra de la tira partida en entero y centavos, para dibujar los centavos más chicos:
    /// 29713400 → («$297,134», «.00»).
    static func partesDeImporte(_ centavos: Int) -> (entero: String, decimales: String) {
        let texto = Dinero.pesos(centavos)
        guard let punto = texto.lastIndex(of: ".") else { return (texto, "") }
        return (String(texto[..<punto]), String(texto[punto...]))
    }

    // MARK: Deslizar y VoiceOver

    /// Solo un borrador se marca como enviada (lo mismo que ya hace el detalle): es la única acción de la fila
    /// que la API y la app soportan. «Duplicar» y «Archivar» no existen todavía (anotado como «API»).
    static func puedeMarcarEnviada(_ row: CotizacionResumen) -> Bool {
        estadoDe(row) == .borrador
    }

    /// La fila entera como la lee VoiceOver: cliente, concepto, monto, estado y, si urge, la vigencia.
    static func etiquetaAccesible(_ row: CotizacionResumen, hoy: Dia = CotizacionesRules.hoyEnMexico()) -> String {
        var partes: [String] = [clientePrincipal(row)]
        if let concepto = conceptoTexto(row) { partes.append(concepto) }
        partes.append(montoTexto(row))
        partes.append(etiquetaEstado(row))
        if let vigencia = vigenciaTexto(row, hoy: hoy) { partes.append(vigencia) }
        return partes.joined(separator: ", ")
    }
}
