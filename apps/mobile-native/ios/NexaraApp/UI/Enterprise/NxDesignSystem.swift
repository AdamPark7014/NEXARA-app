import SwiftUI
import UIKit

// MARK: - Marca: familia navy / cian de la web

/// Tonos del sistema público de la web (`--ds-bg`, `--ds-surface`, `--ds-cyan`).
/// El azul de acción sigue siendo `NxBrand.primary`; el navy es para superficies
/// de marca (encabezados, baldosa del logo) y el cian para resaltes en vivo.
extension NxBrand {
    /// #070F1E — fondo profundo de la web.
    static let navyDeep = Color(red: 0.027, green: 0.059, blue: 0.118)
    /// #0E1A30 — superficie navy.
    static let navy = Color(red: 0.055, green: 0.102, blue: 0.188)
    /// #132340 — segunda capa navy (tarjeta sobre superficie).
    static let navyRaised = Color(red: 0.075, green: 0.137, blue: 0.251)
    /// #2DD8F2 — cian de la web.
    static let cyan = Color(red: 0.176, green: 0.847, blue: 0.949)
    /// Cian legible en los dos modos: #0891B2 sobre blanco, #2DD8F2 sobre oscuro.
    static let cyanAdaptive = Color(uiColor: UIColor { traits in
        traits.userInterfaceStyle == .dark
            ? UIColor(red: 0.176, green: 0.847, blue: 0.949, alpha: 1)
            : UIColor(red: 0.031, green: 0.569, blue: 0.698, alpha: 1)
    })
    /// Encabezado de marca: navy en los dos modos, texto blanco encima.
    /// Plano (SISTEMA-APPS, ronda 2: ningún degradado): los dos tonos son el mismo navy.
    static let headerGradient = LinearGradient(
        colors: [
            Color(red: 0.055, green: 0.102, blue: 0.188),
            Color(red: 0.055, green: 0.102, blue: 0.188),
        ],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}

// MARK: - Espaciado y radios

/// Rejilla de 4 pt. Las pantallas no escriben números sueltos de padding.
enum NxSpacing {
    static let xxs: CGFloat = 2
    static let xs: CGFloat = 4
    static let s: CGFloat = 10
    static let m: CGFloat = 14
    static let l: CGFloat = 20
    static let xl: CGFloat = 24
    static let xxl: CGFloat = 32
    /// Margen lateral de todas las pantallas (Android `NxSpacing.ScreenH`).
    static let screenH: CGFloat = 16
    /// Separación entre tarjetas de una lista (SISTEMA-APPS: 12).
    static let listGap: CGFloat = 12
    /// Separación entre secciones de una pantalla (maqueta v4: 18).
    static let sectionGap: CGFloat = 18
}

/// Radios del SISTEMA de las apps (03-12-2026): 8 campos y chips cuadrados · 12 botones ·
/// 16 tarjetas, hojas y tarjetas hero · píldora (`Capsule`) para chips de filtro e insignias.
/// Nada más: `xl` es 16 a propósito (antes 24) para que no haya un quinto radio.
enum NxRadius {
    static let s: CGFloat = 8
    static let m: CGFloat = 12
    /// Campos de texto, fecha y selección.
    static let campo: CGFloat = 14
    /// UN solo radio para los tres niveles de botón (lleno, tintado, de texto) y para las acciones compactas de fila
    /// (Ola 1, 19-12-2026). Maquetas 16-12-2026: `boton_telefono` 16; las tarjetas van en `l`.
    static let boton: CGFloat = 16
    /// Tarjetas y listas agrupadas: 22, como la maqueta v4 (24-12-2026; antes 16).
    static let l: CGFloat = 22
    static let xl: CGFloat = 22
}

/// Medidas mínimas de toque (HIG: 44 pt).
enum NxMetrics {
    static let minTap: CGFloat = 44
    /// Botón principal (SISTEMA-APPS: 48/50): 50 pt, se toca con guantes y sin mirar.
    /// Maquetas 16-12-2026: `boton_principal_telefono` 54.
    static let primaryButtonHeight: CGFloat = 50
    /// En iPad un botón no cruza la pantalla: llega hasta aquí. En iPhone no se nota (la pantalla es más angosta).
    static let botonAnchoMaximo: CGFloat = 440
    /// Alto visible de un chip de filtro; el área táctil sigue siendo `minTap`.
    static let chipHeight: CGFloat = 34
    /// Acción principal del dock del detalle, al alcance del pulgar.
    static let dockButtonHeight: CGFloat = 56
}

// MARK: - Formato es-MX (formatters en caché)

/// Crear un `DateFormatter` o `NumberFormatter` cuesta; hacerlo en cada `body`
/// o en cada fila de una lista se nota al hacer scroll. Aquí viven una sola vez.
enum NxFormat {
    static let locale = Locale(identifier: "es_MX")

