import Foundation

/// La ficha del proyecto como la web (13-12-2026): cronología de etapas en la cabecera, botones de estado, siguiente
/// paso y «Al plan le falta». Espejo de `ProyectoDetalleRules.kt` (Android) y de `apps/web/lib/proyecto-cronologia.ts`,
/// `proyecto-plan.ts` y `hilo-negocio.ts`. Reglas puras: `hoy` entra por parámetro (AAAA-MM-DD).
extension ProyectoDetalleRules {
    // MARK: Cronología

    enum EstadoPaso: Equatable { case hecho, actual, pendiente }

    struct PasoCronologia: Equatable, Identifiable {
        let id: Int
        let etiqueta: String
        let pista: String
        let estado: EstadoPaso
    }

    static let minEtapas = 2
    static let maxEtapas = 6

    /// Con menos de dos etapas no hay cronología que enseñar; con más de seis no cabe.
    static func tieneCronologia(_ etapas: [ProyectoEtapa]?) -> Bool {
        (minEtapas...maxEtapas).contains(etapasVivas(etapas).count)
    }

    static func cerrado(_ status: String?) -> Bool { status == "COMPLETED" || status == "CANCELLED" }

    /// Un paso por etapa. Cumplida = hecha; la que está en curso (o la primera que falta) es la actual; en un
    /// proyecto terminado o cancelado no hay actual.
    static func cronologia(_ etapas: [ProyectoEtapa]?, hoy: String, cerrado: Bool = false) -> [PasoCronologia] {
        let actual = cerrado ? nil : etapaActual(etapas)
        return etapasVivas(etapas).map { e in
            let cumplida = e.status == "CUMPLIDO"
            let plan = String((e.plannedDate ?? "").prefix(10))
            let pista: String
            if cumplida {
                pista = ProyectosRules.fechaCorta(e.actualDate ?? e.plannedDate).map { "Cumplida el \($0)" } ?? "Cumplida"
            } else if plan.isEmpty {
                pista = "Sin fecha"
            } else if plan < hoy {
                pista = "Venció el \(ProyectosRules.fechaCorta(e.plannedDate) ?? plan)"
            } else {
                pista = ProyectosRules.fechaCorta(e.plannedDate) ?? "Sin fecha"
            }
            let nombre = (e.name ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return PasoCronologia(
                id: e.id,
                etiqueta: nombre.isEmpty ? "Etapa" : nombre,
                pista: pista,
                estado: cumplida ? .hecho : (actual?.id == e.id ? .actual : .pendiente)
            )
        }
    }

    // MARK: Botones de estado (copia de `TRANSICIONES` de la API)

    struct AccionDeEstado: Equatable, Identifiable {
        let hacia: String
        let etiqueta: String
        var pideMotivo = false
        var pideFechaDeEntrega = false
        var peligro = false
        var id: String { hacia }
    }

    private static let transiciones: [String: [String]] = [
        "PLANNED": ["ACTIVE", "ON_HOLD", "CANCELLED"],
        "ACTIVE": ["ON_HOLD", "COMPLETED", "CANCELLED"],
        "ON_HOLD": ["ACTIVE", "PLANNED", "COMPLETED", "CANCELLED"],
        "COMPLETED": ["ACTIVE"],
        "CANCELLED": ["PLANNED", "ACTIVE"],
    ]

    private static func etiquetaDeAccion(_ desde: String, _ hacia: String) -> String {
        switch hacia {
        case "ACTIVE":
            switch desde {
            case "PLANNED": return "Arrancar proyecto"
            case "ON_HOLD": return "Reanudar"
            case "COMPLETED": return "Reabrir"
            default: return "Reactivar en curso"
            }
        case "PLANNED": return desde == "CANCELLED" ? "Reactivar como planeado" : "Regresar a planeado"
        case "ON_HOLD": return "Poner en pausa"
        case "COMPLETED": return "Dar por terminado"
        case "CANCELLED": return "Cancelar proyecto"
        default: return etiquetaEstado(hacia)
        }
    }

    /// Los botones que tiene sentido ofrecer desde el estado actual, como en la web.
    static func accionesDeEstado(_ desde: String?) -> [AccionDeEstado] {
        guard let desde, let destinos = transiciones[desde] else { return [] }
        return destinos.map { hacia in
            AccionDeEstado(
                hacia: hacia,
                etiqueta: etiquetaDeAccion(desde, hacia),
                pideMotivo: hacia == "CANCELLED",
                pideFechaDeEntrega: hacia == "COMPLETED",
                peligro: hacia == "CANCELLED"
            )
        }
    }

    /// La que hace avanzar (arrancar, reanudar, reabrir o terminar) va como botón lleno; cancelar nunca.
    /// El atraso o el riesgo del proyecto, con el mismo texto que la lista («Retrasado 6 días», «En riesgo»). Solo
    /// mientras está vivo: terminado o cancelado no lleva salud.
    static func chipDeSalud(_ status: String?, _ resumen: ProyectoResumenSalud?) -> (texto: String, tono: NxTone)? {
        let estado = (status ?? "").uppercased()
        guard estado != "COMPLETED", estado != "CANCELLED", let resumen else { return nil }
        let salud = ProyectosRules.salud(resumen.salud)
        switch salud {
        case .retrasado:
            let base = resumen.etiqueta.isEmpty ? salud.etiqueta : resumen.etiqueta
            let dias = resumen.diasDeRetraso
            return (dias > 0 ? "\(base) \(dias) \(dias == 1 ? "día" : "días")" : base, .danger)
        case .enRiesgo:
            return (resumen.etiqueta.isEmpty ? salud.etiqueta : resumen.etiqueta, .warning)
        default:
            return nil
        }
    }

    static func accionPrincipal(_ acciones: [AccionDeEstado], desde: String?, hayPaso: Bool) -> AccionDeEstado? {
        // Solo arrancar o reanudar (capataz 13-12): pausar, terminar y cancelar van en «⋯». Con un paso por asignar,
        // «Arrancar proyecto» también va ahí: el botón de la ficha es el del paso.
        if hayPaso && desde == "PLANNED" { return nil }
        return acciones.first { $0.hacia == "ACTIVE" }
    }

    // MARK: Siguiente paso y lo que falta

    enum AccionDePaso: Equatable { case actividad, facturar }

    struct SiguientePaso: Equatable {
        let titulo: String
        let texto: String
        let accion: AccionDePaso?
    }

    /// Lo que le toca al proyecto ahora, si algo le toca. Sin aviso cuando ya va caminando.
    static func siguientePaso(_ p: ProyectoDetalle) -> SiguientePaso? {
        let actividades = (p.activities ?? []).count
        if p.status == "CANCELLED" { return nil }
        if p.status == "COMPLETED" {
            if p.cotizacion?.id == nil || p.factura?.estado == "FACTURADA" { return nil }
            return SiguientePaso(
                titulo: "Siguiente paso: facturar",
                texto: "El trabajo ya se entregó y su cotización sigue en Por facturar.",
                accion: .facturar
            )
        }
        if actividades == 0 {
            let partidas = p.cotizacion?.id != nil ? (p.scopeItems ?? []).count : 0
            let texto: String
            switch partidas {
            case 0: texto = "Falta decidir quién hace qué y cuándo."
            case 1: texto = "La partida ya está en el alcance. Falta decidir quién hace qué y cuándo."
            default: texto = "Las \(partidas) partidas ya están en el alcance. Falta decidir quién hace qué y cuándo."
            }
            return SiguientePaso(titulo: "Siguiente paso: programar el trabajo", texto: texto, accion: .actividad)
        }
        if p.status == "PLANNED" {
            let hay = actividades == 1 ? "Ya hay 1 actividad programada" : "Ya hay \(actividades) actividades programadas"
            return SiguientePaso(titulo: "Siguiente paso: arrancar", texto: "\(hay). Márcalo cuando empiece el trabajo.", accion: nil)
        }
        return nil
    }

    enum DondeFalta: Equatable { case resumen, equipo, requerimientos }

    struct Faltante: Equatable, Identifiable {
        let etiqueta: String
        let donde: DondeFalta
        var ayuda: String? = nil
        var id: String { etiqueta }
    }

    /// Lo que todavía no se ha capturado. Si la API manda `completitud.faltantes` (Android hace lo mismo), manda ella:
    /// ahí viene «Equipo con su papel» (3.9) con a quién le falta decir qué hará. Si no, la regla local de siempre:
    /// quien lo lleva cuenta como una persona y «equipo» es que haya otra.
    static func faltantes(_ p: ProyectoDetalle) -> [Faltante] {
        if cerrado(p.status) { return [] }
        if let deApi = p.resumen?.faltantes {
            var vistos = Set<String>()
            return deApi.compactMap { f in
                guard vistos.insert(f.etiqueta).inserted else { return nil }
                return Faltante(etiqueta: f.etiqueta, donde: dondeDe(f.clave), ayuda: f.ayuda?.nilSiVacio)
            }
        }
        var falta: [Faltante] = []
        if (p.endDate ?? "").trimmingCharacters(in: .whitespaces).isEmpty { falta.append(Faltante(etiqueta: "Fecha de entrega", donde: .resumen)) }
        if (p.members ?? []).count <= 1 { falta.append(Faltante(etiqueta: "Equipo de trabajo", donde: .equipo)) }
        if (p.requirements ?? []).isEmpty { falta.append(Faltante(etiqueta: "Requerimientos del sitio", donde: .requerimientos)) }
        return falta
    }

    // MARK: Reparto del plan por persona (reestructura 3.5)

    /// «4,5» · «4»: sin ceros de más, con coma como en México.
    static func numero(_ n: Double) -> String {
        let redondo = (n * 10).rounded() / 10
        if redondo == redondo.rounded() { return String(Int(redondo)) }
        return String(format: "%.1f", redondo).replacingOccurrences(of: ".", with: ",")
    }

    /// Las personas con algo repartido; quien entra va primero.
    static func repartoVisible(_ r: RepartoDelPlan?, yo: Int?) -> [PersonaDelReparto] {
        let conAlgo = (r?.personas ?? []).filter { ($0.horas ?? 0) > 0 || ($0.partidas ?? []).contains { ($0.cantidad ?? 0) > 0 } }
        guard let yo else { return conAlgo }
        return conAlgo.filter { $0.userId == yo } + conAlgo.filter { $0.userId != yo }
    }

    /// «12 h en total · 3 h por día» · «12 h en total».
    static func horasDe(_ p: PersonaDelReparto) -> String {
        let total = "\(numero(p.horas ?? 0)) h en total"
        guard let dia = p.horasPorDia else { return total }
        return "\(total) · \(numero(dia)) h por día"
    }

    /// «Cámaras: 8 (2 por día) · Cableado: 40 (10 por día)». Solo lo que sí le tocó.
    static func partidasDe(_ p: PersonaDelReparto) -> String {
        (p.partidas ?? []).compactMap { x in
            guard let c = x.cantidad, c > 0 else { return nil }
            let dia = x.porDia.map { " (\(numero($0)) por día)" } ?? ""
            return "\(x.concepto): \(numero(c))\(dia)"
        }
        .joined(separator: " · ")
    }

    /// Reestructura 3.11, el mismo texto que la web (`textoFechaEsperada`): «Fecha esperada: 25 dic, 7 días después
    /// del fin planeado. Hoy hay 1 de las 2 personas del plan.» nil sin dato.
    static func textoFechaEsperada(_ f: FechaEsperadaProyecto?) -> String? {
        guard let f else { return nil }
        guard f.estado != "SIN_PENDIENTE", let fecha = f.fecha, !fecha.isEmpty else {
            return "Las horas del plan ya están trabajadas."
        }
        let dias = abs(f.diferenciaDias ?? 0)
        let cuantos = "\(dias) \(dias == 1 ? "día" : "días")"
        let contraElPlan: String
        switch f.estado {
        case "SE_ALARGA": contraElPlan = ", \(cuantos) después del fin planeado."
        case "SE_ACORTA": contraElPlan = ", \(cuantos) antes del fin planeado."
        case "EN_FECHA": contraElPlan = ", la misma del fin planeado."
        default: contraElPlan = ". Falta el fin planeado para saber si se alarga o se acorta."
        }
        let hay = f.personas ?? 0
        let plan = f.personasDelPlan ?? 0
        let gente = hay < plan
            ? " Hoy hay \(hay) de las \(plan) personas del plan."
            : hay > plan ? " Hoy hay \(hay) personas de campo; el plan decía \(plan)." : ""
        return "Fecha esperada: \(ProyectosRules.fechaLegible(fecha) ?? fecha)\(contraElPlan)\(gente)"
    }

    /// Debajo del título: de dónde sale y si falta repartir algo.
    static func pieDelReparto(_ r: RepartoDelPlan) -> String {
        var partes: [String] = []
        if let d = r.dias, d > 0 { partes.append(d == 1 ? "Para acabar en 1 día de trabajo" : "Para acabar en \(d) días de trabajo") }
        partes.append(r.origen == "AJUSTADO" ? "Ajustado por quien lleva el proyecto" : "Repartido parejo")
        if r.completo == false { partes.append("Falta repartir parte del plan") }
        return partes.joined(separator: ". ") + "."
    }

    /// A qué parte de la ficha lleva tocar un pendiente de la API.
    static func dondeDe(_ clave: String) -> DondeFalta {
        switch clave {
        case "equipo_con_papel", "equipo": return .equipo
        case "requerimientos": return .requerimientos
        default: return .resumen
        }
    }

    /// Hoy en México como AAAA-MM-DD (lo que la persona llama «hoy»).
    static func hoyISO(_ ahora: Date = NxClock.now) -> String {
        let c = FechaMexico.calendario.dateComponents([.year, .month, .day], from: ahora)
        return String(format: "%04d-%02d-%02d", c.year ?? 2000, c.month ?? 1, c.day ?? 1)
    }
}
