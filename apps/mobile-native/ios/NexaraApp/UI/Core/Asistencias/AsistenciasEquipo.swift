import SwiftUI

/// Persona a la que Christian le está justificando la falta.
private struct AttendanceJustifyTarget: Identifiable {
    let userId: Int
    let nombre: String

    var id: Int { userId }
}

/// Pestaña «Equipo» / «Mi jornada» (Android `EquipoTab`): «Mi día» si solo registro; si administro gente, la portada del
/// equipo (mapa, anillo y quién no ha entrado) y UNA sola
/// barra de filtros (con las cuentas: «Todos 10», «En jornada 9», «Sin entrada 1») y la lista densa del equipo
/// —una fila por persona, con su chip de estado, separadas por una línea— cuyo detalle se abre al tocarla. Un
/// solo encabezado por nivel; la misma cifra no se repite en tira, chips y título.
struct AsistenciasEquipoTab: View {
    @ObservedObject var vm: AttendanceVM
    let onMark: (String) -> Void
    let onPhoto: (CorePhotoItem) -> Void

    /// Fila abierta: el detalle se ve a petición, para que la lista siga siendo lista.
    @State private var expandida: Int?
    @State private var justificando: AttendanceJustifyTarget?
    /// «Corregir»: poner o cambiar una checada, deshacer una salida o quitar una entrada (Adam, 20-12-2026).
    @State private var corrigiendo: CorreccionPedida?
    @State private var quitandoFalta: QuitarFaltaPedida?
    @State private var errorFalta: String?

