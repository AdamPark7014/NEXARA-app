import SwiftUI

/// Un recibo de nómina: el total grande, su folio y semana, el estado, el PDF, los correos y —si toca— la firma.
///
/// La regla de negocio vive en el API: quién puede firmar, reenviar o anular llega en `puedeFirmar`, `puedeReenviar` y
/// `puedeAnular` y aquí solo se pintan. Firmar y todo lo de dirección piden señal en el momento (no se encolan).
///
/// Lo abre: Perfil → «Mis recibos de nómina», la notificación (`/erp/recibos-nomina/{id}`), la liga del chat y, desde
/// «Pago semanal», dirección («Ver recibo»).
struct ReciboNominaDetalleView: View {
    let reciboId: Int
    /// Algo cambió (se firmó, se anuló…): quien abrió la pantalla refresca su lista.
    var onCambio: () -> Void = {}

    @State private var recibo: ReciboNomina?
    @State private var falla: String?
    @State private var mostrandoFirma = false
    @State private var correoAbierto: ReciboCorreo?
    @State private var mostrandoAnular = false
    @State private var confirmandoReenvio = false
    @State private var reenviando = false
    @State private var aviso: String?
    @State private var errorDeAccion: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if let recibo {
                    contenido(recibo)
                } else if let falla {
                    NxErrorState(
                        title: NxEstadoDeRed.esSinConexion(falla) ? "Sin conexión" : "No se pudo abrir el recibo",
                        message: falla,
                        systemImage: NxEstadoDeRed.esSinConexion(falla) ? "wifi.slash" : "doc.text.magnifyingglass",
                        retry: { Task { await cargar() } }
                    )
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 96)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxRecargable { await cargar() }
        .nxScreenBackground()
        .nxAvisoCorto($aviso)
        .task { await cargar() }
        .sheet(isPresented: $mostrandoFirma, onDismiss: { Task { await cargar() } }) {
            if let recibo {
                ReciboFirmaHoja(
                    recibo: recibo,
                    onFirmado: { firmado in
                        self.recibo = firmado
                        mostrandoFirma = false
                        aviso = "Firmaste tu recibo. Te llegará una copia por correo."
                        onCambio()
                    },
                    onCerrar: { mostrandoFirma = false }
                )
            }
        }
        .sheet(item: $correoAbierto) { correo in
            ReciboCorreoHoja(reciboId: reciboId, correo: correo, onCerrar: { correoAbierto = nil })
        }
        .sheet(isPresented: $mostrandoAnular) {
            if let recibo {
                ReciboAnularHoja(
                    recibo: recibo,
                    onAnulado: { anulado in
                        self.recibo = anulado
                        mostrandoAnular = false
                        aviso = "Recibo anulado."
                        onCambio()
                    },
                    onCerrar: { mostrandoAnular = false }
                )
            }
        }
        .confirmationDialog(
            "¿Reenviar el correo del recibo?",
            isPresented: $confirmandoReenvio,
            titleVisibility: .visible
        ) {
            Button("Reenviar") { reenviar() }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text("Le llegará otra vez a \(recibo?.nombre ?? "la persona").")
        }
    }

    // MARK: Contenido

    @ViewBuilder
    private func contenido(_ r: ReciboNomina) -> some View {
        cabecera(r)
        if r.puedeFirmar {
            invitacionAFirmar(r)
        }
        estadoDeFirma(r)
        detalle(r)
        if !r.pagos.isEmpty {
            pagos(r)
        }
        if let asistencia = r.asistencia { AsistenciaDeNominaView(asistencia: asistencia) }
        documento(r)
        if !r.correos.isEmpty {
            correos(r)
        }
        if r.puedeReenviar || r.puedeAnular {
            accionesDeDireccion(r)
        }
    }

    private func cabecera(_ r: ReciboNomina) -> some View {
        let estado = RecibosNominaRules.estado(r)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: NxSpacing.s) {
                NxStatusChip(text: estado.etiqueta, tone: estado.tono, systemImage: estado.systemImage)
                Spacer(minLength: 0)
                if let folio = r.folio, !folio.isEmpty {
                    Text(folio)
                        .font(NxV2Type.secundarioFuerte)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                }
            }
            Text(RecibosNominaRules.dinero(r.total))
                .font(NxV2Type.cifraGrande)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .minimumScaleFactor(0.7)
                .lineLimit(1)
            Text(RecibosNominaRules.tituloPeriodo(r))
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            if let nombre = r.nombre, !nombre.isEmpty {
                Text([nombre, r.puesto].compactMap { ($0 ?? "").isEmpty ? nil : $0 }.joined(separator: " · "))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
        .accessibilityElement(children: .combine)
    }

    private func invitacionAFirmar(_ r: ReciboNomina) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            Text("Falta tu firma")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            Text("Revisa el detalle y firma de conformidad con el dedo. Te llega una copia firmada por correo.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            if let errorDeAccion {
                Text(errorDeAccion).nxSeVe(errorDeAccion)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
            }
            NxPrimaryButton("Firmar de conformidad", systemImage: "pencil.and.scribble", fullWidth: true) {
                mostrandoFirma = true
            }
            .accessibilityIdentifier("recibo-firmar")
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.warningSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
    }

    @ViewBuilder
    private func estadoDeFirma(_ r: ReciboNomina) -> some View {
        switch RecibosNominaRules.estado(r) {
        case .firmado:
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text("Firmado el \(NxFormat.fechaLegible(r.firmadoAt))")
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.successText)
                if let url = r.firmaEmpleadoUrl, !url.isEmpty {
                    AuthenticatedImage(url: url, contentMode: .fit, background: .white)
                        .frame(height: 96)
                        .frame(maxWidth: .infinity)
                        .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                                .strokeBorder(NxColors.border, lineWidth: 1)
                        )
                        .accessibilityLabel("Firma de \(r.nombre ?? "la persona")")
                }
                if let huella = r.huella, !huella.isEmpty {
                    Text("Huella del documento: \(huella)")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .textSelection(.enabled)
                }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface()
        case .anulado:
            VStack(alignment: .leading, spacing: 6) {
                Text("Recibo anulado")
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.dangerText)
                if r.anuladoAt != nil {
                    Text(NxFormat.fechaLegible(r.anuladoAt))
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
                if let motivo = r.motivoAnulacion, !motivo.isEmpty {
                    Text(motivo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        case .pendienteFirma:
            if !r.puedeFirmar {
                Text("Esperando la firma de \(r.nombre ?? "la persona").")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, NxSpacing.xs)
            }
        case .desconocido:
            EmptyView()
        }
    }

    private func detalle(_ r: ReciboNomina) -> some View {
        NxAgrupada(titulo: "Detalle") {
            ForEach(Array(r.renglones.enumerated()), id: \.offset) { indice, renglon in
                if indice > 0 { NxAgrupadaDivisor() }
                ReciboFilaDato(
                    titulo: renglon.concepto,
                    detalle: renglon.detalle,
                    valor: RecibosNominaRules.dinero(renglon.importe)
                )
            }
            if !r.renglones.isEmpty { NxAgrupadaDivisor() }
            ReciboFilaDato(
                titulo: "Total",
                detalle: r.totalLetra,
                valor: RecibosNominaRules.dinero(r.total),
                fuerte: true
            )
        }
    }

    private func pagos(_ r: ReciboNomina) -> some View {
        NxAgrupada(titulo: "Cómo se pagó") {
            ForEach(Array(r.pagos.enumerated()), id: \.offset) { indice, pago in
                if indice > 0 { NxAgrupadaDivisor() }
                ReciboFilaDato(
                    titulo: HorariosReglas.forma(pago.forma),
                    detalle: [NxFormat.fechaLegible(pago.fecha), pago.conComprobante ? "con comprobante" : nil]
                        .compactMap { $0 }
                        .joined(separator: " · "),
                    valor: RecibosNominaRules.dinero(pago.monto)
                )
            }
        }
    }

    private func documento(_ r: ReciboNomina) -> some View {
        NxAgrupada {
            NavigationLink {
                ReciboPdfPantalla(reciboId: r.id, folio: r.folio ?? "Recibo")
                    .nxBrandNavBar(title: r.folio ?? "Recibo")
            } label: {
                NxFila(
                    titulo: "Ver recibo en PDF",
                    subtitulo: RecibosNominaRules.estado(r) == .firmado ? "Con la firma de las dos partes" : "Compartir o guardar",
                    chevron: true
                )
                .accessibilityElement(children: .combine)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("recibo-ver-pdf")
        }
    }

    private func correos(_ r: ReciboNomina) -> some View {
        NxAgrupada(titulo: "Correos", pie: "Toca uno para verlo tal como salió.") {
            ForEach(Array(r.correos.enumerated()), id: \.element.id) { indice, correo in
                if indice > 0 { NxAgrupadaDivisor() }
                Button { correoAbierto = correo } label: {
                    ReciboFilaCorreo(correo: correo)
                }
                .buttonStyle(NxPressableStyle())
            }
        }
    }

    private func accionesDeDireccion(_ r: ReciboNomina) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            if let errorDeAccion, !r.puedeFirmar {
                Text(errorDeAccion).nxSeVe(errorDeAccion)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if r.puedeReenviar {
                NxSecondaryButton(
                    "Reenviar correo",
                    systemImage: "paperplane",
                    loading: reenviando,
                    enabled: !reenviando,
                    fullWidth: true
                ) { confirmandoReenvio = true }
                    .accessibilityIdentifier("recibo-reenviar")
            }
            if r.puedeAnular {
                NxSecondaryButton(
                    "Anular recibo",
                    systemImage: "xmark.circle",
                    enabled: !reenviando,
                    fullWidth: true,
                    tint: NxColors.dangerText
                ) { mostrandoAnular = true }
                    .accessibilityIdentifier("recibo-anular")
            }
        }
    }

    // MARK: Datos

    private func cargar() async {
        do {
            let r = try await RecibosNominaRepository.shared.detalle(id: reciboId)
            recibo = r
            falla = nil
        } catch is CancellationError {
            return
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo abrir el recibo")
            // Con el recibo ya en pantalla, un refresco fallido avisa y no lo borra.
            if recibo == nil { falla = mensaje } else { aviso = mensaje }
        }
    }

    private func reenviar() {
        guard !reenviando else { return }
        reenviando = true
        errorDeAccion = nil
        Task { @MainActor in
            defer { reenviando = false }
            do {
                recibo = try await RecibosNominaRepository.shared.reenviar(id: reciboId)
                aviso = "Correo reenviado."
                NxHaptics.exito()
                onCambio()
            } catch {
                errorDeAccion = error.toUserMessage(fallback: "No se pudo reenviar el correo")
                NxHaptics.rechazo()
            }
        }
    }
}

