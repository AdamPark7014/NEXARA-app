import SwiftUI

// Asistencias de Core — espejo de `ConsoleAttendanceScreen.kt` de Android (que a su vez
// copia `apps/web/app/(panels)/erp/asistencias/page.tsx`): pestañas subrayadas arriba con
// nombres cortos («Mi jornada» o «Equipo», «Comidas», «Horarios» y, solo dirección,
// «Trayectoria») como ÚNICA navegación interna (la cabecera fija son la barra y las pestañas) y, dentro de
// cada pestaña, el navegador de día «‹ Hoy · vie 4 dic ›» y el contenido, que se desplazan juntos.

enum AsistenciasTab: String, CaseIterable, Identifiable {
    /// Lo propio de quien además tiene gente a su cargo; quien solo checa lo ve en `equipo` («Hoy»).
    case mia
    case equipo
    /// La semana de quien solo checa (quien manda gente la abre desde «Ver historial»).
    case semana
    case comidas
    case horarios
    /// Guardias de fin de semana: quién tiene que venir y si llegó (Adam, 19-12-2026). Solo quien tiene equipo.
    case guardias
    /// Qué días no se laboran; dirección los cambia. Solo quien tiene equipo.
    case festivos
    case trayectoria

    var id: String { rawValue }
}

/// Una persona del equipo ya resuelta al día que se está viendo (`AttendancePersona`).
struct AttendanceDayRow: Identifiable {
    let member: AttendanceTeamMember
    let estado: AttendanceEstado
    let checkIn: String?
    let checkOut: String?
    let entryPunch: AttendancePunch?
    let exitPunch: AttendancePunch?
    /// Última foto de entrada / salida que sí trae archivo.
    let fotoEntrada: String?
    let fotoSalida: String?
    /// Falta justificada del día que se está viendo (solo si el estado es «Falta justificada»).
    let justification: AttendanceJustification?
    /// «Sin conexión», «Revisar: motivo», «Fuera de sitio · N m», «Cierre automático», «Corregida».
    let avisos: [AttendanceBadge]
    /// Correcciones de sus checadas del día.
    let correcciones: [AttendanceCorreccion]
    let isMe: Bool
    /// Sin checada pero con actividad en curso (pizarra).
    var trabajandoSinEntrada: Bool = false

    var id: Int { member.userId }

    /// Jornada abierta: corre contra el reloj; cerrada: entrada → salida.
    func elapsed(now: Date) -> TimeInterval {
        AttendanceClock.elapsed(from: checkIn, to: (estado == .presente || estado == .sinSalida) ? nil : checkOut, now: now)
    }
}

// MARK: – ViewModel

@MainActor
final class AttendanceVM: ObservableObject {
    @Published var tab: AsistenciasTab = .equipo
    /// Día elegido (`yyyy-MM-dd`, México). `nil` = hoy, y sigue siendo hoy aunque
    /// pase la medianoche con la pantalla abierta.
    @Published private(set) var fechaElegida: String?

    // Equipo
    @Published var members: [AttendanceTeamMember] = []
    @Published var teamLoading = false
    /// Ya contestó el servidor (con gente, sin gente o con error). Antes de eso no se puede decir «Nadie en tu equipo».
    @Published private(set) var equipoCargado = false
    @Published var teamError: String?
    /// Sin checada + actividad en curso (desde me/board).
    @Published private(set) var sinEntradaIds: Set<Int> = []

    // Correcciones del equipo (Adam, 20-12-2026): qué puede hacer quien mira lo dice el API
    // (`attendance/correccion/permisos`); `nil` = todavía no se sabe (no se pinta «Corregir»).
    @Published private(set) var permisosCorreccion: PermisosCorreccion?
    /// Cambia tras cada corrección para que las fichas abiertas vuelvan a leer «Cambios de este día».
    @Published private(set) var versionBitacora = 0
    /// «Listo: …» de la última corrección (snackbar).
    @Published var avisoCorreccion: String?
    private var pidiendoPermisos = false

    // Mi jornada
    @Published var current: AttendanceCurrent?
    @Published var myPunches: [AttendancePunch] = []
    @Published var daySummary: AttendanceDaySummary?
    @Published var mineError: String?
    /// Falló la lectura y no hay nada de ese día: no se puede decir «aún no registras tu entrada».
    var jornadaSinLeer: Bool { mineError != nil && myPunches.isEmpty && !isOpen }
    /// Todavía no contesta el servidor y no hay nada guardado: ni «aún no registras tu entrada» ni su botón.
    var jornadaPorSaber: Bool { !jornadaConsultada && myPunches.isEmpty && !isOpen }
    private var pestanaDecidida = false
    /// Ya se preguntó por la jornada (haya contestado o no). Antes de eso, «Sin entrada registrada» sería una suposición.
    @Published private(set) var jornadaConsultada = false
    /// Mi falta justificada del día que se ve (solo se pregunta si no checé entrada).
    @Published var miJustificacion: AttendanceJustification?
    @Published var checkInLoading = false
    @Published var checkInNotice: String?
    /// La línea de la checada es un error (rojo) y no una confirmación (verde).
    @Published var checkInNoticeIsError = false
    /// 422 del servidor: la checada no se registró. Va en un aviso, no como una
    /// línea más, porque es lo único que importa en ese momento (igual que Android).
    @Published var checkInBloqueo: String?
    /// «entrada» o «salida» que quedó en la cola del teléfono por falta de señal (`queued`): mientras la cola no se vacíe y el
    /// día no la refleje, el botón de esa checada se apaga para no encolar una segunda (Asistencia «Obra», 20-12-2026).
    @Published private(set) var checadaEnCola: String?

