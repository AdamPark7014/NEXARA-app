import Foundation

/// Reglas de la pantalla Inicio (rediseño v2): qué actividad es «la de ahora»,
/// qué botón lleva, cuáles van después y qué aviso importa hoy. Todo sale de lo
/// que la app ya consulta (`GET me/activities`, `attendance/current`,
/// `attendance/me`); no hay endpoint nuevo.
///
/// Espejo de `InicioRules.kt` en Android. Sin SwiftUI: lógica pura.
enum InicioRules {

    enum AccionKind: Equatable {
        case iniciar, continuar, reanudar, corregir, ver, repartir, abrir
    }

    struct Accion: Equatable {
        let kind: AccionKind
        let label: String
        /// Pestaña del detalle que abre (`evidencias`) o nil para Detalle.
        let tab: String?
        /// Abre directo la cámara del paso: un toque menos (`EvidenciaApertura`).
        var abreCamara: Bool = false
        /// Antes de abrir guarda la hora real de inicio (`me/activities/:id/iniciar`).
        var marcaInicio: Bool = false

        /// Icono del botón (Android: PlayArrow · PhotoCamera · Send · Info).
        var systemImage: String {
            switch kind {
            case .iniciar, .reanudar: return "play.fill"
            case .continuar: return ActividadesPremiumReglas.iconoDeContinuar(label)
            case .corregir: return "camera"
            case .repartir: return "paperplane"
            case .ver, .abrir: return "info.circle"
            }
        }
    }

    /// Tono del chip de estado y del aviso (color con significado, no decorativo).
    enum Tono: Equatable { case info, warning, danger, success, neutral }

    struct Estado: Equatable {
        let label: String
        let tono: Tono
    }

    struct Aviso: Equatable {
        let titulo: String
        let detalle: String
        /// Actividad que abre al tocarlo; nil = solo informa.
        let activityId: Int?
        let tono: Tono
    }

    enum Jornada: Equatable { case enJornada, completada, sinEntrada }

    static let siguientesMax = 3
    static let tabEvidencias = ActividadesUx.tabEvidencias

    /// ¿Ya la empezó? Hora real de inicio, evidencia más allá de la entrada o «En Proceso».
    static func empezada(_ a: MyActivityItem) -> Bool {
        if !(a.inicioRealAt ?? "").isEmpty { return true }
        if let step = a.evidenceStatus, step != CoreEvidence.entryPhoto { return true }
        return (a.estatus ?? "").localizedCaseInsensitiveContains("proceso")
    }

    /// Ya mandó toda su evidencia y espera a su jefe: no le queda nada por hacer (si se la devuelven, vuelve a la cola).
    static func yaEnviada(_ a: MyActivityItem) -> Bool {
        a.evidenceStatus == CoreEvidence.completed && !(a.estatus ?? "").localizedCaseInsensitiveContains("rechazada")
    }

    /// La actividad «de ahora»: la que tiene el reloj corriendo; si no, la que
    /// está en pausa; si no, la primera ya empezada; si no, la que ya va tarde; si no, la que está por vencer; si no, la #1 de la cola (el
    /// orden de `me/activities` ya es el orden de trabajo). Las ya enviadas a revisión
    /// no estorban: solo son «ahora» si no queda otra.
    static func actual(_ open: [MyActivityItem]) -> MyActivityItem? {
        if let a = open.first(where: { $0.enCurso == true }) { return a }
        if let a = open.first(where: { $0.enPausa == true }) { return a }
        let porHacer = open.filter { !yaEnviada($0) }
        return porHacer.first(where: { empezada($0) }) ?? porHacer.first(where: { atrasada($0) })
            ?? porHacer.first(where: { porVencer($0) }) ?? porHacer.first ?? open.first
    }

    /// Dirección ve el tablero del equipo; si además tiene una actividad suya, se le dice en un renglón (salía solo en Actividades).
    static func avisoDeDireccion(_ open: [MyActivityItem], miId: Int?) -> Aviso? {
        if let urgente = aviso(open, miId: miId) { return urgente }
        guard let a = actual(open), !yaEnviada(a) else { return nil }
        return Aviso(
            titulo: titulo(a),
            detalle: a.enCurso == true ? "La tienes en curso." : "Es tuya y sigue abierta.",
            activityId: a.id,
            tono: .info
        )
    }

