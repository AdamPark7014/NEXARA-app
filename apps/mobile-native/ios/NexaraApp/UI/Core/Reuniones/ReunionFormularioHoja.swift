import SwiftUI

/// «Nueva reunión» y «Editar reunión» (Adam, 20-12-2026): lo mismo que «Convocar reunión» de la web, en hoja. Tipo, fecha,
/// hora, ¿de qué es?, título, agenda, a quién se convoca y los invitados de fuera. Al convocar crea la reunión
/// (`POST reuniones`) y deja los invitados de fuera (`PUT reuniones/:id/invitados`). Al editar cambia lo que ya existe
/// (`PATCH reuniones/:id`). Solo en línea: sin señal lo dice y no deja guardar. El cerrojo `guardando` hace que un segundo
/// toque no cree otra reunión.
struct ReunionFormularioHoja: View {
    enum Modo {
        case nueva
        case editar(ReunionDetalle)
    }

    let modo: Modo
    let onCancelar: () -> Void
    /// (id de la reunión, aviso si algo secundario no se pudo guardar)
    let onGuardada: (Int, String?) -> Void

    @State private var borrador: ReunionesAccionesRules.Borrador
    @State private var conHora: Bool
    @State private var horaElegida: Date
    @State private var guardando = false
    @State private var fallo: String?
    @State private var eligiendoConvocados = false
    @State private var eligiendoDestino = false
    @State private var agregandoInvitado = false

    @StateObject private var opciones = ReunionOpcionesFuente()
    @ObservedObject private var red = NetworkMonitor.shared

    init(modo: Modo, onCancelar: @escaping () -> Void, onGuardada: @escaping (Int, String?) -> Void) {
        self.modo = modo
        self.onCancelar = onCancelar
        self.onGuardada = onGuardada
        let inicial: ReunionesAccionesRules.Borrador
        switch modo {
        case .nueva: inicial = ReunionesAccionesRules.borradorNuevo()
        case .editar(let r): inicial = ReunionesAccionesRules.borrador(de: r)
        }
        _borrador = State(initialValue: inicial)
        _conHora = State(initialValue: !inicial.hora.isEmpty)
        _horaElegida = State(initialValue: ReunionesAccionesRules.fecha(hora: inicial.hora.isEmpty ? "10:00" : inicial.hora))
    }