    /// Zona de México (SISTEMA-APPS: «Zona de México»). Todas las horas y fechas que se pintan en
    /// pantalla salen en esta zona, no en la del teléfono ni en UTC; así Inicio, Asistencia y
    /// Actividades no se contradicen.
    static let zone = TimeZone(identifier: "America/Mexico_City") ?? .current

    /// Calendario gregoriano en la zona de México para «hoy», «ayer» y «mismo año».
    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.locale = Locale(identifier: "es_MX")
        c.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        return c
    }()

    /// Espacio duro antes del «%»: «75 %» no se parte en dos renglones.
    static let espacioDuro = "\u{00A0}"

    private static func display(_ pattern: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.calendar = Calendar(identifier: .gregorian)
        f.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        f.dateFormat = pattern
        return f
    }

    private static let moneyFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.numberStyle = .currency
        f.currencyCode = "MXN"
        f.currencySymbol = "$"
        f.minimumFractionDigits = 2
        f.maximumFractionDigits = 2
        return f
    }()

    private static let moneyWholeFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.numberStyle = .currency
        f.currencyCode = "MXN"
        f.currencySymbol = "$"
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = 0
        return f
    }()

    private static let integerFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.numberStyle = .decimal
        f.usesGroupingSeparator = true
        f.maximumFractionDigits = 0
        return f
    }()

    private static let dayFormatter = display("d MMM yyyy")
    private static let dayNoYearFormatter = display("d MMM")
    private static let dayTimeFormatter = display("d MMM yyyy, HH:mm")
    private static let dayTimeNoYearFormatter = display("d MMM, HH:mm")
    private static let timeFormatter = display("HH:mm")
    private static let shortDayFormatter = display("EEE d MMM")
    private static let shortDayYearFormatter = display("EEE d MMM yyyy")

    private static let apiDayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.calendar = Calendar(identifier: .gregorian)
        // En la zona de México, como todo lo demás: con la del teléfono el día «de hoy» podía correrse.
        f.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        f.dateFormat = "yyyy-MM-dd"
        return f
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

    private static let relativeFormatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.unitsStyle = .full
        return f
    }()

    /// «$1,234.50».
    static func mxn(_ value: Double) -> String {
        moneyFormatter.string(from: NSNumber(value: value)) ?? "$\(value)"
    }

    /// «$1,235», para KPIs y tarjetas donde los centavos estorban.
    static func mxnWhole(_ value: Double) -> String {
        moneyWholeFormatter.string(from: NSNumber(value: value)) ?? "$\(Int(value))"
    }

    /// «1,234» y «48,210»: miles con coma, siempre. Se agrupa a mano: el formateador de `es_MX` puede
    /// dejar sin separador los números de 4 cifras («1200»), y la regla es la misma para todos.
    static func integer(_ value: Int) -> String {
        let signo = value < 0 ? "-" : ""
        let digitos = String(value.magnitude)
        var salida = ""
        for (indice, caracter) in digitos.reversed().enumerated() {
            if indice > 0 && indice % 3 == 0 { salida.append(",") }
            salida.append(caracter)
        }
        return signo + String(salida.reversed())
    }

    /// «48,210 km».
    static func km(_ value: Double) -> String {
        "\(integer(Int(value.rounded()))) km"
    }

    /// «75 %» (con espacio duro, no «75%»).
    static func percent(_ value: Int) -> String {
        "\(value)\(espacioDuro)%"
    }

    /// ¿Las dos fechas caen en el mismo año de México?
    private static func mismoAnio(_ a: Date, _ b: Date) -> Bool {
        calendar.component(.year, from: a) == calendar.component(.year, from: b)
    }

    /// «2 dic» y, solo si no es el año en curso, «12 abr 1988». Nunca ISO.
    static func day(_ date: Date, now: Date = NxClock.now) -> String {
        mismoAnio(date, now) ? dayNoYearFormatter.string(from: date) : dayFormatter.string(from: date)
    }

    /// «2 dic, 18:30» y, con otro año, «12 abr 1988, 09:00».
    static func dayTime(_ date: Date, now: Date = NxClock.now) -> String {
        mismoAnio(date, now) ? dayTimeNoYearFormatter.string(from: date) : dayTimeFormatter.string(from: date)
    }

    /// «18:30» (24 h, zona de México).
    static func time(_ date: Date) -> String { timeFormatter.string(from: date) }

    /// «sáb 26 sep» y, con otro año, «sáb 26 sep 2025».
    static func shortDay(_ date: Date, now: Date = NxClock.now) -> String {
        mismoAnio(date, now) ? shortDayFormatter.string(from: date) : shortDayYearFormatter.string(from: date)
    }

    /// «2026-09-26» para parámetros del API (siempre gregoriano, sin locale).
    static func apiDay(_ date: Date) -> String { apiDayFormatter.string(from: date) }

    /// ISO-8601 con o sin fracción de segundo.
    static func parseISO(_ raw: String?) -> Date? {
        guard let raw, !raw.isEmpty else { return nil }
        return isoFractional.date(from: raw) ?? isoPlain.date(from: raw) ?? apiDayFormatter.date(from: raw)
    }

    /// «1988-04-12» (fecha sin hora) → «12 abr 1988». Se arma con el calendario de México a
    /// mediodía, para que ninguna zona corra el día. Si el texto trae hora (ISO completo) se
    /// formatea como instante. Texto que no es fecha: se devuelve tal cual.
    static func fechaLegible(_ raw: String?, now: Date = NxClock.now) -> String {
        let texto = (raw ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !texto.isEmpty else { return "—" }
        let partes = texto.prefix(10).split(separator: "-")
        if texto.count == 10, partes.count == 3,
           let y = Int(partes[0]), let m = Int(partes[1]), let d = Int(partes[2]) {
            var c = DateComponents()
            c.year = y; c.month = m; c.day = d; c.hour = 12
            if let fecha = calendar.date(from: c) { return day(fecha, now: now) }
        }
        if let fecha = parseISO(texto) { return day(fecha, now: now) }
        return texto
    }

    /// «2026-09-26T18:30:00.000Z».
    static func isoString(_ date: Date) -> String { isoFractional.string(from: date) }

    /// «45 min», «1 h», «1 h 30 min», «13 h». Nunca «1h» ni «1 h 00 min».
    static func duracion(minutos: Int) -> String {
        let total = max(0, minutos)
        let horas = total / 60
        let resto = total % 60
        if horas == 0 { return "\(resto) min" }
        return resto == 0 ? "\(horas) h" : "\(horas) h \(resto) min"
    }

    /// Lo mismo desde segundos, sin segundos sueltos (los cronómetros de las listas no los llevan).
    static func duracion(segundos: TimeInterval) -> String {
        duracion(minutos: Int(max(0, segundos) / 60))
    }

    /// Tiempo de una jornada abierta en una lista: «2 h 30 min»; si pasó de 24 h no es un
    /// cronómetro sino un olvido: «Sin salida desde el 3 dic».
    static func jornadaAbierta(desde entrada: Date, ahora: Date = NxClock.now) -> String {
        let segundos = ahora.timeIntervalSince(entrada)
        if segundos >= 24 * 3600 { return "Sin salida desde el \(day(entrada, now: ahora))" }
        return duracion(segundos: segundos)
    }

    /// «Hoy, 18:30» · «Ayer, 09:10» · «sáb 26 sep, 18:30».
    static func friendly(_ date: Date, now: Date = NxClock.now) -> String {
        if calendar.isDate(date, inSameDayAs: now) { return "Hoy, \(time(date))" }
        if let ayer = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(date, inSameDayAs: ayer) {
            return "Ayer, \(time(date))"
        }
        if mismoAnio(date, now) {
            return "\(shortDay(date, now: now)), \(time(date))"
        }
        return dayTime(date, now: now)
    }

    /// Versión para cadenas ISO del API; «—» si no hay fecha.
    static func friendly(iso: String?) -> String {
        guard let date = parseISO(iso) else { return "—" }
        return friendly(date)
    }

    /// «hace 5 minutos».
    static func relative(_ date: Date, now: Date = NxClock.now) -> String {
        relativeFormatter.localizedString(for: date, relativeTo: now)
    }
}

