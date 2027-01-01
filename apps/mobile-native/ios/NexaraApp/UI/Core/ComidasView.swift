import SwiftUI
import UIKit

/// Estados de la hora de comida (espejo de `ComidasPanel` web).
enum LunchUI {
    /// `icon` es un SF Symbol para `CoreChip(icon:)`.
    static func revision(_ record: LunchRecord?) -> (label: String, icon: String, color: Color)? {
        guard let estado = record?.revisionEstado, !estado.isEmpty else { return nil }
        switch estado {
        case "APROBADA": return ("Justificación aprobada", "checkmark.circle", CorePalette.green)
        case "RECHAZADA": return ("Justificación rechazada", "xmark.circle", CorePalette.red)
        default: return ("Por aprobar", "hourglass", CorePalette.orange)
        }
    }

    static func estado(_ record: LunchRecord?) -> (label: String, icon: String, color: Color) {
        guard let record else { return ("Sin registrar", "minus.circle", CorePalette.slate) }
        if record.isOut { return ("En comida", "fork.knife", CorePalette.blue) }
        if let minutos = record.minutos { return ("Comió \(NxFormat.duracion(minutos: minutos))", "checkmark", CorePalette.green) }
        return ("Ya regresó", "checkmark", CorePalette.green)
    }

    /// «15:05» (24 h, hora de México); «—» si no hay hora.
    static func hour(_ iso: String?) -> String {
        CoreFormat.date(iso).map { NxFormat.time($0) } ?? "—"
    }

    /// «Tu jefe la aprobó: «…»» o «Ana aprobó.».
    static func reviewedLine(_ record: LunchRecord, mine: Bool) -> String {
        let name = CoreFormat.shortName(record.revisadoPor)
        let approved = record.revisionEstado == "APROBADA"
        var text: String
        if mine {
            text = "\(name.isEmpty ? "Tu jefe" : name) \(approved ? "la aprobó" : "la rechazó")"
        } else {
            text = "\(name.isEmpty ? "—" : name) \(approved ? "aprobó" : "rechazó")"
        }
        if let notas = record.revisionNotas, !notas.isEmpty {
            text += ": «\(notas)»"
        } else {
            text += "."
        }
        return text
    }
}

/// Textos de las comidas que no dependen de la API.
enum ComidasTextos {
    /// Las ventanas que ve un jefe en su equipo (oficina y campo), en 24 h y sin jerga de cuadrilla.
    static let ventanasDelEquipo = "Oficina de 15:00 a 16:00; en campo, una hora libre entre 13:00 y 17:00."
}

/// Antes de la cámara se pregunta dónde está: en oficina, foto del escritorio; fuera, la personal con su motivo.
private struct LunchLugarRequest: Identifiable {
    let id = UUID()
    let checkIn: Bool
    let askReason: Bool
}

private struct LunchCameraRequest: Identifiable {
    let id = UUID()
    /// `true` = salida a comer; `false` = regreso.
    let checkIn: Bool
    let enOficina: Bool
    let motivoFuera: String?
    /// El horario ya dice que va a destiempo: se toma la foto igual y el motivo
    /// se escribe después, con la foto ya guardada.
    let askReason: Bool
}

/// Foto ya tomada que espera el motivo antes de mandarse.
private struct LunchPendingPhoto: Identifiable {
    let id = UUID()
    let checkIn: Bool
    let enOficina: Bool
    let motivoFuera: String?
    let photo: CapturedGeoPhoto
    /// Lo que contestó el API cuando fue él quien dijo que era a destiempo.
    let serverMessage: String?
}

private enum LunchRegisterOutcome {
    case done
    case needsReason(String)
    case failed(String)
}

private struct LunchReviewRequest: Identifiable {
    let id = UUID()
    let row: LunchTeamRow
    let record: LunchRecord
    let decision: String
}

private struct LunchFilterOption: Identifiable {
    let key: String
    let label: String
    let count: Int?
    var id: String { key }
}

/// «Comidas» de Asistencias: tu salida y regreso con foto (todos menos Dirección)
/// y, para jefes, las comidas de su gente con aprobación de las que fueron a destiempo.
struct ComidasView: View {
    /// Día que impone la pantalla de Asistencias cuando esta vista va dentro de
    /// su pestaña «Comidas»; `nil` cuando se abre sola (aviso o enlace).
    let externalFecha: Date?

