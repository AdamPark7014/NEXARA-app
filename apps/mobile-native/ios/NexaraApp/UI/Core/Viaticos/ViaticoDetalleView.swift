import PhotosUI
import SwiftUI

/// «Viático» (Android `ViaticoDetalleScreen`): cuánto se pidió, cuánto se
/// aprobó, cuánto se comprobó y qué falta. Desde aquí se reparte entre
/// actividades, se suben los tickets y —si me toca— se aprueba, se rechaza o
/// se marca pagado. Repartir, comprobar y aprobar abren una hoja (`NxSheet`).
///
/// Se apila sobre la lista; la barra teal «Viático» la pone quien la abre.
struct ViaticoDetalleView: View {
    let viaticoId: Int
    /// La lista de arriba quedó desfasada: que relea.
    var onCambio: () -> Void = {}
    /// Un aviso para la lista cuando este detalle se cierra solo (el viático se canceló): la cinta se ve allá.
    var onAviso: (String) -> Void = { _ in }

    @Environment(\.dismiss) private var dismiss

    @State private var viatico: Viatico?
    @State private var cargando = true
    @State private var error: String?
    @State private var accionError: String?
    @State private var mensaje: String?
    @State private var comprobando = false
    @State private var decidiendo = false
    @State private var confirmandoPago = false
    @State private var repartiendo = false
    @State private var enviando = false
    /// Quien pidió el viático lo corrige o lo cancela mientras nadie lo haya firmado (tanda 2, 20-12-2026).
    @State private var editando = false
    @State private var cancelando = false
    @State private var regresando = false
    @State private var viendoComprobante = false
    /// Sube con cada lectura del viático: los comprobantes se vuelven a leer con él.
    @State private var lectura = 0

    private var miId: Int? { ViaticoSesion.miId }
    private var administra: Bool { ViaticoSesion.administra }

    private var esMio: Bool {
        guard let viatico else { return false }
        return viatico.usuarioId == nil || miId == nil || viatico.usuarioId == miId
    }

    /// Repartir es de quien lo pidió: es quien sabe qué visitas cubrió el viaje.
    /// Un viático pagado ya salió en una póliza y no se vuelve a repartir.
    private var puedeRepartir: Bool {
        guard let viatico else { return false }
        return esMio && !viatico.estaPagado && !viatico.estaRechazado
    }

    /// Solo se comprueba contra dinero ya entregado (`Aprobado` o `Pagado`), y solo quien gastó: los tickets los sube
    /// él; quien paga sube la evidencia del pago (Adam, 18-12-2026).
    private var puedeComprobar: Bool {
        guard let viatico else { return false }
        return (viatico.estaAprobado || viatico.estaPagado) && esMio
    }

    /// «Editar» y «Cancelar solicitud»: lo pedí yo, sigue Pendiente, sin firmas ni póliza (el 400 / 403 del servidor manda).
    private var puedeCorregir: Bool {
        guard let viatico else { return false }
        return SolicitudPropiaRules.puedeCorregirViatico(viatico, miId: miId)
    }

    /// Nadie aprueba lo suyo: la cadena de aprobación del servidor tampoco lo permite.
    private var puedeDecidir: Bool {
        guard let viatico else { return false }
        // La API dice por viático si te toca autorizar (39e719eab); sin ese dato, la regla local.
        if let decision = viatico.puedeDecidir { return decision.aprobar }
        return administra && !esMio && viatico.estaPendiente
            && ViaticoFirmaRules.lePuedeTocar(
                rol: ViaticoFirmaRules.miRol, paso: viatico.approvalStep, monto: viatico.montoSolicitado,
                origen: viatico.origen, asignadoPorId: viatico.asignadoPorId, miId: miId
            )
    }

