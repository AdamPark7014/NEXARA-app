import SwiftUI

// Reglas y piezas visuales de Asistencias que no dependen de la pantalla: espejo de
// `AttendanceUx.kt`, `AttendanceBadges.kt`, `AttendanceCheckIn.kt` y
// `FaltasJustificadas.kt` de Android, con los mismos textos.

// MARK: - Iconos (Material de Android → SF Symbols)

enum AsisIcono {
    /// `Icons.AutoMirrored.Outlined.Login`.
    static let entrada = "arrow.right.to.line"
    /// `Icons.AutoMirrored.Outlined.Logout`.
    static let salida = "rectangle.portrait.and.arrow.right"
    /// `TaskAlt`.
    static let aprobado = "checkmark.circle"
    /// `Check`.
    static let hecho = "checkmark"
    /// `HourglassTop`.
    static let espera = "hourglass"
    /// `HighlightOff`.
    static let rechazado = "xmark.circle"
    /// `PhotoCamera`.
    static let foto = "camera"
    /// `Restaurant`.
    static let comida = "fork.knife"
    /// `Chat`.
    static let chat = "bubble.left"
    /// `CalendarMonth`.
    static let calendario = "calendar"
    /// `ErrorOutline`.
    static let error = "exclamationmark.circle"
    /// `GpsFixed`.
    static let gps = "scope"
    /// `AccessTime`.
    static let reloj = "clock"
    /// `CloudOff`.
    static let sinRed = "icloud.slash"
}

// MARK: - Piezas visuales

/// Texto con icono al frente (Android `NxIconText`): el icono mide 1,25 × la letra
/// salvo que se diga otra cosa, separado 6, y toma el color del texto.
struct AsisIconText: View {
    let text: String
    var systemImage: String?
    var fontSize: CGFloat = 13
    var weight: Font.Weight = .regular
    var color: Color = NxColors.fg
    var iconSize: CGFloat?
    var spacing: CGFloat = 6
    var lineLimit: Int?

    var body: some View {
        let lado = iconSize ?? fontSize * 1.25
        HStack(alignment: .center, spacing: spacing) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: lado * 0.8, weight: .regular))
                    .frame(width: lado, height: lado)
                    .foregroundStyle(color)
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(NxFont.fijo(size: fontSize, weight: weight))
                .foregroundStyle(color)
                .lineLimit(lineLimit)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Renglones que se acomodan con separación horizontal y vertical distintas
/// (`FlowRow` de Compose).
struct AsisFlowLayout: Layout {
    var horizontal: CGFloat = 6
    var vertical: CGFloat = 6

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let maxWidth = proposal.width ?? .infinity
        var x: CGFloat = 0
        var y: CGFloat = 0
        var rowHeight: CGFloat = 0
        var widest: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(ProposedViewSize(width: maxWidth, height: nil))
            if x > 0 && x + size.width > maxWidth {
                y += rowHeight + vertical
                x = 0
                rowHeight = 0
            }
            x += size.width + horizontal
            rowHeight = max(rowHeight, size.height)
            widest = max(widest, x - horizontal)
        }
        return CGSize(width: proposal.width ?? widest, height: y + rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX
        var y = bounds.minY
        var rowHeight: CGFloat = 0
        for subview in subviews {
            let size = subview.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
            if x > bounds.minX && x + size.width > bounds.maxX {
                y += rowHeight + vertical
                x = bounds.minX
                rowHeight = 0
            }
            subview.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(width: size.width, height: size.height))
            x += size.width + horizontal
            rowHeight = max(rowHeight, size.height)
        }
    }
}

/// Nota suave con icono (Android `SoftNote`): fondo del color al 9 % (superficie
/// hundida sin color), radio 12, icono de 18 y texto 13.
struct AsisSoftNote: View {
    let text: String
    var color: Color?
    var systemImage: String?

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            if let systemImage {
                Image(systemName: systemImage)
                    .font(.system(size: 15, weight: .regular))
                    .frame(width: 18, height: 18)
                    .foregroundStyle(color ?? NxColors.muted)
                    .padding(.top, 1)
                    .accessibilityHidden(true)
            }
            Text(text)
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(color.map { $0.opacity(0.09) } ?? NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }
}

/// Avisos de una checada como punto y palabra (Android `AvisosChecada`).
struct AvisosChecada: View {
    let avisos: [AttendanceBadge]