    // Trayectoria
    @Published var teamGps: [GpsTeamLocation] = []
    @Published var trajectory: [GpsTrajectoryPoint] = []
    @Published var trajectoryPunches: [AttendancePunch] = []
    @Published var trajectoryLoading = false
    @Published var trajectoryError: String?

    /// Inicio usa este mismo modelo y pinta las horas cerradas del día
    /// (`attendance/day`); Asistencias no las necesita y no las pide.
    private let cargaResumenDelDia: Bool
    /// El equipo ya se pidió alguna vez con `loadTeam` (Inicio no lo usa: lee solo las entradas de hoy con `loadTeamDeHoy` y no se
    /// recarga tras checar).
    private var equipoPedido = false
    /// El día de las entradas que leyó `loadTeamDeHoy`: un fallo deja lo que ya se veía solo si es de ese mismo día.
    private var diaDelEquipoDeHoy: String?

    init(cargaResumenDelDia: Bool = true) {
        self.cargaResumenDelDia = cargaResumenDelDia
    }

    private var user: SessionUser? { SessionStore.shared.currentUser }
    private var myId: Int? { user.flatMap { Int($0.id) } }

    var mode: AttendanceViewMode { AsistenciasAccess.mode(for: user) }
    var canRegisterSelf: Bool { mode.canRegisterSelf }
    var canManageTeam: Bool { mode.canManageTeam }
    /// «Trayectoria» (GPS del equipo y mi trayecto): solo dirección, como Android.
    var canSeeTrajectory: Bool { AsistenciasAccess.canSeeTrajectory(user) }
    /// «Mi trayecto» solo a quien checa y manda su GPS; dirección ve el equipo, no se rastrea.
    var canSeeOwnTrajectory: Bool { AsistenciasAccess.canSeeOwnTrajectory(user, checa: canRegisterSelf) }
    /// «Justificar falta»: solo Christian (y su equivalente); el API lo vuelve a exigir.
    var canJustifyAbsence: Bool { AsistenciasAccess.canJustify(user) }

    var dateString: String { fechaElegida ?? AttendanceClock.today() }
    var isToday: Bool { dateString == AttendanceClock.today() }

    /// Cambia el día que se ve; elegir hoy vuelve a «seguir a hoy».
    func setFecha(_ fecha: String) {
        let nueva: String? = fecha == AttendanceClock.today() ? nil : fecha
        guard nueva != fechaElegida else { return }
        fechaElegida = nueva
    }

    var tabs: [AsistenciasTab] {
        var lista: [AsistenciasTab] = canManageTeam && canRegisterSelf ? [.mia, .equipo] : [.equipo]
        if !canManageTeam && canRegisterSelf { lista.append(.semana) }
        lista.append(contentsOf: [.comidas, .horarios])
        if canManageTeam { lista.append(contentsOf: [.guardias, .festivos]) }
        if canSeeTrajectory { lista.append(.trayectoria) }
        return lista
    }

    /// Quien no ve equipo solo tiene su jornada en esta pestaña: se llama como lo que muestra. Nombres cortos
    /// (una palabra): con cuatro pestañas se reparten el ancho por igual y ninguna se corta.
    func title(for tab: AsistenciasTab) -> String {
        switch tab {
        case .mia: return "Mía"
        case .equipo: return canManageTeam ? "Equipo" : "Hoy"
        case .semana: return "Semana"
        case .comidas: return "Comidas"
        case .horarios: return canManageTeam ? "Horarios" : "Horario"
        case .guardias: return "Guardias"
        case .festivos: return "Festivos"
        case .trayectoria: return "Trayectoria"
        }
    }

    // MARK: Equipo derivado (`mapPersonas` de Android)

    var rows: [AttendanceDayRow] {
        let day = dateString
        let me = myId
        return members.map { member -> AttendanceDayRow in
            let entry = member.latest("entrada")
            let exit = member.latest("salida")
            let info = member.day(day)
            let falta = FaltasJustificadas.delDia(member.justificaciones, fecha: day)
            var estado: AttendanceEstado
            if info?.isOpen == true {
                estado = .presente
            } else if entry != nil && exit != nil {
                estado = .completo
            } else if entry != nil {
                estado = .presente
            } else if falta != nil {
                estado = .justificada
            } else {
                estado = .ausente
            }
            // Una jornada abierta de hace más de 24 h no está «En jornada»: es una salida sin registrar.
            if estado == .presente, AttendanceUx.esSinSalida(entrada: entry?.timestamp) {
                estado = .sinSalida
            }
            let fotoEntrada = member.punches.last { $0.isEntry && !$0.photoUrl.isEmpty }?.photoUrl
            let fotoSalida = member.punches.last { !$0.isEntry && !$0.photoUrl.isEmpty }?.photoUrl
            var vistos = Set<String>()
            let avisos = (AttendanceBadges.de(entry) + AttendanceBadges.de(exit)).filter { vistos.insert($0.texto).inserted }
            return AttendanceDayRow(
                member: member,
                estado: estado,
                checkIn: entry?.timestamp,
                checkOut: exit?.timestamp,
                entryPunch: entry,
                exitPunch: exit,
                fotoEntrada: fotoEntrada,
                fotoSalida: fotoSalida,
                justification: estado == .justificada ? falta : nil,
                avisos: avisos,
                correcciones: member.punches.flatMap { $0.correcciones },
                isMe: me != nil && me == member.userId,
                trabajandoSinEntrada: TrabajandoSinEntrada.etiqueta(
                    userId: member.userId,
                    estadoAusente: estado == .ausente,
                    ids: sinEntradaIds
                ) != nil
            )
        }
        .sorted { a, b in
            if a.isMe != b.isMe { return a.isMe }
            if a.estado.order != b.estado.order { return a.estado.order < b.estado.order }
            return a.member.displayName.lowercased() < b.member.displayName.lowercased()
        }
    }

