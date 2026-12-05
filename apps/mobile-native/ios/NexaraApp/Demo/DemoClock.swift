import Foundation

/// Reloj del demo. El demo vive en una MAÑANA FIJA: hoy (día de México) a las 09:41. Así las entradas son
/// 08:5x, las actividades de hoy caen dentro de la jornada, las juntas no se empalman y ninguna pantalla se
/// contradice con otra, sin importar a qué hora se abra la app (la revisión del 04-12 vio «Entraste 00:02»
/// porque el demo colgaba de la hora real del teléfono).
///
/// Tres casos:
/// - Pruebas de interfaz y capturas (`NEXARA_DEMO_RELOJ=fijo` en el entorno de lanzamiento): reloj CONGELADO,
///   `now` es siempre 09:41:00 y los cronómetros no avanzan, para que las capturas salgan iguales.
/// - Botón «Explorar con datos de muestra»: el reloj arranca a las 09:41 y corre normal.
/// - Pruebas unitarias o cualquier lanzamiento con `-NEXARA_DEMO 1` SIN `NEXARA_DEMO_RELOJ`: NO hay reloj
///   virtual; `now` es el real y el demo cuelga de él como antes. Así las pruebas que pasan fechas fijas a las
///   reglas (y `NxClock.resolve`) se comportan igual que fuera del demo.
///
/// El día es el de hoy en México (no un día fijo) porque `AttendanceClock.today()` y otras reglas leen la
/// fecha real: así «hoy» coincide en toda la app.
///
/// Todas las horas se calculan contra el instante de referencia (`DemoStore.epoch`, que es este ancla) y se
/// escriben en la zona de México (`NxFormat.zone`), no en la del teléfono.
enum DemoClock {
    /// Hora del ancla (zona de México).
    static let horaDeAncla = (hora: 9, minuto: 41)

    private static let lock = NSLock()
    private static var ancla: Date = calcularAncla()
    private static var arranque = Date()
    private static var congelado = false

    /// `NEXARA_DEMO_RELOJ=fijo`: lo pone el lanzamiento de las pruebas de interfaz y las capturas.
    static var relojFijoPedido: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_RELOJ"]?.lowercased() == "fijo"
    }

    /// ¿El demo usa el reloj virtual de las 09:41? No en pruebas unitarias ni en un `-NEXARA_DEMO 1` sin
    /// `NEXARA_DEMO_RELOJ` (ver arriba).
    static var esVirtual: Bool {
        !DemoMode.launchRequested || relojFijoPedido
    }

    /// Calcula «hoy 09:41» en México.
    private static func calcularAncla() -> Date {
        let calendario = NxFormat.calendar
        return calendario.date(
            bySettingHour: horaDeAncla.hora,
            minute: horaDeAncla.minuto,
            second: 0,
            of: diaDeAncla()
        ) ?? Date()
    }

    /// Con el reloj congelado y `NEXARA_DEMO_DIA=AAAA-MM-DD` (capturas de paridad y de tienda), el «hoy» del demo es ese
    /// día —un día hábil, no el sábado en que corra el CI—; sin la variable o con una fecha ilegible, es el día real.
    private static func diaDeAncla() -> Date {
        guard relojFijoPedido,
              let texto = ProcessInfo.processInfo.environment["NEXARA_DEMO_DIA"],
              let dia = date(fromDay: texto) else { return Date() }
        return dia
    }

    /// Vuelve a empezar (entrada al demo). Devuelve el instante de referencia, que es el `epoch` del demo:
    /// «hoy 09:41» con reloj virtual, o el instante real si el demo no lo usa.
    @discardableResult
    static func reiniciar() -> Date {
        lock.lock()
        defer { lock.unlock() }
        arranque = Date()
        if esVirtual {
            ancla = calcularAncla()
            congelado = relojFijoPedido
        } else {
            ancla = arranque
            congelado = false
        }
        return ancla
    }

    /// «Ahora» del demo: las 09:41 (congelado), las 09:41 más lo que ha corrido desde que se entró, o el
    /// reloj real si el demo no usa reloj virtual.
    static var now: Date {
        lock.lock()
        defer { lock.unlock() }
        if !esVirtual { return Date() }
        return congelado ? ancla : ancla.addingTimeInterval(Date().timeIntervalSince(arranque))
    }

    private static let isoFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        formatter.timeZone = NxFormat.zone
        return formatter
    }()

    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = NxFormat.zone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    /// ISO-8601 con fracción y con el huso de México (`2026-12-04T08:52:00.000-06:00`).
    static func iso(_ date: Date) -> String {
        isoFormatter.string(from: date)
    }

    /// `AAAA-MM-DD` en México.
    static func day(_ date: Date) -> String {
        dayFormatter.string(from: date)
    }

    /// `AAAA-MM-DD` de un día que ya viene como texto, a la fecha correspondiente (mediodía en México).
    static func date(fromDay text: String) -> Date? {
        guard let parsed = dayFormatter.date(from: String(text.prefix(10))) else { return nil }
        return NxFormat.calendar.date(byAdding: .hour, value: 12, to: parsed)
    }

    /// Medianoche en México de un día `AAAA-MM-DD`.
    static func startOfDay(_ text: String) -> Date? {
        guard let parsed = dayFormatter.date(from: String(text.prefix(10))) else { return nil }
        return NxFormat.calendar.startOfDay(for: parsed)
    }

    /// Minutos entre dos instantes, nunca negativos.
    static func minutes(from start: Date, to end: Date) -> Int {
        max(0, Int(end.timeIntervalSince(start) / 60))
    }

    /// Número de días (inclusive) entre dos textos `AAAA-MM-DD`; 1 si no se entienden.
    static func daysBetween(_ from: String, _ to: String) -> Int {
        guard let start = dayFormatter.date(from: String(from.prefix(10))),
              let end = dayFormatter.date(from: String(to.prefix(10))) else { return 1 }
        let days = NxFormat.calendar.dateComponents([.day], from: start, to: end).day ?? 0
        return max(1, days + 1)
    }
}