    @ObservedObject private var session = SessionStore.shared
    @State private var myDay: LunchMyDay?
    @State private var myDayError: String?
    @State private var team: LunchTeamResponse?
    @State private var teamError: String?
    @State private var loading = true
    @State private var fecha = NxClock.now
    @State private var filter = "todos"
    @State private var notice: String?
    @State private var now = NxClock.now
    @State private var camera: LunchCameraRequest?
    @State private var lugar: LunchLugarRequest?
    /// Elegido el lugar, la cámara abre al cerrarse esa hoja: dos pantallas a la vez no se pueden presentar.
    @State private var cameraTrasLugar: LunchCameraRequest?
    @State private var pendingPhoto: LunchPendingPhoto?
    @State private var reasonRequest: LunchPendingPhoto?
    /// El API dijo que ya es a destiempo: la próxima vez se pide el motivo.
    @State private var forceReason = false
    @State private var review: LunchReviewRequest?
    @State private var photo: CorePhotoItem?
    /// `mi-dia.ahora` menos el reloj del teléfono.
    @State private var clockOffset: TimeInterval = 0

    /// El día que se ve y, opcional, lo que va arriba del contenido dentro del mismo desplazamiento (el navegador de
    /// día de Asistencias: se mueve con la lista, no queda fijo bajo las pestañas).
    let encabezado: AnyView?

    init(fecha: Date? = nil, encabezado: AnyView? = nil) {
        externalFecha = fecha
        self.encabezado = encabezado
        _fecha = State(initialValue: fecha ?? NxClock.now)
    }

    /// En demo la persona sí registra su comida (y ve la de su equipo).
    private var isCeo: Bool { !DemoMode.isActive && CoreOrg.isCeo(session.currentUser?.email) }
    private var effectiveFecha: Date { externalFecha ?? fecha }
    private var isToday: Bool { AttendanceClock.isToday(effectiveFecha) }