    // MARK: Mi jornada derivada

    var isOpen: Bool { current?.isOpen == true }

    /// Hora de la última entrada de la jornada abierta (`AttendanceDay.lastEntryAt`).
    var lastEntryAt: String? {
        guard let raw = current?.raw else { return nil }
        let value = StockParse.str(raw["lastEntryAt"], raw["checkIn"])
        return value.isEmpty ? nil : value
    }

    /// Desde cuándo corre el cronómetro: la última entrada de la jornada o, si el
    /// API no la trae, la última checada de entrada del día.
    var inicioIso: String? {
        lastEntryAt ?? myPunches.filter { $0.isEntry }.max { $0.timestamp < $1.timestamp }?.timestamp
    }

    /// Hay entrada / salida en el día que se ve (Inicio siempre ve hoy).
    var hasEntryToday: Bool { myPunches.contains { $0.isEntry } }
    var hasExitToday: Bool { myPunches.contains { !$0.isEntry } }

    /// La jornada quedó abierta de otro día: hay que cerrarla antes de abrir otra.
    var openedOnAnotherDay: Bool {
        guard isOpen, let date = AttendanceClock.parse(lastEntryAt) else { return false }
        return !AttendanceClock.isToday(date)
    }

    /// El API contesta 400 a una segunda entrada del día: aquí se apaga antes.
    /// Solo se checa en el día de hoy (`puedeEntrada` / `puedeSalida` de Android).
    var canMarkEntry: Bool { isToday && !hasEntryToday && !isOpen }
    var canMarkExit: Bool { isToday && isOpen }

    /// La entrada / salida ya se mandó y espera señal: hasta que el día la muestre no se ofrece otra.
    var entradaEnCola: Bool { checadaEnCola == "entrada" && !hasEntryToday }
    var salidaEnCola: Bool { checadaEnCola == "salida" && isOpen }

    /// Mi falta justificada, solo si ese día no hay jornada ni entrada.
    var miFalta: AttendanceJustification? {
        (!isOpen && !hasEntryToday) ? miJustificacion : nil
    }

    /// Estado de mi jornada con los textos de Android.
    var statusLabel: String {
        if isOpen { return "Jornada en curso" }
        if hasEntryToday && hasExitToday { return "Jornada completada" }
        if miFalta != nil { return AttendanceEstado.justificada.label }
        return "Sin entrada registrada"
    }

    /// Minutos ya cerrados de hoy, en segundos (lo usa Inicio: su cronómetro suma lo abierto).
    var totalSecondsToday: TimeInterval {
        // Sin entrada ni jornada abierta no hay horas: un resumen viejo no cuenta.
        guard hasEntryToday || isOpen else { return 0 }
        return TimeInterval((daySummary?.totalMinutes ?? current?.totalMinutes ?? 0) * 60)
    }

    /// Recorrido para el mapa: entrada, puntos GPS y salida del día (como la web).
    var routePoints: [(lat: Double, lng: Double)] {
        var out: [(lat: Double, lng: Double)] = []
        if let entry = trajectoryPunches.first(where: { $0.isEntry })?.coords {
            out.append(entry)
        }
        for point in trajectory {
            if let lat = point.latitude, let lng = point.longitude { out.append((lat, lng)) }
        }
        if let exit = trajectoryPunches.last(where: { !$0.isEntry })?.coords {
            if let last = out.last, last.lat == exit.lat, last.lng == exit.lng { return out }
            out.append(exit)
        }
        return out
    }

    /// Puntos GPS del día con coordenadas (lo que traza «Ver recorrido en Maps» de Android).
    var trajectoryRoute: [(lat: Double, lng: Double)] {
        trajectory.compactMap { point in
            guard let lat = point.latitude, let lng = point.longitude else { return nil }
            return (lat, lng)
        }
    }

    // MARK: Carga

