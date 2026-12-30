import SwiftUI

// Piezas del detalle de actividad v2, espejo de `ActivityDetailParts.kt` de Android:
// cabecera con chips planos y título grande, tarjeta del sitio, tira de datos, nota
// suave, lista de pasos de evidencia, el dock inferior fijo y el aviso tipo snackbar.
// Medidas, pesos y colores = los de Android (`NxColors`).

// MARK: - Formato en hora de México

/// Fechas y horas del detalle SIEMPRE en America/Mexico_City (no en la zona del
/// teléfono), en 24 h y con el formato único de las apps (`NxFormat`): «2 dic», con año solo
/// si no es el actual, y «mié 2 dic, 16:42».
enum ActivityDetailFormat {
    static let mexico = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = mexico
        return c
    }()

    private static let isoFractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoPlain: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    /// Sin zona: hora local de México (Android `LocalDateTime.parse(...).atZone(zone)`).
    private static let localFormatters: [DateFormatter] = [
        "yyyy-MM-dd'T'HH:mm:ss.SSS",
        "yyyy-MM-dd'T'HH:mm:ss",
        "yyyy-MM-dd'T'HH:mm",
        "yyyy-MM-dd",
    ].map { pattern in
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = mexico
        f.dateFormat = pattern
        return f
    }

    static func parse(_ raw: String?) -> Date? {
        let text = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text != "null" else { return nil }
        if let date = isoFractional.date(from: text) ?? isoPlain.date(from: text) { return date }
        for formatter in localFormatters {
            if let date = formatter.date(from: text) { return date }
        }
        return nil
    }

    private static func two(_ value: Int) -> String { value < 10 ? "0\(value)" : "\(value)" }

    /// «09:30».
    static func clock(_ date: Date) -> String {
        let p = calendar.dateComponents([.hour, .minute], from: date)
        return "\(two(p.hour ?? 0)):\(two(p.minute ?? 0))"
    }

    /// «09:30»; «—» si no hay hora legible (Android `formatClock`).
    static func clock(_ raw: String?) -> String {
        guard let date = parse(raw) else { return "—" }
        return clock(date)
    }

    /// «2 dic» y, solo si no es el año en curso, «12 abr 1988» (`NxFormat.day`).
    static func day(_ date: Date, now: Date = NxClock.now) -> String {
        NxFormat.day(date, now: now)
    }

    /// «lun 14 sep, 09:30» (con año solo si no es el actual); `nil` sin fecha.
    static func when(_ raw: String?, now: Date = NxClock.now) -> String? {
        guard let date = parse(raw) else { return nil }
        return "\(NxFormat.shortDay(date, now: now)), \(NxFormat.time(date))"
    }

    /// «14 sep, 09:30» (con año solo si no es el actual); `nil` sin fecha.
    static func full(_ raw: String?, now: Date = NxClock.now) -> String? {
        guard let date = parse(raw) else { return nil }
        return NxFormat.dayTime(date, now: now)
    }

    /// «26 sep»: «—» sin fecha; lo que no se entiende, tal cual.
    static func date(_ raw: String?, now: Date = NxClock.now) -> String {
        let text = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text != "null" else { return "—" }
        guard let fecha = parse(text) else { return text }
        return day(fecha, now: now)
    }

    /// «26 sep, 14:30» (`NxFormat.dayTime`).
    static func dateTime(_ raw: String?, now: Date = NxClock.now) -> String {
        let text = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty, text != "null" else { return "—" }
        if text.count <= 10 { return date(text, now: now) }
        guard let fecha = parse(text) else { return text }
        return NxFormat.dayTime(fecha, now: now)
    }

    /// «45 min», «2 h», «2 h 30 min»; «—» sin dato (Android `formatMinutes`).
    static func minutes(_ value: Double?) -> String {
        guard let value, value.isFinite, value > 0 else { return "—" }
        let total = Int(value.rounded())
        let h = total / 60
        let m = total % 60
        if h <= 0 { return "\(m) min" }
        if m == 0 { return "\(h) h" }
        return "\(h) h \(m) min"
    }

    /// «ahora», «hace 12 min», «en 3 h», «hace 2 d» (con espacio antes de la unidad). Solo para
    /// donde aporte; los eventos del historial llevan la hora exacta.
    static func relative(_ raw: String?, now: Date = NxClock.now) -> String {
        guard let fecha = parse(raw) else { return "" }
        let diff = now.timeIntervalSince(fecha)
        let mins = Int((abs(diff) / 60).rounded())
        if mins < 2 { return "ahora" }
        func fmt(_ v: String) -> String { diff < 0 ? "en \(v)" : "hace \(v)" }
        if mins < 60 { return fmt("\(mins) min") }
        let hrs = Int((Double(mins) / 60).rounded())
        if hrs < 24 { return fmt("\(hrs) h") }
        return fmt("\(Int((Double(hrs) / 24).rounded())) d")
    }

    /// Fecha y hora de México → ISO-8601 UTC para el API.
    static func isoString(_ date: Date) -> String { isoFractional.string(from: date) }
}

// MARK: - Reglas de pantalla

