import Foundation

typealias DemoJSON = [String: Any]

/// Evita el «heterogeneous collection literal» de Swift: un diccionario escrito como
/// argumento de esta función ya tiene tipo `[String: Any]`.
@inline(__always)
func dj(_ value: DemoJSON) -> DemoJSON { value }

/// Evidencia de una actividad (lo que sube quien la ejecuta).
struct DemoEvidenceState {
    var status = "ENTRY_PHOTO"
    var entryPhoto = ""
    var entryAt: Date?
    var photos: [String] = []
    var photosAt: Date?
    var sheet: [String: String] = [:]
    var sheetAt: Date?
    var exitPhoto = ""
    var exitAt: Date?
    /// Vacío · `APPROVED` · `REJECTED`
    var reviewStatus = ""
    var reviewNotes = ""
    var rejectedSteps: [String] = []
}

/// Revisión de una evidencia por su superior.
struct DemoReview {
    var decision: String
    var notes: String
    var rating: Int
    var at: Date
    var steps: [String]
}

/// Estado en memoria del modo demostración. Todo lo que el usuario «hace» en la demo
/// (checar, mandar un mensaje, iniciar una actividad, aprobar un viático) se guarda aquí y
/// se ve en las siguientes lecturas; se borra al salir del demo. Nada llega a un servidor.
///
/// Es una clase con candado (no un actor) para poder reiniciarse desde código síncrono
/// (`DemoMode.activate`) y para que `DemoBackend.handle` resuelva cada petición de una
/// sola vez, sin puntos de suspensión a medias.
final class DemoStore: @unchecked Sendable {
    static let shared = DemoStore()

    let lock = NSLock()

    /// Instante de referencia del demo (hoy 09:41 de México, ver `DemoClock`): las horas de los datos son
    /// relativas a él y es también el «ahora» de toda la app mientras dura el demo.
    var epoch = DemoClock.now
    /// Qué vuelta del demo es. Con el reloj en las 09:41, `epoch` es el mismo en todas las de un día.
    private(set) var vuelta = 0

    // Asistencia propia
    var myEntry: Date?
    var myExit: Date?
    var myEntryPhoto = ""
    var myExitPhoto = ""
    var gpsConsent = false

    // Comida propia
    var lunchOut: Date?
    var lunchIn: Date?
    var lunchOutPhoto = ""
    var lunchInPhoto = ""
    var lunchReviews: [Int: String] = [:]

    // Actividades
    var startedAt: [Int: Date] = [:]
    var openOrder: [Int] = DemoData.myOpenIds
    var reorderNote: [Int: String] = [:]
    var evidence: [Int: DemoEvidenceState] = [:]
    var reviews: [String: DemoReview] = [:]
    var extraActivities: [DemoActivity] = []
    var nextActivityId = 5200
    /// Complejidad elegida y sugerida de las actividades creadas en esta sesión.
    var complejidadCreada: [Int: DemoComplejidad] = [:]
    /// Sistema de las actividades creadas en esta sesión (`Cámaras (CCTV)` u `Otro: <texto>`).
    var sistemaCreado: [Int: String] = [:]
    /// Formatos ya aplicados, por `clave`: dos toques no duplican (como la API).
    var formatoAplicaciones: [String: DemoJSON] = [:]
    /// Reloj por sesiones: pausas abiertas y desde cuándo corre cada reloj reanudado.
    var pausas: [Int: DemoPausa] = [:]
    var sesionDesde: [Int: Date] = [:]
    /// Trayecto (ida al sitio y regreso a la oficina) de mis actividades, en orden de salida.
    var trayectos: [DemoTrayecto] = []
    var nextTrayectoId = 7700
    /// Actividades cuyo reloj se detuvo al registrar la salida (se reabren si se deshace).
    var pausadasPorSalida: [Int] = []

    /// Días festivos que se marcaron en la sesión, por fecha.
    var festivosMarcados: [String: DemoJSON] = [:]

    // Escáner de almacén y herramientas
    var stockAjustes: [Int: Double] = [:]
    var stockAltas: [String: DemoJSON] = [:]
    /// Mínimo cambiado en la sesión, por id de existencia.
    var stockMinimos: [Int: Double] = [:]
    /// Uniforme revisado por id de entrada (`attendance/:id/uniforme`); sin llave = sin revisar.
    var uniformes: [Int: Bool] = [:]
    /// Código de barras ligado en la sesión → id de la semilla.
    var stockCodigos: [String: Int] = [:]
    var prestamosHerramienta: [Int: String] = [:]

    // Chat
    var messageDates: [Int: Date] = [:]
    var messages: [Int: [DemoJSON]] = [:]
    var channelUnread: [Int: Int] = [:]
    var channelTopic: [Int: String] = [:]
    var channelMuted: Set<Int> = []
    var extraChannels: [DemoChannelSeed] = []
    var removedChannels: Set<Int> = []
    /// Quién está en cada conversación, si ya se agregó o quitó a alguien; sin entrada, los de siempre.
    var channelMemberIds: [Int: [Int]] = [:]
    var nextMessageId = 8000
    var nextChannelId = 300

    // Notificaciones
    var notifRead: Set<Int> = []
    var notifRemoved: Set<Int> = []

    // Viáticos
    var viaticos: [DemoJSON] = []
    var nextViaticoId = 9000

    // Clientes
    var extraClients: [DemoClient] = []
    var nextClientId = 3200

    // Vehículos
    var vehicleAssigned = true
    var vehicleRequests: [DemoJSON] = []

    // Perfil
    var profileFields: [String: String] = DemoStore.defaultProfileFields

    private init() {
        seed()
    }

    /// Vuelve a empezar: datos frescos y un nuevo instante de referencia.
    func reset() {
        lock.lock()
        defer { lock.unlock() }
        seed()
    }