    /// Lo asignó quien mira (y no es dirección): en lugar del botón, «Lo autoriza dirección».
    private var loAutorizaDireccion: Bool {
        guard let viatico else { return false }
        return administra && viatico.estaPendiente && ViaticoFirmaRules.loAsigneYo(
            rol: ViaticoFirmaRules.miRol, origen: viatico.origen, asignadoPorId: viatico.asignadoPorId, miId: miId
        )
    }

    /// Pagar genera la póliza: la API pide `contabilidad.manage` (no basta administrar viáticos).
    private var puedePagar: Bool {
        guard let viatico else { return false }
        return ViaticoPagoRules.puedePagar(
            estaAprobado: viatico.estaAprobado,
            administraContabilidad: ViaticoSesion.administraContabilidad
        )
    }

    /// Administra viáticos y el viático ya está aprobado, pero pagar es de contabilidad: se dice, no se deja un hueco.
    private var pagaContabilidad: Bool {
        guard let viatico else { return false }
        return ViaticoPagoRules.avisaQuePagaContabilidad(
            estaAprobado: viatico.estaAprobado,
            administraViaticos: administra,
            administraContabilidad: ViaticoSesion.administraContabilidad
        )
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                if let error {
                    NxAlertBanner(
                        alert: NxAlert(
                            id: "viatico-error",
                            title: error,
                            subtitle: viatico == nil ? nil : "Abajo sigue lo último que se pudo leer.",
                            tone: .danger
                        ),
                        actionLabel: "Reintentar",
                        onAction: { Task { await cargar() } }
                    )
                }

                if let viatico {
                    encabezado(viatico)
                    // La cadena de aprobación (maqueta tanda 4, web fccbdd5).
                    ViaticoCadenaVista(pasos: ViaticoCadena.pasos(viatico))
                    importes(viatico)
                    reparto(viatico)
                    // La de un ticket ya sale abajo, con sus botones.
                    if let url = viatico.ticketEvidenciaUrl, !url.trimmingCharacters(in: .whitespaces).isEmpty,
                       !ViaticosBandeja.esFotoDeTicket(url), viatico.liquidacion?.fotoEnRevision != true {
                        comprobante(url)
                    }
                    // Los tickets con su foto, también para quien revisa: antes solo los veía quien los subió (Adam, 21-12-2026).
                    BloqueComprobantesView(viaticoId: viaticoId, lectura: lectura) {
                        onCambio()
                        Task { await cargar() }
                    }
                    if let accionError {
                        NxErrorBlock(message: accionError)
                    }
                    acciones
                    Color.clear.frame(height: 16)
                } else if cargando {
                    NxLoadingState(text: "Abriendo el viático…")
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .refreshable { await cargar() }
        .task { await cargar() }
        .avisoSnackbar($mensaje)
        .sheet(isPresented: $repartiendo) {
            RepartoViaticoView(viaticoId: viaticoId) { texto in
                avisar(texto)
            }
        }
        .sheet(isPresented: $comprobando) {
            // Con fotos de los tickets: la IA lee cada total y dice cuánto falta (Adam, 18-12-2026).
            HojaComprobarTicketsView(viaticoId: viaticoId) { texto in
                comprobando = false
                if let texto { avisar(texto) } else { Task { await cargar() } }
            }
        }
        .sheet(isPresented: $decidiendo) {
            if let viatico {
                HojaDecisionViatico(viatico: viatico) { texto in
                    decidiendo = false
                    avisar(texto)
                }
            }
        }
        .sheet(isPresented: $confirmandoPago) {
            if let viatico {
                HojaPagoViatico(viatico: viatico) { texto in
                    confirmandoPago = false
                    avisar(texto)
                }
            }
        }
        .sheet(isPresented: $editando) {
            if let viatico {
                HojaEditarViatico(
                    viatico: viatico,
                    onGuardar: { cambios, foto in
                        try await ViaticosRepository.shared.editar(
                            id: viaticoId,
                            centavos: cambios.centavos,
                            motivo: cambios.motivo,
                            categoria: cambios.categoria,
                            ticket: foto
                        )
                    },
                    onListo: {
                        editando = false
                        avisar("Viático corregido")
                    },
                    onCerrar: { editando = false }
                )
            }
        }
        .sheet(isPresented: $regresando) {
            let reabrir = RegresarDecisionRules.esReabrirPago(viatico)
            HojaRegresarDecision(
                reabrirPago: reabrir,
                onConfirmar: { motivo in
                    try await ViaticosRepository.shared.revertir(id: viaticoId, motivo: motivo)
                },
                onListo: {
                    regresando = false
                    avisar(RegresarDecisionRules.aviso(reabrirPago: reabrir))
                },
                onCerrar: { regresando = false }
            )
        }
        .sheet(isPresented: $cancelando) {
            if let viatico {
                HojaCancelarSolicitud(
                    titulo: "Cancelar viático",
                    resumen: viatico.titulo + " · " + Dinero.pesos(viatico.solicitadoCentavos),
                    onConfirmar: { motivo in
                        try await ViaticosRepository.shared.cancelar(id: viaticoId, motivo: motivo)
                    },
                    onListo: {
                        cancelando = false
                        onAviso("Viático cancelado")
                        onCambio()
                        dismiss()
                    },
                    onCerrar: { cancelando = false }
                )
            }
        }
    }

    // MARK: Bloques

    /// Título, de quién, cuándo y su estado (Android `Encabezado`).
    private func encabezado(_ viatico: Viatico) -> some View {
        NxPanelShell {
            VStack(alignment: .leading, spacing: 8) {
                Text(viatico.titulo)
                    .font(NxType.titleLarge)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text(
                    [
                        ViaticoTextos.persona(viatico),
                        Viatico.etiquetaCategoria(viatico.categoria),
                        ViaticoTextos.fecha(iso: viatico.fechaSolicitud) ?? "",
                        (viatico.actividad?.anNumber ?? "").trimmingCharacters(in: .whitespacesAndNewlines),
                        (viatico.contabilidadRef ?? "").trimmingCharacters(in: .whitespacesAndNewlines),
                    ]
                    .filter { !$0.isEmpty }
                    .joined(separator: " · ")
                )
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
                ChipsDeViatico(viatico: viatico)
            }
        }
    }

    /// Solicitado, autorizado, comprobado y el saldo (Android `BloqueImportes`).
    private func importes(_ viatico: Viatico) -> some View {
        let solicitado = viatico.solicitadoCentavos
        let aprobado = viatico.aprobadoCentavos
        let comprobado = viatico.comprobadoCentavos
        let saldo = viatico.liquidacion?.saldoCentavos
        let recortado = aprobado.map { $0 < solicitado } ?? false
        let tonoSaldo: NxTone = {
            guard let saldo, saldo != 0 else { return .success }
            return saldo > 0 ? .info : .brand
        }()

        return NxPanelShell {
            VStack(alignment: .leading, spacing: 14) {
                NxSectionHeader(title: "Importes")
                ParDeImportes(
                    izquierda: "Solicitado",
                    izquierdaCentavos: solicitado,
                    derecha: "Aprobado",
                    derechaCentavos: aprobado,
                    derechaTono: recortado ? .warning : .success
                )
                if recortado, let aprobado {
                    Text("Se aprobó \(Dinero.pesos(solicitado - aprobado)) menos de lo solicitado.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let tope = viatico.textoTope {
                    Text(tope)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                Rectangle().fill(NxColors.border).frame(height: 1)
                ParDeImportes(
                    izquierda: "Comprobado",
                    izquierdaCentavos: comprobado ?? 0,
                    derecha: "Saldo",
                    derechaCentavos: saldo,
                    derechaTono: tonoSaldo
                )
                if viatico.estaPagado, let desglose = viatico.liquidacion?.desglose {
                    Text(desglose)
                        .font(NxType.bodyLarge.weight(.semibold))
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let explicacion = viatico.liquidacion?.explicacion {
                    Text(explicacion)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                }
                // Con tickets en revisión la explicación de arriba ya dice cuánto se subió y cuánto falta.
                if comprobado == nil, (viatico.liquidacion?.enRevisionCentavos ?? 0) == 0, viatico.liquidacion?.fotoEnRevision != true {
                    Text("Falta subir tickets por \(Dinero.pesos(abs(aprobado ?? solicitado))).")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
        }
    }

    /// Entre qué actividades se reparte el gasto, y el botón para cambiarlo
    /// (Android `BloqueReparto`).
    private func reparto(_ viatico: Viatico) -> some View {
        NxPanelShell {
            VStack(alignment: .leading, spacing: 10) {
                NxSectionHeader(
                    title: "Reparto entre actividades",
                    subtitle: viatico.repartos.isEmpty
                        ? "Todo el costo cae en una sola actividad."
                        : "El costo se divide en \(viatico.repartos.count) actividades."
                )
                ForEach(viatico.repartos) { parte in
                    HStack(alignment: .center, spacing: 10) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(parte.titulo)
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(2)
                            if let nota = parte.nota?.trimmingCharacters(in: .whitespacesAndNewlines), !nota.isEmpty {
                                Text(nota)
                                    .font(NxType.labelSmall)
                                    .foregroundStyle(NxColors.muted)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(Dinero.pesos(parte.centavos))
                            .font(.system(size: 15, weight: .semibold).monospacedDigit())
                            .foregroundStyle(NxColors.fg)
                    }
                    .accessibilityElement(children: .combine)
                }
                if puedeRepartir {
                    NxSecondaryButton(
                        viatico.repartos.isEmpty ? "Repartir entre actividades" : "Cambiar el reparto",
                        systemImage: "arrow.triangle.branch",
                        fullWidth: true
                    ) {
                        repartiendo = true
                    }
                } else if viatico.estaPagado {
                    ChipLargoViatico(texto: "Pagado: ya quedó en contabilidad y el reparto queda fijo")
                } else if viatico.estaRechazado {
                    ChipLargoViatico(texto: "Rechazado: no hay costo que repartir")
                }
            }
        }
    }

    /// La foto del ticket (Android `BloqueTicket`).
    private func comprobante(_ url: String) -> some View {
        NxPanelShell {
            VStack(alignment: .leading, spacing: 10) {
                NxSectionHeader(title: "Comprobante")
                MiniaturaDeComprobante(url: url, descripcion: "Foto del ticket del viático") { viendoComprobante = true }
            }
        }
        .sheet(isPresented: $viendoComprobante) {
            VisorDeComprobantes(archivos: [url], titulo: "Comprobante")
        }
    }

    /// Lo que toca hacer, cada cosa en su hoja (Android `Acciones`). UNA sola acción primaria: aprobar o
    /// comprobar (no pueden coincidir: una es de un pendiente y la otra de uno ya aprobado o pagado); marcar
    /// pagado es secundario.
    @ViewBuilder
    private var acciones: some View {
        if loAutorizaDireccion {
            Text(ViaticoFirmaRules.loAutorizaDireccion)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        if puedeDecidir || puedeComprobar || puedePagar {
            VStack(spacing: 10) {
                if puedeDecidir {
                    NxPrimaryButton("Aprobar o rechazar", enabled: !enviando) {
                        decidiendo = true
                    }
                }
                if puedeComprobar {
                    NxPrimaryButton("Comprobar con tickets", systemImage: "doc.plaintext", enabled: !enviando) {
                        comprobando = true
                    }
                }
                if puedePagar {
                    NxSecondaryButton("Marcar como pagado", loading: enviando, enabled: !enviando, fullWidth: true) {
                        confirmandoPago = true
                    }
                }
            }
        }
        // Corrección de quien decide (20-12-2026): regresar la decisión o reabrir el pago, si la API dice que sí.
        if RegresarDecisionRules.puede(viatico) {
            NxSecondaryButton(
                RegresarDecisionRules.boton(reabrirPago: RegresarDecisionRules.esReabrirPago(viatico)),
                enabled: !enviando,
                fullWidth: true
            ) {
                regresando = true
            }
            .accessibilityIdentifier("viatico-regresar")
        }
        // Lo que se hace con un viático propio antes de que lo firmen: corregirlo o retirarlo.
        if puedeCorregir {
            VStack(alignment: .leading, spacing: 10) {
                NxSecondaryButton("Editar", systemImage: "pencil", enabled: !enviando, fullWidth: true) {
                    editando = true
                }
                .accessibilityIdentifier("viatico-editar")
                NxSecondaryButton("Cancelar solicitud", enabled: !enviando, fullWidth: true, tint: NxColors.dangerText) {
                    cancelando = true
                }
                .accessibilityIdentifier("viatico-cancelar")
                Text("Mientras nadie lo haya firmado lo corriges o lo retiras; después lo decide quien autoriza.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        // Pagar es de contabilidad: quien solo administra viáticos no ve el botón, pero sí quién lo hace.
        if pagaContabilidad {
            Text(ViaticoPagoRules.avisoPagaContabilidad)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Datos

    private func cargar() async {
        if viatico == nil { cargando = true }
        do {
            viatico = try await ViaticosRepository.shared.detalle(id: viaticoId)
            lectura += 1
            error = nil
        } catch {
            // Lo que ya se veía se queda: el aviso va arriba.
            self.error = error.toUserMessage(fallback: "No se pudo abrir el viático")
        }
        cargando = false
    }

    /// Una mutación salió: snackbar, se relee el detalle y la lista se entera.
    private func avisar(_ texto: String) {
        accionError = nil
        mensaje = texto
        Task { await cargar() }
        onCambio()
    }

}

// MARK: - Pago

/// «Marcar como pagado» pide la evidencia de la transferencia, como la mesa de la web (Adam, 18-12-2026: «yo solo
/// tengo que subir que se hizo la transferencia o el pago»). Sin la foto no se manda: la API la exige.
struct HojaPagoViatico: View {
    let viatico: Viatico
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var foto: CapturedGeoPhoto?
    @State private var camara = false
    @State private var galeria: PhotosPickerItem?
    @State private var enviando = false
    @State private var error: String?

    var body: some View {
        NxSheet(
            title: "Marcar como pagado",
            actionLabel: "Pagado",
            actionEnabled: foto != nil && !enviando,
            actionLoading: enviando,
            disabledReason: "Sube la evidencia de la transferencia",
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { pagar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                Text(
                    "Sube la evidencia de la transferencia de \(Dinero.pesos(viatico.vigenteCentavos)). Se registra en "
                        + "contabilidad y el viático ya no se reparte entre actividades. Los tickets los sube quien gastó."
                )
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)

                GrupoDeFotoViatico(
                    titulo: "Evidencia del pago",
                    foto: foto,
                    textoTomar: "Tomar foto de la transferencia",
                    habilitado: !enviando,
                    onTomar: { camara = true }
                )

                // La captura de la app del banco: casi siempre es así como llega el comprobante.
                PhotosPicker(selection: $galeria, matching: .images) {
                    Label("Elegir captura de la galería", systemImage: "photo.on.rectangle")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.brandText)
                        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                }
                .disabled(enviando)

                if let error {
                    NxErrorBlock(message: error)
                }
            }
        }
        .onChange(of: galeria) { _, item in
            guard let item else { return }
            Task { await cargarDeGaleria(item) }
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Evidencia del pago",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { capturada in
                    foto = capturada
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    private func cargarDeGaleria(_ item: PhotosPickerItem) async {
        defer { galeria = nil }
        guard let data = try? await item.loadTransferable(type: Data.self), let imagen = UIImage(data: data),
              let jpeg = CorePhotoProcessing.jpeg(from: imagen) else {
            error = "No se pudo leer la imagen: usa una captura, JPG o PNG."
            return
        }
        error = nil
        foto = CapturedGeoPhoto(image: UIImage(data: jpeg) ?? imagen, jpeg: jpeg, coords: nil, capturedAt: Date())
    }

    private func pagar() {
        guard let foto, !enviando else { return }
        enviando = true
        error = nil
        Task {
            do {
                try await ViaticosRepository.shared.pagarConComprobante(id: viatico.id, comprobante: foto)
                enviando = false
                onListo("Marcado como pagado")
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo marcar como pagado")
            }
        }
    }
}

// MARK: - Comprobar

/// «Comprobar el anticipo» (Android `HojaComprobar`): cuánto se gastó de verdad y, si hay, la foto del
/// comprobante. Es una `NxSheet`: «Enviar» arriba a la derecha, que dice por qué está apagado. Si falla, la
/// hoja se queda abierta con lo escrito y el error del servidor debajo.
struct HojaComprobarViatico: View {
    let viatico: Viatico
    let onListo: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var importe = ""
    @State private var nota = ""
    @State private var foto: CapturedGeoPhoto?
    @State private var camara = false
    @State private var enviando = false
    @State private var error: String?

    private var entregado: Int { viatico.vigenteCentavos }
    private var centavos: Int? { Dinero.parsearCentavos(importe) }

    private var ayuda: String {
        guard let centavos else { return "Si no gastaste nada, captura 0." }
        let diferencia = entregado - centavos
        if diferencia == 0 { return "Cuadra exacto con lo entregado." }
        if diferencia > 0 { return "Quedan \(Dinero.pesos(diferencia)) sin comprobar: si ya no vas a gastar, devuélvelos." }
        return "Gastaste \(Dinero.pesos(-diferencia)) de más: la empresa te los debe."
    }

    var body: some View {
        NxSheet(
            title: "Comprobar viático",
            actionLabel: "Enviar",
            actionEnabled: centavos != nil && !enviando,
            actionLoading: enviando,
            disabledReason: "Captura cuánto suman tus tickets",
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                Text("Se te entregaron \(Dinero.pesos(entregado)). Captura cuánto suman tus tickets.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)

                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    CampoImporte(
                        titulo: "Total de los tickets",
                        crudo: $importe,
                        ayuda: ayuda,
                        error: nil,
                        habilitado: !enviando
                    )
                    CampoDelineado(
                        etiqueta: "Nota (opcional)",
                        texto: $nota,
                        multilinea: true,
                        minLineas: 2,
                        habilitado: !enviando
                    )
                }

                GrupoDeFotoViatico(
                    titulo: "Foto del comprobante (opcional)",
                    foto: foto,
                    textoTomar: "Tomar foto del comprobante",
                    habilitado: !enviando,
                    onTomar: { camara = true }
                )

                if let error {
                    NxErrorBlock(message: error)
                }
            }
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Foto del comprobante",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                onConfirm: { capturada in
                    foto = capturada
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    private func enviar() {
        guard let centavos, !enviando else { return }
        enviando = true
        error = nil
        Task {
            do {
                let encolado = try await ViaticosRepository.shared.comprobar(
                    id: viatico.id,
                    centavosComprobados: centavos,
                    nota: nota,
                    ticket: foto
                )
                enviando = false
                onListo(
                    encolado
                        ? "Sin conexión: la comprobación quedó en la cola y sale al volver la señal."
                        : "Comprobación registrada"
                )
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo comprobar el viático")
            }
        }
    }
}

// MARK: - Decisión del jefe

/// Aprobar (con recorte opcional) o rechazar (Android `HojaDecision`). Es una `NxSheet`: «Aprobar» arriba
/// a la derecha (la única acción primaria) y «Rechazar» como botón secundario dentro, en rojo de texto.
///
/// El recorte no puede pasarse de lo solicitado —el servidor lo rechaza— y la
/// hoja lo dice antes de intentarlo (en vez de dejar «Aprobar» apagado sin motivo).
struct HojaDecisionViatico: View {
    let viatico: Viatico
    let onResuelto: (String) -> Void

    init(viatico: Viatico, onResuelto: @escaping (String) -> Void) {
        self.viatico = viatico
        self.onResuelto = onResuelto
        _recorte = State(initialValue: HojaDecisionViatico.montoInicial(viatico))
    }

    /// El monto asignado, listo para el campo («1000.00»); vacío si no hay monto.
    static func montoInicial(_ viatico: Viatico) -> String {
        viatico.solicitadoCentavos > 0 ? Dinero.textoApi(viatico.solicitadoCentavos) : ""
    }

    @Environment(\.dismiss) private var dismiss
    /// Ya trae puesto lo asignado (Adam, 18-12-2026): solo se toca para recortar.
    @State private var recorte: String
    @State private var nota = ""
    @State private var enviando = false
    @State private var error: String?

    private var solicitado: Int { viatico.solicitadoCentavos }
    private var centavosRecorte: Int? { Dinero.parsearCentavos(recorte) }

    private var errorRecorte: String? {
        guard !recorte.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        guard let centavosRecorte, centavosRecorte > 0 else {
            return "Captura un importe mayor que cero"
        }
        if centavosRecorte > solicitado {
            return "No puedes aprobar más de \(Dinero.pesos(solicitado)). "
                + "Si hace falta más, que levante otro viático por la diferencia."
        }
        return nil
    }

    private var titulo: String {
        let nombre = (viatico.usuario?.nombre ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return nombre.isEmpty
            ? "Pide \(Dinero.pesos(solicitado))"
            : "\(nombre) pide \(Dinero.pesos(solicitado))"
    }

    var body: some View {
        NxSheet(
            title: "Aprobar viático",
            actionLabel: "Aprobar",
            actionEnabled: errorRecorte == nil && !enviando,
            actionLoading: enviando,
            disabledReason: errorRecorte,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { resolver(aprobar: true) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                NxPanelShell(spacing: 4) {
                    Text(titulo)
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityAddTraits(.isHeader)
                    let motivo = viatico.motivo.trimmingCharacters(in: .whitespacesAndNewlines)
                    if !motivo.isEmpty {
                        Text(motivo)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    // Como la web: quien autoriza ve el tope de la política junto al monto pedido.
                    if let tope = viatico.textoTope {
                        Text(tope)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.fg)
                    }
                }

                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    CampoImporte(
                        titulo: "Monto a aprobar",
                        crudo: $recorte,
                        ayuda: "Ya trae lo asignado. Cámbialo solo si lo recortas.",
                        error: errorRecorte,
                        habilitado: !enviando
                    )
                    CampoDelineado(
                        etiqueta: "Nota para quien lo pidió",
                        texto: $nota,
                        multilinea: true,
                        minLineas: 2,
                        habilitado: !enviando
                    )
                }

                if let error {
                    NxErrorBlock(message: error)
                }

                NxSecondaryButton("Rechazar", enabled: !enviando, fullWidth: true, tint: NxColors.dangerText) {
                    resolver(aprobar: false)
                }
            }
        }
    }

    private func resolver(aprobar: Bool) {
        guard !enviando else { return }
        enviando = true
        error = nil
        Task {
            do {
                if aprobar {
                    try await ViaticosRepository.shared.aprobar(
                        id: viatico.id,
                        centavosAprobados: recorte.trimmingCharacters(in: .whitespaces).isEmpty ? nil : centavosRecorte,
                        nota: nota
                    )
                } else {
                    try await ViaticosRepository.shared.rechazar(id: viatico.id, nota: nota)
                }
                enviando = false
                onResuelto(aprobar ? "Viático aprobado" : "Viático rechazado")
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: aprobar ? "No se pudo aprobar" : "No se pudo rechazar")
            }
        }
    }
}
