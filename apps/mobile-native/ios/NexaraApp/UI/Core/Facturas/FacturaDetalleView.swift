import SwiftUI

/// Una factura por dentro — espejo de `FacturaDetalleScreen.kt`: cómo está ante el SAT, cuánto falta cobrar y todo lo que se
/// le puede hacer.
struct FacturaDetalleView: View {
    let facturaId: Int
    /// Algo cambió: la lista se relee.
    let onCambio: () -> Void

    private typealias R = FacturasReglas

    @StateObject private var modelo: FacturaModelo
    @ObservedObject private var session = SessionStore.shared
    @Environment(\.dismiss) private var dismiss
    @State private var editando = false

    init(facturaId: Int, onCambio: @escaping () -> Void = {}) {
        self.facturaId = facturaId
        self.onCambio = onCambio
        _modelo = StateObject(wrappedValue: FacturaModelo(id: facturaId))
    }

    private var edita: Bool { R.puedeFacturar(session.currentUser) }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = modelo.avisoRefresco { MoreAvisoDesactualizado(mensaje: aviso, onCerrar: { modelo.avisoRefresco = nil }) }
                // Lo que falló sin hoja abierta (un PDF, consultar al SAT) se dice aquí.
                if modelo.hoja == nil, let error = modelo.errorAccion { falloSinHoja(error) }
                if let f = modelo.factura {
                    cabeza(f)
                    avisos(f)
                    conceptos(f)
                    pagos(f)
                    datos(f)
                    acciones(f)
                } else if let error = modelo.error {
                    NxErrorBlock(message: error, onRetry: { Task { await modelo.cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 140)
                }
            }
            .padding(NxSpacing.screenH)
        }
        .nxScreenBackground()
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let f = modelo.factura { dock(f) }
        }
        .nxRecargable { await modelo.cargar() }
        .task { if modelo.factura == nil { await modelo.cargar() } }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                if let f = modelo.factura, f.tienePdf == true || f.tieneXml == true { menuDeDocumentos(f) }
            }
        }
        .avisoSnackbar($modelo.hecho, abajo: 150)
        .sheet(item: $modelo.hoja) { hoja in contenido(de: hoja) }
        // La misma hoja que «Nueva factura»: a pantalla completa, en iPad los campos iban de orilla a orilla.
        .sheet(isPresented: $editando) {
            NuevaFacturaView(
                editarId: facturaId,
                onGuardada: { _ in
                    editando = false
                    onCambio()
                    Task { await modelo.cargar() }
                },
                onSalir: { editando = false }
            )
        }
        .navigationDestination(item: $modelo.destino) { donde in
            switch donde {
            case .otra(let id):
                FacturaDetalleView(facturaId: id, onCambio: onCambio)
                    .nxBrandNavBar(title: "Factura")
            case .pdf(let doc):
                PDFViewerScreen(title: doc.titulo, data: doc.data)
                    .nxBrandNavBar(title: doc.titulo)
            }
        }
        .onChange(of: modelo.cambios) { _, _ in onCambio() }
        .onChange(of: modelo.eliminada) { _, eliminada in
            if eliminada { dismiss() }
        }
    }

    @ViewBuilder
    private func contenido(de hoja: HojaDeFactura) -> some View {
        if let f = modelo.factura {
            switch hoja {
            case .timbrar: HojaTimbrarFactura(modelo: modelo, factura: f)
            case .pagar: HojaPagarFactura(modelo: modelo, factura: f)
            case .acreditar: HojaNotaDeCredito(modelo: modelo, factura: f)
            case .eliminar:
                HojaConfirmarFactura(
                    modelo: modelo, titulo: "¿Eliminar borrador?", cancelar: "Conservar", accion: "Eliminar borrador",
                    nota: "\(R.folio(f)) no se ha timbrado, así que no existe ante el SAT. No se puede recuperar.",
                    onAccion: { modelo.eliminar() }
                )
            case .eximir:
                HojaConfirmarFactura(
                    modelo: modelo, titulo: "¿Eximir el cotejo?", cancelar: "Cancelar", accion: "Eximir cotejo",
                    nota: "Podrás pagar aunque la factura no cuadre con la orden de compra. Queda registrado que tú lo autorizaste.",
                    onAccion: { modelo.eximirCotejo() }
                )
            case .enviar(let pago): HojaEnviarFactura(modelo: modelo, factura: f, pago: pago)
            case .cancelar(let pago): HojaCancelarFactura(modelo: modelo, factura: f, pago: pago)
            case .pago(let pago): HojaDePagoDeFactura(modelo: modelo, factura: f, pago: pago, edita: edita)
            case .xml(let doc): HojaXmlDeFactura(documento: doc, onCerrar: { modelo.cerrar() })
            }
        }
    }

    // MARK: Arriba

    private func falloSinHoja(_ error: String) -> some View {
        TarjetaDeFactura {
            Text(error)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
            NxTextButton("Entendido") { modelo.errorAccion = nil }
        }
    }

    private func cabeza(_ f: Factura) -> some View {
        let debe = R.saldo(f) > 0 && !R.esNota(f) && !R.cancelada(f)
        return TarjetaDeFactura {
            Text(R.quien(f))
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
            Text([R.folio(f), R.tipo(f), R.fechaLarga(f.issueDate)].joined(separator: " · "))
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            CoreFlowLayout(spacing: 6) {
                ForEach(estados(f), id: \.texto) { NxStatusChip(text: $0.texto, tone: $0.tono) }
            }
            if !R.esNota(f) && !R.cancelada(f) && R.centavos(f.paidAmount) > 0 {
                NotaDeFactura(texto: "Pagado \(R.pesos(f.paidAmount)) · Pendiente \(Dinero.pesos(R.saldo(f)))")
            }
            if debe, R.limpio(f.dueDate) != nil {
                Text((f.vencida == true ? "Venció el " : "Vence el ") + R.fechaLarga(f.dueDate))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(f.vencida == true ? NxColors.dangerText : NxColors.muted)
            }
            if R.limpio(f.emailSentAt) != nil {
                Text("Enviada el \(R.fecha(f.emailSentAt)) a \(f.emailSentTo ?? "")")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func estados(_ f: Factura) -> [R.Estado] {
        let comercial = R.estadoComercial(f)
        guard R.esIngreso(f) else { return [comercial] }
        let fiscal = R.estadoFiscal(f)
        return fiscal.texto == comercial.texto ? [fiscal] : [fiscal, comercial]
    }

    // MARK: Avisos

    @ViewBuilder
    private func avisos(_ f: Factura) -> some View {
        if f.timbradoAtorado == true {
            aviso("Timbrado a medias", "El timbrado se quedó a medias. Al retomarlo se busca primero si ya se emitió, así que no se duplica.")
        }
        if R.cancelacionEnEspera(f) {
            aviso(
                "Cancelación en espera",
                "Se pidió cancelar el \(R.fechaLarga(f.cancelRequestedAt)) y el cliente todavía no acepta. La factura sigue vigente."
            ) {
                if edita { NxTextButton(modelo.ocupado ? "Revisando…" : "Revisar respuesta") { modelo.revisarCancelacion() } }
            }
        }
        if R.cotejoPendiente(f) {
            aviso(
                "No cuadra con la orden de compra",
                R.limpio(f.matchNotes) ?? "Hasta que el cotejo cuadre o se exima no se puede registrar el pago."
            ) {
                if edita {
                    NxTextButton("Reevaluar") { modelo.cotejar() }
                    NxTextButton("Eximir cotejo") { modelo.abrir(.eximir) }
                }
            }
        }
        if edita, let falta = R.faltaParaTimbrar(f) {
            aviso("Todavía no se puede timbrar", falta)
        }
        if edita && R.puedeTimbrar(f) && R.timbradoBloqueado(modelo.conexion) {
            aviso("Por ahora no se puede timbrar", R.limpio(modelo.conexion?.mensaje) ?? "El servicio de timbrado no está listo.")
        }
    }

    private func aviso(_ titulo: String, _ texto: String) -> some View { aviso(titulo, texto) { EmptyView() } }

    private func aviso<Botones: View>(_ titulo: String, _ texto: String, @ViewBuilder botones: () -> Botones) -> some View {
        TarjetaDeFactura {
            Text(titulo)
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.warningText)
            NotaDeFactura(texto: texto)
            HStack(spacing: NxSpacing.s) { botones() }
                .disabled(modelo.ocupado)
        }
    }

    // MARK: Grupos

    @ViewBuilder
    private func conceptos(_ f: Factura) -> some View {
        let lista = f.items ?? []
        if f.items != nil && lista.isEmpty {
            // Un total sin renglones parecía un error de la pantalla: se dice que así se capturó.
            NxFormGroup(header: "Conceptos") {
                NxFila(
                    titulo: "Un concepto sin descripción",
                    subtitulo: R.puedeEditar(f) && R.puedeTimbrar(f) ? "Di qué se vendió en «Completar datos» para poder timbrarla." : nil
                )
            }
        }
        if !lista.isEmpty {
            NxFormGroup(header: "Conceptos") {
                ForEach(Array(lista.enumerated()), id: \.offset) { i, c in
                    if i > 0 { NxInsetDivider() }
                    concepto(c)
                }
            }
        }
    }

    private func concepto(_ c: FacturaConcepto) -> some View {
        let x = R.conceptos(de: [c]).first ?? R.Concepto(clave: 1)
        return NxFila(
            titulo: x.descripcion,
            subtitulo: "\(x.cantidad) × \(R.pesos(c.unitPrice)) · IVA \(x.iva) %",
            trailing: { ImporteDeFactura(texto: c.subtotal == nil ? Dinero.pesos(R.importe(x)) : R.pesos(c.subtotal)) }
        )
    }

    @ViewBuilder
    private func pagos(_ f: Factura) -> some View {
        let lista = f.payments ?? []
        if !lista.isEmpty {
            NxFormGroup(header: "Pagos") {
                ForEach(Array(lista.enumerated()), id: \.offset) { i, p in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: R.pesos(p.amount), subtitulo: detalle(p, de: f), chevron: true, onClick: { modelo.abrir(.pago(p)) })
                }
            }
        }
    }

    private func detalle(_ p: FacturaPago, de f: Factura) -> String {
        var partes = [R.fecha(p.paymentDate), R.metodoDePago(p.method)]
        if R.faltaComplemento(f, p) {
            partes.append("falta el complemento")
        } else if R.limpio(p.cfdiPaymentUuid) != nil {
            partes.append("con complemento")
        }
        return partes.joined(separator: " · ")
    }

    @ViewBuilder
    private func datos(_ f: Factura) -> some View {
        let filas = RenglonDeFactura.conValor([
            ("RFC", f.receptorRfc),
            ("Código postal", f.receptorZipCode),
            ("Régimen", R.sinPrefijo(f.receptorRegime, "R")),
            ("Uso de CFDI", R.conNombre(f.cfdiUsage, R.usos)),
            ("Método de pago", R.conNombre(f.satPaymentMethod, R.metodosSat)),
            ("Folio fiscal", f.cfdiUuid),
            ("Estado en el SAT", modelo.estatusSat),
        ])
        if !filas.isEmpty { GrupoDeDatos(titulo: "Datos fiscales", filas: filas) }
    }

    @ViewBuilder
    private func acciones(_ f: Factura) -> some View {
        let lista = accionesPosibles(f)
        if !lista.isEmpty { GrupoDeAcciones(titulo: "Acciones", acciones: lista, habilitado: !modelo.ocupado) }
    }

    private func accionesPosibles(_ f: Factura) -> [AccionDeFactura] {
        let principal = R.principal(f, edita: edita)
        var lista: [AccionDeFactura] = []
        if edita && R.puedeEditar(f) { lista.append(AccionDeFactura("Editar borrador") { editando = true }) }
        if edita && R.puedeEnviar(f) && principal != .enviar { lista.append(AccionDeFactura("Enviar otra vez") { modelo.abrir(.enviar(nil)) }) }
        if edita && R.puedePagar(f) && principal != .pagar { lista.append(AccionDeFactura("Registrar pago") { modelo.abrir(.pagar) }) }
        if edita && R.puedeAcreditar(f) { lista.append(AccionDeFactura("Crear nota de crédito") { modelo.abrir(.acreditar) }) }
        if R.timbrada(f) { lista.append(AccionDeFactura("Consultar en el SAT") { modelo.consultarSat() }) }
        if edita && R.puedeCancelar(f) {
            lista.append(AccionDeFactura("Cancelar ante el SAT", peligro: true) { modelo.abrir(.cancelar(nil)) })
        }
        if edita && R.puedeEliminar(f) { lista.append(AccionDeFactura("Eliminar borrador", peligro: true) { modelo.abrir(.eliminar) }) }
        return lista
    }

    private func menuDeDocumentos(_ f: Factura) -> some View {
        Menu {
            if f.tienePdf == true { Button("Ver PDF") { modelo.bajar("pdf") } }
            if f.tieneXml == true { Button("Compartir XML") { modelo.bajar("xml") } }
        } label: {
            if modelo.bajando {
                ProgressView()
            } else {
                Text("PDF y XML")
                    .font(NxFont.fijo(size: 17, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
            }
        }
        .disabled(modelo.bajando)
        .accessibilityLabel("PDF y XML de la factura")
    }

    // MARK: Abajo

    private func dock(_ f: Factura) -> some View {
        let principal = R.principal(f, edita: edita)
        let moneda = (R.limpio(f.currency) ?? "MXN").uppercased()
        // Si faltan datos, el botón grande lleva a ponerlos: antes era un «Timbrar» apagado y el paso real, un enlace chico.
        let completa = principal?.timbra == true && R.faltaParaTimbrar(f) != nil && R.puedeEditar(f)
        return DockDeFactura(
            etiqueta: R.esNota(f) ? "A favor del cliente" : "Total",
            importe: R.pesos(f.totalAmount) + (moneda == "MXN" ? "" : " \(moneda)")
        ) {
            if let principal {
                NxPrimaryButton(
                    completa ? "Completar datos" : principal.rawValue,
                    loading: modelo.ocupado,
                    enabled: completa || !(principal.timbra && (R.timbradoBloqueado(modelo.conexion) || R.faltaParaTimbrar(f) != nil))
                ) {
                    if completa {
                        editando = true
                        return
                    }
                    switch principal {
                    case .timbrar, .retomar: modelo.abrir(.timbrar)
                    case .pagar: modelo.abrir(.pagar)
                    case .enviar: modelo.abrir(.enviar(nil))
                    }
                }
                .accessibilityIdentifier("factura-principal")
            }
        }
    }
}

// MARK: - Piezas que comparten la ficha, sus hojas y el alta

struct AccionDeFactura {
    let texto: String
    let peligro: Bool
    let hacer: () -> Void

    init(_ texto: String, peligro: Bool = false, hacer: @escaping () -> Void) {
        self.texto = texto
        self.peligro = peligro
        self.hacer = hacer
    }
}

struct GrupoDeAcciones: View {
    var titulo: String? = nil
    let acciones: [AccionDeFactura]
    let habilitado: Bool

    var body: some View {
        NxFormGroup(header: titulo) {
            ForEach(Array(acciones.enumerated()), id: \.offset) { i, a in
                if i > 0 { NxInsetDivider() }
                NxFila(titulo: a.texto, tituloColor: a.peligro ? NxColors.dangerText : NxColors.fg, onClick: a.hacer)
            }
        }
        .disabled(!habilitado)
    }
}

struct RenglonDeFactura {
    let que: String
    let valor: String

    static func conValor(_ filas: [(String, String?)]) -> [RenglonDeFactura] {
        filas.compactMap { que, valor in FacturasReglas.limpio(valor).map { RenglonDeFactura(que: que, valor: $0) } }
    }
}

struct GrupoDeDatos: View {
    var titulo: String? = nil
    let filas: [RenglonDeFactura]

    var body: some View {
        NxFormGroup(header: titulo) {
            ForEach(Array(filas.enumerated()), id: \.offset) { i, fila in
                if i > 0 { NxInsetDivider() }
                NxFila(titulo: fila.que, subtitulo: fila.valor)
                    .textSelection(.enabled)
            }
        }
    }
}

/// El total y la acción principal, fijos abajo.
struct DockDeFactura<Boton: View>: View {
    let etiqueta: String
    let importe: String
    let boton: Boton

    init(etiqueta: String, importe: String, @ViewBuilder boton: () -> Boton) {
        self.etiqueta = etiqueta
        self.importe = importe
        self.boton = boton()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text(etiqueta)
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                Spacer(minLength: 8)
                Text(importe)
                    .font(NxType.cifra)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
            }
            .accessibilityElement(children: .combine)
            boton
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 12)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background { NxLosaInferior() }
    }
}