    /// Solo se llama con el candado tomado (o desde `init`).
    private func seed() {
        vuelta += 1
        epoch = DemoClock.reiniciar()
        // La persona de la demo ya entró hoy (jornada abierta): ver `entradaInicial()` en DemoFixtures+Attendance.
        myEntry = entradaInicial()
        myExit = nil
        myEntryPhoto = ""
        myExitPhoto = ""
        gpsConsent = false
        lunchOut = nil
        lunchIn = nil
        lunchOutPhoto = ""
        lunchInPhoto = ""
        lunchReviews = [:]
        startedAt = [:]
        openOrder = DemoData.myOpenIds
        reorderNote = [:]
        evidence = [:]
        reviews = [:]
        extraActivities = []
        nextActivityId = 5200
        complejidadCreada = [:]
        sistemaCreado = [:]
        formatoAplicaciones = [:]
        pausas = [:]
        sesionDesde = [:]
        trayectos = []
        nextTrayectoId = 7700
        pausadasPorSalida = []
        festivosMarcados = [:]
        stockAjustes = [:]
        stockAltas = [:]
        stockMinimos = [:]
        uniformes = [:]
        stockCodigos = [:]
        prestamosHerramienta = [:]
        messages = [:]
        channelUnread = [:]
        channelTopic = [:]
        channelMuted = []
        extraChannels = []
        removedChannels = []
        channelMemberIds = [:]
        nextMessageId = 8000
        nextChannelId = 300
        notifRead = []
        notifRemoved = []
        viaticos = []
        nextViaticoId = 9000
        extraClients = []
        nextClientId = 3200
        vehicleAssigned = true
        vehicleRequests = []
        profileFields = DemoStore.defaultProfileFields
        messageDates = [:]

        for channel in DemoData.chatChannels {
            channelUnread[channel.id] = channel.unread
            var seeded: [DemoJSON] = []
            for message in DemoData.chatSeed(channel.id) {
                seeded.append(chatMessage(seed: message, channelId: channel.id))
            }
            messages[channel.id] = seeded
        }
        seedReactions()
        seedChatV2()
        viaticos = seedViaticos()
    }

    // MARK: Utilidades de tiempo (relativas al epoch)

    /// Instante `minutes` minutos respecto a la entrada al demo (negativo = pasado).
    func at(_ minutes: Int) -> Date {
        epoch.addingTimeInterval(TimeInterval(minutes) * 60)
    }

    func iso(_ minutes: Int) -> String {
        DemoClock.iso(at(minutes))
    }

    /// `at(minutes)` acomodado a la jornada de NEXARA (10:00–18:00, hora del teléfono). Lo
    /// que caería después de las 18:00 pasa a la mañana siguiente (desde las 10:00, en el
    /// mismo orden) y lo que caería antes de las 9:00, a la tarde anterior. Solo para horas
    /// de plan y de asignación, que se leen como hora del día: según a qué hora se abriera el
    /// demo salían actividades «para hoy» a las 19:46 o creadas a las 04:31.
    func atEnJornada(_ minutes: Int) -> Date {
        let fecha = at(minutes)
        let calendario = NxFormat.calendar
        let inicioDelDia = calendario.startOfDay(for: fecha)
        let minuto = calendario.component(.hour, from: fecha) * 60 + calendario.component(.minute, from: fecha)
        if minuto >= 18 * 60 {
            // Si el demo se abrió con jornada por delante, lo de «más tarde hoy» se aprieta
            // antes de las 18:00 (17:30–17:55, en el mismo orden); si ya es tarde, va a la
            // mañana siguiente.
            let minutoDeEntrada = calendario.component(.hour, from: epoch) * 60 + calendario.component(.minute, from: epoch)
            if calendario.isDate(fecha, inSameDayAs: epoch), minutoDeEntrada < 17 * 60 + 15 {
                let extra = min((minuto - 18 * 60) / 8, 25)
                return inicioDelDia.addingTimeInterval(TimeInterval(17 * 60 + 30 + extra) * 60)
            }
            let extra = (minuto - 18 * 60) / 3
            return inicioDelDia.addingTimeInterval(TimeInterval(24 * 60 + 10 * 60 + extra) * 60)
        }
        if minuto < 9 * 60 {
            return inicioDelDia.addingTimeInterval(TimeInterval(-7 * 60 + minuto / 9) * 60)
        }
        return fecha
    }

    func isoEnJornada(_ minutes: Int) -> String {
        DemoClock.iso(atEnJornada(minutes))
    }

    /// Inicio de plan: lo ya empezado conserva su hora real; lo que viene, dentro de la jornada.
    func isoPlan(_ minutes: Int) -> String {
        minutes > 0 ? isoEnJornada(minutes) : iso(minutes)
    }

    func isoOrNull(_ minutes: Int?) -> Any {
        if let minutes { return iso(minutes) }
        return NSNull()
    }

    func isoOrNull(_ date: Date?) -> Any {
        if let date { return DemoClock.iso(date) }
        return NSNull()
    }

    /// Minutos transcurridos desde la entrada al demo.
    func elapsedMinutes(now: Date) -> Int {
        DemoClock.minutes(from: epoch, to: now)
    }

    /// Hora de checada de un compañero HOY: nunca antes de las 00:01 ni después de «hace medio minuto».
    func todayTime(minutesAgo: Int) -> Date {
        let startOfDay = NxFormat.calendar.startOfDay(for: epoch)
        let wanted = epoch.addingTimeInterval(-TimeInterval(minutesAgo) * 60)
        let earliest = startOfDay.addingTimeInterval(120)
        let latest = epoch.addingTimeInterval(-30)
        return min(max(wanted, earliest), max(latest, earliest))
    }
}