/// Reglas de la cabecera, el aviso de cancelada y la línea de tiempo
/// (`CoreActivityRules`, `ActivitySemaforo` y `ActivitySuperiorRules` de Android).
enum ActivityDetailRules {
    /// Reestructura 3.16: la actividad de la que sale un plano del proyecto (`Activity.cctvDisenoId`). El diseño se arma
    /// y se abre en la computadora; aquí solo se dice. nil si no viene de un plano.
    static func planoLigado(_ raw: [String: Any]) -> (valor: String, nota: String)? {
        guard let id = ActivityParse.int(raw["cctvDisenoId"]), id > 0 else { return nil }
        return ("De esta actividad sale un plano del proyecto", "El diseño se abre desde la computadora, en Proyecto › Planos.")
    }

    /// Estatus que ofrece «Editar» (Android `ACTIVITY_STATUSES`).
    static let estatuses = ["Pendiente", "Asignada", "En Proceso", "Por Validar", "Finalizada", "Cancelada", "Reprogramar"]
    /// Prioridades que ofrece «Editar» (Android `ACTIVITY_PRIORITIES`).
    static let prioridades = ["BAJA", "MEDIA", "ALTA", "URGENTE"]

    private static func contains(_ text: String?, _ pattern: String) -> Bool {
        (text ?? "").range(of: pattern, options: [.regularExpression, .caseInsensitive]) != nil
    }

    /// Estado de la cabecera: la sesión manda («En pausa», «En curso»); si no, el
    /// estatus en palabras de campo (vocabulario único: «En curso», «Terminada», «Por empezar»).
    /// El color es de TEXTO (`*Text`, AA): el chip lo usa de letra y de fondo suave. «En curso» es SIEMPRE el verde
    /// de marca (`brandText`), igual que en Inicio y en la lista.
    static func estado(estatus: String?, sesion: SesionActividad?) -> (label: String, color: Color) {
        if sesion?.enPausa == true { return ("En pausa", NxColors.warningText) }
        if sesion?.enCurso == true { return ("En curso", NxColors.brandText) }
        // Antes que todo: «No cumplida» es un cierre con falla (rojo), no el gris de «Cancelada».
        if CoreStatusUI.esNoCumplida(estatus) { return ("No cumplida", NxColors.dangerText) }
        if contains(estatus, "proceso") { return ("En curso", NxColors.brandText) }
        if contains(estatus, "validar") { return ("En revisión", NxColors.infoText) }
        if contains(estatus, "rechazada") { return ("Te la regresaron", NxColors.dangerText) }
        if contains(estatus, "finalizada|completada|aprobada") { return ("Terminada", NxColors.successText) }
        if contains(estatus, "cancelada") { return ("Cancelada", NxColors.neutralText) }
        return ("Por empezar", NxColors.neutralText)
    }

    /// Tono del chip de estado de la cabecera, con el mismo vocabulario que las tarjetas de la lista.
    static func estadoTono(_ label: String) -> NxTone {
        switch label {
        case "En pausa", "En revisión": return .warning
        case "En curso": return .brand
        case "No cumplida", "Te la regresaron": return .danger
        case "Terminada": return .success
        default: return .neutral
        }
    }

    /// Semáforo que calcula el servidor (`ActivitySemaforo.luz`); `nil` si no llega.
    static func luz(_ semaforo: String?) -> (etiqueta: String, color: Color)? {
        switch (semaforo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "rojo": return ("Atrasada", NxColors.dangerText)
        case "amarillo": return ("Por vencer", NxColors.warningText)
        case "verde": return ("En tiempo", NxColors.successText)
        default: return nil
        }
    }

    /// ¿Vale la pena un chip con el semáforo? «En tiempo» es lo normal y no suma: solo se enseñan
    /// las luces que piden atención (cabecera compacta, solo chips relevantes).
    static func luzRelevante(_ semaforo: String?) -> Bool {
        switch (semaforo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "rojo", "amarillo": return true
        default: return false
        }
    }

    /// Alta o urgente = «Urgente» (`CoreActivityRules.isUrgent`).
    static func isUrgent(_ prioridad: String?) -> Bool {
        let p = (prioridad ?? "media").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return p == "alta" || p == "urgente"
    }

    /// «Asignada por Luis Pérez»; `nil` si nadie la asignó.
    static func asignadaPorTexto(_ nombre: String?) -> String? {
        let n = shortName(nombre)
        return n.isEmpty ? nil : "Asignada por \(n)"
    }

    /// Nombre y primer apellido.
    static func shortName(_ name: String?) -> String {
        (name ?? "").split(whereSeparator: { $0.isWhitespace }).prefix(2).joined(separator: " ")
    }

    /// Icono del tipo de actividad (`CoreActivityRules.kindGlyph`).
    static func kindSymbol(_ coreKind: String?) -> String {
        switch (coreKind ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "tarea": return "checkmark.circle"
        case "proyecto": return "folder"
        case "obra": return "hammer"
        case "servicio": return "wrench.and.screwdriver"
        case "comercial": return "briefcase"
        case "administrativa": return "briefcase.fill"
        default: return "pin"
        }
    }

