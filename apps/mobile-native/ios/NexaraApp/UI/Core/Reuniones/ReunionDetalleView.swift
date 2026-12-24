import SwiftUI

/// Una reunión: cuándo, quién estuvo (de la empresa y de fuera), la agenda, los acuerdos y su acta en PDF.
/// Android `ReunionDetalleScreen`.
///
/// Quien conduce (los mismos roles que en la web: `ReunionesAccionesRules.puedeConducir`) además puede, según el estado
/// de la reunión: grabarla (micrófono del teléfono, minuta con IA), iniciar o terminar la videollamada, pasar lista,
/// registrar un acuerdo a mano, editarla, marcarla como realizada o cancelarla, y mover el estado de sus acuerdos.
/// La API vuelve a revisar el rol en cada una; aquí solo se ofrece lo que sí puede hacer.
struct ReunionDetalleView: View {
    let reunionId: Int
    /// Avisa a la lista que algo cambió (se cerró, se canceló, hay minuta…) para que se recargue al volver.
    var onCambio: (() -> Void)? = nil

    private enum Hoja: String, Identifiable {
        case editar, lista, acuerdo, cerrar, cliente, resumen
        var id: String { rawValue }
    }

    @State private var reunion: ReunionDetalle?
    @State private var cargando = true
    @State private var error: String?
    @State private var acta: Data?
    @State private var bajandoActa = false
    @State private var avisoActa: String?
    @State private var minuta: GrabacionEstado?
    @State private var hoja: Hoja?
    @State private var grabando = false
    @State private var confirmaCancelar = false
    @State private var ocupado = false
    @State private var guardandoAcuerdo: Int?
    @State private var aviso: String?
    @State private var enlace: String?
    /// Con las llamadas apagadas (Parámetros › Llamadas) no se ofrece prender la videollamada.
    @State private var videollamadasActivas = false
    /// Los clientes que quien mira puede invitar (vacío: no se le ofrece) y lo que contestó el servidor al invitar.
    @State private var clientes: [ClienteInvitableDto] = []
    @State private var invitacion: ClienteInvitadoDto?
    /// Resumen corto para el cliente, solo en la reunión de una llamada de cliente que se atendió.
    @State private var resumen: ResumenClienteDto?
    @State private var resumenCarril: String?
    @ObservedObject private var red = NetworkMonitor.shared

    private var puedeConducir: Bool { ReunionesAccionesRules.puedeConducir(SessionStore.shared.currentUser) }
    private var enLinea: Bool { red.isOnline || DemoMode.isActive }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let r = reunion {
                    contenido(r)
                } else if cargando {
                    NxSkeletonList(itemCount: 3, itemHeight: 96)
                } else {
                    NxErrorState(message: error ?? "No se pudo abrir la reunión", retry: { Task { await cargar() } })
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { if reunion == nil { await cargar() } }
        .navigationDestination(isPresented: Binding(get: { acta != nil }, set: { if !$0 { acta = nil } })) {
            if let acta { PDFViewerScreen(title: "Acta de la reunión", data: acta) }
        }
        .sheet(item: $hoja) { h in hojaDe(h) }
        .fullScreenCover(isPresented: $grabando) {
            GrabarReunionView(origen: .existente(reunionId)) { _ in
                grabando = false
                onCambio?()
                Task { await cargar() }
            }
        }
        .confirmationDialog("¿Cancelar la reunión?", isPresented: $confirmaCancelar, titleVisibility: .visible) {
            Button("Cancelar la reunión", role: .destructive) { Task { await cancelar() } }
            Button("No, dejarla", role: .cancel) {}
        } message: {
            Text("Queda como cancelada y ya no se puede grabar ni editar.")
        }
        .nxAvisoCorto($aviso)
    }

    // MARK: Contenido

