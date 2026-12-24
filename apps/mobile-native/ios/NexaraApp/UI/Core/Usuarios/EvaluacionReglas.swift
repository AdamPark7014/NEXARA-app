import Foundation

/// `hr/reviews`. `period`: `MONTHLY` | `QUARTERLY` | `SEMI_ANNUAL` | `ANNUAL`; `status`: `DRAFT` | `SUBMITTED` | `ACKNOWLEDGED`.
struct EvaluacionPersonal: Decodable, Identifiable {
    var id: Int
    var period: String?
    var reviewDate: String?
    var overallRating: Double?
    var strengths: String?
    var areasOfImprovement: String?
    var goals: String?
    var comments: String?
    var status: String?
    var user: EmpleadoRef?
    var reviewer: EmpleadoRef?
}

/// Lo nulo no viaja: al corregir, la API deja como estaba lo que no se manda.
struct EvaluacionPersonalBody: Encodable, Equatable {
    var userId: Int?
    var period: String?
    var reviewDate: String?
    var overallRating: Double?
    var strengths: String?
    var areasOfImprovement: String?
    var goals: String?
    var comments: String?
    var status: String?
}

/// Evaluaciones de desempeño, con los nombres y pasos de `/erp/hr`: Borrador → Enviada → Recibida. Gemela de Android
/// `EvaluacionRules.kt`.
enum EvaluacionReglas {
    static let periodos: [(clave: String, nombre: String)] = [
        ("MONTHLY", "Mensual"), ("QUARTERLY", "Trimestral"), ("SEMI_ANNUAL", "Semestral"), ("ANNUAL", "Anual"),
    ]
    static let calificaciones: [Double] = [5, 4, 3, 2, 1]

    struct Formulario: Equatable {
        var periodo = "ANNUAL"
        /// «AAAA-MM-DD».
        var fecha: String
        var calificacion: Double?
        var fortalezas = ""
        var mejora = ""
        var metas = ""
        var comentarios = ""
    }

    static func desde(_ e: EvaluacionPersonal) -> Formulario {
        Formulario(
            periodo: e.period ?? "", fecha: String((e.reviewDate ?? "").prefix(10)), calificacion: e.overallRating,
            fortalezas: e.strengths ?? "", mejora: e.areasOfImprovement ?? "", metas: e.goals ?? "", comentarios: e.comments ?? ""
        )
    }

    /// `nil` = se puede guardar.
    static func falta(persona: Int?, _ f: Formulario) -> String? {
        if persona == nil { return "Elige a la persona" }
        if f.fecha.isEmpty { return "Elige la fecha" }
        return f.calificacion == nil ? "Elige la calificación" : nil
    }

    /// Lo borrado viaja vacío, no nulo: nulo dejaría el texto anterior.
    static func cuerpo(persona: Int?, _ f: Formulario) -> EvaluacionPersonalBody {
        func limpio(_ s: String) -> String { s.trimmingCharacters(in: .whitespacesAndNewlines) }
        return EvaluacionPersonalBody(
            userId: persona, period: f.periodo, reviewDate: "\(f.fecha)T00:00:00.000Z", overallRating: f.calificacion,
            strengths: limpio(f.fortalezas), areasOfImprovement: limpio(f.mejora),
            goals: limpio(f.metas), comments: limpio(f.comentarios)
        )
    }

    /// «4 de 5»; la web acepta decimales.
    static func calificacion(_ valor: Double?) -> String? {
        guard let valor else { return nil }
        return (valor.rounded() == valor ? "\(Int(valor))" : "\(valor)") + " de 5"
    }

    static func estado(_ clave: String?) -> String {
        switch clave {
        case "DRAFT": return "Borrador"
        case "SUBMITTED": return "Enviada"
        case "ACKNOWLEDGED": return "Recibida"
        default: return "Sin estado"
        }
    }
}
