import Foundation

/// Una reunión de cerca, sin SwiftUI (se prueba en `PanelReunionTests`). Espejo de `PanelReunion.kt` y de la web
/// (`PanelReunion.tsx`, `LoQueSeDijo.tsx`, `PorAprobar.tsx`): qué se lee de la minuta, qué se le puede hacer y cómo salió «Aprobar y
/// repartir».
enum PanelReunionRules {
    typealias Insignia = ReunionesTablero.Insignia

    /// Lo que da el servidor para arrepentirse (`DESHACER_SEG` de la web). La cuenta la lleva el teléfono.
    static let segundosParaDeshacer = 10
    /// Puntos que se ven antes de «Ver más».
    static let maxPuntos = 6
    /// Cuánto se queda dicho «Minuta repartida» a quien vuelve a abrirla.
    private static let recien: TimeInterval = 5 * 60

    /// Lo que hace falta saber para decidir la insignia y las acciones.
    struct Contexto: Equatable {
        var conduce: Bool
        var estado: String?
        /// AAAA-MM-DD.
        var dia: String
        var hoy: String
        /// Ya hay minuta escrita (borrador o aprobada).
        var minuta = false
        var aprobada = false
        /// Aprobada y contando los segundos para repartirse.
        var repartiendo = false
        /// Se está grabando en este teléfono.
        var enVivo = false
        var enCurso = false
        /// Hay grabación en el servidor.
        var existe = false
        var partes = 0
        var tramos = 0
        /// El `minuta` de la fila: GRABANDO, POR_APROBAR…
        var estadoMinuta: String?
        var puedeBorrar = false
        /// El servidor dice en qué va la minuta; uno anterior al 24-12-2026, no.
        var conMinuta = true

        var porAprobar: Bool { minuta && !aprobada && estado != "CANCELADA" }
        /// Conduce, no está cancelada y nada la tiene ocupada.
        var puedeTocar: Bool { conduce && estado != "CANCELADA" && !enVivo && !repartiendo }
        var porVenir: Bool { estado == "PROGRAMADA" && dia >= hoy }
    }

    // MARK: De lo que contesta el servidor a lo que se ve

    /// La minuta escrita: la de la grabación para quien conduce, la de solo leer para los demás.
    static func minutaDe(_ g: GrabacionEstado?, _ leer: MinutaParaLeer?) -> MinutaIA? {
        if let g, g.existe { return g.estado == "LISTA" ? g.minuta : nil }
        return leer?.existe == true ? leer?.minuta : nil
    }

    static func aprobadaAt(_ g: GrabacionEstado?, _ leer: MinutaParaLeer?) -> String? {
        if let g, g.existe { return g.acuerdosConfirmadosAt }
        return leer?.existe == true ? leer?.acuerdosConfirmadosAt : nil
    }

    static func contexto(
        _ r: ReunionDetalle, _ g: GrabacionEstado?, leer: MinutaParaLeer?, hoy: String, conduce: Bool, enVivo: Bool, puedeBorrar: Bool
    ) -> Contexto {
        let existente = g?.existe == true ? g : nil
        let ahora = estadoDeLaGrabacion(existente?.estado ?? (leer?.existe == true ? leer?.estado : nil))
        return Contexto(
            conduce: conduce,
            estado: r.estado,
            dia: ReunionesTablero.claveDia(r.fecha),
            hoy: hoy,
            minuta: minutaDe(g, leer) != nil,
            aprobada: aprobadaAt(g, leer) != nil,
            repartiendo: existente?.repartirAt != nil,
            enVivo: enVivo,
            // Se abrió mientras se grababa en persona y ya se concluyó: no sigue en curso.
            enCurso: r.enCurso == true && !(ahora != nil && r.minuta == "GRABANDO" && r.medio == "PERSONA"),
            existe: existente != nil,
            partes: existente?.total ?? 0,
            tramos: existente?.totalNotas ?? 0,
            estadoMinuta: ahora ?? r.minuta,
            puedeBorrar: puedeBorrar,
            conMinuta: r.acceso != nil
        )
    }

    /// La grabación se consulta sola cada pocos segundos: si ya se escribe o falló, manda sobre lo que traía la reunión al abrirla.
    private static func estadoDeLaGrabacion(_ estado: String?) -> String? {
        switch estado {
        case "CONCLUYENDO": return "ESCRIBIENDO"
        case "ERROR": return "ERROR"
        default: return nil
        }
    }

    static func duracionMin(_ r: ReunionDetalle, _ g: GrabacionEstado?) -> Int? {
        if let ms = g?.duracionMs, ms > 0 { return Int((Double(ms) / 60_000).rounded()) }
        return r.duracionMin
    }

    /// En qué va, para quien no conduce; nada si ya se puede leer o si nadie la grabó.
    static func textoParaLector(_ leer: MinutaParaLeer?) -> String? {
        guard let leer, leer.existe, leer.estado != "LISTA" else { return nil }
        switch leer.estado {
        case "ERROR": return "La minuta no se pudo escribir. Quien conduce la reunión puede volver a intentarlo."
        case "GRABANDO": return "La minuta se escribe al concluir la reunión."
        default: return "NEXARA está escribiendo la minuta."
        }
    }

