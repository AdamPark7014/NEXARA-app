import Foundation

/// La bandeja de Aprobaciones junta lo que espera tu aprobación, venga de donde venga.
///
/// Adam (04-11-2026): «en aprobaciones no le aparece nada sin embargo si hay por revisar cosas». Solo
/// leía `workflow/my-pending`, que nunca ha tenido filas; las evidencias viven en `me/revisiones`.
/// Espejo de `BandejaRules.kt`.
enum BandejaRules {
    /// Lo que acepta la API de una sola vez: `evidencias.lote_max` de la empresa (`me/navigation`) o, si no llegó,
    /// los 50 de siempre.
    static var topeLote: Int { ParametrosEmpresa.actual.loteMax }
    static let notaLote = "Revisado en lote: todo correcto."
    static let minNota = 5
    /// Cuántas evidencias se enseñan en su sección (al pie de la pantalla): con más, «Y N más».
    static let filasALaVista = 3

    struct Evidencias: Equatable {
        var teTocan: [RevisionPendiente] = []
        var deOtros: [RevisionPendiente] = []
        var total: Int { teTocan.count + deOtros.count }
    }

    static func separar(_ revisiones: [RevisionPendiente]) -> Evidencias {
        Evidencias(
            teTocan: revisiones.filter { $0.paraTi != false },
            deOtros: revisiones.filter { $0.paraTi == false }
        )
    }

    /// «28 te tocan · 27 las revisan sus jefes». Solo dice lo que no es cero.
    static func resumen(_ e: Evidencias) -> String {
        var partes: [String] = []
        if e.teTocan.count == 1 { partes.append("1 te toca") }
        if e.teTocan.count > 1 { partes.append("\(NxFormat.integer(e.teTocan.count)) te tocan") }
        if e.deOtros.count == 1 { partes.append("1 la revisa su jefe") }
        if e.deOtros.count > 1 { partes.append("\(NxFormat.integer(e.deOtros.count)) las revisan sus jefes") }
        return partes.joined(separator: " · ")
    }

    /// Sin persona no hay a quién aprobarle: esa fila se abre y se revisa una por una.
    static func loteDe(_ e: Evidencias) -> [LoteItem] {
        Array(e.teTocan.compactMap { r in r.persona?.id.map { LoteItem(activityId: r.activityId, userId: $0) } }.prefix(topeLote))
    }

    /// La acción de la barra de Aprobaciones. No lleva número: el número va en el título de su hoja.
    static let textoBotonLote = "Aprobar en lote"

    /// Título de la hoja del lote: «Aprobar 1 evidencia» · «Aprobar 28 evidencias».
    static func tituloHojaLote(_ cuantas: Int) -> String {
        cuantas == 1 ? "Aprobar 1 evidencia" : "Aprobar \(NxFormat.integer(cuantas)) evidencias"
    }

    /// Por qué «Aprobar» está apagado en la hoja del lote.
    static func faltaParaLote(estrellas: Int, nota: String) -> String? {
        if !calificacionValida(estrellas) { return "Elige una calificación de 1 a 5 estrellas" }
        if !notaValida(nota) { return "Escribe una nota de al menos \(minNota) letras" }
        return nil
    }

    static func notaValida(_ nota: String) -> Bool {
        nota.trimmingCharacters(in: .whitespacesAndNewlines).count >= minNota
    }

    static func calificacionValida(_ estrellas: Int) -> Bool { (1...5).contains(estrellas) }

    static func mensajeLote(aprobadas: Int, fallidas: Int) -> String {
        switch (aprobadas, fallidas) {
        case (0, 0): return "No había nada que aprobar."
        case (1, 0): return "Se aprobó 1 evidencia."
        case (_, 0): return "Se aprobaron \(aprobadas) evidencias."
        case (0, 1): return "No se pudo aprobar 1 evidencia."
        case (0, _): return "No se pudieron aprobar \(fallidas) evidencias."
        default: return "Se aprobaron \(aprobadas); \(fallidas) no se pudieron, revísalas una por una."
        }
    }

    /// Con algo de esto ya no es «no hay nada esperándote».
    /// `decisiones`: lo de «Lo que me toca decidir» (`me/decisiones`, 20-12-2026); 0 si el API no lo trae.
    static func hayAlgo(filas: Int, evidencias: Evidencias, viaticos: Int, gastos: Int, decisiones: Int = 0) -> Bool {
        filas > 0 || evidencias.total > 0 || viaticos > 0 || gastos > 0 || decisiones > 0
    }

    /// Qué se carga primero cuando algo falla: la bandeja solo cuenta como «no se pudo» si no se leyó NINGUNA fuente. Con
    /// `decisiones` (o evidencias) leídas, un 403 del flujo de aprobaciones no tumba la pantalla.
    static func fallaTodo(revisionesLeidas: Bool, firmasFallaron: Bool, decisionesLeidas: Int) -> Bool {
        !revisionesLeidas && firmasFallaron && decisionesLeidas == 0
    }

    static func titulo(_ r: RevisionPendiente) -> String {
        let t = (r.titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? (r.anNumber ?? "Actividad \(r.activityId)") : t
    }

    static func detalle(_ r: RevisionPendiente, ahora: Date) -> String {
        var partes: [String] = []
        if let nombre = r.persona?.nombre, !nombre.isEmpty { partes.append(nombre) }
        if let minutos = EnEsperaRevision.minutosEsperando(r.enviadaAt, ahora: ahora) {
            partes.append(EnEsperaRevision.textoEspera(minutos))
        }
        return partes.joined(separator: " · ")
    }
}