    /// Equipo del día. `initial` = carga visible (esqueleto y error a la vista);
    /// sin él es el refresco de fondo y un fallo no borra lo que ya se veía.
    func loadTeam(initial: Bool) async {
        guard canManageTeam else {
            members = []
            return
        }
        equipoPedido = true
        let fecha = dateString
        if initial {
            teamLoading = members.isEmpty
            teamError = nil
        }
        defer { teamLoading = false }
        do {
            let lista = try await AsistenciasRepository.shared.teamDay(
                date: fecha,
                companyWide: AsistenciasAccess.companyWide(user)
            )
            // Si mientras tanto se cambió de día, esta respuesta ya no sirve.
            guard fecha == dateString else { return }
            members = lista
            equipoCargado = true
            teamError = nil
            // «Equipo» sin nadie a cargo no dice nada: quien también checa abre en «Mía». Se decide una vez.
            if !pestanaDecidida {
                pestanaDecidida = true
                if tab == .equipo, canRegisterSelf, !rows.contains(where: { !$0.isMe }) { tab = .mia }
            }
            if let board = try? await CoreRepository.shared.teamBoard(desde: fecha, hasta: fecha) {
                sinEntradaIds = TrabajandoSinEntrada.ids(
                    board.users.map {
                        TrabajandoSinEntrada.BoardHint(
                            id: $0.id,
                            entradaHoyAt: $0.entradaHoyAt,
                            currentActivity: $0.currentActivity,
                            openActivities: $0.openActivities,
                            status: $0.status
                        )
                    }
                )
            }
            // Los permisos de corrección llegan aparte: el equipo ya se ve y la lista no espera.
            Task { await cargarPermisosCorreccion() }
        } catch {
            guard fecha == dateString else { return }
            if initial || members.isEmpty {
                members = []
                teamError = error.toUserMessage(fallback: "No se pudo cargar el equipo")
            }
        }
    }

    /// Inicio, «Asistencia de hoy»: solo las entradas de hoy del equipo, para sus cifras. Sin la pizarra ni los permisos de corrección,
    /// que son de la pantalla de Asistencia. Un fallo deja lo que ya se veía de ese día (con mala señal no se queda en blanco), nunca lo
    /// de ayer bajo el título «de hoy».
    func loadTeamDeHoy() async {
        guard canManageTeam else { return }
        let fecha = dateString
        guard let lista = try? await AsistenciasRepository.shared.teamDay(date: fecha, companyWide: AsistenciasAccess.companyWide(user)) else {
            if diaDelEquipoDeHoy != fecha { members = [] }
            return
        }
        guard fecha == dateString, !Task.isCancelled else { return }
        members = lista
        diaDelEquipoDeHoy = fecha
        equipoCargado = true
    }

    // MARK: Correcciones (poner o cambiar una checada, deshacer una salida, quitar una entrada)

    /// Qué correcciones puede hacer quien mira. Se pide una vez por pantalla. Un 403 (sin permiso) o un 404 (API de antes de
    /// las correcciones) dejan «ninguna»; cualquier otro fallo (sin señal, 5xx, sesión) se vuelve a intentar en la
    /// siguiente carga del equipo y mientras tanto no se pinta «Corregir».
    func cargarPermisosCorreccion() async {
        guard canManageTeam, permisosCorreccion == nil, !pidiendoPermisos else { return }
        pidiendoPermisos = true
        defer { pidiendoPermisos = false }
        do {
            permisosCorreccion = try await CorreccionAsistenciaRepository.shared.permisos()
        } catch let api as ApiError {
            if case .http(let codigo, _) = api, codigo == 403 || codigo == 404 {
                permisosCorreccion = PermisosCorreccion.ninguno
            }
        } catch {
            return
        }
    }

    /// Dirección también corrige su propia hora (el API lo deja solo a ella); los demás no se tocan a sí mismos.
    var corrigeLoPropio: Bool {
        user?.isSuperAdmin == true || CoreOrg.isCeo(user?.email)
    }

    /// Terminó una corrección: se dice el «Listo: …», se vuelve a leer el equipo y se refrescan las fichas abiertas.
    func correccionTerminada(_ aviso: String) async {
        avisoCorreccion = aviso
        versionBitacora += 1
        await loadTeam(initial: false)
    }

    /// Mi jornada del día que se ve: jornada abierta, checadas y, si no checé
    /// entrada, mi falta justificada. Un fallo deja lo que ya había.
    func loadMine() async {
        guard canRegisterSelf else { return }
        let fecha = dateString
        // Cancelada (se cambió de pestaña) no contestó nada: no cuenta como consultada ni como error.
        defer { if fecha == dateString, !Task.isCancelled { jornadaConsultada = true } }
        do {
            current = try await ConsoleRepository.shared.attendanceCurrentItem()
            let punches = try await AsistenciasRepository.shared.myPunches(date: fecha)
            guard fecha == dateString else { return }
            myPunches = punches
            if cargaResumenDelDia && fecha == AttendanceClock.today() {
                daySummary = try? await FieldOpsDayRepository.shared.attendanceDay(date: fecha)
            }
            mineError = nil
        } catch {
            guard !Task.isCancelled else { return }
            mineError = error.toUserMessage(fallback: "No se pudo leer tu jornada de hoy")
        }
        // Sin entrada ese día puede haber una falta justificada: solo entonces se pregunta.
        if !myPunches.contains(where: { $0.isEntry }) {
            if let lista = try? await AsistenciasRepository.shared.myJustifications(from: fecha, to: fecha),
               fecha == dateString {
                miJustificacion = FaltasJustificadas.delDia(lista, fecha: fecha)
            }
        } else {
            miJustificacion = nil
        }
        // La cola del teléfono ya se vació (se mandó, o se descartó): el botón vuelve a lo que diga el día.
        // Se lee de la cola, no de la memoria: así también se sabe después de cerrar y abrir la app.
        checadaEnCola = ChecadaEnCola.de(OfflineMutationQueue.shared.loadDeLaSesion(), hoy: AttendanceClock.today())
    }

