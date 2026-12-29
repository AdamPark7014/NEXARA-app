import SwiftUI

/// «Pedirle apoyo solo en esta»: a quien la trabaja le abre su cotización; a quien la abrió le dice en qué va y le deja
/// cerrarla. Sin cotización abierta no pinta nada. Como `CotizacionAbiertaTarjeta.tsx` en la web.
struct CotizacionAbiertaSeccion: View {
    let activityId: Int
    let recarga: Int
    let onAviso: (String) -> Void

    @State private var abierta: CotizacionAbierta?
    @State private var editando = false
    @State private var preguntaCerrar = false
    @State private var cerrando = false

    var body: some View {
        VStack(spacing: 0) {
            if let a = abierta { NxAgrupada { tarjeta(a) } }
        }
        .task(id: "\(activityId)-\(recarga)") {
            // Sin señal o sin acceso: esta tarjeta no estorba.
            if let leida = try? await CotizacionAbiertaRepository.shared.leer(activityId: activityId) { abierta = leida }
        }
        .alert("¿Cerrarle el acceso?", isPresented: $preguntaCerrar) {
            Button("Cerrar acceso", role: .destructive) { Task { await cerrar() } }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("\(abierta?.para ?? "") ya no podrá cambiar esta cotización. Lo que guardó se queda.")
        }
        .sheet(isPresented: $editando) {
            if let a = abierta {
                HojaCotizacionAbierta(activityId: activityId, abierta: a, onCambio: { abierta = $0 }, onAviso: onAviso) {
                    editando = false
                }
            }
        }
    }

    private func tarjeta(_ a: CotizacionAbierta) -> some View {
        NxPanelShell(spacing: 6) {
            Text(CotizacionAbiertaReglas.encabezado(a))
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            let sobre = [a.titulo ?? "", a.cliente ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
            if !sobre.isEmpty {
                Text(sobre).font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline)).foregroundStyle(NxColors.fg)
            }
            Text(CotizacionAbiertaReglas.detalle(a)).font(NxFont.texto(13, weight: .regular, relativeTo: .footnote)).foregroundStyle(NxColors.muted)
            if a.puedeEditar == true {
                NxPrimaryButton("Abrir la cotización") { editando = true }
            }
            if a.puedeCerrar == true {
                NxTextButton("Cerrarle el acceso", tint: NxColors.dangerText) { preguntaCerrar = true }
                    .disabled(cerrando)
            }
        }
    }

    private func cerrar() async {
        guard !cerrando else { return }
        cerrando = true
        defer { cerrando = false }
        do {
            abierta = try await CotizacionAbiertaRepository.shared.cerrar(activityId: activityId)
            onAviso("Le cerraste el acceso a la cotización")
        } catch {
            onAviso(error.toUserMessage(fallback: "No se pudo cerrar"))
        }
    }
}

private struct HojaCotizacionAbierta: View {
    let activityId: Int
    let onCambio: (CotizacionAbierta) -> Void
    let onAviso: (String) -> Void
    let onCerrar: () -> Void

    @State private var abierta: CotizacionAbierta
    @State private var partidas: [CotizacionAbiertaReglas.Renglon]
    @State private var guardando = false
    @State private var error: String?
    @State private var preguntaSalir = false

    init(
        activityId: Int, abierta: CotizacionAbierta, onCambio: @escaping (CotizacionAbierta) -> Void,
        onAviso: @escaping (String) -> Void, onCerrar: @escaping () -> Void
    ) {
        self.activityId = activityId
        self.onCambio = onCambio
        self.onAviso = onAviso
        self.onCerrar = onCerrar
        _abierta = State(initialValue: abierta)
        _partidas = State(initialValue: CotizacionAbiertaReglas.desde(abierta.partidas))
    }

    private var sucio: Bool {
        partidas.filter { !$0.enBlanco } != CotizacionAbiertaReglas.desde(abierta.partidas)
    }

    var body: some View {
        NxSheet(
            title: abierta.folio ?? "Cotización",
            actionLabel: "Guardar",
            actionEnabled: sucio && !guardando,
            actionLoading: guardando,
            size: .completa,
            dismissDisabled: guardando,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: error)
                Text("Quien te la pidió revisa y la envía al cliente.")
                    .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                    .foregroundStyle(NxColors.muted)
                ForEach($partidas) { $partida in
                    campos($partida)
                }
                if partidas.count < CotizacionAbiertaReglas.maxPartidas {
                    NxTextButton("Agregar partida") { partidas = CotizacionAbiertaReglas.conOtro(partidas) }
                }
                Text("Suma antes de IVA: \(NxFormat.mxn(CotizacionAbiertaReglas.suma(partidas)))")
                    .font(NxFont.texto(17, weight: .semibold, relativeTo: .headline))
                    .foregroundStyle(NxColors.fg)
            }
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierden los cambios de esta cotización.")
        }
    }

    private func campos(_ partida: Binding<CotizacionAbiertaReglas.Renglon>) -> some View {
        let clave = partida.wrappedValue.clave
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .center, spacing: NxSpacing.s) {
                CampoDelineado(etiqueta: "Concepto", texto: partida.concepto, multilinea: true, habilitado: !guardando, maxLargo: 500)
                Button { partidas.removeAll { $0.clave == clave } } label: {
                    Image(systemName: "xmark")
                        .foregroundStyle(NxColors.muted)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Quitar partida")
                .disabled(guardando)
            }
            HStack(alignment: .center, spacing: NxSpacing.s) {
                CampoDelineado(etiqueta: "Cant.", texto: partida.cantidad, teclado: .numberPad, habilitado: !guardando, maxLargo: 7)
                    .frame(width: 80)
                CampoDelineado(etiqueta: "Unidad", texto: partida.unidad, habilitado: !guardando, maxLargo: 40)
                CampoDelineado(etiqueta: "Precio", texto: partida.precio, teclado: .decimalPad, habilitado: !guardando, maxLargo: 14)
            }
        }
    }

    private func guardar() async {
        guard !guardando, let version = abierta.version else { return }
        if let falta = CotizacionAbiertaReglas.falta(partidas) {
            error = falta
            return
        }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            let cuerpo = CotizacionAbiertaReglas.cuerpo(version: version, partidas)
            onCambio(try await CotizacionAbiertaRepository.shared.guardar(activityId: activityId, cuerpo))
            onAviso("Cotización guardada")
            onCerrar()
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar. Lo que escribiste sigue aquí.")
            // Alguien más guardó: se trae lo suyo, como dice el aviso del servidor.
            if EscaneoReglas.codigoHttp(error) == 409,
               let nueva = try? await CotizacionAbiertaRepository.shared.leer(activityId: activityId) {
                abierta = nueva
                partidas = CotizacionAbiertaReglas.desde(nueva.partidas)
                onCambio(nueva)
            }
        }
    }
}