// MARK: - Estados en palabras de campo

/// Estados crudos del API («pendiente», «in_progress», «APPROVED»…) traducidos a
/// lo que entiende un técnico. Nunca se pinta el valor del enum tal cual.
enum NxStatusText {
    static func label(_ raw: String?) -> String {
        let clave = normalizar(raw)
        guard !clave.isEmpty else { return "—" }
        if let conocido = etiquetas[clave] { return conocido }
        let legible = clave.replacingOccurrences(of: "_", with: " ")
        return legible.prefix(1).uppercased() + legible.dropFirst()
    }

    static func tone(_ raw: String?) -> NxTone {
        let clave = normalizar(raw)
        if tonos.success.contains(clave) { return .success }
        if tonos.warning.contains(clave) { return .warning }
        if tonos.danger.contains(clave) { return .danger }
        if tonos.info.contains(clave) { return .info }
        return .neutral
    }

    private static func normalizar(_ raw: String?) -> String {
        (raw ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .replacingOccurrences(of: "-", with: "_")
            .replacingOccurrences(of: " ", with: "_")
    }

    private static let etiquetas: [String: String] = [
        "pending": "Pendiente", "pendiente": "Pendiente", "por_aprobar": "Por aprobar",
        "open": "Abierto", "abierto": "Abierto", "abierta": "Abierta", "new": "Nuevo", "nuevo": "Nuevo",
        "in_progress": "En curso", "en_proceso": "En curso", "en_curso": "En curso", "proceso": "En curso",
        "assigned": "Asignado", "asignado": "Asignado", "asignada": "Asignada",
        "on_hold": "En espera", "en_espera": "En espera", "waiting": "En espera",
        "approved": "Aprobado", "aprobado": "Aprobado", "aprobada": "Aprobada",
        "rejected": "Rechazado", "rechazado": "Rechazado", "rechazada": "Rechazada",
        "cancelled": "Cancelado", "canceled": "Cancelado", "cancelado": "Cancelado", "cancelada": "Cancelada",
        "no_cumplida": "No cumplida", "incumplida": "No cumplida",
        "completed": "Terminado", "done": "Terminado", "finished": "Terminado",
        "completado": "Terminado", "completada": "Terminada", "finalizado": "Terminado", "finalizada": "Terminada",
        "closed": "Cerrado", "cerrado": "Cerrado", "cerrada": "Cerrada",
        "resolved": "Resuelto", "resuelto": "Resuelto", "resuelta": "Resuelta",
        "paid": "Pagado", "pagado": "Pagado", "pagada": "Pagada",
        "partial": "Pago parcial", "parcial": "Pago parcial", "partially_paid": "Pago parcial",
        "overdue": "Vencido", "vencido": "Vencido", "vencida": "Vencida",
        "draft": "Borrador", "borrador": "Borrador",
        "sent": "Enviado", "enviado": "Enviado", "enviada": "Enviada",
        "delivered": "Entregado", "entregado": "Entregado", "entregada": "Entregada",
        "returned": "Devuelto", "devuelto": "Devuelto", "devuelta": "Devuelta",
        "active": "Activo", "activo": "Activo", "activa": "Activa",
        "inactive": "Inactivo", "inactivo": "Inactivo", "inactiva": "Inactiva",
        "scheduled": "Programado", "programado": "Programado", "programada": "Programada",
        "urgent": "Urgente", "urgente": "Urgente", "high": "Alta", "alta": "Alta",
        "medium": "Media", "media": "Media", "normal": "Normal", "low": "Baja", "baja": "Baja",
        "por_validar": "En revisión", "en_revision": "En revisión", "review": "En revisión",
        "comprobado": "Comprobado", "comprobada": "Comprobada", "por_comprobar": "Por comprobar",
        "disponible": "Disponible", "available": "Disponible", "en_uso": "En uso", "in_use": "En uso",
        "mantenimiento": "En mantenimiento", "maintenance": "En mantenimiento",
    ]

    private static let tonos: (success: Set<String>, warning: Set<String>, danger: Set<String>, info: Set<String>) = (
        success: ["approved", "aprobado", "aprobada", "completed", "done", "finished", "completado",
                  "completada", "finalizado", "finalizada", "paid", "pagado", "pagada", "resolved",
                  "resuelto", "resuelta", "delivered", "entregado", "entregada", "active", "activo",
                  "activa", "comprobado", "comprobada", "disponible", "available", "closed", "cerrado", "cerrada",
                  // «En curso» y «En uso» son SIEMPRE verdes (SISTEMA-APPS, ronda 5): el estado de lo que está vivo.
                  "in_progress", "en_proceso", "en_curso", "proceso", "en_uso", "in_use"],
        warning: ["pending", "pendiente", "por_aprobar", "on_hold", "en_espera", "waiting", "partial",
                  "parcial", "partially_paid", "draft", "borrador", "por_comprobar", "medium", "media",
                  "mantenimiento", "maintenance", "por_validar", "en_revision", "review"],
        danger: ["rejected", "rechazado", "rechazada", "overdue", "vencido", "vencida", "urgent",
                 "urgente", "high", "alta", "cancelled", "canceled", "cancelado", "cancelada",
                 "no_cumplida", "incumplida"],
        info: ["open", "abierto", "abierta", "new", "nuevo", "assigned", "asignado", "asignada", "sent",
               "enviado", "enviada", "scheduled", "programado", "programada", "returned", "devuelto", "devuelta"]
    )
}

// MARK: - Tarjeta

/// Tarjeta única (SISTEMA-APPS): superficie blanca, radio 16, borde de 1 px `border` y, como mucho,
/// una sombra de 1 px (sin halo difuso). `highlight` cambia el color del borde a 1,5 pt: úsalo solo
/// cuando la tarjeta ES la señal (una sola señal de estado, no franja + borde + punto).
private struct NxCardModifier: ViewModifier {
    var padding: CGFloat
    var highlight: Color?
    @Environment(\.nxEnLista) private var enLista

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface()
            // En una lista agrupada lo señalado se marca con un tinte de la fila, no con un borde de tarjeta.
            .background {
                if enLista, let highlight {
                    highlight.opacity(0.10)
                }
            }
            .overlay {
                if !enLista, let highlight {
                    RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                        .strokeBorder(highlight, lineWidth: 1.5)
                }
            }
    }
}