    /// `POST attendance/justificaciones` del día que se ve y recarga del equipo.
    /// Devuelve el error legible o `nil`.
    func justifyAbsence(userId: Int, motivo: String) async -> String? {
        do {
            try await AsistenciasRepository.shared.justifyAbsence(
                userId: userId,
                fecha: dateString,
                motivo: FaltasJustificadas.motivoLimpio(motivo)
            )
            await loadTeam(initial: false)
            return nil
        } catch {
            return error.toUserMessage(fallback: "No se pudo justificar la falta")
        }
    }

    /// Quita una justificación puesta por error y recarga. Devuelve el error legible o `nil`.
    func quitarJustificacion(id: Int) async -> String? {
        do {
            try await AsistenciasRepository.shared.quitarJustificacion(id: id)
            await loadTeam(initial: false)
            return nil
        } catch {
            return error.toUserMessage(fallback: "No se pudo quitar la justificación")
        }
    }

    /// Uniforme de la foto de entrada (`nil` = sin revisar) y recarga. Devuelve el error legible o `nil`.
    func marcarUniforme(entradaId: Int, ok: Bool?) async -> String? {
        do {
            try await AsistenciasRepository.shared.marcarUniforme(entradaId: entradaId, ok: ok)
            await loadTeam(initial: false)
            return nil
        } catch {
            return error.toUserMessage(fallback: "No se pudo guardar el uniforme")
        }
    }

    /// GPS del equipo y mi trayecto del día (solo dirección).
    func loadTrajectory() async {
        guard canSeeTrajectory else { return }
        let fecha = dateString
        trajectoryLoading = true
        trajectoryError = nil
        defer { trajectoryLoading = false }
        // Como Android: si falla la lista del equipo se queda vacía; el error que se
        // dice es el del trayecto.
        let equipo = (try? await AsistenciasRepository.shared.gpsTeam()) ?? []
        do {
            let puntos = try await AsistenciasRepository.shared.gpsTrajectory(date: fecha)
            let checadas = (try? await AsistenciasRepository.shared.myPunches(date: fecha)) ?? []
            guard fecha == dateString else { return }
            teamGps = equipo
            trajectory = puntos
            trajectoryPunches = checadas
        } catch {
            guard fecha == dateString else { return }
            teamGps = equipo
            trajectory = []
            trajectoryPunches = []
            trajectoryError = error.toUserMessage(fallback: "No se pudo cargar trayectoria")
        }
    }

    /// Mi jornada y el equipo (pestaña «Equipo del día» / «Mi jornada»).
    func refresh(initial: Bool) async {
        await loadMine()
        await loadTeam(initial: initial)
    }

    // MARK: Checada

    /// Marca con foto (el API la exige). Devuelve `nil` si quedó registrada (o si el
    /// servidor la rechazó: eso se explica en el aviso «No se pudo checar»); si no,
    /// el mensaje para enseñarlo sin cerrar la cámara. `confirmada`: ya vio en la hoja de «Terminar
    /// mi jornada» qué se detiene; el servidor no la vuelve a frenar.
    func checkIn(_ type: String, photo: CapturedGeoPhoto, confirmada: Bool = false) async -> String? {
        checkInLoading = true
        checkInNotice = nil
        checkInNoticeIsError = false
        checkInBloqueo = nil
        defer { checkInLoading = false }
        var coords = photo.coords
        // Por qué no hubo coordenadas (solo se manda si faltan): el jefe lo lee como
        // «Sin ubicación: …» en vez de un «Sin ubicación» a secas.
        var falla: String?
        if coords == nil {
            // La cámara ya hizo la lectura de siempre al tomar la foto y salió vacía: ahora
            // la de máxima precisión y, si tampoco, el diagnóstico.
            let lectura = await DeviceLocation.shared.lecturaChecada(previaVacia: true)
            coords = lectura.coords
            falla = lectura.falla
        }
        do {
            let result = try await ConsoleRepository.shared.attendanceCheckInResult(
                type: type,
                lat: coords?.latitude,
                lng: coords?.longitude,
                accuracyM: coords?.accuracyM,
                // Se manda aunque sea true: el servidor la rechaza y avisa a sus jefes.
                mockLocation: coords?.mock == true,
                // De cuándo es la medición: el servidor no acepta una posición guardada
                // de hace media hora como si fuera de ahora.
                fixAgeMs: coords?.fixAgeMs,
                photoBase64: photo.dataUrl,
                ubicacionFalla: coords == nil ? falla : nil,
                confirmada: confirmada
            )
            // Con la ubicación apagada o sin permiso, el servidor deja registrado ese estado
            // con la checada: se recuerda para avisar «ENCENDIDA» cuando se arregle.
            EstadoUbicacionMonitor.shared.checadaRegistrada(falla: coords == nil ? falla : nil)
            if (result.raw["queued"] as? Bool) == true {
                checadaEnCola = type
                checkInNotice = TerminarJornadaRules.mensajeChecada(type, queued: true, message: result.message)
            } else {
                let base = TerminarJornadaRules.mensajeChecada(type, queued: false, message: result.message)
                let geo = AttendanceCheckInNota.notaGps(
                    hayCoords: coords != nil,
                    accuracyM: coords?.accuracyM,
                    mock: coords?.mock == true,
                    falla: falla
                )
                let gps: String
                if type == "entrada" {
                    gps = await encenderGps(checadaConUbicacion: coords != nil)
                } else {
                    gps = await apagarGps()
                }
                let avisos = AttendanceBadges.deRegistro(result.raw).map(\.texto)
                let aviso = avisos.isEmpty ? "" : " · " + avisos.joined(separator: " · ")
                checkInNotice = base + geo + gps + aviso
            }
            await loadMine()
            if equipoPedido { await loadTeam(initial: false) }
            return nil
        } catch {
            let mensaje = error.toUserMessage(fallback: "Error al registrar")
            var codigo: Int?
            if let api = error as? ApiError, case .http(let code, _) = api { codigo = code }
            // Ubicación simulada, posición vieja, viaje imposible, fuera de la app, fin de
            // semana sin guardia o festivo que no se labora: para quien está en la puerta todos significan «no se
            // registró». Van al mismo aviso; volver a disparar la foto no lo arregla.
            if ChecadaRechazo.esRechazo(codigo: codigo, mensaje: mensaje) {
                checkInBloqueo = mensaje.isEmpty ? ChecadaRechazo.mockMensaje : mensaje
                return nil
            }
            return mensaje
        }
    }