    /// La salida cerrada por accidente, una hora mal puesta… de hoy o de los seis días anteriores.
    private var corregirMiJornada: some View {
        CorregirBoton(
            modulo: .asistencia,
            registro: AttendanceClock.today(),
            dias: CorregirReglas.dias(hoy: AttendanceClock.today()),
            etiqueta: "Corregir mi jornada",
            onHecho: { Task { await vm.refresh(initial: false) } }
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if vm.canManageTeam {
                // Quien manda gente y también checa: su entrada o su cierre, ahí mismo, con el aviso del servidor y el motivo
                // (o la tarjeta de siempre cuando ya no hay nada que marcar). Sin pestaña extra: el día completo está en Inicio.
                if vm.canRegisterSelf {
                    AsistenciaMiDiaFranja(vm: vm, onMark: onMark)
                    corregirMiJornada
                }
                // Bandeja del jefe (hilo de avisos insistentes): arriba de la lista del equipo; sin pendientes
                // o sin permiso no se pinta nada.
                MotivosEquipoCard()
                equipo
            } else if vm.canRegisterSelf {
                // Quien solo checa: «Mi día» con el mapa, el anillo y la línea del día (Asistencia «Obra»).
                AsistenciaMiDiaView(vm: vm, onMark: onMark)
                corregirMiJornada
            } else {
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
        .alert(
            "¿Quitar la justificación?",
            isPresented: Binding(get: { quitandoFalta != nil }, set: { if !$0 { quitandoFalta = nil } }),
            presenting: quitandoFalta
        ) { pedida in
            Button("Quitar", role: .destructive) {
                Task { errorFalta = await vm.quitarJustificacion(id: pedida.id) }
            }
            Button("Cancelar", role: .cancel) {}
        } message: { pedida in
            Text("\(pedida.nombre) · \(Self.minuscula(AttendanceClock.etiquetaDia(vm.dateString, esHoy: vm.isToday))). El día vuelve a «Sin entrada».")
        }
        .alert(
            "No se pudo quitar",
            isPresented: Binding(get: { errorFalta != nil }, set: { if !$0 { errorFalta = nil } }),
            presenting: errorFalta
        ) { _ in
            Button("Entendido", role: .cancel) {}
        } message: { texto in
            Text(texto)
        }
        .sheet(item: $corrigiendo) { pedida in
            CorreccionAsistenciaSheet(
                objetivo: pedida.objetivo,
                acciones: pedida.acciones,
                hoy: AttendanceClock.today()
            ) { aviso in
                Task { await vm.correccionTerminada(aviso) }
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
        let visibles = AttendanceUx.excepcionesPrimero(vm.filter.map { f in rows.filter { $0.estado == f } } ?? rows)
        // La portada del equipo: mapa en vivo (solo dirección), «9/10 con entrada» y quién no ha entrado. Cuenta a todos,
        // con o sin filtro.
        AsistenciaEquipoHero(
            rows: rows,
            esHoy: vm.isToday,
            conMapa: vm.canSeeTrajectory,
            onJustificar: { justificar($0) },
            onPersona: { id in
                vm.filter = nil
                expandida = rows.first { $0.member.userId == id }?.id
            }
        )
        // Una sola fila de filtros, a todo lo ancho: el primer chip a 16 y el último se desvanece al borde. Las
        // cuentas salen de las MISMAS filas que la lista, así que siempre cuadran con ella.
        NxFilterBar {
            ForEach(AttendanceUx.filtros(rows, seleccion: vm.filter)) { f in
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
                        onJustificar: justificar(row),
                        onQuitarJustificacion: quitarJustificacion(row),
                        marcarUniforme: uniforme(row),
                        fecha: vm.dateString,
                        versionBitacora: vm.versionBitacora,
                        onCorregir: corregir(row)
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

    /// «Quitar justificación»: los mismos que justifican, en un día ya justificado.
    private func quitarJustificacion(_ row: AttendanceDayRow) -> (() -> Void)? {
        guard vm.canJustifyAbsence, let id = row.justification?.id else { return nil }
        return { quitandoFalta = QuitarFaltaPedida(id: id, nombre: row.member.displayName) }
    }

    /// Uniforme de la foto de entrada: de los demás, nunca el propio. Quién más puede lo decide el servidor.
    private func uniforme(_ row: AttendanceDayRow) -> ((Bool?) async -> String?)? {
        guard !row.isMe, let id = row.entryPunch?.serverId else { return nil }
        return { ok in await vm.marcarUniforme(entradaId: id, ok: ok) }
    }

    /// «Corregir»: solo si el API le deja a quien mira alguna acción que tenga sentido para esta persona y este día
    /// (`attendance/correccion/permisos` + lo que ya tiene checado). Sin acciones no se pinta el botón.
    private func corregir(_ row: AttendanceDayRow) -> (() -> Void)? {
        let objetivo = CorreccionObjetivo(row: row, fecha: vm.dateString)
        let acciones = CorreccionAsistenciaReglas.acciones(
            permisos: vm.permisosCorreccion,
            objetivo: objetivo,
            hoy: AttendanceClock.today(),
            corrigeLoPropio: vm.corrigeLoPropio
        )
        guard !acciones.isEmpty else { return nil }
        return { corrigiendo = CorreccionPedida(objetivo: objetivo, acciones: acciones) }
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
    /// «Quitar justificación» del día (`nil` = no se ofrece).
    let onQuitarJustificacion: (() -> Void)?
    /// Uniforme de la foto de entrada; devuelve el error legible (`nil` = no se ofrece).
    let marcarUniforme: ((Bool?) async -> String?)?
    /// Día que se ve (`AAAA-MM-DD`): «Cambios de este día» lo pide.
    let fecha: String
    /// Cambia tras cada corrección: la ficha abierta vuelve a leer «Cambios de este día».
    let versionBitacora: Int
    /// «Corregir» (`nil` = el API no le deja a quien mira nada que tenga sentido aquí).
    let onCorregir: (() -> Void)?

    @Environment(\.openURL) private var openURL
    @ObservedObject private var sesion = SessionStore.shared
    /// Lo corregido ese día (`attendance/correccion/bitacora`); vacío si no hay o no se pudo leer.
    @State private var bitacora: [EventoBitacoraAsistencia] = []

    /// «Escribir» a quien no checó (o a cualquiera del equipo): su mensaje directo, sin salir de Asistencia a buscarlo.
    private var puedeEscribir: Bool {
        ChatAtajos.puedeEscribir(
            a: row.member.userId,
            miId: sesion.currentUser.flatMap { Int($0.id) },
            tieneChat: ChatAtajos.sesionTieneChat(sesion.currentUser)
        )
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: onToggle) {
                // Fila compacta (capataz 13-12: medía ~240 px): nombre y estado en un renglón, horas debajo.
                // El puesto y el departamento pasan al detalle.
                HStack(alignment: .center, spacing: 12) {
                    NxAvatar(nombre: row.member.displayName, url: row.member.avatarUrl, size: 36)
                    estadoYHoras
                    Image(systemName: expandida ? "chevron.up" : "chevron.down")
                        .font(.system(size: 13, weight: .medium))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 20)
                        .accessibilityHidden(true)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 10)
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
            // Contra el reloj de la app (en el demo, las 09:41 fijas), no el del teléfono.
            let ahora = NxClock.resolve(context.date)
            let chip = AttendanceUx.chip(estado: row.estado, entrada: row.checkIn, ahora: ahora)
            let horas = textoHoras(ahora: ahora)
            VStack(alignment: .leading, spacing: 2) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(row.member.displayName)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if let tono = chip.tono {
                        NxStatusChip(text: chip.texto, tone: tono)
                    } else {
                        NxChip(text: chip.texto, color: row.estado.textColor)
                    }
                }
                if let horas {
                    Text(horas)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .monospacedDigit()
                        .lineLimit(2)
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
            if !row.member.roleName.isEmpty {
                Text(row.member.roleName)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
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
            // «Cambios de este día» ya cuenta las horas corregidas: con él a la vista no se repiten debajo.
            if !bitacora.contains(where: { $0.tipo == "hora" }) {
                ForEach(Array(row.correcciones.enumerated()), id: \.offset) { _, correccion in
                    Text(AttendanceBadges.correccionTexto(correccion))
                        .font(NxType.labelMedium)
                        .foregroundStyle(AttendanceBadges.morado)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            BitacoraDiaSeccion(eventos: bitacora)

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

            if let marcarUniforme {
                UniformeControl(valor: row.entryPunch?.uniformeOk, marcar: marcarUniforme)
                    .id(row.entryPunch?.serverId)
            }

            acciones
        }
        // «Cambios de este día»: se lee al abrir la ficha y otra vez si cambia el día, lo checado o tras una corrección.
        .task(id: claveBitacora) { await cargarBitacora() }
    }

    /// Cambia cuando hay algo nuevo que leer en «Cambios de este día».
    private var claveBitacora: String {
        [
            String(row.member.userId),
            fecha,
            row.entryPunch?.timestamp ?? "",
            row.exitPunch?.timestamp ?? "",
            String(row.correcciones.count),
            String(versionBitacora),
        ].joined(separator: "|")
    }

    /// `attendance/correccion/bitacora`. Sin lista (sin señal, API vieja, sin permiso) no se pinta nada: la ficha sirve igual.
    private func cargarBitacora() async {
        do {
            let lista = try await CorreccionAsistenciaRepository.shared.bitacora(userId: row.member.userId, fecha: fecha)
            if !Task.isCancelled { bitacora = lista }
        } catch {
            if !Task.isCancelled { bitacora = [] }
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
            if puedeEscribir {
                EscribirBoton(userId: row.member.userId, contorno: true)
            }
            // «Llamar» (tanda 2): solo si el API mandó un teléfono marcable; sin él no se dibuja nada.
            if ContactoRules.urlLlamar(row.member.telefono) != nil {
                LlamarBoton(telefono: row.member.telefono, contorno: true)
            }
            // «Corregir» (Adam, 20-12-2026): poner la entrada o la salida que faltó, cambiar su hora, deshacer una salida
            // de hoy o quitar una entrada mal puesta. Una hoja con las opciones que apliquen.
            if let onCorregir {
                botonContorno("Corregir", action: onCorregir)
                    .accessibilityHint("Poner o cambiar la entrada o la salida de esta persona")
            }
            if let onJustificar {
                botonContorno("Justificar falta", action: onJustificar)
            }
            if let onQuitarJustificacion {
                botonContorno("Quitar justificación", action: onQuitarJustificacion)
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
/// `JustificarFaltaDialog`). Hoja única: «Cancelar» a la izquierda, «Justificar» a la derecha y, mientras falte
/// el motivo, la razón por la que no se puede avanzar.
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
        NxSheet(
            title: "Justificar falta",
            actionLabel: "Justificar",
            actionEnabled: ok && !saving,
            actionLoading: saving,
            disabledReason: "Escribe el motivo: mínimo \(FaltasJustificadas.motivoMinimo) caracteres.",
            dismissDisabled: saving,
            onCancel: { dismiss() },
            onAction: { Task { await save() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text("\(nombre) · \(AsistenciasEquipoTab.minuscula(dia)). El día quedará como «Falta justificada» con tu motivo; no se registra ninguna entrada ni salida.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                // La ayuda vive bajo el campo y el error la reemplaza mientras dure.
                CampoDelineado(
                    etiqueta: "Motivo",
                    texto: $motivo,
                    error: error,
                    ayuda: "Ej. Incapacidad del IMSS por tres días. Queda en el expediente del día.",
                    multilinea: true,
                    minLineas: 3,
                    habilitado: !saving,
                    maxLargo: FaltasJustificadas.motivoMaximo
                )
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