// MARK: - Filas

/// Un renglón del recibo: concepto y detalle a la izquierda, importe a la derecha.
struct ReciboFilaDato: View {
    let titulo: String
    var detalle: String? = nil
    let valor: String
    var fuerte: Bool = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: NxSpacing.m) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(fuerte ? NxV2Type.cuerpoFuerte : NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let detalle, !detalle.isEmpty {
                    Text(detalle)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(valor)
                .font(fuerte ? NxV2Type.cuerpoFuerte : NxV2Type.cuerpo)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Un correo del recibo: qué es, a quién fue y cómo va (Enviado, Entregado, Abierto, Rebotado, Error; «modo prueba»).
struct ReciboFilaCorreo: View {
    let correo: ReciboCorreo

    private var cuando: String? {
        let momento = correo.abiertoAt ?? correo.entregadoAt ?? correo.enviadoAt
        guard let momento, !momento.isEmpty else { return nil }
        return NxFormat.fechaLegible(momento)
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(RecibosNominaRules.tipoCorreo(correo.tipo))
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                if let para = correo.para, !para.isEmpty {
                    Text(para)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                        .truncationMode(.middle)
                }
                HStack(spacing: 6) {
                    NxStatusChip(
                        text: RecibosNominaRules.etiquetaCorreo(correo),
                        tone: RecibosNominaRules.estadoCorreo(correo.estado).tono
                    )
                    if let cuando {
                        Text(cuando)
                            .font(NxV2Type.nota)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityHint("Ver el correo")
    }
}

// MARK: - PDF

/// El PDF del recibo, con PDFKit, «Guardar en Archivos» y «Compartir».
struct ReciboPdfPantalla: View {
    let reciboId: Int
    let folio: String

    @State private var datos: Data?
    @State private var falla: String?

    var body: some View {
        Group {
            if let datos {
                PDFViewerView(data: datos)
                    .ignoresSafeArea(edges: .bottom)
                    .nxAccionesDeArchivo(data: datos, nombre: folio, extensionPorOmision: "pdf")
            } else if let falla {
                ScrollView {
                    NxErrorState(
                        title: NxEstadoDeRed.esSinConexion(falla) ? "Sin conexión" : "No se pudo abrir el PDF",
                        message: falla,
                        systemImage: NxEstadoDeRed.esSinConexion(falla) ? "wifi.slash" : "doc.richtext",
                        retry: { Task { await cargar() } }
                    )
                }
            } else {
                ProgressView("Cargando PDF…")
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .nxScreenBackground()
        .task { await cargar() }
    }

    private func cargar() async {
        falla = nil
        do {
            let pdf = try await RecibosNominaRepository.shared.pdf(id: reciboId)
            if pdf.isEmpty {
                falla = "El PDF llegó vacío."
            } else {
                datos = pdf
            }
        } catch is CancellationError {
            return
        } catch {
            falla = error.toUserMessage(fallback: "No se pudo descargar el PDF")
        }
    }
}

// MARK: - Firmar

/// La hoja de firma: el texto de conformidad, «Recibí el pago y estoy de acuerdo», el lienzo y «Firmar de conformidad».
/// El lienzo queda fuera del desplazamiento para que el dedo trace sin mover la pantalla.
struct ReciboFirmaHoja: View {
    let recibo: ReciboNomina
    let onFirmado: (ReciboNomina) -> Void
    let onCerrar: () -> Void

    @State private var acepto = false
    @State private var trazos: [[CGPoint]] = []
    @State private var tamano: CGSize = .zero
    @State private var firmando = false
    @State private var error: String?

    private var hayFirma: Bool { FirmaRender.hayFirma(trazos) }

    /// Por qué «Firmar» está apagado, en palabras de la persona.
    private var falta: String? {
        if !acepto { return "Marca que recibiste el pago" }
        if !hayFirma { return "Traza tu firma" }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Firmar recibo",
            actionLabel: "Firmar",
            actionEnabled: falta == nil && !firmando,
            actionLoading: firmando,
            disabledReason: falta,
            size: .completa,
            scrolls: false,
            dismissDisabled: firmando,
            onCancel: onCerrar,
            onAction: { firmar() }
        ) {
            VStack(spacing: 0) {
                ScrollView {
                    VStack(alignment: .leading, spacing: NxSpacing.m) {
                        Text(RecibosNominaRules.dinero(recibo.total))
                            .font(NxV2Type.cifraGrande)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                        Text("\(recibo.folio ?? "Recibo") · \(RecibosNominaRules.tituloPeriodo(recibo))")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                        Text(RecibosNominaRules.textoConformidad(recibo))
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                            .accessibilityIdentifier("recibo-texto-conformidad")
                        Toggle(isOn: $acepto) {
                            Text("Recibí el pago y estoy de acuerdo")
                                .font(NxV2Type.cuerpoFuerte)
                                .foregroundStyle(NxColors.fg)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .tint(NxColors.brand)
                        .disabled(firmando)
                        .accessibilityIdentifier("recibo-acepto")
                    }
                    .padding(NxSpacing.screenH)
                }
                VStack(alignment: .leading, spacing: NxSpacing.s) {
                    HStack {
                        Text("Tu firma")
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                        Spacer(minLength: 0)
                        Button {
                            trazos = []
                            error = nil
                            NxHaptics.tick()
                        } label: {
                            Text("Borrar")
                                .font(NxV2Type.secundarioFuerte)
                                .foregroundStyle(trazos.isEmpty ? NxColors.muted : NxColors.brandText)
                                .nxTapTarget()
                        }
                        .buttonStyle(.plain)
                        .disabled(trazos.isEmpty || firmando)
                        .accessibilityIdentifier("recibo-borrar-firma")
                    }
                    FirmaLienzo(trazos: $trazos, tamano: $tamano, habilitado: !firmando)
                        .frame(height: 160)
                        .accessibilityIdentifier("recibo-lienzo")
                    if let error {
                        Text(error).nxSeVe(error)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.dangerText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    NxPrimaryButton(
                        "Firmar de conformidad",
                        systemImage: "pencil.and.scribble",
                        loading: firmando,
                        enabled: falta == nil && !firmando,
                        fullWidth: true
                    ) { firmar() }
                        .accessibilityIdentifier("recibo-firmar-confirmar")
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.s)
                .padding(.bottom, NxSpacing.m)
                .background(NxColors.elevada)
            }
        }
    }

    private func firmar() {
        // Doble toque: mientras se manda, nada más entra.
        guard !firmando else { return }
        guard let png = FirmaRender.png(trazos: trazos, lienzo: tamano) else {
            error = "Traza tu firma"
            return
        }
        if let motivo = RecibosNominaRules.validarFirma(png: png, acepto: acepto) {
            error = motivo
            return
        }
        firmando = true
        error = nil
        let id = recibo.id
        Task { @MainActor in
            do {
                let firmado = try await RecibosNominaRepository.shared.firmar(id: id, png: png)
                firmando = false
                NxHaptics.exito()
                onFirmado(firmado)
            } catch {
                firmando = false
                NxHaptics.rechazo()
                // Un 409 («ya está firmado», «se anuló») llega con su mensaje: se enseña tal cual.
                self.error = error.toUserMessage(fallback: "No se pudo firmar el recibo")
            }
        }
    }
}

// MARK: - Anular

/// Anular un recibo (solo dirección): el motivo es obligatorio.
struct ReciboAnularHoja: View {
    let recibo: ReciboNomina
    let onAnulado: (ReciboNomina) -> Void
    let onCerrar: () -> Void

    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var valido: Bool { RecibosNominaRules.motivoValido(motivo) }

    var body: some View {
        NxSheet(
            title: "Anular recibo",
            actionLabel: "Anular",
            actionEnabled: valido && !enviando,
            actionLoading: enviando,
            disabledReason: "Escribe por qué se anula (al menos \(RecibosNominaRules.motivoMinimo) letras)",
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: { anular() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("\(recibo.folio ?? "Recibo") · \(RecibosNominaRules.dinero(recibo.total)) · \(recibo.nombre ?? "")")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                FinanzasCampoContorno(
                    etiqueta: "¿Por qué se anula?",
                    texto: $motivo,
                    ayuda: "Queda en el recibo y en el historial. Si ya estaba firmado, la firma deja de valer.",
                    multilinea: true,
                    lineasMinimas: 3,
                    habilitado: !enviando,
                    fondo: NxColors.elevada
                )
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func anular() {
        guard valido, !enviando else { return }
        enviando = true
        error = nil
        let id = recibo.id
        let texto = motivo
        Task { @MainActor in
            do {
                let anulado = try await RecibosNominaRepository.shared.anular(id: id, motivo: texto)
                enviando = false
                NxHaptics.exito()
                onAnulado(anulado)
            } catch {
                enviando = false
                NxHaptics.rechazo()
                self.error = error.toUserMessage(fallback: "No se pudo anular el recibo")
            }
        }
    }
}