    /// Hora del **servidor**: el reloj del teléfono puede ir adelantado y una
    /// comida a tiempo acababa pidiendo justificación por esos minutos. En el demo manda el reloj de la app
    /// (`NxClock`: las 09:41 fijas), que es el de los datos.
    private func serverNow() -> Date {
        DemoMode.isActive ? NxClock.now : Date().addingTimeInterval(clockOffset)
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let encabezado { encabezado }
                if let notice {
                    Text(notice)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.successText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                if isCeo {
                    Text("Dirección supervisa las comidas: no registra la suya.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                } else if !isToday {
                    Text("Tu comida de ese día no se puede cambiar.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                } else if let myDay, myDay.debeRegistrar {
                    myDayCard(myDay)
                } else if let myDayError {
                    NxStaleBanner(message: myDayError) { Task { await load() } }
                } else if loading {
                    NxLoadingState(text: "Cargando tu comida…")
                }

                if !isCeo, let myDay, myDay.debeRegistrar {
                    CorregirBoton(
                        modulo: .comida,
                        registro: AttendanceClock.today(),
                        dias: CorregirReglas.dias(hoy: AttendanceClock.today()),
                        etiqueta: "Corregir mi comida",
                        onHecho: { Task { await load() } }
                    )
                }

                if let team, team.hasTeam {
                    teamSection(team)
                } else if let teamError, isCeo {
                    NxErrorState(message: teamError) { Task { await loadTeam() } }
                }
            }
            .padding(NxSpacing.screenH)
        }
        // Dentro de Asistencia el fondo ya lo pone la pantalla: otro degradado encima dejaba un rectángulo a la vista.
        .background {
            if encabezado == nil { NxFondoProfundo().ignoresSafeArea() }
        }
        // Dentro de Asistencia (con `encabezado`) el título es el de la pestaña raíz: antes el título grande pasaba a
        // decir «Comidas» al cambiar de pestaña interna (revisión estricta 07-12).
        .modifier(ComidasTituloSiSuelta(suelta: encabezado == nil))
        .task { await load() }
        .task { await tickEvery30s() }
        .nxRecargable { await load() }
        .onChange(of: fecha) { _, _ in
            Task { await loadTeam() }
        }
        .onChange(of: externalFecha) { _, _ in
            Task { await load() }
        }
        .sheet(item: $lugar, onDismiss: {
            camera = cameraTrasLugar
            cameraTrasLugar = nil
        }) { pedido in
            LunchLugarSheet { enOficina, motivo in
                cameraTrasLugar = LunchCameraRequest(checkIn: pedido.checkIn, enOficina: enOficina, motivoFuera: motivo, askReason: pedido.askReason)
                lugar = nil
            }
        }
        .fullScreenCover(item: $camera, onDismiss: openReasonAfterCamera) { request in
            GeoPhotoCaptureView(
                title: ComidasFotoRules.titulo(checkIn: request.checkIn, enOficina: request.enOficina),
                confirmLabel: request.askReason ? "Continuar" : "Registrar con esta foto",
                requireLocation: false,
                subtitulo: ComidasFotoRules.subtitulo(checkIn: request.checkIn, enOficina: request.enOficina),
                abrirConFrontal: !request.enOficina,
                onConfirm: { captured in
                    if request.askReason {
                        pendingPhoto = LunchPendingPhoto(checkIn: request.checkIn, enOficina: request.enOficina, motivoFuera: request.motivoFuera, photo: captured, serverMessage: nil)
                        camera = nil
                        return nil
                    }
                    switch await register(checkIn: request.checkIn, enOficina: request.enOficina, motivoFuera: request.motivoFuera, photo: captured, reason: nil) {
                    case .done:
                        camera = nil
                        return nil
                    case .needsReason(let message):
                        // El API decidió con su reloj: la foto no se tira.
                        pendingPhoto = LunchPendingPhoto(checkIn: request.checkIn, enOficina: request.enOficina, motivoFuera: request.motivoFuera, photo: captured, serverMessage: message)
                        camera = nil
                        return nil
                    case .failed(let message):
                        return message
                    }
                },
                onCancel: { camera = nil }
            )
        }
        .sheet(item: $reasonRequest) { pending in
            LunchReasonSheet(
                pending: pending,
                windowText: myDay?.windowText ?? "15:00 a 16:00",
                lateReturnText: myDay?.lateReturnText ?? "Ya pasó la hora de regreso"
            ) { reason in
                await register(checkIn: pending.checkIn, enOficina: pending.enOficina, motivoFuera: pending.motivoFuera, photo: pending.photo, reason: reason)
            }
        }
        .sheet(item: $review) { request in
            LunchReviewSheet(request: request) { message in
                notice = message
                Task { await loadTeam() }
            }
        }
        .fullScreenCover(item: $photo) { item in
            CorePhotoViewer(item: item)
        }
    }

    // MARK: Mi comida

    @ViewBuilder
    private func myDayCard(_ day: LunchMyDay) -> some View {
        switch day.siguiente {
        case "salida":
            checkInCard(day)
        case "regreso":
            if let record = day.registro {
                returnCard(day, record: record)
            }
        case "listo":
            if let record = day.registro {
                doneCard(record)
            }
        default:
            EmptyView()
        }
    }

    private func outsideWindow(_ day: LunchMyDay) -> Bool {
        guard let inicio = CoreFormat.date(day.ventana?.inicio),
              let fin = CoreFormat.date(day.ventana?.fin) else { return day.salidaADestiempo }
        return now < inicio || now > fin
    }

    private func lateReturn(_ day: LunchMyDay) -> Bool {
        guard let limite = CoreFormat.date(day.ventana?.regresoLimite) else { return day.regresoADestiempo }
        return now > limite
    }

    private func checkInCard(_ day: LunchMyDay) -> some View {
        let late = outsideWindow(day)
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 4) {
                    NxIconText(systemName: "fork.knife", text: "Tu hora de comida", tint: NxColors.brandText)
                        .font(NxType.titleMedium)
                    Text("Horario: \(day.windowText). Registra tu salida y tu regreso con foto.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 4)
                CoreChip(
                    icon: late ? "clock.badge.exclamationmark" : "checkmark.circle",
                    text: late ? "Fuera de horario" : "Es tu horario",
                    color: late ? CorePalette.orange : CorePalette.green
                )
            }
            if late {
                Text("Si sales a comer ahora tendrás que escribir por qué; tu jefe lo aprobará o rechazará.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.warningText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            NxPrimaryButton("Salir a comer", systemImage: "fork.knife") {
                startRegister(checkIn: true, late: late)
            }
        }
        .coreCard()
    }

    private func returnCard(_ day: LunchMyDay, record: LunchRecord) -> some View {
        let late = lateReturn(day)
        let since = CoreFormat.date(record.checkinTime) ?? now
        let minutes = max(0, Int(now.timeIntervalSince(since) / 60))
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                LunchPhotoThumb(url: record.checkinPhotoUrl, title: "Tu foto de salida a comer", time: record.checkinTime) { photo = $0 }
                VStack(alignment: .leading, spacing: 4) {
                    NxIconText(systemName: "fork.knife", text: "Estás en tu hora de comida", tint: NxColors.brandText)
                        .font(NxType.titleMedium)
                    Text("Saliste a las \(LunchUI.hour(record.checkinTime)) · llevas \(NxFormat.duracion(minutos: minutes))")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    if let revision = LunchUI.revision(record) {
                        CoreChip(icon: revision.icon, text: revision.label, color: revision.color)
                    }
                }
            }
            if late {
                NxIconText(systemName: "clock.badge.exclamationmark", text: "\(day.lateReturnText): al registrar tendrás que escribir por qué.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.warningText)
            }
            NxPrimaryButton("Ya regresé", systemImage: "arrow.uturn.backward") {
                startRegister(checkIn: false, late: late)
            }
        }
        .coreCard()
    }

