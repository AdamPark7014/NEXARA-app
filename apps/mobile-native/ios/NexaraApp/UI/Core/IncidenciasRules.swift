import Foundation

/// `GET activities/:id/incidencias`: lo que impidió o retrasó el trabajo.
struct IncidenciaActividad: Decodable, Hashable, Identifiable {
    var id: Int
    var tipo: String
    var severidad: String
    var descripcion: String
    var accionTomada: String?
    var horasPerdidas: Double?
    var reportadoPor: String?
    var resueltoPor: String?
    var resueltoAt: String?
    /// Quien mira la puede resolver o reabrir: su encargado o quien reparte el trabajo.
    var puedeResolver: Bool?

    var resuelta: Bool { !(resueltoAt ?? "").isEmpty }
}

/// `GET activities/:id/recomendaciones`: lo que conviene hacer después. El costo solo llega a quien ve precios.
struct RecomendacionActividad: Decodable, Hashable, Identifiable {
    var id: Int
    var tipo: String
    var prioridad: String
    var estado: String
    var descripcion: String
    var costoEstimado: Double?
    var cotizacion: String?
    var creadoPor: String?
}

private struct SoloNombre: Decodable { var nombre: String? }
private struct CotizacionBreve: Decodable { var quoteNumber: String? }

/// Los decimales de la base viajan como texto («1.5»).
private struct Decimal64: Decodable {
    let valor: Double?
    init(from decoder: Decoder) throws {
        let c = try decoder.singleValueContainer()
        if let n = try? c.decode(Double.self) { valor = n } else { valor = (try? c.decode(String.self)).flatMap(Double.init) }
    }
}

extension IncidenciaActividad {
    private enum Clave: String, CodingKey {
        case id, tipo, severidad, descripcion, accionTomada, horasPerdidas, reportadoPor, resueltoPor, resueltoAt, puedeResolver
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Clave.self)
        id = try c.decode(Int.self, forKey: .id)
        tipo = try c.decode(String.self, forKey: .tipo)
        severidad = try c.decode(String.self, forKey: .severidad)
        descripcion = try c.decode(String.self, forKey: .descripcion)
        accionTomada = try c.decodeIfPresent(String.self, forKey: .accionTomada)
        horasPerdidas = try c.decodeIfPresent(Decimal64.self, forKey: .horasPerdidas)?.valor
        reportadoPor = try c.decodeIfPresent(SoloNombre.self, forKey: .reportadoPor)?.nombre
        resueltoPor = try c.decodeIfPresent(SoloNombre.self, forKey: .resueltoPor)?.nombre
        resueltoAt = try c.decodeIfPresent(String.self, forKey: .resueltoAt)
        puedeResolver = try c.decodeIfPresent(Bool.self, forKey: .puedeResolver)
    }
}

extension RecomendacionActividad {
    private enum Clave: String, CodingKey {
        case id, tipo, prioridad, estado, descripcion, costoEstimado, cotizacion, creadoPor
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: Clave.self)
        id = try c.decode(Int.self, forKey: .id)
        tipo = try c.decode(String.self, forKey: .tipo)
        prioridad = try c.decode(String.self, forKey: .prioridad)
        estado = try c.decode(String.self, forKey: .estado)
        descripcion = try c.decode(String.self, forKey: .descripcion)
        costoEstimado = try c.decodeIfPresent(Decimal64.self, forKey: .costoEstimado)?.valor
        cotizacion = try c.decodeIfPresent(CotizacionBreve.self, forKey: .cotizacion)?.quoteNumber
        creadoPor = try c.decodeIfPresent(SoloNombre.self, forKey: .creadoPor)?.nombre
    }
}

/// Incidencias y recomendaciones de una actividad, en palabras. Los tipos son los de `activity-issues.service.ts` y los
/// nombres, los de la web (`lib/activity-issues-api.ts`). Android `IncidenciasRules.kt`.
enum IncidenciasRules {
    struct Opcion: Hashable, Identifiable {
        let clave: String
        let nombre: String
        var id: String { clave }

        init(_ clave: String, _ nombre: String) {
            self.clave = clave
            self.nombre = nombre
        }
    }

    struct Marca: Hashable {
        let texto: String
        let tono: NxTone
    }