    func clearBloqueo() {
        checkInBloqueo = nil
    }

    /// Qué se detiene si sale ahora; nil si no se pudo leer (sin señal, por ejemplo).
    func riesgoSalida() async -> RiesgoSalida? {
        try? await ConsoleRepository.shared.riesgoSalida()
    }

    /// Dentro de los 10 minutos: la jornada vuelve a quedar abierta y el rastreo se reenciende.
    func deshacerSalida() async {
        checkInLoading = true
        checkInNotice = nil
        checkInNoticeIsError = false
        checkInBloqueo = nil
        defer { checkInLoading = false }
        do {
            let resultado = try await ConsoleRepository.shared.deshacerSalida()
            let gps = await encenderGps(checadaConUbicacion: false)
            checkInNotice = TerminarJornadaRules.mensajeDeshecha(resultado.noCumplidasRegresadas) + gps
            await loadMine()
            if equipoPedido { await loadTeam(initial: false) }
        } catch {
            checkInNotice = error.toUserMessage(fallback: "No se pudo deshacer tu salida")
            checkInNoticeIsError = true
        }
    }

    /// Entrada: consentimiento en el API + seguimiento. Sin permiso no se enciende nada.
    /// Si la checada llevó ubicación, el servidor ya guardó ese punto: el siguiente sale a los 30 min.
    private func encenderGps(checadaConUbicacion: Bool) async -> String {
        let tracker = ShiftGpsTracker.shared
        guard tracker.canTrack else { return " · sin permiso de ubicación: no se comparte el trayecto" }
        _ = try? await AsistenciasRepository.shared.setGpsConsent(true)
        if checadaConUbicacion { tracker.marcarPuntoEnviado() }
        tracker.start()
        return " · se toma tu ubicación cada 30 min (con la app abierta)"
    }

    /// Salida (o «Dejar de compartir»): se apagan el seguimiento y el consentimiento.
    private func apagarGps() async -> String {
        ShiftGpsTracker.shared.stop()
        _ = try? await AsistenciasRepository.shared.setGpsConsent(false)
        return " · se dejó de compartir tu ubicación"
    }

    /// «Activar ubicación» de Inicio, con la jornada abierta. `false` = está bloqueada y se activa en Ajustes.
    func activarGpsManual() async -> Bool {
        let tracker = ShiftGpsTracker.shared
        _ = await tracker.pedirPermisoYEsperar()
        guard tracker.isAuthorized else { return false }
        _ = await encenderGps(checadaConUbicacion: false)
        return true
    }

    /// «Dejar de compartir» del aviso de GPS de jornada.
    func detenerGpsManual() async {
        _ = await apagarGps()
    }
}

// MARK: – Pantalla

struct AttendanceView: View {
    /// Los avisos de comida abren `/erp/asistencias?tab=comidas`.
    var initialTab: String?
    /// «Terminar la actividad» de la hoja de salida.
    var onTerminarActividad: ((Int) -> Void)? = nil

    @StateObject private var vm = AttendanceVM(cargaResumenDelDia: false)
    @ObservedObject private var pedida = AsistenciasPestanaPedida.shared
    @State private var photoType: String?
    @State private var photo: CorePhotoItem?
    /// Checada que espera a que se resuelva el aviso de ubicación (permiso o ubicación apagada).
    @State private var tipoPendiente: String?
    @State private var avisoUbicacion: AvisoUbicacionChecada?
    /// La hoja «¿Cerrar tu jornada?» está abierta.
    @State private var preguntandoSalida = false
    @Environment(\.scenePhase) private var scenePhase