    private func doneCard(_ record: LunchRecord) -> some View {
        let revision = LunchUI.revision(record)
        let minutes = record.minutos.map { " · \(NxFormat.duracion(minutos: $0))" } ?? ""
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 12) {
                LunchPhotoThumb(url: record.checkinPhotoUrl, title: "Tu foto de salida a comer", time: record.checkinTime) { photo = $0 }
                LunchPhotoThumb(url: record.checkoutPhotoUrl, title: "Tu foto de regreso", time: record.checkoutTime) { photo = $0 }
                VStack(alignment: .leading, spacing: 4) {
                    NxIconText(systemName: "fork.knife", text: "Comida registrada", tint: NxColors.brandText)
                        .font(NxType.titleMedium)
                    Text("Salida \(LunchUI.hour(record.checkinTime)) · Regreso \(LunchUI.hour(record.checkoutTime))\(minutes)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    CoreChip(
                        icon: revision?.icon ?? "checkmark.circle",
                        text: revision?.label ?? "A tiempo",
                        color: revision?.color ?? CorePalette.green
                    )
                }
            }
            if let estado = record.revisionEstado, !estado.isEmpty, estado != "PENDIENTE" {
                Text(LunchUI.reviewedLine(record, mine: true))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        // Una sola señal de estado: el chip. Sin borde de color.
        .coreCard()
    }

    /// La foto va primero: pedir el motivo antes obligaba a escribirlo, salir a
    /// la cámara y volver, y un tropiezo en medio perdía las dos cosas.
    private func startRegister(checkIn: Bool, late: Bool) {
        notice = nil
        lugar = LunchLugarRequest(checkIn: checkIn, askReason: late || forceReason)
    }

    /// La cámara ya se cerró: si la foto quedó esperando motivo, se pide ahora.
    private func openReasonAfterCamera() {
        guard let pending = pendingPhoto else { return }
        pendingPhoto = nil
        reasonRequest = pending
    }

    @MainActor
    private func register(checkIn: Bool, enOficina: Bool, motivoFuera: String?, photo captured: CapturedGeoPhoto, reason: String?) async -> LunchRegisterOutcome {
        do {
            let sent: Bool
            if checkIn {
                sent = try await LunchCoreRepository.shared.checkIn(
                    photoDataUrl: captured.dataUrl,
                    justificacion: reason,
                    fotoTipo: ComidasFotoRules.fotoTipo(enOficina: enOficina),
                    motivoFuera: motivoFuera,
                    at: serverNow()
                )
            } else {
                sent = try await LunchCoreRepository.shared.checkOut(
                    photoDataUrl: captured.dataUrl,
                    justificacion: reason,
                    fotoTipo: ComidasFotoRules.fotoTipo(enOficina: enOficina),
                    motivoFuera: motivoFuera,
                    at: serverNow()
                )
            }
            forceReason = false
            if !sent {
                notice = CoreError.queuedOffline.errorDescription
            } else if checkIn {
                notice = reason != nil
                    ? "Registraste tu salida a comer: tu justificación quedó por aprobar."
                    : "Registraste tu salida a comer: ¡buen provecho!"
            } else {
                notice = reason != nil
                    ? "Registraste tu regreso: tu justificación quedó por aprobar."
                    : "Registraste tu regreso de comer."
            }
            await load()
            return .done
        } catch {
            let message = error.toUserMessage(fallback: "No se pudo registrar tu comida")
            let lower = message.lowercased()
            // La API decide con su hora: si dice que ya es a destiempo, se
            // conserva la foto y solo se pide el motivo.
            if reason == nil && (lower.contains("horario") || lower.contains("hora de regreso") || lower.contains("por qué")) {
                forceReason = true
                return .needsReason(message)
            }
            return .failed(message)
        }
    }

    // MARK: Equipo