extension View {
    /// Tarjeta estándar: blanco, radio 16, borde 1 px, sin sombra difusa.
    func nxCard(padding: CGFloat = NxSpacing.screenH, highlight: Color? = nil) -> some View {
        modifier(NxCardModifier(padding: padding, highlight: highlight))
    }

    /// Área de toque mínima de 44 × 44 pt sin cambiar el dibujo.
    func nxTapTarget() -> some View {
        frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
    }
}

// MARK: - Botones

/// Botón de NIVEL 1 (principal): 54 de alto, radio `NxRadius.boton`, relleno de tinta, letra 15 SemiBold.
/// Ancho completo salvo `fullWidth: false`. Deshabilitado LEGIBLE: relleno `border` y letra `fg3`
/// (≈5:1, AA), no gris sobre gris. Una sola acción primaria visible por pantalla.
struct NxPrimaryButtonStyle: ButtonStyle {
    /// nil = tinta (maquetas aprobadas 16-12-2026: oscuro sobre claro, claro sobre oscuro). Con color, letra blanca.
    var tint: Color? = nil
    var fullWidth: Bool = true

    func makeBody(configuration: Configuration) -> some View {
        NxPrimaryButtonBody(configuration: configuration, tint: tint, fullWidth: fullWidth)
    }
}