    private var esNueva: Bool {
        if case .nueva = modo { return true }
        return false
    }

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para guardar necesitas conexión." }
        return ReunionesAccionesRules.motivoSinGuardar(borrador, esNueva: esNueva)
    }

    var body: some View {
        NxSheet(
            title: esNueva ? "Nueva reunión" : "Editar reunión",
            actionLabel: esNueva ? "Convocar" : "Guardar",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if esNueva { seccionTipo }
                seccionCuando
                seccionDeQueEs
                NxOutlinedCampo(label: "Título (opcional)", text: $borrador.titulo, fondoEtiqueta: NxColors.elevada)
                NxOutlinedCampo(
                    label: "Agenda (opcional)", text: $borrador.agenda, multiline: true, minLines: 3, fondoEtiqueta: NxColors.elevada
                )
                if esNueva { seccionConvocados }
                seccionInvitados
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
        .sheet(isPresented: $eligiendoConvocados) {
            ReunionElegirVariosHoja(
                titulo: "Convocados",
                pie: "Solo ellos y sus jefes verán la reunión.",
                elegidos: $borrador.convocados,
                onListo: { eligiendoConvocados = false }
            )
        }
        .sheet(isPresented: $eligiendoDestino) { hojaDeDestino }
        .sheet(isPresented: $agregandoInvitado) {
            ReunionInvitadoHoja(
                existentes: borrador.invitados,
                onCancelar: { agregandoInvitado = false },
                onAgregar: { nuevo in
                    borrador.invitados = ReunionesAccionesRules.agregar(nuevo, a: borrador.invitados)
                    agregandoInvitado = false
                }
            )
        }
        .onChange(of: conHora) { _, activa in
            borrador.hora = activa ? ReunionesAccionesRules.hora(de: horaElegida) : ""
        }
        .onChange(of: horaElegida) { _, nueva in
            if conHora { borrador.hora = ReunionesAccionesRules.hora(de: nueva) }
        }
        .task(id: borrador.destino) {
            if borrador.destino != "INTERNA" { await opciones.cargar() }
        }
    }

    // MARK: Secciones

    private var seccionTipo: some View {
        let actual = ReunionesAccionesRules.tipos.first(where: { $0.clave == borrador.tipo })
        return NxFormGroup(header: "Tipo de reunión", footer: actual.map { "\($0.detalle). Sin título ni hora, se toman del tipo." }) {
            NxFormRow("Tipo", trailing: {
                Menu {
                    ForEach(ReunionesAccionesRules.tipos) { tipo in
                        Button("\(tipo.nombre) — \(tipo.detalle)") { borrador.tipo = tipo.clave }
                    }
                } label: {
                    etiquetaDeMenu(actual?.nombre ?? "Elegir")
                }
                .disabled(guardando)
            })
        }
    }

    private var seccionCuando: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxFechaCampo(label: "Fecha", value: $borrador.fecha, permitirLimpiar: false, fondoEtiqueta: NxColors.elevada)
            NxFormGroup(footer: conHora ? nil : "Sin hora se usa la que le toca al tipo de reunión.") {
                NxFormRow("A una hora en particular", trailing: {
                    Toggle("", isOn: $conHora)
                        .labelsHidden()
                        .tint(NxColors.brand)
                        .disabled(guardando)
                })
                if conHora {
                    NxInsetDivider()
                    NxFormRow("Hora", trailing: {
                        DatePicker("Hora", selection: $horaElegida, displayedComponents: .hourAndMinute)
                            .labelsHidden()
                            .tint(NxColors.brand)
                            .environment(\.timeZone, NxHoraMexico.zona)
                            .environment(\.locale, Locale(identifier: "es_MX"))
                            .disabled(guardando)
                    })
                }
            }
        }
    }

    private var seccionDeQueEs: some View {
        let lista = ReunionesAccionesRules.opciones(opciones.opciones, destino: borrador.destino)
        let nombreDestino = ReunionesAccionesRules.destinos.first(where: { $0.clave == borrador.destino })?.nombre ?? "Interna"
        let elegida = lista.first(where: { $0.id == borrador.destinoId })
        return NxFormGroup(header: "¿De qué es?", footer: borrador.destino == "INTERNA" ? nil : "Así aparece en la ficha del proyecto o del cliente.") {
            NxFormRow("De qué es", trailing: {
                Menu {
                    ForEach(ReunionesAccionesRules.destinos) { d in
                        Button(d.nombre) {
                            if borrador.destino != d.clave {
                                borrador.destino = d.clave
                                borrador.destinoId = nil
                            }
                        }
                    }
                } label: {
                    etiquetaDeMenu(nombreDestino)
                }
                .disabled(guardando)
            })
            if borrador.destino != "INTERNA" {
                NxInsetDivider()
                NxFormRow(
                    ReunionesAccionesRules.etiquetaDeLista(borrador.destino),
                    onClick: { eligiendoDestino = true },
                    trailing: {
                        HStack(spacing: 4) {
                            Text(elegida?.nombre ?? (opciones.cargando ? "Cargando…" : "Elegir"))
                                .font(NxV2Type.cuerpo)
                                .foregroundStyle(elegida == nil ? NxColors.brandText : NxColors.fg2)
                                .lineLimit(1)
                            Image(systemName: "chevron.right")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(NxColors.muted)
                                .accessibilityHidden(true)
                        }
                    }
                )
            }
        }
    }

    private var hojaDeDestino: some View {
        let lista = ReunionesAccionesRules.opciones(opciones.opciones, destino: borrador.destino)
        return ReunionElegirUnoHoja(
            titulo: ReunionesAccionesRules.etiquetaDeLista(borrador.destino),
            opciones: lista,
            cargando: opciones.cargando,
            fallo: opciones.fallo,
            elegido: borrador.destinoId,
            vacio: "No hay ninguno activo.",
            onReintentar: { Task { await opciones.reintentar() } },
            onElegir: { o in
                borrador.destinoId = o?.id
                eligiendoDestino = false
            },
            onCancelar: { eligiendoDestino = false }
        )
    }

    private var seccionConvocados: some View {
        let n = borrador.convocados.count
        return NxFormGroup(header: "Convocados", footer: "Solo ellos y sus jefes verán la reunión.") {
            NxFormRow(
                n == 0 ? "Elegir a quién convocar" : ReunionesAccionesRules.personas(n),
                onClick: { eligiendoConvocados = true },
                trailing: {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            )
        }
    }

    private var seccionInvitados: some View {
        NxFormGroup(header: "Invitados de fuera", footer: "No tienen cuenta en NEXARA; salen en la minuta.") {
            ForEach(Array(borrador.invitados.enumerated()), id: \.element.id) { indice, invitado in
                if indice > 0 { NxInsetDivider() }
                NxFormRow(invitado.nombre, detalle: detalleDeInvitado(invitado), trailing: {
                    Button {
                        quitar(invitado)
                    } label: {
                        Image(systemName: "xmark.circle.fill")
                            .font(.system(size: 20))
                            .foregroundStyle(NxColors.muted)
                            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .disabled(guardando)
                    .accessibilityLabel("Quitar a \(invitado.nombre)")
                })
            }
            if !borrador.invitados.isEmpty { NxInsetDivider() }
            NxFormRow(
                "Agregar invitado",
                onClick: { agregandoInvitado = true },
                trailing: {
                    Image(systemName: "plus.circle.fill")
                        .font(.system(size: 20))
                        .foregroundStyle(NxColors.brandText)
                        .accessibilityHidden(true)
                }
            )
            .disabled(guardando || borrador.invitados.count >= ReunionesAccionesRules.maxInvitados)
        }
    }

    private func detalleDeInvitado(_ i: ReunionInvitadoCuerpo) -> String? {
        let linea = [i.empresa, i.puesto, i.correo].compactMap { $0?.nilSiVacio }.joined(separator: " · ")
        return linea.isEmpty ? nil : linea
    }

    private func quitar(_ invitado: ReunionInvitadoCuerpo) {
        borrador.invitados.removeAll { $0.id == invitado.id }
    }

    private func etiquetaDeMenu(_ texto: String) -> some View {
        HStack(spacing: 4) {
            Text(texto)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.brandText)
                .lineLimit(1)
            Image(systemName: "chevron.up.chevron.down")
                .font(.system(size: 12, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .frame(minHeight: NxMetrics.minTap)
        .contentShape(Rectangle())
    }

    // MARK: Guardar

    private func guardar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        switch modo {
        case .nueva:
            do {
                let id = try await ReunionesRepository.shared.crear(ReunionesAccionesRules.cuerpoNueva(borrador))
                var aviso: String?
                if !borrador.invitados.isEmpty {
                    do {
                        try await ReunionesRepository.shared.guardarInvitados(reunionId: id, borrador.invitados)
                    } catch {
                        aviso = "La reunión se creó, pero no se pudieron guardar los invitados de fuera. Agrégalos desde la reunión."
                    }
                }
                NxHaptics.exito()
                onGuardada(id, aviso)
            } catch {
                fallo = error.toUserMessage(fallback: "No se pudo convocar la reunión.")
                NxHaptics.rechazo()
            }
        case .editar(let r):
            do {
                try await ReunionesRepository.shared.cambiar(reunionId: r.id, ReunionesAccionesRules.cuerpoEdicion(borrador))
                var aviso: String?
                let antes = ReunionesAccionesRules.borrador(de: r).invitados
                if antes != borrador.invitados {
                    do {
                        try await ReunionesRepository.shared.guardarInvitados(reunionId: r.id, borrador.invitados)
                    } catch {
                        aviso = "Se guardó la reunión, pero no se pudieron guardar los invitados de fuera."
                    }
                }
                NxHaptics.exito()
                onGuardada(r.id, aviso)
            } catch {
                fallo = error.toUserMessage(fallback: "No se pudo guardar la reunión.")
                NxHaptics.rechazo()
            }
        }
    }
}

/// «Agregar invitado»: nombre (obligatorio), empresa, puesto y correo.
struct ReunionInvitadoHoja: View {
    let existentes: [ReunionInvitadoCuerpo]
    let onCancelar: () -> Void
    let onAgregar: (ReunionInvitadoCuerpo) -> Void

    @State private var nombre = ""
    @State private var empresa = ""
    @State private var puesto = ""
    @State private var correo = ""

    private var motivo: String? {
        ReunionesAccionesRules.motivoInvitado(nombre: nombre, correo: correo, existentes: existentes)
    }

    var body: some View {
        NxSheet(
            title: "Invitado de fuera",
            actionLabel: "Agregar",
            actionEnabled: motivo == nil,
            disabledReason: motivo,
            size: .corta,
            onCancel: onCancelar,
            onAction: {
                guard motivo == nil else { return }
                onAgregar(ReunionesAccionesRules.invitado(nombre: nombre, empresa: empresa, puesto: puesto, correo: correo))
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxOutlinedCampo(label: "Nombre", text: $nombre, capitalization: .words, contentType: .name, fondoEtiqueta: NxColors.elevada)
                NxOutlinedCampo(label: "Empresa (opcional)", text: $empresa, capitalization: .words, fondoEtiqueta: NxColors.elevada)
                NxOutlinedCampo(label: "Puesto (opcional)", text: $puesto, capitalization: .words, fondoEtiqueta: NxColors.elevada)
                NxOutlinedCampo(
                    label: "Correo (opcional)", text: $correo, keyboard: .emailAddress, capitalization: .never,
                    autocorrect: false, contentType: .emailAddress, fondoEtiqueta: NxColors.elevada
                )
            }
        }
    }
}