    private func filterOptions(_ team: LunchTeamResponse) -> [LunchFilterOption] {
        let resumen = team.resumen
        let todas = [
            LunchFilterOption(key: "todos", label: "Todos", count: resumen?.total),
            LunchFilterOption(key: "pendientes", label: "Por aprobar", count: resumen?.pendientes),
            LunchFilterOption(key: "destiempo", label: "Fuera de horario", count: resumen?.aDestiempo),
            LunchFilterOption(key: "comiendo", label: "En comida", count: resumen?.enComida),
            LunchFilterOption(key: "sin", label: "Sin registrar", count: resumen.map { $0.total - $0.registraron }),
        ]
        // Un filtro sin nadie no informa («En comida 0»): se calla, salvo el que está elegido.
        return todas.filter { $0.key == "todos" || $0.key == filter || ($0.count ?? 1) > 0 }
    }

    private func filteredRows(_ team: LunchTeamResponse) -> [LunchTeamRow] {
        switch filter {
        case "pendientes": return team.filas.filter { $0.registro?.revisionEstado == "PENDIENTE" }
        case "destiempo": return team.filas.filter { !($0.registro?.revisionEstado ?? "").isEmpty }
        case "comiendo": return team.filas.filter { $0.registro?.isOut == true }
        case "sin": return team.filas.filter { $0.registro == nil }
        default: return team.filas
        }
    }

    private func teamSection(_ team: LunchTeamResponse) -> some View {
        let rows = filteredRows(team)
        let nadieComio = (team.resumen?.registraron ?? 0) == 0
        return VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            NxSectionHeader(
                title: team.toda ? "Comidas de todos" : "Comidas de tu equipo",
                subtitle: team.subtitulo
            )
            .padding(.top, NxSpacing.listGap)
            // Dentro de Asistencias manda el día de esa pantalla; suelta, el suyo.
            if externalFecha == nil {
                NxFechaCampo(label: "Día", value: $fecha.comoDia, permitirLimpiar: false, hasta: NxClock.now, fondoEtiqueta: NxColors.surface)
            }
            if let teamError {
                NxStaleBanner(message: teamError) { Task { await loadTeam() } }
            }
            if nadieComio {
                // Nadie ha salido a comer (a media mañana, o un día sin registros): una frase, no diez tarjetas
                // «Sin registrar».
                NxEmptyState(
                    title: isToday ? "Nadie ha salido a comer" : "Nadie registró su comida",
                    subtitle: isToday
                        ? "Aquí aparece la comida de cada persona cuando registre su salida."
                        : "Ese día no hay comidas registradas en tu equipo.",
                    systemImage: "fork.knife"
                )
            } else {
                // Carrusel único de filtros, de borde a borde: primer chip a 16 y último desvanecido.
                NxFilterBar {
                    ForEach(filterOptions(team)) { option in
                        NxFilterPill(label: option.label, count: option.count, selected: filter == option.key) {
                            filter = option.key
                        }
                    }
                }
                .nxSangradoHorizontal()
                if rows.isEmpty {
                    Text("Nadie en este filtro.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, NxSpacing.l)
                }
                ForEach(rows) { row in
                    LunchTeamRowCard(
                        row: row,
                        // Quien decide sobre las comidas de su gente también las corrige.
                        registroCorregible: team.decide == false
                            ? nil
                            : "\(FieldOpsDayRepository.dayString(effectiveFecha)):\(row.userId)",
                        onCorregido: { Task { await loadTeam() } },
                        onReview: { record, decision in
                            review = LunchReviewRequest(row: row, record: record, decision: decision)
                        },
                        onPhoto: { photo = $0 }
                    )
                }
            }
        }
    }

    // MARK: Carga

    @MainActor
    private func load() async {
        loading = true
        defer { loading = false }
        now = serverNow()
        // `mi-dia` solo existe para hoy: un día pasado ya no se registra.
        if !isCeo && isToday {
            do {
                let day = try await LunchCoreRepository.shared.myDay()
                myDay = day
                if let ahora = CoreFormat.date(day.ahora) {
                    clockOffset = ahora.timeIntervalSince(Date())
                    now = serverNow()
                }
                myDayError = nil
            } catch {
                myDayError = error.toUserMessage(fallback: "No se pudo cargar tu comida")
            }
        } else {
            myDay = nil
        }
        await loadTeam()
    }

    @MainActor
    private func loadTeam() async {
        do {
            team = try await LunchCoreRepository.shared.team(fecha: FieldOpsDayRepository.dayString(effectiveFecha))
            teamError = nil
        } catch {
            teamError = error.toUserMessage(fallback: "No se pudieron cargar las comidas del equipo")
        }
    }

    @MainActor
    private func tickEvery30s() async {
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: 30_000_000_000)
            if Task.isCancelled { break }
            now = serverNow()
        }
    }
}

// MARK: - Piezas

private struct LunchPhotoThumb: View {
    let url: String?
    let title: String
    let time: String?
    let onPhoto: (CorePhotoItem) -> Void

