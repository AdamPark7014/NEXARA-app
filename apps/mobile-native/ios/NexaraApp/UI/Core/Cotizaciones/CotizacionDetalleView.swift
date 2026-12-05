import SwiftUI
import PDFKit

/// Una cotización por dentro — espejo de `CotizacionDetalleScreen.kt`.
///
/// El editor de la web tiene cinco secciones porque ahí se **arma** la
/// propuesta. Aquí se consulta, así que el orden es otro: primero de quién es y
/// cuánto, luego el PDF (el documento que el cliente ya tiene, para enseñarlo o
/// reenviarlo), los importes, en qué se va el dinero —las partidas agrupadas en
/// Equipos, Materiales y Mano de obra—, lo que se prometió (términos) y quién
/// respondió por ella.
///
/// El PDF se abre dentro de la app (visor de PDFKit con «Compartir»), nunca en
/// el navegador.
///
/// Un borrador listo se marca como enviada y, para dirección, una enviada se aprueba. Lo
/// que el servidor no permitiría en ese estado no se ofrece (`CotizacionesRules`).
struct CotizacionDetalleView: View {
    let cotizacionId: Int
    /// Avisa a la lista cuando cambió el estado, para que no enseñe el de antes.
    var onCambio: () -> Void = {}

    @ObservedObject private var session = SessionStore.shared