    /// Cuánto de la grabación ya está en texto, de 0 a 1.
    static func avance(_ g: GrabacionEstado) -> Double {
        g.total <= 0 ? 1 : min(1, max(0, Double(g.listas) / Double(g.total)))
    }

    static func textoEscribiendo(_ g: GrabacionEstado?) -> String {
        (g?.pendientes ?? 0) > 0
            ? "Pasando a texto lo último de la grabación."
            : "NEXARA está ordenando los temas y los acuerdos. Suele tardar uno o dos minutos; puedes ver otra cosa y volver."
    }

    /// En qué va la grabación, cuando no se está grabando en este teléfono.
    enum Momento: Equatable {
        /// Nada que decir: ya hay minuta, es una llamada o nadie la ha grabado.
        case nada
        /// Se puede grabar, o usar las notas.
        case sinMinuta
        /// La están grabando en otro teléfono o en la web.
        case enOtroLado
        /// Quedó abierta (la app se cerró, se salió antes): se sigue o se concluye con lo que hay.
        case retomar
        case escribiendo
        case falla
        /// Hay minuta, pero en el teléfono quedó audio sin subir.
        case faltaSubir
    }

    static func momento(_ r: ReunionDetalle, _ g: GrabacionEstado?, partesEnTelefono: Int) -> Momento {
        if r.estado == "CANCELADA" { return .nada }
        if let g, g.existe {
            if g.estado == "GRABANDO" { return r.enCurso == true && partesEnTelefono == 0 ? .enOtroLado : .retomar }
            if g.estado == "CONCLUYENDO" { return .escribiendo }
            if g.estado == "ERROR" || g.minuta == nil { return .falla }
            return partesEnTelefono > 0 ? .faltaSubir : .nada
        }
        if partesEnTelefono > 0 { return .retomar }
        return g == nil || r.medio == "LLAMADA" || r.enCurso == true ? .nada : .sinMinuta
    }

    // MARK: Encabezado

    static func insignia(_ c: Contexto) -> Insignia {
        if c.enVivo { return Insignia(texto: "Grabando", tono: .danger) }
        if c.minuta, c.repartiendo { return Insignia(texto: "Repartiéndose", tono: .info) }
        if c.porAprobar { return Insignia(texto: "Por aprobar", tono: .warning) }
        return ReunionesTablero.insignia(estado: c.estado, minuta: c.estadoMinuta, enCurso: c.enCurso, clave: c.dia, hoy: c.hoy, conMinuta: c.conMinuta)
    }

    /// «Ayer 9:00 · 34 min · videollamada · transcrita en nuestro servidor».
    static func linea(dia: String, hora: String?, hoy: String, duracionMin: Int?, medio: String?, fuente: String?) -> String {
        let cuando = [ReunionesTablero.rotuloDia(dia, hoy: hoy), ReunionesTablero.horaCorta(hora)].filter { !$0.isEmpty }.joined(separator: " ")
        let dura = duracionMin.flatMap { $0 > 0 ? "\($0) min" : nil }
        let deDonde = fuente.map { $0 == "transcripcion" ? "transcrita en nuestro servidor" : "escrita con las notas" }
        return [cuando, dura, ReunionesTablero.textoMedio(medio)?.lowercased(), deDonde].compactMap { $0 }.joined(separator: " · ")
    }

    // MARK: Lo que se puede hacer

    enum Accion: Hashable {
        case pdf, editar, correo, transcripcion, notas, reescribir, realizada, cancelar, borrar

        var peligro: Bool { self == .cancelar || self == .borrar }
    }

    static func etiqueta(_ a: Accion, conMinuta: Bool) -> String {
        switch a {
        case .pdf: return conMinuta ? "Descargar PDF" : "Descargar la hoja en PDF"
        case .editar: return "Editar la reunión"
        case .correo: return "Mandar por correo"
        case .transcripcion: return "Ver la transcripción"
        case .notas: return "Notas por tramo"
        case .reescribir: return "Volver a escribir la minuta"
        case .realizada: return "Marcar como realizada"
        case .cancelar: return "Cancelar la reunión"
        case .borrar: return "Borrar la grabación"
        }
    }

    static func acciones(_ c: Contexto) -> [Accion] {
        let programada = c.estado == "PROGRAMADA" && !c.enCurso
        var lista: [Accion] = [.pdf]
        if c.puedeTocar { lista.append(.editar) }
        if c.conduce, c.minuta, c.aprobada { lista.append(.correo) }
        if c.conduce, c.existe, !c.enVivo, c.partes > 0 { lista.append(.transcripcion) }
        if c.conduce, c.existe, c.tramos > 0, c.minuta { lista.append(.notas) }
        if c.puedeTocar, c.minuta, !c.aprobada { lista.append(.reescribir) }
        if c.puedeTocar, programada, c.dia <= c.hoy { lista.append(.realizada) }
        if c.puedeTocar, programada { lista.append(.cancelar) }
        if c.puedeTocar, c.existe, c.puedeBorrar { lista.append(.borrar) }
        return lista
    }

