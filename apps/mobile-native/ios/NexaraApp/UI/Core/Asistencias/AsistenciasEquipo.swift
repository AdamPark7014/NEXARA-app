import SwiftUI

/// Persona a la que Christian le está justificando la falta.
private struct AttendanceJustifyTarget: Identifiable {
    let userId: Int
    let nombre: String

    var id: Int { userId }
}

/// «Mía» / «Hoy» (lo propio) y «Equipo»: la tira de cifras y la gente en listas por estado. El detalle de cada persona (fotos,
/// mapa, avisos, «Corregir») se abre al tocar su renglón.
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
    /// Cifra tocada de la tira (`AsistenciaEquipoListas`); nil = todos.
    @State private var filtro: String?
    /// Secciones que ya se pidieron completas («Ver los N»).
    @State private var completas: Set<String> = []
    /// Cuántos están comiendo ahora; nil mientras no se sabe.
    @State private var enComida: Int?
    /// La cifra tocada en Inicio («2 sin entrada»): la lista abre ya filtrada.
    @ObservedObject private var pedida = AsistenciasPestanaPedida.shared
    @Environment(\.nxAnchoDePaneles) private var anchoDePaneles

    private var soloLoMio: Bool { vm.canRegisterSelf && (vm.tab == .mia || !vm.canManageTeam) }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            if soloLoMio {
                AsistenciaMiDiaView(vm: vm, onMark: onMark)
            } else if vm.canManageTeam {
                AsistenciaMiDiaFranja(vm: vm, onMark: onMark)
                // Bandeja del jefe (hilo de avisos insistentes): arriba de la lista del equipo; sin pendientes
                // o sin permiso no se pinta nada.
                MotivosEquipoCard()
                equipo
            } else {
                NxEmptyState(
                    title: "Vista de equipo",
                    subtitle: "Disponible para dirección, RRHH y coordinadores.",
                    systemImage: "person.2"
                )
            }

            Spacer(minLength: NxSpacing.xl)
        }
        .task(id: "\(vm.tab.rawValue)|\(vm.dateString)") {
            if !soloLoMio && vm.canManageTeam { await cargarComidas() }
        }
        // Se toma una vez: al abrir la pantalla o, si ya estaba abierta, cuando llega el pedido.
        .onAppear { tomarFiltroPedido() }
        .onChange(of: pedida.filtro) { _, _ in tomarFiltroPedido() }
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
        // Sin contarme: lo mío vive en «Mía».
        let rows = vm.rows.filter { !$0.isMe }
        if !rows.isEmpty {
            contenido(rows)
        } else if let error = vm.teamError, !error.isEmpty {
            NxErrorBlock(message: error) { Task { await vm.loadTeam(initial: true) } }
        } else if vm.teamLoading || !vm.equipoCargado {
            // Mientras se lee lo mío, el equipo todavía no contesta: decía «Nadie en tu equipo» a quien sí tiene gente.
            NxSkeletonList(itemCount: 5, itemHeight: 64)
        } else {
            NxEmptyState(
                title: "Nadie en tu equipo",
                subtitle: "No hay personas a tu cargo para \(Self.minuscula(AttendanceClock.etiquetaDia(vm.dateString, esHoy: vm.isToday))).",
                systemImage: "person.2",
                actionLabel: vm.canRegisterSelf ? "Ver mi asistencia" : "Actualizar",
                onAction: { if vm.canRegisterSelf { vm.tab = .mia } else { Task { await vm.loadTeam(initial: true) } } }
            )
        }
    }

    private func tomarFiltroPedido() {
        guard let clave = pedida.consumirFiltro() else { return }
        filtro = clave
    }

    /// `lunch-breaks/equipo` solo para la cifra «en comida»; sin respuesta se queda «ya salieron».
    private func cargarComidas() async {
        guard vm.isToday else {
            enComida = nil
            return
        }
        let respuesta = try? await LunchCoreRepository.shared.team(fecha: vm.dateString)
        if !Task.isCancelled { enComida = respuesta?.resumen?.enComida }
    }

    @ViewBuilder
    private func contenido(_ rows: [AttendanceDayRow]) -> some View {
        let tarde = rows.filter { ($0.member.minutosTarde ?? 0) > 0 }
        let aLaVista = filtro == AsistenciaEquipoListas.conRetardo ? tarde : rows
        ActividadesTiraDeCifras(
            items: AsistenciaEquipoListas.cifras(rows.map(\.estado), tarde: tarde.count, enComida: enComida),
            seleccion: filtro,
            pie: AsistenciaEquipoListas.pieDeCifras(
                fueraDeSitio: rows.filter { AttendanceUx.fueraDeSitioDeFila($0.avisos.map(\.texto)) != nil }.count
            )
        ) { clave in
            if clave == AsistenciaEquipoListas.enComida {
                vm.tab = .comidas
            } else {
                filtro = filtro == clave ? nil : clave
            }
        }
        let secciones = AsistenciaEquipoListas.secciones(filtro: filtro).filter { sec in aLaVista.contains { $0.estado == sec.estado } }
        if secciones.isEmpty {
            NxEmptyState(
                title: filtro == AsistenciaEquipoListas.sinEntrada ? "Todos con entrada" : "Nadie por aquí",
                subtitle: "Toca otra vez la cifra para ver a todos.",
                systemImage: "person.2",
                actionLabel: "Ver a todos",
                onAction: { filtro = nil }
            )
        }
        ForEach(secciones) { sec in
            seccion(sec, aLaVista.filter { $0.estado == sec.estado })
        }
    }

    private func seccion(_ sec: AsistenciaEquipoListas.Seccion, _ gente: [AttendanceDayRow]) -> some View {
        // En iPad hay lugar para todos: «Ver los 9» escondía a tres con media pantalla libre.
        let todas = filtro != nil || anchoDePaneles != nil || completas.contains(sec.id) || gente.count <= AsistenciaEquipoListas.limite
        let visibles = todas ? gente : Array(gente.prefix(AsistenciaEquipoListas.limite))
        return NxSeccionMaqueta(
            sec.titulo,
            accion: todas ? nil : "Ver los \(gente.count)",
            identificador: "asistencia-\(sec.id.lowercased())",
            onAccion: { completas.insert(sec.id) }
        ) {
            NxAgrupada(vidrio: true) {
                NxParejas(visibles, abierta: expandida) { row in
                    persona(row, soloDetalle: false)
                } debajo: { row in
                    persona(row, soloDetalle: true)
                }
            }
        }
    }

    private func persona(_ row: AttendanceDayRow, soloDetalle: Bool) -> some View {
        PersonaRow(
            row: row,
            esHoy: vm.isToday,
            expandida: expandida == row.id,
            soloDetalle: soloDetalle,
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

/// Foto con el punto de su estado, nombre, su línea y, a la derecha, sus horas o «Justificar». El estado lo dice la sección. Lo
/// demás (departamento, avisos, correcciones, fotos, mapas) se despliega al tocarla (Android `PersonaRow`).
private struct PersonaRow: View {
    let row: AttendanceDayRow
    let esHoy: Bool
    let expandida: Bool
    /// La lista pinta la fila y, debajo del renglón, su detalle: cada parte por separado (`NxParejas`).
    let soloDetalle: Bool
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
    @Environment(\.nxAnchoDePaneles) private var anchoDePaneles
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

    @ViewBuilder
    var body: some View {
        if soloDetalle {
            detalle
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, 4)
                .padding(.bottom, 12)
        } else {
            HStack(spacing: 0) {
                Button(action: onToggle) { cabeza }
                    .buttonStyle(.plain)
                    .accessibilityHint(expandida ? "Oculta el detalle" : "Muestra fotos, mapa y avisos")
                if let onJustificar, !expandida {
                    NxBotonDeFila(titulo: "Justificar", accion: onJustificar)
                        .padding(.trailing, 14)
                        .accessibilityLabel("Justificar falta de \(row.member.displayName)")
                }
            }
        }
    }

    /// El tiempo corrido se refresca cada 30 s, contra el reloj de la app (en el demo, las 09:41 fijas).
    private var cabeza: some View {
        TimelineView(.periodic(from: .now, by: 30)) { context in
            let ahora = NxClock.resolve(context.date)
            NxFilaMaqueta(
                .persona(nombre: row.member.displayName, url: row.member.avatarUrl, punto: row.estado.color),
                titulo: row.member.displayName,
                subtitulo: linea(ahora: ahora),
                colorSubtitulo: fueraDeSitio == nil ? NxColors.muted : AttendanceBadges.ambar
            ) {
                if let horas = AttendanceUx.horasDeFila(estado: row.estado, entrada: row.checkIn, salida: row.checkOut, ahora: ahora) {
                    NxValorFila(valor: horas)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    /// «Fuera de sitio · 8.4 km»: se lee en la lista, sin abrir a la persona.
    private var fueraDeSitio: String? { AttendanceUx.fueraDeSitioDeFila(row.avisos.map(\.texto)) }

    private func linea(ahora: Date) -> String {
        if row.estado == .justificada {
            let motivo = row.justification?.motivo.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return motivo.isEmpty ? "Con justificación" : motivo
        }
        return AttendanceUx.lineaDeFila(
            estado: row.estado,
            entrada: row.checkIn,
            salida: row.checkOut,
            departamento: row.member.department,
            fueraDeSitio: fueraDeSitio,
            trabajandoSinEntrada: row.trabajandoSinEntrada,
            esHoy: esHoy,
            minutosTarde: row.member.minutosTarde
        )
    }

    // MARK: Detalle

    private var detalle: some View {
        VStack(alignment: .leading, spacing: 12) {
            if anchoDePaneles != nil {
                Text(row.member.displayName)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
            }
            if !row.member.roleName.isEmpty {
                Text(row.member.roleName)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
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
    /// (la pizarra de la persona). Todas son el secundario compacto de 44 pt.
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
                EscribirBoton(
                    userId: row.member.userId,
                    borrador: esHoy && row.estado == .ausente ? ContactoRules.borradorSinEntrada(row.member.displayName) : nil,
                    contorno: true
                )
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
                Text("Ver qué está haciendo")
            }
            .buttonStyle(NxBotonCompactoStyle())
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func botonContorno(_ titulo: String, action: @escaping () -> Void) -> some View {
        Button(titulo, action: action)
            .buttonStyle(NxBotonCompactoStyle())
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