    var body: some View {
        if let url, !url.isEmpty {
            Button {
                onPhoto(CorePhotoItem(title: title, url: url, time: time))
            } label: {
                AuthenticatedImage(url: url)
                    .frame(width: 64, height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.m))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Ver \(title)")
        }
    }
}

private struct LunchTeamRowCard: View {
    let row: LunchTeamRow
    /// `AAAA-MM-DD:persona`; `nil` = solo mira.
    let registroCorregible: String?
    let onCorregido: () -> Void
    let onReview: (LunchRecord, String) -> Void
    let onPhoto: (CorePhotoItem) -> Void

    private var short: String { CoreFormat.shortName(row.nombre) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            header
            if let record = row.registro {
                recordDetail(record)
            }
            if let registroCorregible {
                CorregirBoton(
                    modulo: .comida,
                    registro: registroCorregible,
                    alAbrir: true,
                    etiqueta: row.registro == nil ? "Poner comida" : "Corregir",
                    onHecho: onCorregido
                )
            }
        }
        // Una sola señal de estado por tarjeta: los chips de arriba. Sin borde de color.
        .coreCard()
    }

    private var header: some View {
        let estado = LunchUI.estado(row.registro)
        return HStack(alignment: .top, spacing: 12) {
            CoreAvatar(name: row.nombre, url: row.avatarUrl, size: 40)
            VStack(alignment: .leading, spacing: 4) {
                Text(row.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let puesto = row.puesto, !puesto.isEmpty {
                    Text(puesto)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                CoreFlowLayout {
                    CoreChip(icon: estado.icon, text: estado.label, color: estado.color)
                    if let revision = LunchUI.revision(row.registro) {
                        CoreChip(icon: revision.icon, text: revision.label, color: revision.color)
                    }
                }
            }
        }
    }

    private func recordDetail(_ record: LunchRecord) -> some View {
        let salida = "Salida \(LunchUI.hour(record.checkinTime))"
        let regreso = record.isOut ? "sigue en comida" : "Regreso \(LunchUI.hour(record.checkoutTime))"
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                LunchPhotoThumb(url: record.checkinPhotoUrl, title: "\(short) · salida", time: record.checkinTime, onPhoto: onPhoto)
                LunchPhotoThumb(url: record.checkoutPhotoUrl, title: "\(short) · regreso", time: record.checkoutTime, onPhoto: onPhoto)
                VStack(alignment: .leading, spacing: 2) {
                    Text("\(salida) · \(regreso)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg)
                        .monospacedDigit()
                        .fixedSize(horizontal: false, vertical: true)
                    if let minutos = record.minutos {
                        Text(NxFormat.duracion(minutos: minutos))
                            .font(NxType.labelMedium)
                            .foregroundStyle(NxColors.muted)
                    }
                }
            }
            if let text = record.checkinMotivoFuera, !text.isEmpty {
                NxIconText(systemName: "text.bubble", text: "Salió fuera de oficina: «\(text)»")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
            }
            if let text = record.checkoutMotivoFuera, !text.isEmpty {
                NxIconText(systemName: "text.bubble", text: "Regresó fuera de oficina: «\(text)»")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
            }
            if let text = record.checkinJustificacion, !text.isEmpty {
                NxIconText(systemName: "text.bubble", text: "Salida a las \(LunchUI.hour(record.checkinTime)): «\(text)»")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
            }
            if let text = record.checkoutJustificacion, !text.isEmpty {
                NxIconText(systemName: "text.bubble", text: "Regreso a las \(LunchUI.hour(record.checkoutTime)): «\(text)»")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
            }
            if let estado = record.revisionEstado, !estado.isEmpty, estado != "PENDIENTE" {
                Text(LunchUI.reviewedLine(record, mine: false))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if row.canReview {
                reviewActions(record)
            }
        }
    }

    @ViewBuilder
    private func reviewActions(_ record: LunchRecord) -> some View {
        if record.revisionEstado == "PENDIENTE" {
            NxDecisionButtons(
                approveLabel: "Aprobar",
                rejectLabel: "Rechazar",
                onApprove: { onReview(record, "aprobar") },
                onReject: { onReview(record, "rechazar") }
            )
        } else {
            NxSecondaryButton("Cambiar decisión", fullWidth: true) {
                onReview(record, record.revisionEstado == "APROBADA" ? "rechazar" : "aprobar")
            }
        }
    }
}

/// Antes de la cámara: todos toman foto de su escritorio, y quien no está en oficina se toma la personal
/// diciendo por qué (Adam, 04-11). No cuenta en KPI ni en nómina: lo ve quien revisa comidas.
///
/// Hoja única (`NxSheet`): las dos opciones son una lista con la elegida marcada, y «Continuar» dice por qué está
/// apagado mientras no se pueda avanzar.
private struct LunchLugarSheet: View {
    let onElegir: (_ enOficina: Bool, _ motivo: String?) -> Void

    private enum Lugar: Hashable {
        case oficina, fuera
    }

    @Environment(\.dismiss) private var dismiss
    @State private var lugar: Lugar?
    @State private var motivo = ""

    private var puedeContinuar: Bool {
        switch lugar {
        case .oficina?: return true
        case .fuera?: return ComidasFotoRules.motivoValido(motivo)
        case nil: return false
        }
    }

    /// Por qué «Continuar» está apagado.
    private var razon: String {
        lugar == .fuera
            ? "Elige o escribe por qué no estás en oficina para continuar."
            : "Elige dónde estás para continuar."
    }

    private var pie: String {
        lugar == .fuera
            ? "Te tomas la foto personal. Lo ve quien revisa comidas."
            : "En oficina, la foto es de tu escritorio limpio y en orden."
    }

    var body: some View {
        NxSheet(
            title: "¿Dónde estás?",
            actionLabel: "Continuar",
            actionEnabled: puedeContinuar,
            disabledReason: razon,
            onCancel: { dismiss() },
            onAction: continuar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxFormGroup(footer: pie) {
                    NxChoiceList(
                        opciones: [
                            NxOpcion(id: Lugar.oficina, titulo: "Estoy en oficina", systemImage: "building.2"),
                            NxOpcion(id: Lugar.fuera, titulo: "No estoy en oficina", systemImage: "mappin.and.ellipse"),
                        ],
                        seleccion: lugar,
                        onSelect: { elegido in
                            lugar = elegido
                            if elegido == .oficina { motivo = "" }
                        }
                    )
                }
                if lugar == .fuera {
                    NxFormGroup(header: "¿Por qué no estás en oficina?") {
                        NxChoiceList(
                            opciones: ComidasFotoRules.motivosFuera.map { NxOpcion(id: $0, titulo: $0) },
                            seleccion: ComidasFotoRules.motivosFuera.contains(motivo) ? motivo : nil,
                            onSelect: { motivo = $0 }
                        )
                    }
                    CampoDelineado(
                        etiqueta: "Otro motivo",
                        texto: $motivo,
                        ayuda: "Si no es ninguno de los de arriba, escríbelo.",
                        maxLargo: 80
                    )
                }
            }
        }
    }

    private func continuar() {
        guard puedeContinuar, let lugar else { return }
        switch lugar {
        case .oficina:
            onElegir(true, nil)
        case .fuera:
            onElegir(false, motivo.trimmingCharacters(in: .whitespacesAndNewlines))
        }
    }
}