private struct NxPrimaryButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let tint: Color?
    let fullWidth: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? (tint == nil ? NxColors.primarioTexto : Color.white) : NxColors.muted)
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .frame(maxWidth: fullWidth ? NxMetrics.botonAnchoMaximo : nil, minHeight: NxMetrics.primaryButtonHeight)
            .background(
                isEnabled ? (tint ?? NxColors.primario) : NxColors.seleccion,
                in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .opacity(configuration.isPressed ? 0.88 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
            .contentShape(Rectangle())
            // En iPad el tope a secas lo dejaba pegado a la izquierda: centrado en su lugar, como Android (`nxTopeDeBoton`).
            .frame(maxWidth: fullWidth ? .infinity : nil)
    }
}

/// Botón de NIVEL 2 (secundario): misma altura y radio (`NxRadius.boton`) que el principal, relleno suave del color de
/// su letra (verde de texto `brand-text`, AA) y sin marco. Destructivo: `tint: NxColors.dangerText`. Nivel 3 = `NxTextButtonStyle`.
struct NxSecondaryButtonStyle: ButtonStyle {
    var tint: Color = NxColors.brandText
    var fullWidth: Bool = true

    func makeBody(configuration: Configuration) -> some View {
        NxSecondaryButtonBody(configuration: configuration, tint: tint, fullWidth: fullWidth)
    }
}