    /// El día que se ve, con «‹ ›» y el calendario: uno solo para las pestañas que dependen del día.
    @ViewBuilder
    private var selectorDia: some View {
        if !vm.isToday {
            AsistenciasSelectorFecha(fecha: vm.dateString, onFecha: { vm.setFecha($0) })
        }
    }

    /// Las pestañas que dependen del día que se ve.
    private var tieneDia: Bool {
        switch vm.tab {
        case .mia, .equipo, .comidas, .trayectoria: return true
        case .semana, .horarios, .guardias, .festivos: return false
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            // Los chips son la ÚNICA navegación interna. El día es siempre hoy: elegir otro es un botón chico junto a ellos y,
            // mientras se vea otro día, el navegador «‹ mar 22 dic ›» va arriba de la lista.
            HStack(spacing: 0) {
                NxUnderlineTabs(
                    tabs: vm.tabs.map { NxUnderlineTab(id: $0, title: vm.title(for: $0)) },
                    selection: $vm.tab
                )
                if tieneDia && vm.isToday {
                    AsistenciasBotonDia(fecha: vm.dateString, onFecha: { vm.setFecha($0) })
                        .padding(.trailing, NxSpacing.screenH - 5)
                }
            }

            content
                .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        // El fondo del Inicio nuevo (superficie con dos halos suaves): Asistencia habla el mismo lenguaje.
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NxFondoProfundo().ignoresSafeArea())
        .onAppear {
            applyInitialTab()
            consumirPestanaPedida()
        }
        .onChange(of: pedida.pendiente) { _, _ in consumirPestanaPedida() }
        .task { await ShiftGpsTracker.shared.resumeIfNeeded() }
        // Equipo: carga y refresco en vivo cada 15 s mientras la pestaña está a la vista.
        // Trayectoria: carga al entrar o al cambiar de día. Comidas se carga sola.
        .task(id: "\(vm.tab.rawValue)|\(vm.dateString)") {
            switch vm.tab {
            case .mia, .equipo:
                await vm.refresh(initial: true)
                while !Task.isCancelled {
                    try? await Task.sleep(nanoseconds: 15_000_000_000)
                    if Task.isCancelled { break }
                    await vm.refresh(initial: false)
                }
            case .trayectoria:
                await vm.loadTrajectory()
            case .semana, .comidas, .horarios, .guardias, .festivos:
                break
            }
        }
        // …y al volver a la app, sin esperar al siguiente tic.
        .onChange(of: scenePhase) { _, phase in
            if phase == .active && (vm.tab == .equipo || vm.tab == .mia) {
                Task { await vm.refresh(initial: false) }
            }
        }
        .fullScreenCover(isPresented: Binding(
            get: { photoType != nil },
            set: { if !$0 { photoType = nil } }
        )) {
            GeoPhotoCaptureView(
                title: photoType == "salida" ? "Tu foto de fin de jornada" : "Tu foto de entrada",
                confirmLabel: photoType == "salida" ? "Terminar jornada" : "Registrar entrada",
                requireLocation: false,
                onConfirm: { captured in
                    let type = photoType ?? "entrada"
                    let failure = await vm.checkIn(type, photo: captured, confirmada: type == "salida")
                    if failure == nil { photoType = nil }
                    return failure
                },
                onCancel: { photoType = nil }
            )
        }
        .fullScreenCover(item: $photo) { item in
            CorePhotoViewer(item: item)
        }
        .avisoUbicacionChecada($avisoUbicacion) {
            let tipo = tipoPendiente
            tipoPendiente = nil
            photoType = tipo
        }
        .alert(
            "No se pudo registrar",
            isPresented: Binding(
                get: { vm.checkInBloqueo != nil },
                set: { if !$0 { vm.clearBloqueo() } }
            ),
            presenting: vm.checkInBloqueo
        ) { _ in
            Button("Entendido", role: .cancel) { vm.clearBloqueo() }
        } message: { mensaje in
            Text(mensaje + "\n\n" + ChecadaRechazo.ayuda(mensaje))
        }
        // «Tu salida»: el mapa con tu punto, entrada / salida / trabajadas y lo que se detiene si sigues.
        .asistenciaTuSalidaHoja(
            isPresented: $preguntandoSalida,
            vm: vm,
            onTerminarActividad: onTerminarActividad,
            onConfirmar: { marcar("salida") }
        )
        // «Listo: entrada de … puesta a las 08:05.» tras corregir la asistencia de alguien del equipo.
        .avisoSnackbar($vm.avisoCorreccion)
    }

    /// La salida pregunta antes qué se detiene («Tu salida»); la entrada va directo a la foto.
    private func pedirMarca(_ tipo: String) {
        if tipo == "salida" {
            preguntandoSalida = true
        } else {
            marcar(tipo)
        }
    }

    /// Antes de la foto de la checada: permiso y ubicación encendida (ver `AvisoUbicacionChecada`).
    private func marcar(_ tipo: String) {
        Task { @MainActor in
            if let aviso = await AvisoUbicacionChecada.revisar() {
                tipoPendiente = tipo
                avisoUbicacion = aviso
            } else {
                photoType = tipo
            }
        }
    }

    private func applyInitialTab() {
        guard let initialTab, let tab = AsistenciasTab(rawValue: initialTab) else { return }
        if vm.tabs.contains(tab) { vm.tab = tab }
    }