    @State private var cotizacion: CotizacionDetalle?
    @State private var eligiendoMedio = false
    /// El medio elegido en la hoja «¿Cómo salió?» (nada elegido = acción apagada, con su motivo).
    @State private var medioElegido: CotizacionesRules.MedioEnvio?
    @State private var confirmandoAprobar = false
    @State private var actuando = false
    @State private var errorAccion: String?
    @State private var aviso: String?
    @State private var cargando = true
    @State private var error: String?
    @State private var avisoRefresco: String?
    @State private var descargandoPdf = false
    @State private var errorPdf: String?
    /// Cuál falló por última vez, para que «Reintentar» pida ESE PDF.
    @State private var ultimoPdfInterno = false
    @State private var pdfAbierto: CotizacionPdfAbierto?
    @State private var gruposCerrados: Set<String> = []
    @State private var terminosAbiertos = false
    @State private var arrancado = false

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = avisoRefresco {
                    MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { avisoRefresco = nil })
                }

                if cargando && cotizacion == nil {
                    NxSkeletonList(itemCount: 3, itemHeight: 150)
                }

                // Error y vacío nunca coinciden: el error solo se pinta cuando no
                // hay detalle cargado.
                if let error, cotizacion == nil {
                    NxErrorState(message: error, retry: { Task { await cargar(refresco: false) } })
                }

                if let cotizacion {
                    CabezaDeCotizacion(cotizacion: cotizacion)

                    acciones(cotizacion)

                    BotonesDePdf(
                        descargando: descargandoPdf,
                        error: errorPdf,
                        pdfEsPrincipal: !hayAccion(cotizacion),
                        onAbrir: { Task { await bajarPdf(interno: false) } },
                        onAbrirInterno: { Task { await bajarPdf(interno: true) } },
                        onReintentar: {
                            errorPdf = nil
                            let interno = ultimoPdfInterno
                            Task { await bajarPdf(interno: interno) }
                        }
                    )

                    ImportesDeCotizacion(cotizacion: cotizacion)

                    partidas(cotizacion)

                    terminos(cotizacion)

                    ParticipantesDeCotizacion(cotizacion: cotizacion)
                }

                MoreNotaDeAlcance(texto: CotizacionesRules.limite)
            }
            .padding(16)
        }
        .nxScreenBackground()
        .refreshable { await cargar(refresco: true) }
        .task {
            guard !arrancado else { return }
            arrancado = true
            await cargar(refresco: false)
        }
        .navigationDestination(item: $pdfAbierto) { pdf in
            PDFViewerScreen(title: pdf.titulo, data: pdf.data)
                .nxBrandNavBar(title: pdf.titulo, showsBell: false)
        }
        .avisoSnackbar($aviso)
        // Hoja única del sistema: «Cancelar» a la izquierda, la acción a la derecha (apagada hasta elegir, y
        // dice por qué) y la selección VISIBLE con paloma.
        .sheet(isPresented: $eligiendoMedio) {
            NxSheet(
                title: "¿Cómo salió?",
                actionLabel: "Marcar como enviada",
                actionEnabled: medioElegido != nil,
                disabledReason: "Elige cómo se la mandaste al cliente",
                onCancel: { eligiendoMedio = false },
                onAction: {
                    guard let medio = medioElegido else { return }
                    eligiendoMedio = false
                    marcarEnviada(medio)
                }
            ) {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    Text("Con eso le damos seguimiento y te avisamos antes de que venza.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                    NxFormGroup {
                        NxChoiceList(
                            opciones: CotizacionesRules.MedioEnvio.allCases.map { NxOpcion(id: $0, titulo: $0.etiqueta) },
                            seleccion: medioElegido,
                            onSelect: { medioElegido = $0 }
                        )
                    }
                }
            }
        }
        .alert("¿Aprobar esta cotización?", isPresented: $confirmandoAprobar) {
            Button("Cancelar", role: .cancel) {}
            Button("Sí, aprobar") { aprobar() }
        } message: {
            Text("Queda como ganada y ya no se puede cambiar.")
        }
    }

    // MARK: Acciones

    private var esDireccion: Bool {
        CoreOrg.esDireccion(email: session.currentUser?.email, roleKey: session.currentUser?.roleKey)
    }

    private func hayAccion(_ cotizacion: CotizacionDetalle) -> Bool {
        CotizacionesRules.puedeMarcarEnviada(cotizacion)
            || CotizacionesRules.puedeAprobar(cotizacion, esDireccion: esDireccion)
    }

    /// Lo que se puede hacer con ella en este estado. Lo demás no se ofrece.
    @ViewBuilder
    private func acciones(_ cotizacion: CotizacionDetalle) -> some View {
        if hayAccion(cotizacion) {
            MoreTarjeta {
                if CotizacionesRules.puedeMarcarEnviada(cotizacion) {
                    Text("¿Ya la enviaste?")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    if let faltas = CotizacionesRules.textoFaltas(cotizacion) {
                        Text(faltas)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    } else {
                        Text("Dinos cómo salió: con eso le damos seguimiento y te avisamos antes de que venza.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                        NxPrimaryButton(actuando ? "Enviando…" : "Marcar como enviada", loading: actuando) {
                            errorAccion = nil
                            medioElegido = nil
                            eligiendoMedio = true
                        }
                    }
                } else {
                    Text("Ya salió: ¿la apruebas?")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .accessibilityAddTraits(.isHeader)
                    NxPrimaryButton(actuando ? "Enviando…" : "Aprobar", loading: actuando) {
                        errorAccion = nil
                        confirmandoAprobar = true
                    }
                }
                if let errorAccion {
                    Text(errorAccion)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func marcarEnviada(_ medio: CotizacionesRules.MedioEnvio) {
        ejecutar(hecho: "Cotización marcada como enviada.", fallo: "No se pudo marcar como enviada") {
            try await CotizacionesRepository.shared.marcarEnviada(id: cotizacionId, medio: medio)
        }
    }

    private func aprobar() {
        ejecutar(hecho: "Cotización aprobada.", fallo: "No se pudo aprobar la cotización") {
            try await CotizacionesRepository.shared.aprobar(id: cotizacionId)
        }
    }

    /// Nada es optimista: el estado cambia cuando el servidor confirma y se relee.
    private func ejecutar(hecho: String, fallo: String, bloque: @escaping () async throws -> Void) {
        guard !actuando else { return }
        actuando = true
        errorAccion = nil
        Task { @MainActor in
            do {
                try await bloque()
                await cargar(refresco: true)
                actuando = false
                // Háptico de éxito al marcar como enviada o aprobar (dirección v2).
                NxHaptics.exito()
                aviso = hecho
                onCambio()
            } catch {
                actuando = false
                NxHaptics.rechazo()
                errorAccion = error.toUserMessage(fallback: fallo)
            }
        }
    }

    // MARK: Partidas

    /// Las partidas, agrupadas como en la propuesta técnica. Los grupos llegan
    /// abiertos: quien entra quiere ver en qué se va el dinero. Se pueden cerrar
    /// para llegar antes al total cuando la propuesta tiene veinte conceptos.
    @ViewBuilder
    private func partidas(_ cotizacion: CotizacionDetalle) -> some View {
        let grupos = CotizacionesRules.gruposConPartidas(cotizacion)
        let total = CotizacionesRules.totalPartidas(cotizacion)

        MoreCabecera(
            titulo: "Partidas",
            subtitulo: "Equipos, materiales y mano de obra",
            trailing: total > 0 ? "\(total)" : nil
        )

        if grupos.isEmpty {
            NxEmptyState(
                title: "Sin partidas",
                subtitle: "Esta cotización todavía no tiene conceptos capturados; se agregan desde la computadora."
            )
        } else {
            // La clave lleva el índice además del grupo: dos grupos con la misma
            // clave (o sin ninguna) no pueden compartir el interruptor.
            ForEach(Array(grupos.enumerated()), id: \.offset) { indice, grupo in
                let clave = "\(indice)-\(grupo.grupo ?? "")"
                GrupoDePartidas(
                    grupo: grupo,
                    abierto: !gruposCerrados.contains(clave),
                    onAlternar: {
                        if gruposCerrados.contains(clave) {
                            gruposCerrados.remove(clave)
                        } else {
                            gruposCerrados.insert(clave)
                        }
                    }
                )
            }
        }
    }

    // MARK: Términos

    /// Términos y condiciones: cerrados, porque es texto largo que no se lee de pie.
    @ViewBuilder
    private func terminos(_ cotizacion: CotizacionDetalle) -> some View {
        let partes = (cotizacion.terminos?.partes ?? []).filter {
            !($0.texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        }
        if !partes.isEmpty {
            MoreTarjeta {
                Button {
                    terminosAbiertos.toggle()
                } label: {
                    HStack(alignment: .center, spacing: 8) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(Self.limpio(cotizacion.terminos?.titulo) ?? "Términos y condiciones")
                                .font(NxType.titleSmall)
                                .foregroundStyle(NxColors.fg)
                            Text("Lo que se le prometió al cliente · \(partes.count)")
                                .font(NxType.labelSmall)
                                .foregroundStyle(NxColors.muted)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: terminosAbiertos ? "chevron.up" : "chevron.down")
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .frame(width: 20, height: 20)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(terminosAbiertos ? "Cerrar los términos" : "Abrir los términos")

                if terminosAbiertos {
                    ForEach(Array(partes.enumerated()), id: \.offset) { _, parte in
                        VStack(alignment: .leading, spacing: 2) {
                            Text(Self.limpio(parte.titulo) ?? "Condición")
                                .font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                            Text(parte.texto ?? "")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(.bottom, 2)
                    }
                }
            }
        }
    }

    // MARK: Datos

    @MainActor
    private func cargar(refresco: Bool) async {
        if refresco {
            avisoRefresco = nil
        } else {
            cargando = true
            error = nil
            avisoRefresco = nil
        }
        do {
            let detalle = try await CotizacionesRepository.shared.detalle(id: cotizacionId)
            cotizacion = detalle
            cargando = false
            error = nil
            avisoRefresco = nil
        } catch {
            cargando = false
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled {
                if cotizacion == nil { arrancado = false }
                return
            }
            let mensaje = error.toUserMessage(fallback: "No se pudo abrir la cotización")
            if cotizacion != nil {
                avisoRefresco = mensaje
            } else {
                self.error = mensaje
            }
        }
    }

    /// Descarga el PDF con la sesión y lo abre en el visor de la app.
    ///
    /// Un fallo aquí no toca el detalle que está en pantalla: se avisa aparte,
    /// porque no poder bajar el PDF no invalida lo que se está leyendo.
    @MainActor
    private func bajarPdf(interno: Bool) async {
        guard !descargandoPdf else { return }
        descargandoPdf = true
        errorPdf = nil
        ultimoPdfInterno = interno
        let fallo = interno ? "No se pudo abrir el PDF interno" : "No se pudo abrir el PDF de la cotización"
        do {
            let bytes: Data
            if interno {
                bytes = try await CotizacionesRepository.shared.pdfInterno(id: cotizacionId)
            } else {
                bytes = try await CotizacionesRepository.shared.pdf(id: cotizacionId)
            }
            descargandoPdf = false
            // Lo que llegó tiene que ser un PDF de verdad: un visor en blanco no avisa de nada.
            guard !bytes.isEmpty, PDFDocument(data: bytes) != nil else {
                errorPdf = "\(fallo): el archivo que mandó el servidor no es un PDF."
                return
            }
            let nombre = CotizacionesRules.nombreArchivoPdf(id: cotizacionId, folio: cotizacion?.folio, interno: interno)
            let titulo = nombre.hasSuffix(".pdf") ? String(nombre.dropLast(4)) : nombre
            pdfAbierto = CotizacionPdfAbierto(titulo: titulo, data: bytes)
        } catch {
            descargandoPdf = false
            if Task.isCancelled || error is CancellationError || (error as? URLError)?.code == .cancelled { return }
            errorPdf = error.toUserMessage(fallback: fallo)
        }
    }

    fileprivate static func limpio(_ valor: String?) -> String? {
        guard let texto = valor?.trimmingCharacters(in: .whitespacesAndNewlines), !texto.isEmpty else { return nil }
        return texto
    }
}

/// Un PDF ya descargado, listo para el visor. Se compara por `id`: comparar los
/// bytes del documento en cada redibujo no tiene sentido.
struct CotizacionPdfAbierto: Identifiable, Hashable {
    let id = UUID()
    let titulo: String
    let data: Data

    static func == (a: CotizacionPdfAbierto, b: CotizacionPdfAbierto) -> Bool { a.id == b.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

// MARK: - Cabeza

/// Cliente, estado, folio y proyecto: de quién es esta cotización. El cliente va primero (17 seminegrita) con
/// el chip de estado; el folio queda debajo en 13 secundario, sin letra monoespaciada.
private struct CabezaDeCotizacion: View {
    let cotizacion: CotizacionDetalle

    var body: some View {
        let estado = CotizacionesRules.estado(cotizacion.estado)

        MoreTarjeta {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(
                        CotizacionDetalleView.limpio(cotizacion.clientCompany)
                            ?? CotizacionDetalleView.limpio(cotizacion.clientName)
                            ?? "Sin cliente"
                    )
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    Text(CotizacionDetalleView.limpio(cotizacion.folio) ?? "Sin folio")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: CotizacionesRules.etiquetaEstado(cotizacion), tone: estado.tono)
                    .fixedSize()
            }

            // El contacto solo si hay empresa: si no, ya es el título.
            if CotizacionDetalleView.limpio(cotizacion.clientCompany) != nil {
                LineaDeDato(etiqueta: "Contacto", valor: cotizacion.clientName)
            }
            LineaDeDato(etiqueta: "Proyecto", valor: cotizacion.projectName)
            LineaDeDato(etiqueta: "Segmento", valor: cotizacion.segmentoEtiqueta)
            // Fechas como en todas partes: «3 dic» (el año solo si no es el actual), nunca ISO.
            LineaDeDato(etiqueta: "Emisión", valor: CotizacionesRules.fechaCorta(cotizacion.issueDate))
            LineaDeDato(etiqueta: "Vigente hasta", valor: CotizacionesRules.fechaCorta(cotizacion.validUntil))
            LineaDeDato(etiqueta: "Enviada", valor: CotizacionesRules.fechaCorta(cotizacion.sentAt))
            LineaDeDato(etiqueta: "Al correo", valor: cotizacion.sentToEmail)
            LineaDeDato(etiqueta: "Elaboró", valor: cotizacion.elaboro?.nombre)

            if let asignacion = CotizacionesRules.asignacionTexto(cotizacion) {
                Text(asignacion)
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.brandText)
            }
            if let nota = CotizacionDetalleView.limpio(cotizacion.asignadoNota) {
                Text("«\(nota)»")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let rechazo = CotizacionesRules.rechazoTexto(cotizacion) {
                Text(rechazo)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// «Etiqueta — valor» en una fila (42 % / 58 %, como los pesos de Android); no
/// se pinta nada si el valor está vacío.
private struct LineaDeDato: View {
    let etiqueta: String
    let valor: String?

    var body: some View {
        if let texto = CotizacionDetalleView.limpio(valor) {
            DosColumnas(proporcion: 0.42, espacio: 10).callAsFunction {
                Text(etiqueta)
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Text(texto)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

/// Dos columnas con un reparto fijo del ancho (el `Modifier.weight` de Android).
private struct DosColumnas: Layout {
    var proporcion: CGFloat
    var espacio: CGFloat

    private func anchos(_ total: CGFloat) -> (CGFloat, CGFloat) {
        let disponible = max(total - espacio, 0)
        let primero = disponible * proporcion
        return (primero, disponible - primero)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let total = proposal.width ?? 320
        let (a, b) = anchos(total)
        let altoA = subviews.first?.sizeThatFits(ProposedViewSize(width: a, height: nil)).height ?? 0
        let altoB = subviews.count > 1 ? subviews[1].sizeThatFits(ProposedViewSize(width: b, height: nil)).height : 0
        return CGSize(width: total, height: max(altoA, altoB))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let (a, b) = anchos(bounds.width)
        if let primero = subviews.first {
            primero.place(
                at: CGPoint(x: bounds.minX, y: bounds.minY),
                anchor: .topLeading,
                proposal: ProposedViewSize(width: a, height: nil)
            )
        }
        if subviews.count > 1 {
            subviews[1].place(
                at: CGPoint(x: bounds.minX + a + espacio, y: bounds.minY),
                anchor: .topLeading,
                proposal: ProposedViewSize(width: b, height: nil)
            )
        }
    }
}

// MARK: - PDF

/// El PDF de la propuesta. Mientras baja, los botones se bloquean y lo dicen; si falla,
/// el aviso va aparte y no toca el detalle. Si hay algo que decidir, el botón principal
/// es ese y el PDF se queda de contorno: UNO solo lleno por pantalla.
private struct BotonesDePdf: View {
    let descargando: Bool
    let error: String?
    let pdfEsPrincipal: Bool
    let onAbrir: () -> Void
    let onAbrirInterno: () -> Void
    let onReintentar: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if pdfEsPrincipal {
                NxPrimaryButton(
                    descargando ? "Bajando el PDF…" : "PDF final",
                    systemImage: descargando ? nil : "doc.richtext",
                    loading: descargando,
                    action: onAbrir
                )
            } else {
                NxSecondaryButton(
                    descargando ? "Bajando el PDF…" : "PDF final",
                    systemImage: descargando ? nil : "doc.richtext",
                    loading: descargando,
                    fullWidth: true,
                    action: onAbrir
                )
            }

            NxSecondaryButton("PDF interno (costo y margen)", enabled: !descargando, fullWidth: true, action: onAbrirInterno)

            if let error {
                NxErrorBlock(message: error, onRetry: onReintentar)
            }
        }
    }
}

// MARK: - Importes

/// Subtotal, impuestos y total, con el total destacado.
private struct ImportesDeCotizacion: View {
    let cotizacion: CotizacionDetalle

    var body: some View {
        // La moneda siempre al lado del total («$51,063.20 MXN»); sin dato, peso mexicano.
        let sufijo = " \(CotizacionDetalleView.limpio(cotizacion.currency)?.uppercased() ?? "MXN")"

        MoreTarjeta {
            FilaImporte(etiqueta: "Subtotal", valor: CotizacionesRules.pesos(cotizacion.subtotal))
            FilaImporte(
                etiqueta: "IVA",
                valor: cotizacion.conIva == false ? "Sin IVA (sin factura)" : CotizacionesRules.pesos(cotizacion.taxTotal)
            )
            NxRowDivider()
            FilaImporte(
                etiqueta: cotizacion.conIva == false ? "Total" : "Total con IVA",
                valor: CotizacionesRules.pesos(cotizacion.total) + sufijo,
                destacado: true
            )
            if let porGrupo = textoPorGrupo {
                Text(porGrupo)
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if cotizacion.incluyeInstalacion == false {
                Text("Solo suministro: esta propuesta no cobra instalación.")
                    .font(NxType.labelSmall)
                    .foregroundStyle(NxColors.muted)
            }
        }
    }

    private var textoPorGrupo: String? {
        guard let porGrupo = cotizacion.totalesPorGrupo else { return nil }
        let partes = [
            porGrupo.equipos.map { "equipos \(CotizacionesRules.pesos($0))" },
            porGrupo.materiales.map { "materiales \(CotizacionesRules.pesos($0))" },
            porGrupo.manoDeObra.map { "mano de obra \(CotizacionesRules.pesos($0))" },
        ].compactMap { $0 }
        return partes.isEmpty ? nil : "Por grupo: " + partes.joined(separator: " · ")
    }
}

private struct FilaImporte: View {
    let etiqueta: String
    let valor: String
    var destacado = false

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Text(etiqueta)
                .font(destacado ? NxType.titleSmall : NxType.bodySmall)
                .foregroundStyle(destacado ? NxColors.fg : NxColors.muted)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text(valor)
                .font(destacado ? NxType.titleMedium : NxType.bodySmall)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.trailing)
                .lineLimit(1)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Partidas

/// Un grupo de partidas. Solo la cabecera abre y cierra: si toda la tarjeta
/// fuera el interruptor, intentar leer una partida larga la cerraría de un dedazo.
private struct GrupoDePartidas: View {
    let grupo: CotizacionGrupo
    let abierto: Bool
    let onAlternar: () -> Void

    var body: some View {
        let partidas = grupo.partidas ?? []

        MoreTarjeta {
            Button(action: onAlternar) {
                HStack(alignment: .center, spacing: 8) {
                    VStack(alignment: .leading, spacing: 0) {
                        Text(CotizacionesRules.etiquetaGrupo(grupo))
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                        Text(partidas.count == 1 ? "1 concepto" : "\(partidas.count) conceptos")
                            .font(NxType.labelSmall)
                            .foregroundStyle(NxColors.muted)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    Text(CotizacionesRules.pesos(grupo.subtotal))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    Image(systemName: abierto ? "chevron.up" : "chevron.down")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .frame(width: 20, height: 20)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityHint(abierto ? "Cerrar el grupo" : "Abrir el grupo")

            if abierto {
                ForEach(Array(partidas.enumerated()), id: \.offset) { indice, partida in
                    if indice > 0 {
                        NxRowDivider()
                    }
                    FilaDePartida(partida: partida)
                }
            }
        }
    }
}

private struct FilaDePartida: View {
    let partida: CotizacionPartida

    var body: some View {
        HStack(alignment: .top, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(CotizacionesRules.partidaTitulo(partida))
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let descripcion = CotizacionDetalleView.limpio(partida.description) {
                    Text(descripcion)
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(4)
                }
                if let cantidad = CotizacionesRules.partidaCantidadTexto(partida) {
                    Text(cantidad)
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Text(CotizacionesRules.partidaImporteTexto(partida))
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.trailing)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Quién intervino

/// Quién respondió por esta cotización. El folio lleva las siglas de quienes
/// intervinieron, y esta lista es la que lo explica.
private struct ParticipantesDeCotizacion: View {
    let cotizacion: CotizacionDetalle

    var body: some View {
        let participantes = (cotizacion.participantes ?? []).filter {
            CotizacionDetalleView.limpio($0.nombre) != nil
        }
        if !participantes.isEmpty {
            MoreTarjeta {
                Text("Quién intervino")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                ForEach(Array(participantes.enumerated()), id: \.offset) { _, persona in
                    HStack(alignment: .center, spacing: 8) {
                        VStack(alignment: .leading, spacing: 0) {
                            Text(persona.nombre ?? "")
                                .font(.system(size: 13, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                            if let pie = pie(persona) {
                                Text(pie)
                                    .font(NxType.labelSmall)
                                    .foregroundStyle(NxColors.muted)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        NxStatusChip(
                            text: CotizacionDetalleView.limpio(persona.rolEtiqueta) ?? (persona.rol ?? ""),
                            tone: .neutral
                        )
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    private func pie(_ persona: CotizacionParticipante) -> String? {
        let partes = [
            CotizacionDetalleView.limpio(persona.puesto).map { AprobacionesRules.oracion($0) },
            CotizacionesRules.fechaCorta(persona.at),
        ]
            .compactMap { $0 }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }
}