    var body: some View {
        AsisFlowLayout(horizontal: 14, vertical: 4) {
            ForEach(avisos) { aviso in
                NxStatusDot(text: aviso.texto, color: aviso.color, fontSize: 12, fontWeight: .semibold)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Etiqueta y motivo, cada uno en su renglón, y quién la justificó. Sin caja: una
/// línea de color de 2 a la izquierda basta (Android `FaltaJustificadaNota`).
struct FaltaJustificadaNota: View {
    let justificacion: AttendanceJustification

    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(FaltasJustificadas.texto(justificacion))
                .font(NxFont.fijo(size: 13, weight: .semibold))
                .foregroundStyle(AttendanceEstado.justificada.textColor)
                .fixedSize(horizontal: false, vertical: true)
            if let quien = FaltasJustificadas.quien(justificacion) {
                Text(quien)
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(NxColors.muted)
            }
        }
        .padding(.leading, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        // La raya mide lo que mide el texto, como `fillMaxHeight` dentro de `IntrinsicSize.Min`.
        .overlay(alignment: .leading) {
            Rectangle()
                .fill(AttendanceEstado.justificada.color)
                .frame(width: 2)
        }
    }
}

// MARK: - Insignias de una checada (contrato A)

/// Qué le pasó al registro y por qué (Android `AttendanceBadge`).
struct AttendanceBadge: Identifiable {
    let texto: String
    let color: Color
    var id: String { texto }
}

enum AttendanceBadges {
    // Tokens de TEXTO (AA): sirven de letra y de punto.
    static let ambar = NxColors.warningText
    static let rojo = NxColors.dangerText
    static let morado = NxColors.morado
    static let gris = NxColors.neutralText

    static let sinConexion = "Sin conexión"
    static let cierreAutomatico = "Cierre automático"
    static let corregida = "Corregida"

    /// «Revisar: La hora del teléfono no coincidía» (sin motivo, solo «Revisar»).
    static func revisarTexto(_ motivo: String?) -> String {
        let m = (motivo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return m.isEmpty ? "Revisar" : "Revisar: \(m)"
    }

    /// «450 m»; desde un kilómetro, «8.4 km».
    static func metros(_ m: Int) -> String {
        m < 1000 ? "\(m) m" : String(format: "%.1f km", locale: Locale(identifier: "en_US_POSIX"), Double(m) / 1000)
    }

    /// «Fuera de sitio · 450 m» · «Fuera de sitio · 450 m de Oficina».
    static func fueraDeSitioTexto(_ distanciaM: Int?, sitioNombre: String?) -> String {
        let distancia = distanciaM.flatMap { $0 >= 0 ? " · \(metros($0))" : nil } ?? ""
        let nombre = (sitioNombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let sitio = (!nombre.isEmpty && !distancia.isEmpty) ? " de \(nombre)" : ""
        return "Fuera de sitio\(distancia)\(sitio)"
    }

    /// Insignias en el orden en que importan: primero por qué no cuenta como normal,
    /// luego dónde y al final que alguien la corrigió.
    static func de(
        validacion: String?,
        motivoValidacion: String?,
        offline: Bool = false,
        fueraDeSitio: Bool = false,
        distanciaSitioM: Int? = nil,
        sitioNombre: String? = nil,
        cierreAutomatico: Bool = false,
        correcciones: Int = 0
    ) -> [AttendanceBadge] {
        var out: [AttendanceBadge] = []
        let estado = (validacion ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        let motivo = (motivoValidacion ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if offline { out.append(AttendanceBadge(texto: sinConexion, color: gris)) }
        if cierreAutomatico { out.append(AttendanceBadge(texto: Self.cierreAutomatico, color: ambar)) }
        if estado == "REVISAR" {
            out.append(AttendanceBadge(texto: revisarTexto(motivo), color: rojo))
        } else if estado == "PENDIENTE" && !offline {
            out.append(AttendanceBadge(texto: motivo.isEmpty ? sinConexion : revisarTexto(motivo), color: ambar))
        }
        if fueraDeSitio {
            out.append(AttendanceBadge(texto: fueraDeSitioTexto(distanciaSitioM, sitioNombre: sitioNombre), color: ambar))
        }
        if correcciones > 0 { out.append(AttendanceBadge(texto: corregida, color: morado)) }
        // Dos insignias con el mismo texto romperían el `ForEach`; además no informan dos veces.
        var vistos = Set<String>()
        return out.filter { vistos.insert($0.texto).inserted }
    }

    /// Insignias de una checada del equipo o del historial propio.
    static func de(_ punch: AttendancePunch?) -> [AttendanceBadge] {
        guard let punch else { return [] }
        return de(
            validacion: punch.validacion,
            motivoValidacion: punch.motivoValidacion,
            offline: punch.offline,
            fueraDeSitio: punch.fueraDeSitio,
            distanciaSitioM: punch.distanciaSitioM,
            sitioNombre: punch.sitioNombre,
            cierreAutomatico: punch.cierreAutomatico,
            correcciones: punch.correcciones.count
        )
    }

    /// Lo que el servidor contestó al registrar (APIs viejas no traen nada: lista vacía).
    static func deRegistro(_ raw: [String: Any]) -> [AttendanceBadge] {
        let fuera: Bool = {
            if let b = raw["fueraDeSitio"] as? Bool { return b }
            return (raw["fueraDeSitio"] as? NSNumber)?.boolValue ?? false
        }()
        return de(
            validacion: StockParse.str(raw["validacion"]),
            motivoValidacion: StockParse.str(raw["motivoValidacion"]),
            fueraDeSitio: fuera,
            distanciaSitioM: StockParse.int(raw["distanciaSitioM"]),
            sitioNombre: StockParse.str(raw["sitioNombre"])
        )
    }

    /// «Corregida por Christian: el reloj marcó la salida tarde».
    static func correccionTexto(_ c: AttendanceCorreccion) -> String {
        let quien = c.porNombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let motivo = c.motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        return "Corregida" + (quien.isEmpty ? "" : " por \(quien)") + (motivo.isEmpty ? "" : ": \(motivo)")
    }
}

// MARK: - Checada (textos de la confirmación)

enum AttendanceCheckInNota {
    /// Arriba de 200 m el servidor la acepta pero la deja «Revisar: Ubicación imprecisa».
    static let precisionARevisar: Double = 200
    /// Baja precisión: se avisa en pantalla antes de que el servidor lo marque.
    static let precisionBaja: Double = 100

    /// Sufijo de la confirmación: « · GPS ±12 m» o, sin coordenadas, el porqué
    /// (« · sin ubicación: la ubicación del teléfono está apagada», `UbicacionFalla.nota`).
    static func notaGps(hayCoords: Bool, accuracyM: Double?, mock: Bool, falla: String? = nil) -> String {
        if !hayCoords { return UbicacionFalla.nota(falla) }
        if mock { return " · ubicación simulada detectada" }
        guard let acc = accuracyM, acc.isFinite else { return " · GPS ok" }
        let metros = Int(acc)
        if acc > precisionARevisar { return " · GPS ±\(metros) m (quedará para revisar)" }
        if acc > precisionBaja { return " · GPS ±\(metros) m (baja precisión)" }
        return " · GPS ±\(metros) m"
    }
}

// MARK: - Faltas justificadas

/// Espejo de `FaltasJustificadas.kt`: solo Christian justifica, con motivo, un día
/// sin checada de entrada que no sea futuro.
enum FaltasJustificadas {
    static let motivoMinimo = 10
    static let motivoMaximo = 1000
    static let etiqueta = "Falta justificada"

    /// La justificación de ese día (`AAAA-MM-DD`), si la hay.
    static func delDia(_ lista: [AttendanceJustification], fecha: String) -> AttendanceJustification? {
        lista.first { String($0.fecha.prefix(10)) == fecha }
    }

    /// La etiqueta y, si hay motivo, el motivo en el renglón de abajo.
    /// Antes iban juntos: «Falta justificada · Incapacidad del IMSS».
    static func texto(_ j: AttendanceJustification) -> String {
        let motivo = j.motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        return motivo.isEmpty ? etiqueta : "\(etiqueta)\n\(motivo)"
    }

    /// «Justificó Christian Ruiz» para la línea de abajo.
    static func quien(_ j: AttendanceJustification) -> String? {
        let nombre = j.justificadaPor.trimmingCharacters(in: .whitespacesAndNewlines)
        return nombre.isEmpty ? nil : "Justificó \(nombre)"
    }

    static func motivoLimpio(_ motivo: String) -> String {
        motivo.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    static func motivoOk(_ motivo: String) -> Bool {
        motivoLimpio(motivo).count >= motivoMinimo
    }

    /// «Justificar falta» solo si quien ve puede, la persona no checó entrada ese
    /// día, aún no está justificado y el día no es futuro.
    static func ofrecerJustificar(puede: Bool, hayEntrada: Bool, yaJustificada: Bool, fecha: String, hoy: String) -> Bool {
        puede && !hayEntrada && !yaJustificada && !fecha.isEmpty && fecha <= hoy
    }
}

// MARK: - Equipo del día (cifras, filtros y título)

enum AttendanceUx {
    /// Lo que pide atención primero (capataz 13-12): sin entrada, sin salida, con avisos; después la falta
    /// justificada, quien está en jornada y quien ya completó. Dentro de cada grupo se respeta el orden del servidor.
    static func prioridad(_ row: AttendanceDayRow) -> Int {
        switch row.estado {
        case .ausente: return 0
        case .sinSalida: return 1
        case .justificada: return 3
        case .presente: return row.avisos.isEmpty ? 4 : 2
        case .completo: return row.avisos.isEmpty ? 5 : 2
        }
    }

    static func excepcionesPrimero(_ rows: [AttendanceDayRow]) -> [AttendanceDayRow] {
        rows.enumerated()
            .sorted { (prioridad($0.element), $0.offset) < (prioridad($1.element), $1.offset) }
            .map(\.element)
    }

    static let metricaEnJornada = "en_jornada"
    static let metricaCompletaron = "completaron"
    static let metricaSinChecada = "sin_checada"

    /// La tira de cifras del día: tres celdas y nada si no hay nadie que contar. Las cifras salen de las
    /// MISMAS filas que la lista, así que siempre cuadran con ella.
    static func metricas(_ rows: [AttendanceDayRow]) -> [NxMetric] {
        guard !rows.isEmpty else { return [] }
        let enJornada = rows.filter { $0.estado == .presente }.count
        let completaron = rows.filter { $0.estado == .completo }.count
        let sinEntrada = rows.filter { $0.estado == .ausente }.count
        return [
            NxMetric(
                clave: metricaEnJornada,
                etiqueta: "En jornada",
                valor: "\(enJornada)",
                pista: enJornada == 0 ? "nadie dentro" : "ya entraron"
            ),
            NxMetric(
                clave: metricaCompletaron,
                etiqueta: "Completaron",
                valor: "\(completaron)",
                pista: "entrada y salida"
            ),
            NxMetric(
                clave: metricaSinChecada,
                etiqueta: "Sin entrada",
                valor: "\(sinEntrada)",
                // Solo se tiñe si alguien falta, y en ámbar: es un aviso, no una alarma.
                pista: sinEntrada == 0 ? "todos registrados" : "falta preguntar por qué",
                color: sinEntrada > 0 ? NxColors.warningText : nil,
                pistaLineas: 2
            ),
        ]
    }

    static func estadoDeMetrica(_ clave: String) -> AttendanceEstado? {
        switch clave {
        case metricaEnJornada: return .presente
        case metricaCompletaron: return .completo
        case metricaSinChecada: return .ausente
        default: return nil
        }
    }

    static func metricaDeEstado(_ estado: AttendanceEstado?) -> String? {
        switch estado {
        case .presente: return metricaEnJornada
        case .completo: return metricaCompletaron
        case .ausente: return metricaSinChecada
        default: return nil
        }
    }

    struct Filtro: Identifiable {
        let estado: AttendanceEstado?
        let etiqueta: String
        let conteo: Int
        let color: Color?
        var id: String { estado?.rawValue ?? "todos" }
    }

    /// La única barra de filtros (solo filtra: las vistas son las pestañas). Cada estado va con su cuenta y se
    /// calla si nadie está en él («Falta justificada», «Sin salida», «Completó 0» no informan), salvo el que está
    /// elegido en ese momento, para que el filtro no desaparezca de debajo del dedo.
    static func filtros(_ rows: [AttendanceDayRow], seleccion: AttendanceEstado? = nil) -> [Filtro] {
        guard !rows.isEmpty else { return [] }
        var out = [Filtro(estado: nil, etiqueta: "Todos", conteo: rows.count, color: nil)]
        for estado in AttendanceEstado.allCases {
            let n = rows.filter { $0.estado == estado }.count
            if n > 0 || estado == seleccion {
                out.append(Filtro(estado: estado, etiqueta: estado.label, conteo: n, color: estado.color))
            }
        }
        return out
    }

    /// Mientras alguien tenga la jornada abierta, el reloj tiene que latir.
    static func hayJornadaAbierta(_ rows: [AttendanceDayRow], miJornadaAbierta: Bool) -> Bool {
        miJornadaAbierta || rows.contains { $0.estado == .presente || $0.estado == .sinSalida }
    }

    /// «Equipo» o «Sin entrada» cuando hay filtro. La cuenta NO va aquí: ya está en el filtro («Todos 10»), y la
    /// misma cifra no se repite en el chip y en el encabezado (SISTEMA-APPS). `visibles` se conserva por la firma.
    static func tituloLista(_ filtro: AttendanceEstado?, visibles: Int) -> String {
        filtro?.label ?? "Equipo"
    }

    /// Veinticuatro horas: pasado eso una jornada «abierta» no es un cronómetro, es un olvido de salida.
    private static let jornadaOlvidada: TimeInterval = 24 * 3600

    /// Chip de estado de una fila: la palabra y su tono (`nil` = falta justificada, que lleva el magenta de
    /// categoría). Una jornada abierta de más de 24 h no es «En jornada»: es «Sin salida».
    static func chip(estado: AttendanceEstado, entrada: String?, ahora: Date) -> (texto: String, tono: NxTone?) {
        if estado == .presente, let inicio = AttendanceClock.parse(entrada),
           NxClock.resolve(ahora).timeIntervalSince(inicio) >= jornadaOlvidada {
            return (AttendanceEstado.sinSalida.label, AttendanceEstado.sinSalida.tone)
        }
        return (estado.label, estado.tone)
    }

    /// ¿Esa jornada abierta ya es un olvido de salida? (más de 24 h desde la entrada, contra el reloj de la app).
    static func esSinSalida(entrada: String?, ahora: Date = NxClock.now) -> Bool {
        guard let inicio = AttendanceClock.parse(entrada) else { return false }
        return NxClock.resolve(ahora).timeIntervalSince(inicio) >= jornadaOlvidada
    }

    /// Horas de una fila en texto claro y 24 h, sin flechas ni guiones sueltos:
    /// «Entrada 14:05 · 4 h 5 min» (abierta), «Entrada 14:05 · Salida 18:30 · 4 h 25 min» (completa) o
    /// «Sin salida desde el 3 dic» (abierta hace más de 24 h). `nil` si no hay horas que decir.
    static func horas(estado: AttendanceEstado, entrada: String?, salida: String?, ahora: Date) -> String? {
        let inicio = AttendanceClock.parse(entrada)
        let reloj = NxClock.resolve(ahora)
        switch estado {
        case .presente, .sinSalida:
            guard let inicio else { return nil }
            let corrido = reloj.timeIntervalSince(inicio)
            if corrido >= jornadaOlvidada { return NxFormat.jornadaAbierta(desde: inicio, ahora: reloj) }
            let hora = "Entrada \(AttendanceClock.shortTime(inicio))"
            if corrido < 60 { return hora }
            return "\(hora) · \(NxFormat.jornadaAbierta(desde: inicio, ahora: reloj))"
        case .completo:
            var partes: [String] = []
            if let inicio { partes.append("Entrada \(AttendanceClock.shortTime(inicio))") }
            if let fin = AttendanceClock.parse(salida) {
                partes.append("Salida \(AttendanceClock.shortTime(fin))")
                if let inicio, fin.timeIntervalSince(inicio) >= 60 {
                    partes.append(NxFormat.duracion(segundos: fin.timeIntervalSince(inicio)))
                }
            }
            return partes.isEmpty ? nil : partes.joined(separator: " · ")
        case .justificada, .ausente:
            return nil
        }
    }

    /// Las horas a la derecha de cada persona («4 h 33 min»); nil si no hay nada que contar o la jornada quedó sin salida.
    static func horasDeFila(estado: AttendanceEstado, entrada: String?, salida: String?, ahora: Date) -> String? {
        guard let inicio = AttendanceClock.parse(entrada) else { return nil }
        let segundos: TimeInterval
        switch estado {
        case .presente: segundos = NxClock.resolve(ahora).timeIntervalSince(inicio)
        case .completo:
            guard let fin = AttendanceClock.parse(salida) else { return nil }
            segundos = fin.timeIntervalSince(inicio)
        case .sinSalida, .justificada, .ausente: return nil
        }
        guard segundos >= 60, segundos < jornadaOlvidada else { return nil }
        return NxFormat.duracion(segundos: segundos)
    }

    /// «Fuera de sitio · 8.4 km de Oficina» → «Fuera de sitio · 8.4 km»; el sitio exacto va en el detalle. `nil` si nadie lo marcó.
    static func fueraDeSitioDeFila(_ avisos: [String]) -> String? {
        guard let aviso = avisos.first(where: { $0.hasPrefix("Fuera de sitio") }) else { return nil }
        let partes = aviso.components(separatedBy: " · ")
        guard partes.count > 1 else { return partes[0] }
        return "\(partes[0]) · \(partes[1].components(separatedBy: " de ")[0])"
    }

    /// «47 min tarde» · «1 h 20 min tarde»; `nil` si llegó a tiempo.
    static func tarde(_ minutos: Int?) -> String? {
        guard let minutos, minutos > 0 else { return nil }
        let horas = minutos >= 60 ? "\(minutos / 60) h" : ""
        let resto = minutos % 60 > 0 ? "\(minutos % 60) min" : ""
        return [horas, resto, "tarde"].filter { !$0.isEmpty }.joined(separator: " ")
    }

    /// La línea de cada persona: «Entrada 08:31 · Operaciones», «Entrada 10:47 · 47 min tarde», «08:31 a 18:02», «Aún sin entrada hoy».
    static func lineaDeFila(
        estado: AttendanceEstado,
        entrada: String?,
        salida: String?,
        departamento: String,
        fueraDeSitio: String? = nil,
        trabajandoSinEntrada: Bool,
        esHoy: Bool,
        minutosTarde: Int? = nil
    ) -> String {
        // Quien llegó tarde lo dice en lugar del área: es lo que se busca al revisar la lista.
        let avisos = [tarde(minutosTarde), fueraDeSitio].compactMap { $0 }.joined(separator: " · ")
        let depto = avisos.isEmpty ? departamento.trimmingCharacters(in: .whitespacesAndNewlines) : avisos
        let hora = AttendanceClock.parse(entrada).map { AttendanceClock.shortTime($0) }
        let partes: [String?]
        switch estado {
        case .ausente:
            if trabajandoSinEntrada { return "Con actividad en curso, sin entrada" }
            return esHoy ? "Aún sin entrada hoy" : "No registró entrada"
        case .justificada: return "Con justificación"
        case .presente: partes = [hora.map { "Entrada \($0)" } ?? "Jornada abierta", depto]
        case .sinSalida: partes = [hora.map { "Entrada \($0)" }, "no registró su salida"]
        case .completo:
            let fin = AttendanceClock.parse(salida).map { AttendanceClock.shortTime($0) }
            if let hora, let fin { partes = ["\(hora) a \(fin)", depto] } else { partes = ["Jornada cerrada", depto] }
        }
        return partes.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// Lo que se lee bajo el chip de quien no checó: qué falta hacer (el jefe pregunta por qué).
    static func notaSinEntrada(trabajando: Bool) -> String {
        trabajando ? "Con actividad en curso · falta preguntar por qué" : "Falta preguntar por qué"
    }
}

// MARK: - Pestaña pedida desde fuera

/// Un aviso de comida o el botón «Comida» de Inicio abren Asistencias en su pestaña
/// «Comidas» (Android: `attendanceTab = "comidas"` + `selectTab(Attendance)`). El
/// shell deja aquí la pestaña y la pantalla la consume una vez.
@MainActor
final class AsistenciasPestanaPedida: ObservableObject {
    static let shared = AsistenciasPestanaPedida()
    @Published private(set) var pendiente: AsistenciasTab?
    /// La cifra de la tira con la que abre «Equipo» (desde Inicio: «2 sin entrada»); la lista la toma una vez.
    @Published private(set) var filtro: String?

    private init() {}

    func pedir(_ tab: AsistenciasTab, filtro cifra: String? = nil) {
        filtro = cifra
        pendiente = tab
    }

    /// La cifra pedida (si la hay), y se olvida.
    func consumirFiltro() -> String? {
        let cifra = filtro
        if cifra != nil { filtro = nil }
        return cifra
    }

    /// La pestaña pedida (si la hay), y se olvida.
    func consumir() -> AsistenciasTab? {
        let tab = pendiente
        if tab != nil { pendiente = nil }
        return tab
    }
}