    static let tiposIncidencia = [
        Opcion("ACCESO_DENEGADO", "No dieron acceso"),
        Opcion("FALTA_MATERIAL", "Faltó material"),
        Opcion("FALLA_EQUIPO", "Falló el equipo"),
        Opcion("CONDICION_INSEGURA", "Condición insegura"),
        Opcion("CLIMA", "Clima"),
        Opcion("ALCANCE_ADICIONAL", "Alcance adicional"),
        Opcion("RETRASO_CLIENTE", "Retraso del cliente"),
        Opcion("DANO_INSTALACION", "Daño en la instalación"),
        Opcion("OTRO", "Otro"),
    ]
    static let severidades = [Opcion("BAJA", "Baja"), Opcion("MEDIA", "Media"), Opcion("ALTA", "Alta"), Opcion("CRITICA", "Crítica")]
    static let tiposRecomendacion = [
        Opcion("CORRECTIVO", "Correctivo"),
        Opcion("PREVENTIVO", "Preventivo"),
        Opcion("MEJORA", "Mejora"),
        Opcion("ACTUALIZACION", "Actualización"),
        Opcion("CAPACITACION", "Capacitación"),
        Opcion("AMPLIACION", "Ampliación"),
    ]
    static let prioridades = [Opcion("BAJA", "Baja"), Opcion("MEDIA", "Media"), Opcion("ALTA", "Alta"), Opcion("URGENTE", "Urgente")]

    /// Un tipo que esta versión no conoce también se lee: «OTRA_COSA» sale como «Otra cosa».
    static func nombre(_ opciones: [Opcion], _ clave: String) -> String {
        if let o = opciones.first(where: { $0.clave == clave }) { return o.nombre }
        let texto = clave.replacingOccurrences(of: "_", with: " ").lowercased()
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    static func marca(_ i: IncidenciaActividad) -> Marca {
        if i.resuelta { return Marca(texto: "Resuelta", tono: .success) }
        switch i.severidad {
        case "CRITICA": return Marca(texto: "Crítica", tono: .danger)
        case "BAJA": return Marca(texto: "Baja", tono: .neutral)
        default: return Marca(texto: nombre(severidades, i.severidad), tono: .warning)
        }
    }

    static func marca(_ r: RecomendacionActividad) -> Marca {
        switch r.estado {
        case "ABIERTA": return Marca(texto: "Abierta", tono: .info)
        case "COTIZADA": return Marca(texto: "Cotizada", tono: .warning)
        case "ACEPTADA": return Marca(texto: "Aceptada", tono: .success)
        case "RECHAZADA": return Marca(texto: "Rechazada", tono: .danger)
        case "DESCARTADA": return Marca(texto: "Descartada", tono: .neutral)
        default: return Marca(texto: nombre([], r.estado), tono: .neutral)
        }
    }

    /// «Reportó David · 1.5 h perdidas · resuelta por Luis».
    static func pie(_ i: IncidenciaActividad) -> String {
        var partes = [i.reportadoPor.map { "Reportó \($0)" } ?? "Sin reportante"]
        if let h = i.horasPerdidas, h > 0 { partes.append("\(cantidad(h)) h perdidas") }
        if i.resuelta { partes.append("resuelta" + (i.resueltoPor.map { " por \($0)" } ?? "")) }
        return partes.joined(separator: " · ")
    }

    /// «Propuso Luis · prioridad alta · estimado $4,500 · cotización C-12».
    static func pie(_ r: RecomendacionActividad) -> String {
        var partes = [r.creadoPor.map { "Propuso \($0)" } ?? "Sin autor", "prioridad \(nombre(prioridades, r.prioridad).lowercased())"]
        if let costo = r.costoEstimado, costo > 0 { partes.append("estimado \(dinero(costo))") }
        if let folio = r.cotizacion { partes.append("cotización \(folio)") }
        return partes.joined(separator: " · ")
    }

    /// Descartada por error se reabre; cotizada, aceptada o rechazada ya la lleva Ventas.
    static func siguienteEstado(_ r: RecomendacionActividad) -> String? {
        switch r.estado {
        case "ABIERTA": return "DESCARTADA"
        case "DESCARTADA": return "ABIERTA"
        default: return nil
        }
    }

    enum Numero: String {
        case horas = "las horas perdidas"
        case costo = "el costo estimado"
    }

    /// Horas o costo escritos a mano, con coma o punto; nil si no se entiende.
    static func numero(_ texto: String) -> Double? {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "$", with: "")
        let miles = limpio.range(of: "^\\d{1,3}(,\\d{3})+(\\.\\d+)?$", options: .regularExpression) != nil
        guard let n = Double(limpio.replacingOccurrences(of: ",", with: miles ? "" : ".")), n.isFinite, n >= 0 else { return nil }
        return n
    }

    static func falta(descripcion: String, numero texto: String, que: Numero) -> String? {
        if descripcion.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            return que == .horas ? "Escribe qué pasó" : "Escribe qué se recomienda"
        }
        if !texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, numero(texto) == nil {
            return "Revisa \(que.rawValue): solo números"
        }
        return nil
    }

    private static func cantidad(_ v: Double) -> String {
        v == v.rounded() ? String(Int(v)) : String(v)
    }

    private static func dinero(_ v: Double) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.numberStyle = .decimal
        f.usesGroupingSeparator = true
        f.groupingSeparator = ","
        f.groupingSize = 3
        f.minimumFractionDigits = v == v.rounded() ? 0 : 2
        f.maximumFractionDigits = 2
        return "$" + (f.string(from: NSNumber(value: v)) ?? String(v))
    }
}