/// El secundario compacto (Android `NxSecondaryButton(compacto = true)`): varias acciones en un renglón, 44 pt de toque.
struct NxBotonCompactoStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        let forma = RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
        return configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(NxColors.brandText)
            .padding(.horizontal, 16)
            .frame(minHeight: NxMetrics.minTap)
            .background(configuration.isPressed ? NxColors.border : NxColors.sunken, in: forma)
            .overlay(forma.strokeBorder(NxColors.border, lineWidth: 0.75))
            .contentShape(Rectangle())
    }
}

private struct NxSecondaryButtonBody: View {
    let configuration: ButtonStyleConfiguration
    let tint: Color
    let fullWidth: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        configuration.label
            .font(NxType.labelLarge)
            .lineLimit(1)
            .foregroundStyle(isEnabled ? tint : NxColors.muted)
            .padding(.horizontal, 18)
            .padding(.vertical, 12)
            .frame(maxWidth: fullWidth ? NxMetrics.botonAnchoMaximo : nil, minHeight: NxMetrics.primaryButtonHeight)
            // Maqueta v4 (24-12): fondo neutro con un filo fino; el color va solo en la letra (rojo en «Terminar jornada»).
            // Teñido de verde o rojo a todo lo ancho pesaba más que el botón principal.
            .background(
                configuration.isPressed ? NxColors.border : NxColors.sunken,
                in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
            )
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous)
                    .strokeBorder(NxColors.border, lineWidth: 0.75)
            )
            .scaleEffect(configuration.isPressed ? 0.98 : 1)
            .animation(.snappy(duration: 0.15), value: configuration.isPressed)
            .contentShape(Rectangle())
            .frame(maxWidth: fullWidth ? .infinity : nil)
    }
}

/// Botón de solo icono con su nombre para VoiceOver y 44 pt de toque.
struct NxIconButton: View {
    let systemName: String
    let label: String
    var tint: Color? = nil
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .symbolRenderingMode(.hierarchical)
                .foregroundStyle(tint.map { AnyShapeStyle($0) } ?? AnyShapeStyle(TintShapeStyle()))
                .nxTapTarget()
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }
}

// MARK: - Estados de pantalla

/// Primera carga en curso. SISTEMA-APPS: «Cargando: esqueleto con la forma real de la lista»; ya no
/// es un indicador girando con una frase. `text` se queda como lo que lee VoiceOver.
struct NxLoadingState: View {
    var text: String = "Cargando…"

    var body: some View {
        NxSkeletonList(itemCount: 3)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.m)
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(text)
    }
}

/// Bloques de carga con brillo mientras llega la primera carga de una lista.
/// Mismo dibujo que `NxSkeletonList` de Android (bloques de 72, radio 16).
struct NxSkeletonRows: View {
    var count: Int = 5

    var body: some View {
        NxSkeletonList(itemCount: count)
    }
}

/// La carga falló y no hay nada que enseñar (Android `NxErrorState`): círculo
/// rojo suave con la nube tachada, título 16 SemiBold, la causa en palabras de
/// campo y «Reintentar». Si ya había datos, usar `NxRefreshErrorBanner`.
struct NxErrorState: View {
    var title: String
    let message: String?
    var systemImage: String
    let retry: (() -> Void)?

    init(
        title: String = "No se pudo cargar",
        message: String?,
        systemImage: String = "icloud.slash",
        retry: (() -> Void)? = nil
    ) {
        self.title = title
        self.message = message
        self.systemImage = systemImage
        self.retry = retry
    }

    var body: some View {
        VStack(spacing: 10) {
            ZStack {
                Circle().fill(NxColors.dangerSoft)
                Image(systemName: systemImage)
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.danger)
            }
            .frame(width: 56, height: 56)
            .accessibilityHidden(true)
            Text(title)
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(NxFriendlyError.text(message))
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if retry != nil {
                NxPrimaryButton("Reintentar", systemImage: "arrow.clockwise", fullWidth: false, action: NxReintento.pedir)
                    .padding(.top, 4)
            }
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 40)
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .contain)
        .nxReintentaSolo(retry)
    }
}

/// Refresco fallido con datos viejos en pantalla: cinta, no pantalla en blanco.
/// Se dibuja como `NxRefreshErrorBanner` de Android.
struct NxStaleBanner: View {
    let message: String
    var retry: (() -> Void)? = nil

    var body: some View {
        NxRefreshErrorBanner(message: message, onRetry: retry)
    }
}
