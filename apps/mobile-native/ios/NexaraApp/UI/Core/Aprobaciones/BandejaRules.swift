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

    /// Un grupo por quien decide: primero lo tuyo; lo de otro jefe aparte, para que no parezca pendiente tuyo.
    static func grupos(_ e: Evidencias) -> [Evidencias] {
        [Evidencias(teTocan: e.teTocan, deOtros: []), Evidencias(teTocan: [], deOtros: e.deOtros)].filter { $0.total > 0 }
    }

    /// Sin nada que te toque no se llama «por revisar»: se dice que son de otro jefe.
    static func titulo(_ e: Evidencias) -> String {
        e.teTocan.isEmpty && !e.deOtros.isEmpty ? "Evidencias que revisa otro jefe" : "Evidencias por revisar"
    }

    /// «28 por aprobar · 27 las aprueba otro jefe» o «3 las aprueba otro jefe».
    static func resumen(_ e: Evidencias) -> String {
        var partes: [String] = []
        if !e.teTocan.isEmpty { partes.append("\(NxFormat.integer(e.teTocan.count)) por aprobar") }
        if e.deOtros.count == 1 { partes.append("1 la aprueba otro jefe") }
        if e.deOtros.count > 1 { partes.append("\(NxFormat.integer(e.deOtros.count)) las aprueba otro jefe") }
        return partes.joined(separator: " · ")
    }

    /// Revisión previa (20-12-2026): con la API nueva el lote son solo las que «se ven bien» (lo que nadie miró nunca
    /// entra); con una API anterior, todas las que te tocan, como antes. Sin persona no hay a quién aprobarle.
    static func loteDe(_ e: Evidencias) -> [LoteItem] {
        let base = conPrevia(e) ? e.teTocan.filter { estadoPrevio($0) == bien } : e.teTocan
        return Array(base.compactMap { r in r.persona?.id.map { LoteItem(activityId: r.activityId, userId: $0) } }.prefix(topeLote))
    }

    static let bien = "bien"
    static let revisalo = "revisalo"
    static let notaIaSugiere = "La IA sugiere; tú decides y calificas."

    /// La API ya manda la revisión previa (en alguna fila).
    static func conPrevia(_ e: Evidencias) -> Bool { (e.teTocan + e.deOtros).contains { $0.prerevision != nil } }

    /// Sin revisión previa cuenta como «Revísalo».
    static func estadoPrevio(_ r: RevisionPendiente) -> String { r.prerevision?.estado == bien ? bien : revisalo }

    /// Lo que conviene revisar con calma va primero; dentro de cada grupo, el orden que ya traían.
    static func ordenPrevio(_ lista: [RevisionPendiente]) -> [RevisionPendiente] {
        lista.filter { estadoPrevio($0) == revisalo } + lista.filter { estadoPrevio($0) == bien }
    }

    /// «2 revísalo primero · 9 se ven bien»; nil con una API anterior.
    static func resumenPrevio(_ e: Evidencias) -> String? {
        guard conPrevia(e) else { return nil }
        let nBien = e.teTocan.filter { estadoPrevio($0) == bien }.count
        let nRevisalo = e.teTocan.count - nBien
        var partes: [String] = []
        if nRevisalo > 0 { partes.append("\(nRevisalo) revísalo primero") }
        if nBien == 1 { partes.append("1 se ve bien") }
        if nBien > 1 { partes.append("\(nBien) se ven bien") }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// La línea de cada fila: «Revísalo · Falta la foto de salida.» o «Se ve bien». nil sin revisión previa.
    static func lineaPrevia(_ r: RevisionPendiente) -> String? {
        guard let p = r.prerevision else { return nil }
        if r.paraTi == false {
            let jefe = ActividadesTexto.nombreCorto(r.jefe)
            return jefe.isEmpty ? "La aprueba su jefe" : "La aprueba \(jefe)"
        }
        if estadoPrevio(r) == bien { return "Se ve bien, falta el visto bueno" }
        let primero = (p.motivos ?? []).first { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        return ["Revísalo", primero].compactMap { $0 }.joined(separator: " · ")
    }

    /// El botón del lote y el título de su hoja: «Aprobar 1 evidencia» · «Aprobar 28 evidencias» · «Aprobar las 9 que se ven bien».
    static func tituloHojaLote(_ cuantas: Int, soloBien: Bool = false) -> String {
        if soloBien { return cuantas == 1 ? "Aprobar la que se ve bien" : "Aprobar las \(NxFormat.integer(cuantas)) que se ven bien" }
        return cuantas == 1 ? "Aprobar 1 evidencia" : "Aprobar \(NxFormat.integer(cuantas)) evidencias"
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

    /// Solo hay cosas de otro jefe: se dice primero que nada espera tu firma.
    static func nadaTuyo(filas: Int, evidencias: Evidencias, viaticos: Int, gastos: Int, decisiones: Int, noCumplidas: Int) -> Bool {
        guard !evidencias.deOtros.isEmpty, noCumplidas == 0 else { return false }
        let mias = Evidencias(teTocan: evidencias.teTocan, deOtros: [])
        return !hayAlgo(filas: filas, evidencias: mias, viaticos: viaticos, gastos: gastos, decisiones: decisiones)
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
