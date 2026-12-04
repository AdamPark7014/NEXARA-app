import SwiftUI

/// Persona a la que Christian le está justificando la falta.
private struct AttendanceJustifyTarget: Identifiable {
    let userId: Int
    let nombre: String

    var id: Int { userId }
}

/// Pestaña «Equipo» / «Mi jornada» (Android `EquipoTab`): mi jornada si checo, y si administro gente la tira
/// de cifras, una sola barra de filtros y la lista densa del equipo —una fila por persona, separadas por una
/// línea— cuyo detalle se abre al tocarla. Un solo encabezado por nivel: pestañas, día, cifras, filtros y lista.
struct AsistenciasEquipoTab: View {
    @ObservedObject var vm: AttendanceVM
    @ObservedObject private var tracker = ShiftGpsTracker.shared
    let onMark: (String) -> Void
    let onPhoto: (CorePhotoItem) -> Void

    /// Fila abierta: el detalle se ve a petición, para que la lista siga siendo lista.
    @State private var expandida: Int?
    @State private var justificando: AttendanceJustifyTarget?

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if vm.canRegisterSelf {
                LocationPermissionBanner(
                    message: "La asistencia registra tu GPS al marcar entrada o salida.",
                    requestOnAppear: true
                )
                MiJornadaCard(vm: vm, onMark: onMark)
                if tracker.isTracking {
                    GpsJornadaAviso(onDetener: { Task { await vm.detenerGpsManual() } })
                }
            }

            if vm.canManageTeam {
                equipo
            } else if !vm.canRegisterSelf {
                NxEmptyState(
                    title: "Vista de equipo",
                    subtitle: "Disponible para dirección, RRHH y coordinadores.",
                    systemImage: "person.2"
                )
            }

            Spacer(minLength: NxSpacing.xl)
        }
        .sheet(item: $justificando) { target in
            JustificarFaltaSheet(
                nombre: target.nombre,
                dia: AttendanceClock.etiquetaDia(vm.dateString, esHoy: vm.isToday)
            ) { motivo in
                await vm.justifyAbsence(userId: target.userId, motivo: motivo)
            }
        }
    }

    // MARK: Equipo

    /// Carga, error, vacío y contenido: cuatro caminos que no se cruzan.
    @ViewBuilder
    private var equipo: some View {
        let rows = vm.rows
        if !rows.isEmpty {
            contenido(rows)
        } else if vm.teamLoading {
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        } else if let error = vm.teamError, !error.isEmpty {
            NxErrorBlock(message: error) { Task { await vm.loadTeam(initial: true) } }
        } else {
            NxEmptyState(
                title: "Nadie en tu equipo",
                subtitle: "No hay personas a tu cargo para \(Self.minuscula(AttendanceClock.etiquetaDia(vm.dateString, esHoy: vm.isToday))).",
                systemImage: "person.2",
                actionLabel: "Actualizar",
                onAction: { Task { await vm.loadTeam(initial: true) } }
            )
        }
    }

    @ViewBuilder
    private func contenido(_ rows: [AttendanceDayRow]) -> some View {
        let visibles = vm.filter.map { f in rows.filter { $0.estado == f } } ?? rows
        // La tira solo aparece cuando hay gente que contar; cada celda filtra.
        NxMetricStrip(
            items: AttendanceUx.metricas(rows),
            seleccion: AttendanceUx.metricaDeEstado(vm.filter),
            onSelect: { clave in
                let estado = AttendanceUx.estadoDeMetrica(clave)
                vm.filter = (estado == nil || vm.filter == estado) ? nil : estado
            }
        )
        // Una sola fila de filtros, a todo lo ancho: el primer chip a 16 y el último se desvanece al borde.
        NxFilterBar {
            ForEach(AttendanceUx.filtros(rows)) { f in
                NxFilterPill(
                    label: f.etiqueta,
                    count: f.conteo,
                    selected: vm.filter == f.estado,
                    color: f.color,
                    onClick: { vm.filter = vm.filter == f.estado ? nil : f.estado }
                )
            }
        }
        .nxSangradoHorizontal()
        NxSectionHeader(title: AttendanceUx.tituloLista(vm.filter, visibles: visibles.count))
            .padding(.top, NxSpacing.listGap)
        if visibles.isEmpty {
            NxEmptyState(
                title: "Nadie en este filtro",
                subtitle: "Nadie de tu equipo está en «\(vm.filter?.label ?? "")».",
                systemImage: "line.3.horizontal.decrease.circle",
                actionLabel: "Ver a todos",
                onAction: { vm.filter = nil }
            )
        } else {
            // Una superficie con filas separadas por una línea, no una tarjeta por persona.
            VStack(spacing: 0) {
                ForEach(Array(visibles.enumerated()), id: \.element.id) { index, row in
                    if index > 0 { NxRowDivider() }
                    PersonaRow(
                        row: row,
                        expandida: expandida == row.id,
                        onToggle: {
                            withAnimation(.easeOut(duration: 0.15)) {
                                expandida = expandida == row.id ? nil : row.id
                            }
                        },
                        onPhoto: onPhoto,
                        onJustificar: justificar(row)
                    )
                }
            }
            .nxCard(padding: 0)
        }
    }

    /// «Justificar falta»: solo Christian, en un día sin entrada que no sea futuro.
    private func justificar(_ row: AttendanceDayRow) -> (() -> Void)? {
        let ofrece = FaltasJustificadas.ofrecerJustificar(
            puede: vm.canJustifyAbsence,
            hayEntrada: row.checkIn != nil,
            yaJustificada: row.justification != nil,
            fecha: vm.dateString,
            hoy: AttendanceClock.today()
        ) && row.estado == .ausente
        guard ofrece else { return nil }
        return { justificando = AttendanceJustifyTarget(userId: row.member.userId, nombre: row.member.displayName) }
    }

    /// «Hoy, jueves…» → «hoy, jueves…» dentro de una frase.
    static func minuscula(_ texto: String) -> String {
        texto.prefix(1).lowercased() + texto.dropFirst()
    }
}