    private func consumirPestanaPedida() {
        guard let tab = pedida.consumir() else { return }
        if vm.tabs.contains(tab) { vm.tab = tab }
    }

    @ViewBuilder
    private var content: some View {
        switch vm.tab {
        case .semana:
            AsistenciaHistorialView()
        case .mia, .equipo:
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    selectorDia
                    AsistenciasEquipoTab(
                        vm: vm,
                        onMark: pedirMarca,
                        onPhoto: { photo = $0 }
                    )
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.xs)
                .padding(.bottom, NxSpacing.screenH)
            }
            .nxRecargable { await vm.refresh(initial: false) }
        case .comidas:
            ComidasView(
                fecha: AttendanceClock.date(fromDay: vm.dateString),
                encabezado: AnyView(selectorDia)
            )
        case .horarios:
            HorariosView(checa: vm.canRegisterSelf, gestiona: vm.canManageTeam)
        case .guardias:
            GuardiasView()
        case .festivos:
            CalendarioFestivosView()
        case .trayectoria:
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    selectorDia
                    AsistenciasTrayectoriaSection(
                        vm: vm,
                        miTrayecto: vm.canSeeOwnTrajectory
                    )
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.xs)
                .padding(.bottom, NxSpacing.screenH)
            }
        }
    }
}

// MARK: – Navegador de día

/// El día que se está viendo: el navegador de periodo ÚNICO «‹ Hoy · vie 4 dic ›» (`NxPeriodNavigator`) con flechas
/// de 44. La flecha de adelante, apagada en hoy, queda visible en gris y dice por qué (no hay asistencia del
/// futuro). Tocar el día abre el calendario en una hoja (`NxSheet`), sin días futuros.
struct AsistenciasSelectorFecha: View {
    let fecha: String
    let onFecha: (String) -> Void

    @State private var abierto = false

    private var hoy: String { AttendanceClock.today() }
    private var esHoy: Bool { fecha == hoy }

    /// Un día antes o después de `fecha`; no pasa de hoy.
    private func mover(_ dias: Int) {
        guard let base = AttendanceClock.date(fromDay: fecha),
              let nueva = AttendanceClock.calendar.date(byAdding: .day, value: dias, to: base) else { return }
        let texto = AttendanceClock.dayString(nueva)
        if texto <= hoy { onFecha(texto) }
    }

    var body: some View {
        VStack(spacing: 0) {
        ZStack {
            NxPeriodNavigator(
                titulo: AttendanceClock.etiquetaCorta(fecha, esHoy: esHoy),
                puedeIrAtras: true,
                puedeIrAdelante: !esHoy,
                motivoAdelante: "Hoy es el último día",
                elegible: true,
                onAtras: { mover(-1) },
                onAdelante: { mover(1) }
            )
            // Tocar el día (entre las dos flechas) abre el calendario.
            HStack(spacing: 0) {
                Color.clear.frame(width: NxMetrics.minTap).allowsHitTesting(false)
                Button {
                    abierto = true
                } label: {
                    Color.clear.contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Elegir otro día")
                Color.clear.frame(width: NxMetrics.minTap).allowsHitTesting(false)
            }
        }
        .frame(maxWidth: .infinity)
            // «Volver a hoy» solo cuando se ve otro día (paridad Android ronda 4).
            if !esHoy {
                Button {
                    NxHaptics.tick()
                    onFecha(hoy)
                } label: {
                    Label("Volver a hoy", systemImage: "arrow.uturn.forward")
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .padding(.horizontal, 12)
                        .frame(height: 28)
                        .background(NxColors.brandSoft, in: Capsule())
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("asistencias-volver-a-hoy")
            }
        }
        .sheet(isPresented: $abierto) {
            // Sin días futuros: no hay asistencia del futuro.
            NxHojaCuando(
                titulo: "Elegir día",
                dia: fecha,
                hora: nil,
                hasta: AttendanceClock.dayString(NxClock.now),
                onCancelar: { abierto = false },
                onListo: { dia, _ in
                    abierto = false
                    onFecha(dia)
                }
            )
        }
    }
}

/// El botón chico del calendario, junto a los chips: ver otro día sin gastar un renglón mientras se ve hoy.
struct AsistenciasBotonDia: View {
    let fecha: String
    let onFecha: (String) -> Void

    @State private var abierto = false

    var body: some View {
        Button {
            NxHaptics.tick()
            abierto = true
        } label: {
            Image(systemName: "calendar")
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(NxColors.fg2)
                .frame(width: NxMetrics.chipHeight, height: NxMetrics.chipHeight)
                .background(NxColors.card, in: Circle())
                .overlay(Circle().strokeBorder(NxColors.border, lineWidth: 1))
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Ver otro día")
        .accessibilityIdentifier("asistencias-otro-dia")
        .sheet(isPresented: $abierto) {
            // Sin días futuros: no hay asistencia del futuro.
            NxHojaCuando(
                titulo: "Elegir día",
                dia: fecha,
                hora: nil,
                hasta: AttendanceClock.dayString(NxClock.now),
                onCancelar: { abierto = false },
                onListo: { dia, _ in
                    abierto = false
                    onFecha(dia)
                }
            )
        }
    }
}