    /// `ActivitySuperiorRules.estaCancelada`.
    static func estaCancelada(estatus: String?, cancelledAt: String?) -> Bool {
        (estatus ?? "").trimmingCharacters(in: .whitespacesAndNewlines).caseInsensitiveCompare("Cancelada") == .orderedSame
            || !(cancelledAt ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// «Cancelada por Luis Pérez · El cliente pospuso el servicio» (`avisoCancelada`).
    static func avisoCancelada(estatus: String?, cancelledAt: String?, canceladaPor: String?, motivo: String?) -> String? {
        guard estaCancelada(estatus: estatus, cancelledAt: cancelledAt) else { return nil }
        return ActivityCancelNotice.text(motivo: motivo, canceladaPor: canceladaPor) ?? "Cancelada"
    }

    /// Aviso rojo de una «No cumplida» (`ActivitySuperiorRules.avisoNoCumplida`). Solo mientras
    /// siga así: reprogramada, el registro es historial (`notaReprogramada`). Sin registro
    /// (API vieja) queda el título solo. La fecha la formatea la pantalla.
    static func avisoNoCumplida(estatus: String?, registro: ActivityNonCompliance?) -> ActivityNoCumplidaAviso? {
        guard CoreStatusUI.esNoCumplida(estatus) else { return nil }
        guard let registro else {
            return ActivityNoCumplidaAviso(
                titulo: "No cumplida",
                origen: "Se cerró sin entregarse",
                registradoAt: nil,
                observaciones: nil,
                pendientes: nil
            )
        }
        let causa = registro.causaEtiqueta
        let origen: String
        if registro.automatica {
            origen = "Al cerrar su jornada"
        } else {
            origen = "Registrada por \(registro.registradoPor)"
        }
        return ActivityNoCumplidaAviso(
            titulo: causa.isEmpty ? "No cumplida" : "No cumplida · \(causa)",
            origen: origen,
            registradoAt: registro.registradoAt,
            observaciones: registro.observaciones,
            pendientes: registro.pendientes.isEmpty
                ? nil
                : "Pendientes de entrega: " + registro.pendientes.joined(separator: ", ")
        )
    }

    /// Historial de una que ya se reabrió: «Reprogramada por Luis Pérez para lun 26 oct · 09:00 ·
    /// no se cumplió: Falta de material, herramienta o equipo». `nil` si sigue «No cumplida».
    static func notaReprogramada(estatus: String?, registro: ActivityNonCompliance?) -> String? {
        guard !CoreStatusUI.esNoCumplida(estatus), let registro else { return nil }
        guard !(registro.reprogramadaAt ?? "").isEmpty else { return nil }
        var texto = registro.reprogramadaPor.isEmpty ? "Reprogramada" : "Reprogramada por \(registro.reprogramadaPor)"
        if let para = ActivityDetailFormat.when(registro.reprogramadaPara) { texto += " para \(para)" }
        let causa = registro.causaEtiqueta.isEmpty ? ActivityNonComplianceCause.etiquetaDe(registro.causa) : registro.causaEtiqueta
        return texto + " · no se cumplió: \(causa)"
    }

    /// Prioridad en palabras (`NxStatusLabels.priority`); `nil` sin prioridad.
    static func priorityLabel(_ raw: String?) -> String? {
        let key = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        switch key {
        case "", "—", "NULL": return nil
        case "LOW", "BAJA": return "Baja"
        case "MEDIUM", "NORMAL", "MEDIA": return "Media"
        case "HIGH", "ALTA": return "Alta"
        case "URGENT", "URGENTE", "CRITICAL", "CRITICA", "CRÍTICA": return "Urgente"
        default: return humanize(raw ?? "")
        }
    }

    /// «INSTALACION» → «Instalación» (como la web, 2cd930c47); el tipo propio manda si lo hay.
    static func tipoLegible(custom: String, ticketType: String) -> String? {
        let c = custom.trimmingCharacters(in: .whitespacesAndNewlines)
        if !c.isEmpty, c != "null" {
            // Lo escrito a mano se respeta; si llegó la clave tal cual («ADMINISTRATIVA»), se dice en español normal.
            let esClave = c.count > 4 && c == c.uppercased() && !c.contains(" ")
            return esClave ? tipoLegible(custom: "", ticketType: c) : c
        }
        let v = ticketType.trimmingCharacters(in: .whitespacesAndNewlines)
        if v.isEmpty || v == "null" { return nil }
        let legibles: [String: String] = [
            "INSTALACION": "Instalación", "MANTENIMIENTO": "Mantenimiento", "PREVENTIVO": "Preventivo",
            "CORRECTIVO": "Correctivo", "LEVANTAMIENTO": "Levantamiento", "SOPORTE": "Soporte",
            "GARANTIA": "Garantía", "REVISION": "Revisión", "CONFIGURACION": "Configuración",
            "CAPACITACION": "Capacitación", "EMERGENCIA": "Emergencia",
        ]
        if let l = legibles[v.uppercased()] { return l }
        return v == v.uppercased() ? humanize(v) : v
    }

    /// Enum crudo → «Preventivo» (`NxStatusLabels.label`, sin la tabla de estatus de pago).
    static func humanize(_ raw: String) -> String {
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if text.isEmpty || text == "null" { return "Sin estatus" }
        let human = text.replacingOccurrences(of: "_", with: " ").lowercased()
        return human.prefix(1).uppercased() + human.dropFirst()
    }

    /// Etiqueta del tipo de evento del historial (`timelineKindLabel`).
    static func timelineKindLabel(_ kind: String?) -> String {
        let k = (kind ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        switch k {
        case "enviada": return "Enviada"
        case "reprogramada": return "Reprogramada"
        case "no_cumplida", "no cumplida": return "No cumplida"
        case "cumplida": return "Cumplida"
        case "revision", "revisión": return "Revisión"
        case "evidencia": return "Evidencia"
        case "estado": return "Estado"
        case "agenda": return "Agenda"
        case "despacho": return "Despacho"
        case "acs": return "ACS"
        case "incidencia": return "Incidencia"
        case "recomendación", "recomendacion": return "Recomendación"
        case "material": return "Material"
        case "reasignación", "reasignacion": return "Reasignación"
        case "": return "Evento"
        default:
            let raw = (kind ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                .replacingOccurrences(of: "_", with: " ")
            return raw.prefix(1).uppercased() + raw.dropFirst()
        }
    }

    /// Tono del icono de cada evento del historial (una sola señal: la baldosa del icono).
    /// Éxito = cumplida/aprobada/terminada; alarma = no cumplida/cancelada; aviso = reprogramada,
    /// incidencia o devuelta; informativo = envíos, despachos e inicios; el resto, marca.
    static func timelineTone(kind: String?, icon: String? = nil) -> NxTone {
        switch (kind ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "cumplida", "aprobada", "finalizada": return .success
        case "no_cumplida", "no cumplida", "cancelada": return .danger
        case "reprogramada", "incidencia", "devuelta", "reasignación", "reasignacion": return .warning
        case "enviada", "despacho", "inicio", "por_revisar": return .info
        default:
            // «revisión» y «evidencia» dependen de lo que pasó: ✅ aprobó, ↩️ devolvió.
            return tonoDeEmoji[emojiClave(icon)] ?? .brand
        }
    }

    /// SF Symbol de cada evento del historial. El API manda un emoji en `icon` (🆕 👤 ▶️ 📸…) y
    /// la app NUNCA lo pinta: se traduce a un símbolo de línea; si el emoji no se conoce, manda el
    /// tipo del evento; si tampoco, un reloj.
    static func timelineSymbol(kind: String?, icon: String?) -> String {
        if let simbolo = simboloDeEmoji[emojiClave(icon)] { return simbolo }
        let clave = (kind ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return simboloDeTipo[clave] ?? "clock"
    }

    /// El emoji sin espacios ni selector de variación (U+FE0F): «▶️» y «▶» son el mismo.
    static func emojiClave(_ emoji: String?) -> String {
        let limpio = (emoji ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return String(String.UnicodeScalarView(limpio.unicodeScalars.filter { $0.value != 0xFE0F }))
    }

    private static func tablaDeEmoji<T>(_ pares: [(String, T)]) -> [String: T] {
        Dictionary(pares.map { (emojiClave($0.0), $0.1) }, uniquingKeysWith: { primero, _ in primero })
    }

    private static let tonoDeEmoji: [String: NxTone] = tablaDeEmoji([
        ("\u{2705}", NxTone.success),
        ("\u{26D4}", NxTone.danger), ("\u{1F6AB}", NxTone.danger),
        ("\u{21A9}", NxTone.warning), ("\u{26A0}", NxTone.warning), ("\u{1F551}", NxTone.warning),
    ])

    private static let simboloDeEmoji: [String: String] = tablaDeEmoji([
        ("\u{1F195}", "plus.circle"), ("\u{1F464}", "person.crop.circle"), ("\u{25B6}", "play.circle"),
        ("\u{1F4E4}", "paperplane"), ("\u{1F4F7}", "camera"), ("\u{1F4F8}", "camera"),
        ("\u{1F4DD}", "doc.text"), ("\u{1F50D}", "magnifyingglass"), ("\u{2705}", "checkmark.circle"),
        ("\u{21A9}", "arrow.uturn.backward"), ("\u{1F4CB}", "list.bullet.rectangle"),
        ("\u{1F680}", "play.circle"), ("\u{1F4C5}", "calendar"), ("\u{1F6AA}", "door.left.hand.open"),
        ("\u{1F6B6}", "figure.walk"), ("\u{1F6AB}", "nosign"), ("\u{26D4}", "calendar.badge.exclamationmark"),
        ("\u{1F4E8}", "paperplane"), ("\u{1F477}", "person.crop.circle"), ("\u{1F551}", "calendar.badge.clock"),
        ("\u{26A0}", "exclamationmark.triangle"), ("\u{1F4A1}", "lightbulb"), ("\u{1F4E6}", "shippingbox"),
        ("\u{1F4CD}", "mappin.and.ellipse"),
    ])

    private static let simboloDeTipo: [String: String] = [
        "creada": "plus.circle", "asignada": "person.crop.circle", "inicio": "play.circle",
        "fotos": "camera", "formulario": "doc.text", "por_revisar": "magnifyingglass",
        "aprobada": "checkmark.circle", "devuelta": "arrow.uturn.backward", "finalizada": "checkmark.circle",
        "cumplida": "checkmark.circle", "no_cumplida": "calendar.badge.exclamationmark",
        "cancelada": "nosign", "reprogramada": "calendar.badge.clock", "enviada": "paperplane",
        "despacho": "paperplane", "reasignación": "arrow.left.arrow.right", "reasignacion": "arrow.left.arrow.right",
        "incidencia": "exclamationmark.triangle", "recomendación": "lightbulb", "recomendacion": "lightbulb",
        "material": "shippingbox", "evidencia": "camera", "revision": "magnifyingglass", "revisión": "magnifyingglass",
        "agenda": "calendar", "acs": "door.left.hand.open", "estado": "list.bullet.rectangle",
    ]
}

// MARK: - Cabecera

/// Cabecera compacta (`ActivityHeaderV2`): el título, el estado con sus alertas (solo si las hay) y una línea con el tipo,
/// el folio y quién la asignó. El plan y lo real van en la tarjeta «Tiempo» y en la tira.
struct ActivityHeaderV2: View {
    let activityId: Int
    let titulo: String
    let folio: String
    let coreKind: String?
    let ticketTypeCustom: String?
    let estatus: String?
    let prioridad: String?
    let semaforo: String?
    let asignadoPor: String?
    let sesion: SesionActividad?
    let isDespacho: Bool

    private var tituloMostrado: String {
        let t = titulo.trimmingCharacters(in: .whitespacesAndNewlines)
        if !t.isEmpty { return t }
        let f = folio.trimmingCharacters(in: .whitespacesAndNewlines)
        if !f.isEmpty { return f }
        return "Actividad #\(activityId)"
    }

    /// «Servicio · Folio AN-0156 · Asignada por Luis Pérez».
    private var meta: String {
        let f = folio.trimmingCharacters(in: .whitespacesAndNewlines)
        return [
            CoreStatusUI.kind(coreKind, ticketTypeCustom: ticketTypeCustom),
            f.isEmpty ? nil : "Folio \(f)",
            ActivityDetailRules.asignadaPorTexto(asignadoPor),
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    var body: some View {
        let estado = ActivityDetailRules.estado(estatus: estatus, sesion: sesion)
        VStack(alignment: .leading, spacing: 6) {
            Text(tituloMostrado)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
            CoreFlowLayout(spacing: 8) {
                NxStatusChip(text: estado.label, tone: ActivityDetailRules.estadoTono(estado.label))
                // Solo lo que pide mirar: en tiempo no necesita un chip más.
                if ActivityDetailRules.luzRelevante(semaforo), let luz = ActivityDetailRules.luz(semaforo) {
                    NxStatusChip(text: luz.etiqueta, tone: luz.etiqueta == "Atrasada" ? .danger : .warning)
                }
                if ActivityDetailRules.isUrgent(prioridad) {
                    NxStatusChip(text: "Urgente", tone: .danger)
                }
                if isDespacho {
                    NxStatusChip(text: "Despacho", tone: .brand, systemImage: "paperplane")
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if !meta.isEmpty {
                HStack(spacing: 6) {
                    Image(systemName: ActivityDetailRules.kindSymbol(coreKind))
                        .font(.system(size: 13, weight: .medium))
                        .accessibilityHidden(true)
                    Text(meta)
                        .font(NxType.bodySmall)
                        .lineLimit(1)
                        .truncationMode(.tail)
                }
                .foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Sitio y datos

/// Dónde es el trabajo (`ActivityPlaceCard`): con coordenadas, el mapa del lugar y «Cómo llegar» con el botón de marca; sin
/// ellas, el nombre y «Cómo llegar» a la búsqueda por dirección. Si el cliente trae teléfono o correo, «Contacto en sitio».
struct ActivityPlaceCard: View {
    let titulo: String
    let detalle: String
    let destino: InicioMapaReglas.Destino?
    let mapsURL: URL?
    let contacto: ContactoDatos
    var nombreDelContacto: String? = nil
    var nombreDelCliente: String? = nil
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            if let destino {
                ActividadesMapaFranja(destino: destino, lugar: titulo)
            }
            VStack(alignment: .leading, spacing: 10) {
                nombre
                if let destino {
                    NxBotonMarca(InicioMapaReglas.tituloComoLlegar, systemImage: "location.fill", compacto: true) {
                        NxHaptics.tick()
                        InicioMapaIndicaciones.abrir(punto: destino.punto, nombre: titulo)
                    }
                    .accessibilityLabel(InicioMapaReglas.etiquetaComoLlegar(lugar: titulo))
                    .accessibilityIdentifier("actividades-como-llegar")
                }
                if ContactoRules.hayAcciones(contacto) {
                    Text("CONTACTO EN SITIO")
                        .font(NxV2Type.nota)
                        .fontWeight(.semibold)
                        .tracking(0.8)
                        .foregroundStyle(NxColors.fg2)
                        .accessibilityLabel("Contacto en sitio")
                        .accessibilityAddTraits(.isHeader)
                    if let quien = ContactoRules.enSitio(nombre: nombreDelContacto, conTelefono: !(contacto.telefono ?? "").isEmpty, cliente: nombreDelCliente) {
                        Text(quien)
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                    }
                    ContactoBarra(datos: contacto)
                }
            }
            .padding(12)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
    }

    private var nombre: some View {
        HStack(alignment: .center, spacing: 12) {
            if destino == nil {
                Image(systemName: "mappin.and.ellipse")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.infoText)
                    .frame(width: 44, height: 44)
                    .background(NxColors.infoSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 1) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                if !detalle.isEmpty {
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(2)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if destino == nil, let mapsURL {
                Button {
                    openURL(mapsURL)
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "location")
                            .font(.system(size: 15, weight: .semibold))
                            .frame(width: 18, height: 18)
                        Text(InicioMapaReglas.tituloComoLlegar).font(NxType.labelLarge)
                    }
                    .foregroundStyle(NxColors.brandText)
                    .padding(.horizontal, 14)
                    .frame(minHeight: 44)
                    .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
            }
        }
    }
}

/// Una celda de la tira de datos.
struct ActivityFact: Identifiable {
    let etiqueta: String
    let valor: String
    var id: String { etiqueta }
}

/// Tira de tres datos (`ActivityFactsStrip`): Plan | Real (o Desde) | Entrega.
/// Si las tres van vacías no se dibuja.
struct ActivityFactsStrip: View {
    let celdas: [ActivityFact]

    var body: some View {
        if !celdas.allSatisfy({ $0.valor == "—" }) {
            HStack(spacing: 0) {
                ForEach(Array(celdas.enumerated()), id: \.offset) { index, celda in
                    if index > 0 {
                        Rectangle().fill(NxColors.borderSubtle).frame(width: 1)
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        Text(celda.etiqueta)
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                        // Hasta dos renglones: nunca «17:…» cortado (ronda 2, T10).
                        Text(celda.valor)
                            .font(NxType.titleSmall)
                            .monospacedDigit()
                            .foregroundStyle(celda.valor == "—" ? NxColors.muted : NxColors.fg)
                            .lineLimit(2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .nxCardSurface()
            .accessibilityElement(children: .combine)
        }
    }
}

/// Nota con fondo suave (`SoftNote`): indicaciones y avisos. Con color, fondo al 9 %.
struct ActivitySoftNote: View {
    let text: String
    var title: String? = nil
    var color: Color? = nil
    var systemImage: String? = nil

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 15, weight: .regular))
                    .foregroundStyle(color ?? NxColors.muted)
                    .frame(width: 18, height: 18)
                    .padding(.top, 1)
                    .accessibilityHidden(true)
            }
            VStack(alignment: .leading, spacing: 2) {
                if let title, !title.isEmpty {
                    Text(title)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                }
                Text(text)
                    .font(NxType.bodySmall)
                    .lineSpacing(2.4)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.map { $0.opacity(0.09) } ?? NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// Renglón de datos (`ADetailRow`): etiqueta 13 gris, valor 13 Medium. «—» o vacío no se pinta.
struct ActivityDetailRow: View {
    let label: String
    let value: String
    /// Segunda línea, más tenue, bajo el valor («La IA sugirió compleja»); nil = sin nota.
    var nota: String? = nil
    /// Con flecha: al tocarlo abre la ficha de lo que nombra.
    var abre: Bool = false

    var body: some View {
        let v = value.trimmingCharacters(in: .whitespacesAndNewlines)
        let n = (nota ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if !v.isEmpty && v != "—" {
            HStack(alignment: .top, spacing: 8) {
                Text(label)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.muted)
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(v)
                        .font(NxFont.fijo(size: 13, weight: .medium))
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.trailing)
                        .fixedSize(horizontal: false, vertical: true)
                    if !n.isEmpty {
                        Text(n)
                            .font(NxFont.fijo(size: 12))
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.trailing)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                if abre {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            .frame(minHeight: abre ? 44 : nil)
            .accessibilityElement(children: .combine)
        }
    }
}

// MARK: - Pasos de evidencia

/// Indicador de ESTADO de un paso de evidencia (no un radio): hecho = palomita en círculo
/// `success`, actual = número en círculo de `brand`, pendiente = número en círculo gris y
/// por corregir = flecha de regreso en `warning`. Lo usan la lista del Detalle y la captura.
struct ActivityStepIndicator: View {
    enum Estado { case hecho, actual, pendiente, corregir }

    let numero: Int
    let estado: Estado
    var lado: CGFloat = 28

    var body: some View {
        ZStack {
            switch estado {
            case .hecho:
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: lado, weight: .regular))
                    .foregroundStyle(NxColors.success)
            case .corregir:
                Image(systemName: "arrow.uturn.backward.circle.fill")
                    .font(.system(size: lado, weight: .regular))
                    .foregroundStyle(NxColors.warning)
            case .actual:
                Circle().fill(NxColors.brand)
                Text("\(numero)")
                    .font(NxFont.fijo(size: 13, weight: .bold))
                    .monospacedDigit()
                    .foregroundStyle(Color.white)
            case .pendiente:
                Circle().fill(NxColors.sunken)
                Circle().strokeBorder(NxColors.borderStrong, lineWidth: 1)
                Text("\(numero)")
                    .font(NxFont.fijo(size: 13, weight: .semibold))
                    .monospacedDigit()
                    .foregroundStyle(NxColors.muted)
            }
        }
        .frame(width: lado, height: lado)
        .accessibilityHidden(true)
    }
}

extension ActivityDockRules.Paso {
    /// El indicador que le toca a este paso.
    var indicador: ActivityStepIndicator.Estado {
        if porCorregir { return .corregir }
        switch estado {
        case .hecho: return .hecho
        case .actual: return .actual
        case .pendiente: return .pendiente
        }
    }
}

/// Lista de pasos de evidencia (`ActivityStepsCard`): hecho · actual · pendiente,
/// con «Pasos de evidencia · N de M» y barra de avance arriba. Tocar cualquier paso abre Evidencias.
/// Una sola señal por paso: el indicador de estado a la izquierda (sin franja, fondo ni chip).
struct ActivityStepsCard: View {
    let pasos: [ActivityDockRules.Paso]
    let onOpen: () -> Void

    var body: some View {
        if !pasos.isEmpty {
            let hechos = ActivityDockRules.hechos(pasos)
            VStack(spacing: 0) {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(alignment: .center, spacing: 8) {
                        Text("Pasos de evidencia")
                            .font(NxType.titleMedium)
                            .foregroundStyle(NxColors.fg)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .accessibilityAddTraits(.isHeader)
                        Text("\(hechos) de \(pasos.count)")
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.fg2)
                    }
                    NxProgressBar(valor: Double(hechos) / Double(max(pasos.count, 1)), mostrarNumero: false, altura: 8)
                        .accessibilityValue("\(hechos) de \(pasos.count) pasos")
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, 14)
                .padding(.bottom, 8)
                ForEach(Array(pasos.enumerated()), id: \.element.id) { index, paso in
                    if index > 0 { NxInsetDivider() }
                    fila(paso, numero: index + 1)
                }
            }
            .nxCardSurface()
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
    }

    private func fila(_ paso: ActivityDockRules.Paso, numero: Int) -> some View {
        let actual = paso.estado == .actual
        let hecho = paso.estado == .hecho
        return Button(action: onOpen) {
            HStack(alignment: .center, spacing: 12) {
                ActivityStepIndicator(numero: numero, estado: paso.indicador)
                VStack(alignment: .leading, spacing: 1) {
                    Text(paso.label)
                        .font(NxType.titleSmall)
                        .foregroundStyle(hecho || actual ? NxColors.fg : NxColors.fg2)
                        .lineLimit(1)
                    Text(paso.detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if actual {
                    NxStatusChip(text: "Sigue", tone: .brand)
                } else {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(minHeight: NxMetrics.minTap)
            .background(actual ? NxColors.brandSoft.opacity(0.6) : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .combine)
        .accessibilityValue(
            paso.porCorregir ? "Por corregir" : (hecho ? "Hecho" : (actual ? "Paso actual" : "Pendiente"))
        )
    }
}

// MARK: - Dock inferior

/// Acción secundaria del dock (`DockSecondary`: Pausar, Adjuntar, Tomar otra…): compacta, de contorno,
/// junto al botón primario.
struct ActivityDockSecondary: Identifiable {
    let label: String
    let systemImage: String?
    var enabled: Bool = true
    let action: () -> Void
    var id: String { label }
}

/// El botón grande del dock mientras el flujo de captura está en pantalla
/// (Android `EvidenceDockAction`). Lo publica `EvidenceCaptureFlowView` con los
/// mismos cierres que usan sus botones; el detalle lo pinta al alcance del pulgar.
struct EvidenceDockAction {
    let label: String
    let enabled: Bool
    let systemImage: String?
    /// Una línea bajo el dock: qué falta o qué pasa al tocar.
    let hint: String?
    let onPrimary: () -> Void
    /// Acción secundaria opcional («Adjuntar», «Tomar otra»).
    var secondaryLabel: String? = nil
    var secondarySystemImage: String? = nil
    var onSecondary: (() -> Void)? = nil

    /// Lo que se ve: mismo texto, estado, ayuda y secundaria = no hace falta volver a pintar.
    var look: String {
        [
            label, enabled ? "1" : "0", systemImage ?? "", hint ?? "",
            secondaryLabel ?? "", secondarySystemImage ?? "", onSecondary == nil ? "0" : "1",
        ].joined(separator: "|")
    }

    func sameLook(_ other: EvidenceDockAction?) -> Bool {
        guard let other else { return false }
        return look == other.look
    }
}

/// Dock inferior fijo (`ActivityDock`): superficie de tarjeta con un divisor de 1 px arriba (sin sombra),
/// UN botón primario con el degradado de marca (`NxMarcaButtonStyle`, 58, el mismo de Inicio y de la lista; Actividades
/// «Obra», 21-12-2026) y, a su lado y en la misma fila, las acciones
/// secundarias compactas de contorno (Pausar, Adjuntar, Tomar otra…); si no caben con texto pasan a
/// solo icono, nunca a una segunda fila. ALTURA CONSTANTE (ronda 2, T11): ya no lleva línea de ayuda ni
/// de error (cambiaban la altura entre pestañas); la ayuda va como `accessibilityHint` y el error sale
/// en el aviso de abajo. Sin acción posible, el botón sigue ahí, apagado y diciendo por qué. Va en
/// `safeAreaInset(edge: .bottom)`.
struct ActivityDockBar: View {
    let label: String
    var systemImage: String? = nil
    var enabled: Bool = true
    var loading: Bool = false
    var hint: String? = nil
    var error: String? = nil
    var secondary: [ActivityDockSecondary] = []
    /// Algo que saber antes de tocar, con el botón prendido (de quién es esta revisión).
    var nota: String? = nil
    let onPrimary: () -> Void

    /// Por qué el botón está apagado (la ayuda o el error), solo mientras está apagado.
    private var razonApagado: String? {
        guard !enabled, !loading else { return nil }
        let texto = (error ?? hint ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return texto.isEmpty ? nil : texto
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let nota {
                Text(nota)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if secondary.isEmpty {
                primario
            } else {
                // 1) todo en una fila; 2) las secundarias solo con icono.
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        primario
                        secundarias(soloIcono: false)
                    }
                    HStack(spacing: 8) {
                        primario
                        secundarias(soloIcono: true)
                    }
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 10)
        .padding(.bottom, 10)
        .frame(maxWidth: .infinity)
        .background { NxLosaInferior() }
    }

    private var primario: some View {
        Button(action: onPrimary) {
            HStack(alignment: .center, spacing: 8) {
                if loading {
                    ProgressView()
                        .controlSize(.small)
                        .tint(NxColors.fg2)
                        .frame(width: 20, height: 20)
                } else if let systemImage {
                    Image(systemName: systemImage)
                        .font(.body.weight(.semibold))
                        .accessibilityHidden(true)
                }
                VStack(spacing: 2) {
                    Text(label)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                        .truncationMode(.tail)
                    // Nada apagado sin decir por qué: la razón va dentro del mismo botón.
                    if let razon = razonApagado {
                        Text(razon)
                            .font(NxType.labelMedium)
                            .lineLimit(2)
                            .multilineTextAlignment(.center)
                    }
                }
            }
        }
        // El degradado de marca (apagado: relleno gris legible y letra fg2). Cargando también queda apagado (con el
        // spinner en gris): así ni un segundo toque ni VoiceOver ni el teclado repiten la petición.
        .buttonStyle(NxMarcaButtonStyle())
        .disabled(!enabled || loading)
        .accessibilityHint(error ?? hint ?? "")
    }

    /// Acciones secundarias tintadas, compactas. `soloIcono` las reduce a un cuadro de 58 con
    /// el nombre para VoiceOver (solo las que traen icono; las demás siguen con texto).
    @ViewBuilder
    private func secundarias(soloIcono: Bool) -> some View {
        ForEach(secondary) { item in
            let activo = item.enabled && !loading
            let compacto = soloIcono && item.systemImage != nil
            Button(action: item.action) {
                HStack(spacing: 6) {
                    if let icon = item.systemImage {
                        Image(systemName: icon)
                            .font(.system(size: 17, weight: .semibold))
                            .frame(width: 22, height: 22)
                            .accessibilityHidden(true)
                    }
                    if !compacto {
                        Text(item.label)
                            .font(NxType.labelLarge)
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                }
                .foregroundStyle(activo ? NxColors.brandText : NxColors.muted)
                .padding(.horizontal, compacto ? 0 : 14)
                .frame(
                    minWidth: compacto ? NxProfundidad.botonAlto : nil,
                    minHeight: NxProfundidad.botonAlto
                )
                // Tintadas como `NxSecondaryButton` (ronda 4): relleno suave de marca en lugar del contorno gris. Del alto
                // y el radio del botón primario, para que la fila quede pareja.
                .background(
                    RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
                        .fill(activo ? NxColors.brand.opacity(0.11) : NxColors.border.opacity(0.5))
                )
                .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
            }
            .buttonStyle(NxPressableStyle())
            .disabled(!activo)
            .accessibilityLabel(item.label)
        }
    }
}

// MARK: - Aviso tipo snackbar

/// Aviso corto abajo (Android `NxSnackbarHost`): fondo `fg` (pizarra), letra de tarjeta (blanca en
/// claro, invertida en oscuro) y radio 16.
struct ActivitySnackbar: View {
    let text: String

    var body: some View {
        Text(text)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.card)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background {
                RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                    .fill(NxColors.fg)
            }
            .padding(.horizontal, 12)
            .padding(.bottom, 12)
            .accessibilityAddTraits(.isStaticText)
    }
}

#Preview("Dock y pasos") {
    VStack(spacing: 16) {
        ActivityStepsCard(
            pasos: ActivityDockRules.pasos(flow: nil, coreKind: "servicio", fotosRequeridas: 4),
            onOpen: {}
        )
        .padding(.horizontal, 16)
        Spacer()
        ActivityDockBar(
            label: "Tomar foto de entrada",
            systemImage: "camera",
            secondary: [ActivityDockSecondary(label: "Pausar", systemImage: "pause", action: {})],
            onPrimary: {}
        )
    }
    .padding(.top)
    .background(NxColors.surface)
}