// MARK: - Fila de una persona

/// Nombre, puesto, estado en palabras (chip) y horas en texto claro, en una fila que se lee de un vistazo.
/// Lo demás —departamento, avisos, correcciones, fotos, mapas y «Justificar falta»— se despliega al tocarla
/// (Android `PersonaRow`). Una sola señal de estado: el chip; el avatar ya no lleva semáforo.
private struct PersonaRow: View {
    let row: AttendanceDayRow
    let expandida: Bool
    let onToggle: () -> Void
    let onPhoto: (CorePhotoItem) -> Void
    let onJustificar: (() -> Void)?

    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onToggle) {
                HStack(alignment: .top, spacing: 12) {
                    NxAvatar(nombre: row.member.displayName, size: 40)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(row.member.displayName)
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                        // Solo el puesto, completo (2 líneas si hace falta, nunca «Directora de Operaci…»).
                        // El departamento va en el detalle.
                        if !row.member.roleName.isEmpty {
                            Text(row.member.roleName)
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        estadoYHoras
                            .padding(.top, 4)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: expandida ? "chevron.up" : "chevron.down")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 20, height: 40)
                        .accessibilityHidden(true)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(expandida ? "Oculta el detalle" : "Muestra fotos, mapa y avisos")

            if expandida {
                detalle
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.bottom, 12)
            }
        }
    }

    /// Chip de estado y, junto a él, las horas («Entrada 14:05 · 4 h 5 min»). Se acomodan en dos renglones
    /// si no caben, en vez de cortarse. El tiempo corrido se refresca cada 30 s.
    private var estadoYHoras: some View {
        TimelineView(.periodic(from: .now, by: 30)) { context in
            let ahora = context.date
            let chip = AttendanceUx.chip(estado: row.estado, entrada: row.checkIn, ahora: ahora)
            let horas = textoHoras(ahora: ahora)
            AsisFlowLayout(horizontal: 8, vertical: 4) {
                if let tono = chip.tono {
                    NxStatusChip(text: chip.texto, tone: tono)
                } else {
                    NxChip(text: chip.texto, color: row.estado.textColor)
                }
                if let horas {
                    Text(horas)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .monospacedDigit()
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func textoHoras(ahora: Date) -> String? {
        if row.estado == .ausente {
            return AttendanceUx.notaSinEntrada(trabajando: row.trabajandoSinEntrada)
        }
        return AttendanceUx.horas(estado: row.estado, entrada: row.checkIn, salida: row.checkOut, ahora: ahora)
    }

    // MARK: Detalle

    private var detalle: some View {
        VStack(alignment: .leading, spacing: 12) {
            if !row.member.department.isEmpty {
                Text("Departamento: \(row.member.department)")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if row.estado == .justificada, let falta = row.justification {
                // Ni «sin entrada» ni horas en cero: el día está justificado.
                FaltaJustificadaNota(justificacion: falta)
            } else if row.estado != .ausente {
                HStack(alignment: .top, spacing: 24) {
                    horaDetalle("Entrada", row.checkIn, vacio: "Sin entrada")
                    horaDetalle("Salida", row.checkOut, vacio: "Sin salida")
                }
            }

            if !row.avisos.isEmpty {
                AvisosChecada(avisos: row.avisos)
            }
            ForEach(Array(row.correcciones.enumerated()), id: \.offset) { _, correccion in
                Text(AttendanceBadges.correccionTexto(correccion))
                    .font(NxType.labelMedium)
                    .foregroundStyle(AttendanceBadges.morado)
                    .fixedSize(horizontal: false, vertical: true)
            }

            if row.fotoEntrada != nil || row.fotoSalida != nil {
                HStack(spacing: 10) {
                    if let url = row.fotoEntrada {
                        foto("Entrada", url: url, systemImage: AsisIcono.entrada, punch: row.entryPunch)
                    }
                    if let url = row.fotoSalida {
                        foto("Salida", url: url, systemImage: AsisIcono.salida, punch: row.exitPunch)
                    }
                }
            }

            acciones
        }
    }

    /// «Entrada» y debajo la hora («08:15») o, si no hay, «Sin entrada» / «Sin salida» en palabras.
    private func horaDetalle(_ etiqueta: String, _ iso: String?, vacio: String) -> some View {
        let hay = AttendanceClock.parse(iso) != nil
        return VStack(alignment: .leading, spacing: 1) {
            Text(etiqueta)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.muted)
            Text(hay ? AttendanceClock.shortTime(iso) : vacio)
                .font(NxType.titleSmall)
                .monospacedDigit()
                .foregroundStyle(hay ? NxColors.fg : NxColors.muted)
        }
    }

    /// Foto de 62 con su etiqueta: una cara sin decir si entra o sale no sirve.
    private func foto(_ etiqueta: String, url: String, systemImage: String, punch: AttendancePunch?) -> some View {
        VStack(alignment: .center, spacing: 3) {
            Button {
                onPhoto(CorePhotoItem(
                    title: "\(CoreFormat.shortName(row.member.displayName)) · \(etiqueta)",
                    url: url,
                    latitude: punch?.coords?.lat,
                    longitude: punch?.coords?.lng,
                    time: punch?.timestamp
                ))
            } label: {
                AuthenticatedImage(url: url, background: NxColors.sunken)
                    .frame(width: 62, height: 62)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Foto de \(etiqueta.lowercased())")
            AsisIconText(text: etiqueta, systemImage: systemImage, fontSize: 12, color: NxColors.muted, iconSize: 13)
        }
    }

    /// «Mapa de entrada», «Mapa de salida», «Justificar falta» y, como en la web, «Ver qué está haciendo»
    /// (la pizarra de la persona). Todas son botones de contorno de 44 pt.
    private var acciones: some View {
        let entrada = AttendanceClock.mapUrl(lat: row.entryPunch?.coords?.lat, lng: row.entryPunch?.coords?.lng)
        let salida = AttendanceClock.mapUrl(lat: row.exitPunch?.coords?.lat, lng: row.exitPunch?.coords?.lng)
        return AsisFlowLayout(horizontal: 8, vertical: 8) {
            if let entrada {
                botonContorno("Mapa de entrada") { openURL(entrada) }
            }
            if let salida {
                botonContorno("Mapa de salida") { openURL(salida) }
            }
            if let onJustificar {
                botonContorno("Justificar falta", action: onJustificar)
            }
            NavigationLink {
                TeamMemberDetailView(userId: row.member.userId, nombre: row.member.displayName)
                    .nxBrandNavBar()
            } label: {
                etiquetaContorno("Ver qué está haciendo")
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func botonContorno(_ titulo: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            etiquetaContorno(titulo)
        }
        .buttonStyle(.plain)
    }

    /// Botón de contorno compacto (radio 12, 44 de alto, letra 15 SemiBold `brand-text`).
    private func etiquetaContorno(_ titulo: String) -> some View {
        Text(titulo)
            .font(NxType.labelLarge)
            .foregroundStyle(NxColors.brandText)
            .lineLimit(1)
            .padding(.horizontal, 16)
            .frame(minHeight: NxMetrics.minTap)
            .overlay(
                RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                    .strokeBorder(NxColors.borderStrong, lineWidth: 1)
            )
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
    }
}

// MARK: - Justificar falta

/// «Justificar falta» (solo Christian): motivo de al menos 10 caracteres; el día
/// queda como «Falta justificada» y no se crea ninguna checada (Android
/// `JustificarFaltaDialog`).
private struct JustificarFaltaSheet: View {
    let nombre: String
    let dia: String
    /// Devuelve el error legible, o `nil` si quedó justificada.
    let onConfirm: (String) async -> String?

    @Environment(\.dismiss) private var dismiss
    @State private var motivo = ""
    @State private var saving = false
    @State private var error: String?

    private var ok: Bool { FaltasJustificadas.motivoOk(motivo) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Justificar falta")
                .font(NxType.headlineSmall)
                .foregroundStyle(NxColors.fg)
            Text("\(nombre) · \(AsistenciasEquipoTab.minuscula(dia)). El día quedará como «Falta justificada» con tu motivo; no se crea ninguna checada.")
                .font(.system(size: 13))
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)

            VStack(alignment: .leading, spacing: 4) {
                Text("Motivo")
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(error != nil ? NxColors.dangerText : NxColors.fg2)
                TextField("Ej. Incapacidad del IMSS por tres días.", text: $motivo, axis: .vertical)
                    .font(.system(size: 15))
                    .lineLimit(3...6)
                    .disabled(saving)
                    .padding(12)
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .overlay(
                        RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous)
                            .strokeBorder(error != nil ? NxColors.danger : NxColors.borderStrong, lineWidth: 1)
                    )
                // La ayuda vive bajo el campo y el error la reemplaza mientras dure.
                Text(error ?? "Mínimo \(FaltasJustificadas.motivoMinimo) caracteres: queda en el expediente del día.")
                    .font(.system(size: 12))
                    .foregroundStyle(error != nil ? NxColors.dangerText : NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }

            HStack(spacing: NxSpacing.s) {
                Spacer()
                Button("Cancelar") { dismiss() }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong))
                    .disabled(saving)
                Button(saving ? "Guardando…" : "Justificar falta") {
                    Task { await save() }
                }
                .buttonStyle(NxPillButtonStyle(fill: NxColors.brand, foreground: .white))
                .disabled(!ok || saving)
            }
            Spacer(minLength: 0)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(saving)
        .onChange(of: motivo) { _, value in
            if value.count > FaltasJustificadas.motivoMaximo {
                motivo = String(value.prefix(FaltasJustificadas.motivoMaximo))
            }
        }
    }

    @MainActor
    private func save() async {
        saving = true
        error = nil
        defer { saving = false }
        if let failure = await onConfirm(motivo) {
            error = failure
        } else {
            dismiss()
        }
    }
}
