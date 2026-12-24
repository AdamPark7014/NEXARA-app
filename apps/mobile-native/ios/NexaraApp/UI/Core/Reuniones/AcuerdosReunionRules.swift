import Foundation

/// Los acuerdos ya guardados, sin SwiftUI (se prueban en `AcuerdosReunionTests`). Espejo de `AcuerdosRules.kt` y de la web
/// (`AcuerdosGuardados.tsx`, `AcuerdosAbiertos.tsx`): cómo va cada uno y qué puede hacerle quien lo mira. El permiso lo da el
/// servidor; aquí solo se deja de ofrecer lo que va a rebotar.
enum AcuerdosReunionRules {
    enum Opcion: Hashable {
        case cumplido, enProceso, corregir, cancelar

        var etiqueta: String {
            switch self {
            case .cumplido: return "Ya se cumplió"
            case .enProceso: return "Va en proceso"
            case .corregir: return "Corregir"
            case .cancelar: return "Cancelar el acuerdo"
            }
        }

        /// A qué estado lo mueve; `nil` si abre la hoja de corregir.
        var estado: String? {
            switch self {
            case .cumplido: return "CUMPLIDO"
            case .enProceso: return "EN_PROCESO"
            case .corregir: return nil
            case .cancelar: return "CANCELADO"
            }
        }

        var listo: String {
            switch self {
            case .cumplido: return "Acuerdo cumplido"
            case .enProceso: return "Quedó en proceso"
            case .corregir: return "Acuerdo corregido"
            case .cancelar: return "Acuerdo cancelado"
            }
        }
    }

    enum Filtro: CaseIterable, Hashable {
        case todos, mios, tarde

        var etiqueta: String {
            switch self {
            case .todos: return "Todos"
            case .mios: return "Míos"
            case .tarde: return "Van tarde"
            }
        }

        var vacio: String {
            switch self {
            case .todos: return "Ningún acuerdo abierto"
            case .mios: return "Nada a tu nombre"
            case .tarde: return "Nada va tarde"
            }
        }

        func pasa(_ a: AcuerdoReunion) -> Bool {
            switch self {
            case .todos: return true
            case .mios: return a.mio == true
            case .tarde: return a.vencido == true
            }
        }
    }

    /// Sigue sin cumplirse. Una lección o un riesgo no se cumplen; si su actividad ya terminó, el acuerdo tampoco espera.
    static func abierto(_ a: AcuerdoReunion) -> Bool {
        (a.tipo == nil || a.tipo == "ACUERDO") && a.cumplidoPorActividad != true && (a.estado == "PENDIENTE" || a.estado == "EN_PROCESO")
    }

    /// Cómo va, en una insignia.
    static func estado(_ a: AcuerdoReunion) -> ReunionesTablero.Insignia {
        func i(_ texto: String, _ tono: NxTone) -> ReunionesTablero.Insignia { ReunionesTablero.Insignia(texto: texto, tono: tono) }
        if a.tipo == "RIESGO" { return i("Riesgo", .warning) }
        if a.tipo == "LECCION" { return i("Lección aprendida", .info) }
        if a.estado == "CUMPLIDO" || a.cumplidoPorActividad == true { return i("Cumplido", .success) }
        if a.estado == "CANCELADO" { return i("Cancelado", .neutral) }
        if a.vencido == true { return i(a.diasVencido == 1 ? "1 día tarde" : "\(a.diasVencido ?? 0) días tarde", .danger) }
        if a.estado == "EN_PROCESO" { return i("En proceso", .info) }
        return a.activity != nil ? i("Actividad creada", .success) : i("Pendiente", .neutral)
    }

    /// Lo que se le ofrece a quien lo mira. `mueve`: es suyo o conduce la reunión; `conduce`: además lo puede cancelar; `corrige`: está
    /// en su reunión, donde se cambia el texto, el responsable o la fecha.
    static func opciones(_ a: AcuerdoReunion, mueve: Bool, conduce: Bool, corrige: Bool) -> [Opcion] {
        let sigue = abierto(a) && mueve
        var lista: [Opcion] = []
        if sigue { lista.append(.cumplido) }
        if sigue, a.estado != "EN_PROCESO" { lista.append(.enProceso) }
        if conduce, corrige { lista.append(.corregir) }
        if sigue, conduce { lista.append(.cancelar) }
        return lista
    }

    /// «Crear actividad» en uno que se guardó sin ella.
    static func puedeSerActividad(_ a: AcuerdoReunion, permitido: Bool) -> Bool {
        permitido && abierto(a) && a.activity == nil && (a.responsableId ?? a.responsable?.id) != nil
    }

    /// «David · vie 18 dic · AN-3».
    static func linea(_ a: AcuerdoReunion) -> String {
        [
            ReunionesTablero.primerNombre(a.responsable?.nombre),
            ReunionesTablero.diaCorto(ReunionesTablero.claveDia(a.fechaCompromiso)),
            a.activity?.anNumber ?? "",
        ].filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// De qué reunión salió: «Avance Biblioteca, mié 16 dic».
    static func reunion(_ a: AcuerdoReunion) -> String {
        [a.meeting?.titulo ?? "", ReunionesTablero.diaCorto(ReunionesTablero.claveDia(a.meeting?.fecha))]
            .filter { !$0.isEmpty }.joined(separator: ", ")
    }

    /// Un servidor anterior a `acuerdos/abiertos` solo sabe decir cuáles son míos: esos se mueven, y nada más.
    static func deRespaldo(_ mios: MisAcuerdos) -> MisAcuerdos {
        let abiertos = (mios.acuerdos ?? []).filter(abierto).map { a -> AcuerdoReunion in
            var m = a
            m.mio = true
            m.puede = PuedeAcuerdo(mover: true, abrirReunion: true, crearActividad: false)
            return m
        }
        return MisAcuerdos(total: abiertos.count, vencidos: abiertos.filter { $0.vencido == true }.count, acuerdos: abiertos)
    }
}