    /// Pasó su fecha límite y sigue abierta.
    static func atrasada(_ a: MyActivityItem) -> Bool {
        (a.semaforo ?? "").trimmingCharacters(in: .whitespaces).lowercased() == ActividadesSemaforo.rojo && !SesionActividad.cerrada(a.estatus)
    }

    /// Le queda poco para su hora: va antes que otra con tiempo de sobra.
    static func porVencer(_ a: MyActivityItem) -> Bool {
        (a.semaforo ?? "").trimmingCharacters(in: .whitespaces).lowercased() == ActividadesSemaforo.amarillo && !SesionActividad.cerrada(a.estatus)
    }

    /// Lo que sigue después de `actual`, en el orden de la cola y sin las ya enviadas (esperan a su jefe, no a la persona), como mucho `max`.
    static func siguientes(_ open: [MyActivityItem], actual: MyActivityItem?, max: Int = siguientesMax) -> [MyActivityItem] {
        Array(open.filter { $0.id != actual?.id && !yaEnviada($0) }.prefix(max))
    }

    /// Botón grande de la tarjeta «Ahora». En pausa → «Reanudar» (llama al API
    /// directo); lo demás sale de `ActividadesUx.primaryAction` con etiquetas
    /// cortas para un botón de 52.
    static func accion(_ a: MyActivityItem) -> Accion {
        if a.sesion.puedeReanudar(despachador: a.despachador == true, estatus: a.estatus) {
            return Accion(kind: .reanudar, label: "Reanudar", tab: tabEvidencias)
        }
        let p = ActividadesUx.primaryAction(a)
        switch p.kind {
        case .repartir: return Accion(kind: .repartir, label: "Repartir", tab: nil)
        case .abrir: return Accion(kind: .abrir, label: "Abrir", tab: nil)
        case .iniciar:
            return Accion(kind: .iniciar, label: ActividadesSemaforo.accionIniciar, tab: p.tab, abreCamara: true, marcaInicio: p.marcaInicio)
        case .continuar:
            // Lo mismo se llama igual en todas partes: la salida de la actividad no es la de la jornada.
            let paso = a.evidenceStatus
            // La hoja de servicio en PDF no abre la cámara: se carga un archivo.
            return Accion(kind: .continuar, label: p.label, tab: p.tab, abreCamara: paso != CoreEvidence.serviceSheetPdf)
        case .corregir: return Accion(kind: .corregir, label: "Corregir evidencias", tab: p.tab)
        case .ver: return Accion(kind: .ver, label: "Ver evidencias", tab: p.tab)
        }
    }

    /// Chip de estado de la tarjeta «Ahora»: el reloj manda sobre el estatus.
    static func estado(_ a: MyActivityItem) -> Estado {
        if a.enPausa == true { return Estado(label: "En pausa", tono: .warning) }
        // «En curso» es SIEMPRE el verde de marca (SISTEMA-APPS, ronda 5).
        if a.enCurso == true { return Estado(label: "En curso", tono: .success) }
        let s = (a.estatus ?? "").lowercased()
        let label = CoreStatusUI.estatus(a.estatus).label
        if CoreStatusUI.esNoCumplida(a.estatus) { return Estado(label: label, tono: .danger) }
        if s.contains("proceso") || s.contains("validar") { return Estado(label: label, tono: .info) }
        if s.contains("rechazada") { return Estado(label: label, tono: .danger) }
        if s.contains("finalizada") || s.contains("completada") || s.contains("aprobada") {
            return Estado(label: label, tono: .success)
        }
        return Estado(label: label, tono: .neutral)
    }