    @ViewBuilder
    private func contenido(_ r: ReunionDetalle) -> some View {
        encabezado(r)

        let acciones = ReunionesAccionesRules.acciones(estado: r.estado, puedeConducir: puedeConducir)
        let abierta = r.estado != "REALIZADA" && r.estado != "CANCELADA"

        if acciones.grabar {
            NxPrimaryButton(
                minuta?.existe == true && minuta?.estado == "GRABANDO" ? "Retomar grabación" : "Grabar reunión",
                systemImage: "mic.fill",
                enabled: !ocupado
            ) { grabando = true }
            .accessibilityIdentifier("reunion-grabar")
        }

        videollamada(r, acciones: acciones, abierta: abierta)

        if let resumen {
            ResumenClienteBloque(resumen: resumen, carril: resumenCarril) { hoja = .resumen }
        }

        if r.estado == "REALIZADA" {
            Button { Task { await verActa() } } label: {
                if bajandoActa { ProgressView().tint(.white) } else { Label("Ver el acta (PDF)", systemImage: "doc.richtext") }
            }
            .buttonStyle(NxPrimaryButtonStyle())
            .disabled(bajandoActa)
            .accessibilityIdentifier("reunion-acta")
            if let avisoActa {
                Text(avisoActa).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText)
            }
        }

        CorregirBoton(
            modulo: .reunion,
            registro: String(reunionId),
            version: r.estado ?? "",
            onHecho: {
                onCambio?()
                Task { await cargar() }
            }
        )

        if puedeConducir { tarjetaDeMinuta(r) }
        if puedeConducir, r.estado != "CANCELADA" { listaDeAcciones(r, acciones) }

        if let agenda = r.agenda?.trimmingCharacters(in: .whitespacesAndNewlines), !agenda.isEmpty {
            MoreCabecera(titulo: "Agenda")
            Text(agenda)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxCard(padding: NxSpacing.screenH)
        }
        if let notas = r.notas?.trimmingCharacters(in: .whitespacesAndNewlines), !notas.isEmpty {
            MoreCabecera(titulo: "Notas")
            Text(notas)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxCard(padding: NxSpacing.screenH)
        }