/// El motivo, con la foto ya tomada delante: se registra desde aquí, sin
/// volver a la cámara.
private struct LunchReasonSheet: View {
    let pending: LunchPendingPhoto
    let windowText: String
    /// «Ya pasó la hora de regreso (16:05)», con el límite de la API.
    var lateReturnText: String = "Ya pasó la hora de regreso"
    let onSubmit: (String) async -> LunchRegisterOutcome

    @Environment(\.dismiss) private var dismiss
    @State private var reason = ""
    @State private var error: String?
    @State private var saving = false

    private var motivoOk: Bool {
        reason.trimmingCharacters(in: .whitespacesAndNewlines).count >= LunchCoreRepository.minReason
    }

    var body: some View {
        NxSheet(
            title: pending.checkIn ? "Salir a comer" : "Ya regresé",
            actionLabel: "Registrar",
            actionEnabled: motivoOk && !saving,
            actionLoading: saving,
            disabledReason: "Escribe por qué (al menos \(LunchCoreRepository.minReason) letras): tu jefe lo revisará.",
            dismissDisabled: saving,
            onCancel: { dismiss() },
            onAction: { Task { await submit() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                HStack(alignment: .top, spacing: 12) {
                    Image(uiImage: pending.photo.image)
                        .resizable()
                        .scaledToFill()
                        .frame(width: 72, height: 72)
                        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                        .accessibilityLabel("Tu foto ya tomada")
                    Text(pending.serverMessage ?? (pending.checkIn
                        ? "Estás fuera de tu horario de comida (\(windowText)). Escribe por qué; tu jefe lo aprobará o rechazará."
                        : "\(lateReturnText). Escribe por qué; tu jefe lo aprobará o rechazará."))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                CampoDelineado(
                    etiqueta: "Motivo",
                    texto: $reason,
                    error: error,
                    ayuda: "Tu foto ya está tomada: no hay que repetirla.",
                    multilinea: true,
                    minLineas: 3,
                    habilitado: !saving,
                    maxLargo: 300
                )
            }
        }
    }

    @MainActor
    private func submit() async {
        let trimmed = reason.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.count >= LunchCoreRepository.minReason else {
            error = "Escribe por qué (al menos \(LunchCoreRepository.minReason) letras): tu jefe lo revisará."
            return
        }
        saving = true
        error = nil
        defer { saving = false }
        switch await onSubmit(trimmed) {
        case .done:
            dismiss()
        case .needsReason(let message), .failed(let message):
            error = message
        }
    }
}

/// Aprobar o rechazar una comida fuera de horario. Hoja única: la decisión es un segmentado, lo que escribió la
/// persona va en un grupo y las notas del jefe en su campo; rechazar pide el porqué y lo dice si falta.
private struct LunchReviewSheet: View {
    let request: LunchReviewRequest
    let onDone: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var decision = "aprobar"
    @State private var notes = ""
    @State private var saving = false
    @State private var error: String?
    @State private var didSetup = false

    private var short: String { CoreFormat.shortName(request.row.nombre) }

    private var notasOk: Bool {
        notes.trimmingCharacters(in: .whitespacesAndNewlines).count >= LunchCoreRepository.minReason
    }

    private var puedeGuardar: Bool { !saving && (decision == "aprobar" || notasOk) }

    private var sinJustificacion: Bool {
        (request.record.checkinJustificacion ?? "").isEmpty && (request.record.checkoutJustificacion ?? "").isEmpty
    }

    var body: some View {
        NxSheet(
            title: "Comida de \(short)",
            actionLabel: "Guardar",
            actionEnabled: puedeGuardar,
            actionLoading: saving,
            disabledReason: "Escribe por qué la rechazas (al menos \(LunchCoreRepository.minReason) letras).",
            dismissDisabled: saving,
            onCancel: { dismiss() },
            onAction: { Task { await submit() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSegmented(
                    options: ["Aprobar", "Rechazar"],
                    selectedIndex: decision == "rechazar" ? 1 : 0,
                    onSelect: { decision = $0 == 1 ? "rechazar" : "aprobar" }
                )
                Text("Solo se revisan las comidas fuera de su horario (\(ComidasTextos.ventanasDelEquipo))")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxFormGroup(header: "Lo que escribió") {
                    if let text = request.record.checkinJustificacion, !text.isEmpty {
                        fila("Salida a las \(LunchUI.hour(request.record.checkinTime)): «\(text)»")
                    }
                    if let text = request.record.checkoutJustificacion, !text.isEmpty {
                        if !(request.record.checkinJustificacion ?? "").isEmpty { NxInsetDivider() }
                        fila("Regreso a las \(LunchUI.hour(request.record.checkoutTime)): «\(text)»")
                    }
                    if sinJustificacion {
                        fila("Sin justificación escrita.")
                    }
                }
                CampoDelineado(
                    etiqueta: decision == "rechazar" ? "Por qué la rechazas" : "Notas (opcional)",
                    texto: $notes,
                    error: error,
                    ayuda: decision == "rechazar" ? "Obligatorias al rechazar (al menos \(LunchCoreRepository.minReason) letras)." : nil,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !saving,
                    maxLargo: 300
                )
            }
        }
        .onAppear {
            guard !didSetup else { return }
            didSetup = true
            decision = request.decision == "rechazar" ? "rechazar" : "aprobar"
        }
    }

    private func fila(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.fg)
            .fixedSize(horizontal: false, vertical: true)
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    @MainActor
    private func submit() async {
        let trimmed = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        if decision == "rechazar" && trimmed.count < LunchCoreRepository.minReason {
            error = "Escribe por qué la rechazas (al menos \(LunchCoreRepository.minReason) letras)."
            return
        }
        saving = true
        error = nil
        defer { saving = false }
        do {
            try await LunchCoreRepository.shared.review(id: request.record.id, decision: decision, notas: trimmed)
            onDone(decision == "aprobar"
                ? "Aprobaste la comida fuera de horario de \(short)."
                : "Rechazaste la comida fuera de horario de \(short).")
            dismiss()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar la revisión")
        }
    }
}

/// Pone «Comidas» como título solo cuando la pantalla va sola (desde un aviso), no dentro de Asistencia.
private struct ComidasTituloSiSuelta: ViewModifier {
    let suelta: Bool

    func body(content: Content) -> some View {
        if suelta {
            content.navigationTitle("Comidas")
        } else {
            content
        }
    }
}