    // MARK: La minuta

    static func mismoAsunto(_ a: String?, _ b: String?) -> Bool {
        guard let a = a?.nilSiVacio, let b = b?.nilSiVacio else { return false }
        return a.lowercased() == b.lowercased()
    }

    /// Lo que se lee primero: lo más importante o, con un asunto elegido, solo lo de ese.
    static func puntos(_ m: MinutaIA, asunto: String?) -> [String] {
        if let asunto, let elegido = MinutaReglas.asuntos(m).first(where: { mismoAsunto($0.nombre, asunto) }) {
            let temas = m.temas.filter { mismoAsunto($0.asunto, elegido.nombre) }
                .map { t in t.conclusion.nilSiVacio.map { "\(t.titulo): \($0)" } ?? t.titulo }
            return ([elegido.resumen] + temas).filter { $0.nilSiVacio != nil }
        }
        let importantes = m.loMasImportante.filter { $0.nilSiVacio != nil }
        return importantes.isEmpty ? [m.resumenEjecutivo.nilSiVacio].compactMap { $0 } : importantes
    }

    /// Lo que dice «Escuchar»: el resumen, lo más importante y los acuerdos (qué y a quién).
    static func guionDeVoz(titulo: String, _ m: MinutaIA, acuerdos: [(que: String, quien: String?)]) -> String {
        func punto(_ t: String) -> String? {
            guard let limpio = t.nilSiVacio, let ultima = limpio.last else { return nil }
            return ".!?".contains(ultima) ? limpio : limpio + "."
        }
        let importante = m.loMasImportante.compactMap(punto)
        let dichos = acuerdos.compactMap { a in punto(a.quien?.nilSiVacio.map { "\(ReunionesTablero.primerNombre($0)): \(a.que)" } ?? a.que) }
        var partes = [punto(titulo), punto(m.resumenEjecutivo)].compactMap { $0 }
        if !importante.isEmpty { partes += ["Lo más importante."] + importante }
        if !dichos.isEmpty { partes += ["Acuerdos."] + dichos }
        return partes.joined(separator: " ")
    }

    // MARK: Aprobar y repartir

    struct Aviso: Equatable {
        var titulo: String
        var texto: String
        var tono: NxTone
    }

    static func textoReparto(quedan: Int, tardada: Bool) -> String {
        if quedan > 0 { return "Se reparte en \(quedan) \(quedan == 1 ? "segundo" : "segundos")." }
        return tardada ? "Sigue repartiéndose. Puedes ver otra cosa: aquí queda cómo salió." : "Repartiendo los acuerdos, las actividades y el correo."
    }

    /// Cómo salió el reparto. Lo bueno se dice solo recién hecho; lo que falló se queda dicho.
    static func comoSalio(_ r: RepartoMinuta?, aprobadaAt: String?, ahora: Date) -> Aviso? {
        guard let r else { return nil }
        if r.incompleto {
            return Aviso(titulo: "El reparto se cortó a la mitad", texto: "Revisa abajo qué acuerdos quedaron y registra los que falten.", tono: .warning)
        }
        guard let res = r.resultado else { return nil }
        let reciente = NxFormat.parseISO(aprobadaAt).map { ahora.timeIntervalSince($0) < recien } ?? false
        if res.errores.isEmpty, !reciente { return nil }
        func contar(_ n: Int, _ uno: String, _ varios: String) -> String { "\(n) \(n == 1 ? uno : varios)" }
        var partes = [contar(res.guardados, "acuerdo guardado", "acuerdos guardados"), contar(res.actividades, "actividad creada", "actividades creadas")]
        if r.correo { partes.append("correo a \(contar(res.enviados, "persona", "personas"))") }
        let texto = partes.joined(separator: ", ") + "."
        if res.errores.isEmpty { return Aviso(titulo: "Minuta repartida", texto: texto, tono: .success) }
        return Aviso(titulo: "Se repartió, con pendientes", texto: "\(texto) No se pudo: \(res.errores.prefix(3).joined(separator: "; ")).", tono: .warning)
    }

    private static let formatoCuando: DateFormatter = {
        let f = DateFormatter()
        f.calendar = Calendar(identifier: .gregorian)
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = NxHoraMexico.zona
        f.dateFormat = "d MMM, H:mm"
        return f
    }()

    /// «La aprobó Christian Pozo el 16 dic, 12:30».
    static func quienAprobo(_ quien: String?, at: String?) -> String? {
        guard let d = NxFormat.parseISO(at) else { return nil }
        let cuando = formatoCuando.string(from: d).replacingOccurrences(of: ".", with: "")
        return quien?.nilSiVacio.map { "La aprobó \($0) el \(cuando)" } ?? "Aprobada el \(cuando)"
    }
}