        participantes(r)
        acuerdos(r)
    }

    private func encabezado(_ r: ReunionDetalle) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text(ReunionesRules.titulo(tipo: r.tipo, titulo: r.titulo))
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            Text(ReunionesRules.cuando(r.fecha, hora: r.horaInicio))
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
            NxStatusChip(
                text: ReunionesRules.estado[r.estado ?? ""] ?? "—",
                tone: r.estado == "REALIZADA" ? .success : (r.estado == "PROGRAMADA" ? .info : .neutral)
            )
            Text("De qué es: \(ReunionesRules.deQueEsDetalle(r.deQueEs))").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            if let quien = r.facilitador?.nombre {
                Text("Conduce: \(quien)").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }

    // MARK: Videollamada

    @ViewBuilder
    private func videollamada(_ r: ReunionDetalle, acciones: ReunionesAccionesRules.Acciones, abierta: Bool) -> some View {
        let sala = enlace ?? ReunionesAccionesRules.enlaceDeSala(r.salaCodigo)
        if r.videollamada == true, abierta {
            Button {
                LlamadasCentro.shared.entrarReunion(Int64(r.id))
            } label: {
                Label("Entrar a la videollamada", systemImage: "video.fill")
            }
            .buttonStyle(NxPrimaryButtonStyle())
            .accessibilityIdentifier("reunion-videollamada")
            if let sala, let url = URL(string: sala) { enlaceParaInvitados(sala, url: url) }
        } else if videollamadasActivas, acciones.videollamada, abierta {
            NxSecondaryButton("Iniciar videollamada", systemImage: "video.fill", loading: ocupado, enabled: !ocupado && enLinea, fullWidth: true) {
                Task { await cambiarVideollamada(r, activa: true) }
            }
            .accessibilityIdentifier("reunion-iniciar-videollamada")
            if !enLinea {
                Text("Sin señal: conéctate para iniciar la videollamada.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.warningText)
            }
        }
        if abierta, !clientes.isEmpty {
            NxSecondaryButton("Invitar cliente", systemImage: "person.badge.plus", enabled: !ocupado && enLinea, fullWidth: true) { hoja = .cliente }
                .accessibilityIdentifier("reunion-invitar-cliente")
        }
        if abierta, let invitacion {
            Text(LlamadaTextos.avisoDeInvitacion(invitacion))
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
        }
        if r.videollamada == true, abierta, acciones.videollamada {
            NxTextButton("Quitar la videollamada", tint: NxColors.dangerText) {
                Task { await cambiarVideollamada(r, activa: false) }
            }
            .disabled(ocupado || !enLinea)
            .frame(maxWidth: .infinity)
        }
    }

    /// Lo ve cualquiera de la reunión: quien convoca no siempre es quien le pasa el enlace al de fuera.
    private func enlaceParaInvitados(_ sala: String, url: URL) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Enlace para invitados de fuera").font(NxType.labelMedium).foregroundStyle(NxColors.muted)
            Text(sala)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .textSelection(.enabled)
            Text("El link vale solo el día de la reunión; los de fuera esperan a que alguien de dentro los deje pasar.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                NxSecondaryButton("Copiar", systemImage: "doc.on.doc", fullWidth: true) {
                    UIPasteboard.general.string = sala
                    NxHaptics.tick()
                    aviso = "Se copió el enlace."
                }
                ShareLink(item: url) { Label("Compartir", systemImage: "square.and.arrow.up") }
                    .buttonStyle(NxSecondaryButtonStyle(fullWidth: true))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }

    private func cambiarVideollamada(_ r: ReunionDetalle, activa: Bool) async {
        guard !ocupado else { return }
        ocupado = true
        defer { ocupado = false }
        do {
            let v = try await ReunionesRepository.shared.videollamada(reunionId: r.id, activa: activa)
            enlace = v.link ?? ReunionesAccionesRules.enlaceDeSala(v.salaCodigo) ?? enlace
            NxHaptics.exito()
            onCambio?()
            await cargar()
            if activa {
                await MainActor.run { LlamadasCentro.shared.entrarReunion(Int64(r.id)) }
            } else {
                aviso = "Se quitó la videollamada."
            }
        } catch {
            aviso = error.toUserMessage(fallback: activa ? "No se pudo iniciar la videollamada." : "No se pudo quitar la videollamada.")
            NxHaptics.rechazo()
        }
    }

    // MARK: Minuta

    @ViewBuilder
    private func tarjetaDeMinuta(_ r: ReunionDetalle) -> some View {
        NavigationLink {
            MinutaReunionView(reunionId: r.id, estadoInicial: minuta, embebida: false, onCambio: {
                onCambio?()
                Task { await cargarMinuta() }
            })
            .nxBrandNavBar(title: "Minuta")
        } label: {
            HStack(spacing: NxSpacing.s) {
                Image(systemName: "sparkles")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(width: 36, height: 36)
                    .background(NxColors.brandSoft, in: Circle())
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text("Minuta con IA").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                    Text(textoDeMinuta).font(NxType.bodySmall).foregroundStyle(NxColors.muted).multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCard(padding: NxSpacing.screenH)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("reunion-minuta")
    }

    private var textoDeMinuta: String {
        guard let m = minuta else { return "Ver la minuta, o grabar la reunión para generarla" }
        if !m.disponible { return "No está disponible por ahora" }
        if !m.existe { return "Todavía no hay minuta" }
        switch m.estado {
        case "LISTA": return m.acuerdosConfirmadosAt == nil ? "Lista. Revisa y asigna sus acuerdos." : "Lista, con acuerdos asignados"
        case "CONCLUYENDO": return "Se está armando…"
        case "ERROR": return "No se pudo armar. Toca para reintentar."
        default: return "Hay una grabación abierta"
        }
    }

    private func cargarMinuta() async {
        guard puedeConducir else { return }
        if let nueva = try? await ReunionesRepository.shared.grabacion(reunionId: reunionId) { minuta = nueva }
    }

    // MARK: Acciones de quien conduce

    @ViewBuilder
    private func listaDeAcciones(_ r: ReunionDetalle, _ a: ReunionesAccionesRules.Acciones) -> some View {
        NxFormGroup(header: "Esta reunión") {
            if a.pasarLista {
                filaDeAccion("Pasar lista", "checklist") { hoja = .lista }
            }
            if a.registrarAcuerdo {
                NxInsetDivider()
                filaDeAccion("Registrar un acuerdo, lección o riesgo", "plus.bubble") { hoja = .acuerdo }
            }
            if a.editar {
                NxInsetDivider()
                filaDeAccion("Editar título, fecha, hora y agenda", "pencil") { hoja = .editar }
            }
            if a.cerrar {
                NxInsetDivider()
                filaDeAccion("Marcar como realizada", "checkmark.circle") { hoja = .cerrar }
            }
            if a.cancelar {
                NxInsetDivider()
                filaDeAccion("Cancelar la reunión", "xmark.circle", destructiva: true) { confirmaCancelar = true }
            }
        }
        if !enLinea {
            Text("Sin señal: estas acciones necesitan conexión.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.warningText)
        }
    }

    private func filaDeAccion(_ titulo: String, _ icono: String, destructiva: Bool = false, _ accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            HStack(spacing: 12) {
                Image(systemName: icono)
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(destructiva ? NxColors.dangerText : NxColors.brandText)
                    .frame(width: 26)
                    .accessibilityHidden(true)
                Text(titulo)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(destructiva ? NxColors.dangerText : NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(ocupado || !enLinea)
        .opacity(enLinea ? 1 : 0.5)
    }

    private func cancelar() async {
        guard !ocupado else { return }
        ocupado = true
        defer { ocupado = false }
        do {
            try await ReunionesRepository.shared.cambiar(reunionId: reunionId, ReunionCambioCuerpo(estado: "CANCELADA"))
            NxHaptics.exito()
            aviso = "Se canceló la reunión."
            onCambio?()
            await cargar()
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudo cancelar la reunión.")
            NxHaptics.rechazo()
        }
    }

    @ViewBuilder
    private func hojaDe(_ h: Hoja) -> some View {
        switch h {
        case .editar:
            if let r = reunion {
                ReunionFormularioHoja(modo: .editar(r), onCancelar: { hoja = nil }) { _, avisoExtra in
                    hoja = nil
                    aviso = avisoExtra ?? "Se guardó la reunión."
                    onCambio?()
                    Task { await cargar() }
                }
            }
        case .lista:
            if let r = reunion {
                PasarListaHoja(reunion: r, onCancelar: { hoja = nil }) {
                    hoja = nil
                    aviso = "Se guardó la lista."
                    onCambio?()
                    Task { await cargar() }
                }
            }
        case .acuerdo:
            AcuerdoManualHoja(reunionId: reunionId, onCancelar: { hoja = nil }) {
                hoja = nil
                aviso = "Se registró."
                onCambio?()
                Task { await cargar() }
            }
        case .cerrar:
            CerrarReunionHoja(reunionId: reunionId, notasIniciales: reunion?.notas, onCancelar: { hoja = nil }) {
                hoja = nil
                aviso = "La reunión quedó como realizada."
                onCambio?()
                Task { await cargar() }
            }
        case .cliente:
            HojaInvitarCliente(reunionId: reunionId, clientes: clientes, onCancelar: { hoja = nil }) { invitado in
                hoja = nil
                invitacion = invitado
                enlace = invitado.link ?? enlace
                onCambio?()
                // El servidor la volvió videollamada: sin sala no hay enlace que mandar.
                Task { await cargar() }
            }
        case .resumen:
            if let resumen {
                HojaResumenCliente(resumen: resumen, onCancelar: { hoja = nil }) { enviado in
                    hoja = nil
                    resumenCarril = enviado.carril
                    self.resumen?.enviadoAt = enviado.enviadoAt
                    aviso = "Resumen mandado al cliente"
                }
            }
        }
    }

    // MARK: Personas y acuerdos

    @ViewBuilder
    private func participantes(_ r: ReunionDetalle) -> some View {
        let personas: [String] = (r.asistentes ?? []).compactMap { a in
            guard let n = a.user?.nombre else { return nil }
            return (a.asistio == false && r.estado == "REALIZADA") ? "\(n) (no asistió)" : n
        }
        let externos: [String] = (r.invitadosExternos ?? []).compactMap { i -> String? in
            guard let n = i.nombre else { return nil }
            let datos = [i.empresa, i.puesto, i.correo].compactMap { $0?.trimmingCharacters(in: .whitespaces).nilSiVacio }
            return datos.isEmpty ? n : "\(n) · \(datos.joined(separator: " · "))"
        }
        if !personas.isEmpty || !externos.isEmpty {
            MoreCabecera(titulo: "Participantes", trailing: "\(personas.count + externos.count)")
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                ForEach(personas, id: \.self) { Text($0).font(NxType.bodyMedium).foregroundStyle(NxColors.fg) }
                if !externos.isEmpty {
                    Text("Invitados de fuera").font(NxType.labelMedium).foregroundStyle(NxColors.muted)
                    ForEach(externos, id: \.self) { Text($0).font(NxType.bodyMedium).foregroundStyle(NxColors.fg) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCard(padding: NxSpacing.screenH)
        }
    }

    @ViewBuilder
    private func acuerdos(_ r: ReunionDetalle) -> some View {
        let lista = ReunionesRules.ordenarAcuerdos(r.acuerdos ?? [])
        if !lista.isEmpty {
            MoreCabecera(titulo: "Acuerdos", trailing: "\(lista.count)")
            ForEach(lista) { a in
                TarjetaDeAcuerdo(
                    acuerdo: a,
                    guardando: guardandoAcuerdo == a.id,
                    ocupado: guardandoAcuerdo != nil || !enLinea,
                    conResponsable: true,
                    acciones: accionesDe(a),
                    onAccion: { estado in Task { await cambiarAcuerdo(a, estado: estado) } }
                )
            }
        }
    }

    /// Los botones de estado de un acuerdo: solo para quien conduce y mientras el acuerdo siga abierto.
    private func accionesDe(_ a: AcuerdoReunion) -> [AccionDeAcuerdo] {
        guard puedeConducir else { return [] }
        return ReunionesAccionesRules.estadosParaCambiar(a).map { AccionDeAcuerdo(estado: $0.estado, boton: $0.boton) }
    }

    private func cambiarAcuerdo(_ a: AcuerdoReunion, estado: String) async {
        guard guardandoAcuerdo == nil else { return }
        guardandoAcuerdo = a.id
        defer { guardandoAcuerdo = nil }
        do {
            try await ReunionesRepository.shared.cambiarAcuerdo(reunionId: reunionId, acuerdoId: a.id, estado: estado)
            NxHaptics.exito()
            onCambio?()
            await cargar()
        } catch {
            aviso = error.toUserMessage(fallback: "No se pudo cambiar el acuerdo.")
            NxHaptics.rechazo()
        }
    }

    // MARK: Carga

    private func cargar() async {
        if reunion == nil { cargando = true }
        do {
            reunion = try await ReunionesRepository.shared.reunion(id: reunionId)
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir la reunión")
            if reunion != nil { aviso = "No se pudo actualizar; ves lo último que cargó." }
        }
        cargando = false
        await cargarMinuta()
        await cargarLlamadas()
    }

    /// Videollamada y cliente: no depende de conducir la junta, sino de a quién atiende quien mira. Decide el servidor.
    private func cargarLlamadas() async {
        guard let estado = reunion?.estado, await LlamadasRepository.shared.activo() else { return }
        videollamadasActivas = true
        switch estado {
        case "CANCELADA":
            clientes = []
        case "REALIZADA":
            clientes = []
            if let nuevo = await LlamadasRepository.shared.resumenDeReunion(Int64(reunionId)), nuevo.terminada == true { resumen = nuevo }
        default:
            clientes = await LlamadasRepository.shared.clientesInvitables()
        }
    }

    private func verActa() async {
        guard !bajandoActa else { return }
        bajandoActa = true
        avisoActa = nil
        defer { bajandoActa = false }
        do {
            acta = try await ReunionesRepository.shared.acta(id: reunionId)
        } catch {
            avisoActa = error.toUserMessage(fallback: "No se pudo abrir el acta")
        }
    }
}