    /// Avance de evidencia como (hechos, total), o nil si no ha empezado a capturar.
    static func avance(_ a: MyActivityItem) -> (hechos: Int, total: Int)? {
        let steps = CoreEvidence.steps(for: a.coreKind)
        guard let step = a.evidenceStatus else { return nil }
        if step == CoreEvidence.completed { return (steps.count, steps.count) }
        guard let i = steps.firstIndex(of: step) else { return nil }
        return (i, steps.count)
    }

    /// Bajo el título en Inicio: de quién es y para cuándo, «Colegio Montebello · entrega hoy 17:00». Sin ninguno, el folio.
    static func dondeYCuando(_ a: MyActivityItem, ahora: Date = NxClock.now) -> String {
        let cuando = yaEnviada(a) ? "" : ActividadesTexto.entrega(inicio: a.fechaInicio, maxima: a.fechaMaxima, conPeriodo: a.periodo != nil, ahora: ahora)
        let texto = [lugar(a), cuando.isEmpty ? nil : "entrega \(cuando)"].compactMap { $0 }.joined(separator: " · ")
        let final = texto.isEmpty ? (ActividadesTexto.limpio(a.anNumber) ?? "") : texto
        return final.prefix(1).uppercased() + final.dropFirst()
    }

    /// «Cómo llegar» a la vista: solo antes de empezar, con lugar y si no es de escritorio. Después queda en «…».
    static func comoLlegarALaVista(_ a: MyActivityItem, accion: Accion, conPunto: Bool) -> Bool {
        accion.kind == .iniciar && a.deEscritorio != true && (conPunto || lugar(a) != nil)
    }

    /// Cliente o proyecto: dónde es el trabajo.
    static func lugar(_ a: MyActivityItem) -> String? {
        ActividadesTexto.limpio(a.cliente) ?? ActividadesTexto.limpio(a.proyecto)
    }

    /// El único aviso de Inicio, por orden de urgencia: una actividad devuelta,
    /// una que un jefe te pausó, una atrasada (semáforo rojo). Nada más: un aviso
    /// por pantalla o deja de ser aviso.
    static func aviso(_ open: [MyActivityItem], miId: Int?) -> Aviso? {
        if let a = open.first(where: { ($0.estatus ?? "").localizedCaseInsensitiveContains("rechazada") }) {
            return Aviso(
                titulo: "Te regresaron «\(titulo(a))»",
                detalle: "Corrige las evidencias que te marcaron y vuelve a enviarla.",
                activityId: a.id,
                tono: .danger
            )
        }
        if let a = open.first(where: { item in
            guard item.enPausa == true, item.pausaTipo == "PAUSA", let quien = item.pausadaPor?.id else { return false }
            return quien != miId
        }) {
            return Aviso(
                titulo: "Te pausaron «\(titulo(a))»",
                detalle: a.sesion.textoPausa(miId: miId, propia: true) ?? "Reanúdala cuando vuelvas a ella.",
                activityId: a.id,
                tono: .warning
            )
        }
        if let a = open.first(where: { item in
            (item.semaforo ?? "").trimmingCharacters(in: .whitespaces).lowercased() == ActividadesSemaforo.rojo
                && !SesionActividad.cerrada(item.estatus)
        }) {
            return Aviso(
                titulo: "«\(titulo(a))» va atrasada",
                detalle: "Pasó su fecha límite: empiézala ya o avisa a tu jefe.",
                activityId: a.id,
                tono: .danger
            )
        }
        return nil
    }

    /// Título, folio o «Actividad #id».
    /// Lo de hoy: sin fecha, de hoy o vencida; lo que ya corre también. «Para mañana» no cuenta en la meta de hoy.
    static func esDeHoy(_ a: MyActivityItem, ahora: Date) -> Bool {
        if a.enCurso == true || a.enPausa == true || yaEnviada(a) { return true }
        guard let iso = a.fechaMaxima else { return true }
        let conMs = ISO8601DateFormatter()
        conMs.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        guard let vence = conMs.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return true }
        return OperativoRules.hoyMexico(vence) <= OperativoRules.hoyMexico(ahora)
    }

    /// El folio entre paréntesis se cortaba a media clave en la fila («(NEX-HP00002402-…»); completo está en la actividad.
    static func titulo(_ a: MyActivityItem) -> String {
        ActividadesTexto.limpio(a.titulo?.replacingOccurrences(of: #"\s*\([A-Z]{2,5}-[A-Z0-9-]+\)"#, with: "", options: .regularExpression)) ?? ActividadesTexto.limpio(a.anNumber) ?? "Actividad #\(a.id)"
    }

    static func jornada(abierta: Bool, hayEntrada: Bool, haySalida: Bool) -> Jornada {
        if abierta { return .enJornada }
        if hayEntrada && haySalida { return .completada }
        return .sinEntrada
    }

    /// Cifra grande de la tarjeta de jornada: «6:41» (horas:minutos).
    static func horasMinutos(_ seconds: TimeInterval) -> String {
        let total = Int(max(0, seconds)) / 60
        return "\(total / 60):" + String(format: "%02d", total % 60)
    }

    /// El tiempo de la jornada en palabras de campo: «49 min», «1 h 30 min», «13 h». Sustituye a «0:49 h» y
    /// «6:41 h» (SISTEMA-APPS: nunca «0:27 h»). Sin segundos.
    static func tiempoJornada(_ seconds: TimeInterval) -> String {
        NxFormat.duracion(segundos: seconds)
    }

    /// «Hola, Fernanda» · sin nombre, «Hola».
    static func saludo(_ nombre: String?) -> String {
        let first = ActividadesTexto.primerNombre(nombre)
        return first.isEmpty ? "Hola" : "Hola, \(first)"
    }

    private static let fechaLargaFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = ActividadesTexto.zona
        f.dateFormat = "EEEE d 'de' MMMM"
        return f
    }()

    /// «Viernes 2 de octubre». Contra el reloj de la app: quien llama pasa `Date()` y en el demo manda el día fijo.
    static func fechaLarga(_ date: Date) -> String {
        let texto = fechaLargaFormatter.string(from: NxClock.resolve(date)).replacingOccurrences(of: ".", with: "")
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    /// Hora programada de una actividad («16:00»), o nil si no trae.
    static func horaDe(_ iso: String?) -> String? {
        let h = ActividadesTexto.hora(iso)
        return h == "—" ? nil : h
    }

    /// Bajo la hora de «Después, hoy»: «Día 3» o la prioridad, corto.
    static func subHora(_ a: MyActivityItem) -> String {
        if let dia = a.periodo?.dia { return "Día \(dia)" }
        return String(CoreStatusUI.priority(a.prioridad).label.prefix(12))
    }

    /// Detalle de «Lo que sigue hoy»: lugar y tiempo, cada uno en su renglón (o el tipo).
    /// La fila los junta en uno con « · » («Biblioteca Central · 45 min»).
    static func detalleSiguiente(_ a: MyActivityItem) -> String {
        let partes = [lugar(a), planMinutos(a).map { ActividadesTexto.minutos($0) }].compactMap { $0 }
        let texto = partes.joined(separator: "\n")
        return texto.isEmpty ? CoreStatusUI.kind(a.coreKind, ticketTypeCustom: a.ticketTypeCustom) : texto
    }

    /// Columna de la hora en «Lo que sigue hoy»: «16:00», «Día 3» o «—».
    static func horaFila(_ a: MyActivityItem) -> String {
        if let hora = horaDe(a.fechaInicio) { return hora }
        if let dia = a.periodo?.dia { return "Día \(dia)" }
        return ""
    }

    /// Insignia de la pestaña Actividades: lo que falta por hacer; lo ya entregado espera a otra persona.
    static func pendientes(_ open: [MyActivityItem]) -> Int { open.filter { !yaEnviada($0) }.count }

    /// Tiempo planeado en minutos: `minutosPlan` del contrato B o, si no llega, el estimado.
    static func planMinutos(_ a: MyActivityItem) -> Double? {
        if let p = a.minutosPlan?.value, p > 0, p.isFinite { return p }
        if let e = a.tiempoEstimadoMin, e > 0 { return Double(e) }
        return nil
    }

    // MARK: Banda oscura de la actividad de ahora (canvas «App · Mi día», 28-10)

    /// «En curso · AN-0418», «En pausa · AN-0418», «Por iniciar · AN-0418» o «Sigue · …».
    static func etiquetaBanda(_ a: MyActivityItem) -> String {
        let estado: String
        if a.enPausa == true {
            estado = "En pausa"
        } else if a.enCurso == true {
            estado = "En curso"
        } else if ActividadesTexto.limpio(a.inicioRealAt) == nil && (a.minutosReales?.value ?? 0) <= 0 {
            estado = "Por iniciar"
        } else {
            estado = "Sigue"
        }
        return [estado, ActividadesTexto.limpio(a.anNumber)].compactMap { $0 }.joined(separator: " · ")
    }

    /// Segundos trabajados para el reloj grande. `minutosReales` llega calculado al momento de
    /// la consulta (`cargado`); con el reloj corriendo se le suma lo que pasó desde entonces.
    /// nil si todavía no hay nada trabajado.
    static func segundosTrabajados(_ a: MyActivityItem, cargado: Date, ahora: Date) -> Int? {
        let base: Int? = a.minutosReales?.value.flatMap { $0 > 0 && $0.isFinite ? Int($0 * 60) : nil }
        guard a.enCurso == true else { return base }
        return (base ?? 0) + max(0, Int(ahora.timeIntervalSince(cargado)))
    }

    /// «5:40:12».
    static func reloj(_ segundos: Int) -> String {
        let s = max(0, segundos)
        return "\(s / 3600):" + String(format: "%02d:%02d", (s % 3600) / 60, s % 60)
    }

    /// «Plan 7 h 30 min · entrega antes de las 17:00» (lo que haya de los dos).
    static func pieBanda(_ a: MyActivityItem) -> String? {
        let plan = planMinutos(a).map { "Plan \(ActividadesTexto.minutos($0))" }
        let compromiso = CoreActivityRules.horaCompromisoDe(
            fechaInicio: a.fechaInicio,
            fechaMaxima: a.fechaMaxima,
            conPeriodo: a.periodo != nil
        ).map { "entrega antes de las \($0)" }
        let texto = [plan, compromiso].compactMap { $0 }.joined(separator: " · ")
        guard !texto.isEmpty else { return nil }
        return texto.prefix(1).uppercased() + texto.dropFirst()
    }

    /// El botón principal de la banda, corto para que quepa a la mitad del ancho.
    static func etiquetaCorta(_ accion: Accion) -> String {
        switch accion.kind {
        case .iniciar: return "Iniciar"
        case .continuar: return accion.label
        case .corregir: return "Corregir"
        case .ver: return "Evidencias"
        case .reanudar, .repartir, .abrir: return accion.label
        }
    }

    /// Lo que aclara el mockup bajo el botón: terminar la actividad no toca la jornada.
    static func notaAccion(_ accion: Accion, actividad: MyActivityItem? = nil) -> String? {
        // Con la evidencia completa la actividad ya salió a revisión: se dice, no se pide nada más (igual que Android).
        if accion.kind == .ver { return "Ya la mandaste a revisión. Te avisamos cuando tu jefe la valide." }
        guard accion.label == "Terminar actividad" else { return nil }
        guard actividad?.deEscritorio == true else { return "Te pide la foto final. No toca tu jornada." }
        return actividad?.evidenceStatus == CoreEvidence.serviceSheetData
            ? "Falta el formulario. Terminas sin foto."
            : "Solo falta «Terminar», sin foto."
    }

    /// Pastilla de la banda: el semáforo («En tiempo», «Por vencer», «Atrasada») o nada.
    static func pastillaBanda(_ a: MyActivityItem) -> String? {
        ActividadesSemaforo.luz(a.semaforo)?.etiqueta
    }

    /// Avance del reloj contra el plan (0–1); nil sin plan.
    static func avancePlan(_ a: MyActivityItem, segundos: Int?) -> Double? {
        guard let plan = planMinutos(a) else { return nil }
        guard let s = segundos else { return 0 }
        return min(1, max(0, Double(s) / (plan * 60)))
    }
}
