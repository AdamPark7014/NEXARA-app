import SwiftUI

/// Una factura nueva, o un borrador que se corrige — espejo de `NuevaFacturaScreen.kt`. Guardar deja un borrador: timbrar es
/// otro paso, en su ficha.
struct NuevaFacturaView: View {
    let onGuardada: (Int) -> Void
    let onSalir: () -> Void

    private typealias R = FacturasReglas

    private enum Hoja: Identifiable {
        case contraparte
        case concepto(FacturasReglas.Concepto)

        var id: String {
            switch self {
            case .contraparte: return "contraparte"
            case .concepto(let c): return "concepto-\(c.clave)"
            }
        }
    }

    @StateObject private var modelo: NuevaFacturaModelo
    @State private var hoja: Hoja?
    @State private var confirmaSalir = false
    @State private var ajustes: Bool

    init(editarId: Int? = nil, onGuardada: @escaping (Int) -> Void, onSalir: @escaping () -> Void) {
        self.onGuardada = onGuardada
        self.onSalir = onSalir
        _modelo = StateObject(wrappedValue: NuevaFacturaModelo(editarId: editarId))
        _ajustes = State(initialValue: editarId != nil)
    }

    private var editando: Bool { modelo.editarId != nil }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    if let error = modelo.errorCarga {
                        NxErrorBlock(message: error, onRetry: { Task { await modelo.abrirBorrador() } })
                    } else if modelo.cargando {
                        NxSkeletonList(itemCount: 4, itemHeight: 96)
                    } else {
                        receptor
                        conceptos
                        condiciones
                    }
                }
                .padding(NxSpacing.screenH)
            }
            .scrollDismissesKeyboard(.interactively)
            .background(NxColors.elevada.ignoresSafeArea())
            .safeAreaInset(edge: .bottom, spacing: 0) {
                if !modelo.cargando { dock }
            }
            .navigationTitle(editando ? "Editar factura" : "Nueva factura")
            .navigationBarTitleDisplayMode(.inline)
            // El mismo filo bajo el título que las demás hojas (`NxSheet`).
            .toolbarBackground(NxColors.elevada, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancelar") {
                        if modelo.hayCambios { confirmaSalir = true } else { onSalir() }
                    }
                    .disabled(modelo.guardando)
                }
            }
            .confirmationDialog(
                editando ? "¿Descartar los cambios?" : "¿Descartar la factura?", isPresented: $confirmaSalir, titleVisibility: .visible
            ) {
                Button("Descartar", role: .destructive) { onSalir() }
                Button("Seguir editando", role: .cancel) {}
            } message: {
                Text("Lo que capturaste no se ha guardado.")
            }
        }
        .interactiveDismissDisabled(modelo.hayCambios || modelo.guardando)
        // La misma asa y el mismo filo que las demás hojas (`NxSheet`).
        .presentationDragIndicator(.visible)
        // En el iPad, alta: el formulario entero se ve sin que el total corte los conceptos.
        .modifier(NxTamanoEnTableta(alto: 1000))
        .task { await modelo.arrancar() }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .contraparte: HojaContraparteDeFactura(modelo: modelo, onCerrar: { hoja = nil })
            case .concepto(let c):
                HojaConceptoDeFactura(
                    inicial: c,
                    nuevo: !modelo.borrador.conceptos.contains { $0.clave == c.clave },
                    onCerrar: { hoja = nil },
                    onListo: { listo in
                        modelo.guardarConcepto(listo)
                        hoja = nil
                    },
                    onQuitar: {
                        modelo.quitarConcepto(c.clave)
                        hoja = nil
                    }
                )
            }
        }
    }

    // MARK: A quién

    @ViewBuilder
    private var receptor: some View {
        let ingreso = modelo.borrador.ingreso
        if !editando {
            NxSegmented(options: ["La emitimos", "La recibimos"], selectedIndex: ingreso ? 0 : 1) { modelo.cambiarLado(ingreso: $0 == 0) }
            NxFormGroup {
                NxFila(
                    titulo: ingreso ? "Elegir cliente" : "Elegir proveedor",
                    subtitulo: ingreso ? "Rellena los datos de su constancia" : "Rellena su nombre y RFC",
                    chevron: true,
                    onClick: { hoja = .contraparte }
                )
            }
        }
        CampoDelineado(etiqueta: ingreso ? "Razón social del cliente" : "Nombre del proveedor", texto: $modelo.borrador.nombre, maxLargo: 254)
        CampoDelineado(etiqueta: "RFC", texto: rfc, error: modelo.rfcMalo, mayusculas: true)
            // Al dejar de escribir: cada tecla cancela la revisión anterior.
            .task(id: modelo.borrador.rfc) {
                try? await Task.sleep(nanoseconds: 900_000_000)
                if !Task.isCancelled { await modelo.validarRfc() }
            }
        CampoDelineado(etiqueta: "Código postal fiscal", texto: digitos($modelo.borrador.cp, 5), teclado: .numberPad)
    }

    private var rfc: Binding<String> {
        Binding(
            get: { modelo.borrador.rfc },
            set: { modelo.borrador.rfc = String($0.uppercased().filter { !$0.isWhitespace && $0 != "/" }.prefix(13)) }
        )
    }

    private func digitos(_ texto: Binding<String>, _ tope: Int) -> Binding<String> {
        Binding(get: { texto.wrappedValue }, set: { texto.wrappedValue = String($0.filter { $0.isASCII && $0.isNumber }.prefix(tope)) })
    }

    // MARK: Qué

    private var conceptos: some View {
        NxFormGroup(header: "Conceptos") {
            ForEach(modelo.borrador.conceptos) { c in
                filaDeConcepto(c)
                NxInsetDivider()
            }
            NxFila(titulo: modelo.borrador.conceptos.isEmpty ? "Agregar concepto" : "Agregar otro", chevron: true, onClick: {
                hoja = .concepto(modelo.conceptoNuevo)
            })
        }
    }

    private func filaDeConcepto(_ c: R.Concepto) -> some View {
        var uno = c
        uno.cantidad = "1"
        let sinTexto = c.descripcion.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        return NxFila(
            titulo: sinTexto ? "Falta la descripción" : c.descripcion,
            subtitulo: "\(c.cantidad) × \(Dinero.pesos(R.importe(uno))) · IVA \(c.iva) %",
            tituloColor: sinTexto ? NxColors.warningText : NxColors.fg,
            onClick: { hoja = .concepto(c) },
            trailing: { ImporteDeFactura(texto: Dinero.pesos(R.importe(c))) }
        )
    }

    // MARK: Cómo

    @ViewBuilder
    private var condiciones: some View {
        HStack(alignment: .top, spacing: 10) {
            NxFechaCampo(label: "Emisión", value: $modelo.borrador.emision, permitirLimpiar: false, fondoEtiqueta: NxColors.surface)
            NxFechaCampo(label: "Vence", value: $modelo.borrador.vencimiento, permitirLimpiar: false, fondoEtiqueta: NxColors.surface)
        }
        if modelo.borrador.moneda != "MXN" {
            CampoDelineado(etiqueta: "Tipo de cambio del DOF (pesos por \(modelo.borrador.moneda))", texto: tipoCambio, teclado: .decimalPad)
        }
        OpcionesDeFactura(titulo: "Cómo se paga", opciones: R.metodosSat, elegida: modelo.borrador.metodo) { modelo.borrador.metodo = $0 }
        if let aviso = R.avisoDePue(metodo: modelo.borrador.metodo, emision: modelo.borrador.emision, vencimiento: modelo.borrador.vencimiento) {
            NotaDeFactura(texto: aviso)
        }
        if modelo.borrador.metodo == "PUE" {
            OpcionesDeFactura(titulo: "Forma de pago", opciones: R.formasSat, elegida: modelo.borrador.forma) { modelo.borrador.forma = $0 }
        } else {
            NotaDeFactura(texto: "Cada pago que registres llevará su complemento ante el SAT.")
        }
        if ajustes {
            OpcionesDeFactura(titulo: "Uso de CFDI", opciones: R.usos, elegida: modelo.borrador.uso, conClave: true) { modelo.borrador.uso = $0 }
            CampoDelineado(etiqueta: "Clave de régimen fiscal", texto: digitos($modelo.borrador.regimen, 3), teclado: .numberPad)
        } else {
            NxTextButton("Uso \(modelo.borrador.uso) y régimen \(modelo.borrador.regimen): cambiar") { ajustes = true }
        }
        if modelo.borrador.ingreso, let emisor = R.limpio(modelo.emisor?.emisorName) {
            Text("Emite \(emisor) · \(modelo.emisor?.emisorRfc ?? "")")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var tipoCambio: Binding<String> {
        Binding(get: { modelo.borrador.tipoCambio }, set: { modelo.borrador.tipoCambio = R.decimal($0) })
    }

    private var dock: some View {
        let falta = R.falta(modelo.borrador)
        return DockDeFactura(etiqueta: modelo.borrador.moneda == "MXN" ? "Total con IVA" : "Total con IVA · \(modelo.borrador.moneda)", importe: Dinero.pesos(R.total(modelo.borrador.conceptos))) {
            if let aviso = falta ?? R.faltaDespues(modelo.borrador) {
                Text(aviso)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            ErrorEnHoja(texto: modelo.error)
            NxPrimaryButton(editando ? "Guardar cambios" : "Guardar borrador", loading: modelo.guardando, enabled: falta == nil) {
                modelo.guardar(onGuardada)
            }
            .accessibilityIdentifier("factura-guardar")
        }
    }
}

private struct HojaContraparteDeFactura: View {
    @ObservedObject var modelo: NuevaFacturaModelo
    let onCerrar: () -> Void

    /// Lo mismo para clientes y proveedores: nombre, RFC y qué pasa al tocarlo.
    private struct Fila {
        let nombre: String
        let rfc: String
        let elegir: () -> Void
    }

    private static let aLaVista = 40
    @State private var busca = ""

    private var filas: [Fila]? {
        if modelo.borrador.ingreso {
            return modelo.clientes?.map { c in
                Fila(nombre: FacturasReglas.limpio(c.legalName) ?? c.name ?? "", rfc: c.taxId ?? "", elegir: { modelo.elegir(c) })
            }
        }
        return modelo.proveedores?.map { p in Fila(nombre: p.name ?? "", rfc: p.rfc ?? "", elegir: { modelo.elegir(p) }) }
    }

    var body: some View {
        NxSheet(
            title: modelo.borrador.ingreso ? "¿A quién le facturas?" : "¿De qué proveedor?",
            cancelLabel: "Cerrar",
            size: .alta,
            onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxSearchField(text: $busca, placeholder: "Nombre o RFC")
                if let filas {
                    halladas(filas)
                } else if let error = modelo.errorLista {
                    NxErrorBlock(message: error, onRetry: { Task { await modelo.cargarContrapartes(forzar: true) } })
                } else {
                    NxSkeletonList(itemCount: 6, itemHeight: 56)
                }
            }
        }
        .task { await modelo.cargarContrapartes() }
    }

    @ViewBuilder
    private func halladas(_ filas: [Fila]) -> some View {
        let q = busca.trimmingCharacters(in: .whitespacesAndNewlines)
        let todas = q.isEmpty ? filas : filas.filter {
            $0.nombre.localizedStandardContains(q) || $0.rfc.localizedStandardContains(q)
        }
        if todas.isEmpty {
            NotaDeFactura(texto: q.isEmpty
                ? "No hay ninguno dado de alta. Cierra y escribe sus datos a mano."
                : "Nada con «\(q)». Cierra y escribe sus datos a mano.")
        } else {
            NxFormGroup(footer: todas.count > Self.aLaVista ? "Hay más. Escribe parte del nombre para encontrarlos." : nil) {
                ForEach(Array(todas.prefix(Self.aLaVista).enumerated()), id: \.offset) { i, fila in
                    if i > 0 { NxInsetDivider() }
                    NxFila(titulo: fila.nombre, subtitulo: fila.rfc.isEmpty ? "Sin RFC guardado" : fila.rfc, onClick: {
                        fila.elegir()
                        onCerrar()
                    })
                }
            }
        }
    }
}

private struct HojaConceptoDeFactura: View {
    let nuevo: Bool
    let onCerrar: () -> Void
    let onListo: (FacturasReglas.Concepto) -> Void
    let onQuitar: () -> Void

    @State private var c: FacturasReglas.Concepto
    @State private var textoDescuento: String
    /// Lo de siempre a la vista; descuento, retenciones y claves SAT se abren si hacen falta.
    @State private var fiscal: Bool
    private let inicial: FacturasReglas.Concepto

    init(
        inicial: FacturasReglas.Concepto, nuevo: Bool, onCerrar: @escaping () -> Void,
        onListo: @escaping (FacturasReglas.Concepto) -> Void, onQuitar: @escaping () -> Void
    ) {
        self.nuevo = nuevo
        self.onCerrar = onCerrar
        self.onListo = onListo
        self.onQuitar = onQuitar
        self.inicial = inicial
        _c = State(initialValue: inicial)
        _fiscal = State(initialValue: inicial.descuento != nil || inicial.retIsr != nil || inicial.retIva != nil)
        _textoDescuento = State(initialValue: FacturasReglas.claveDeTasa(inicial.descuento))
    }

    private func decimal(_ texto: Binding<String>) -> Binding<String> {
        Binding(get: { texto.wrappedValue }, set: { texto.wrappedValue = FacturasReglas.decimal($0) })
    }

    private var descuento: Binding<String> {
        Binding(get: { textoDescuento }, set: {
            textoDescuento = FacturasReglas.decimal($0)
            c.descuento = Double(textoDescuento).flatMap { $0 > 0 ? $0 : nil }
        })
    }

    private var claveProducto: Binding<String> {
        Binding(get: { c.claveProducto }, set: { c.claveProducto = String($0.filter { $0.isASCII && $0.isNumber }.prefix(8)) })
    }

    private var claveUnidad: Binding<String> {
        Binding(get: { c.claveUnidad }, set: { c.claveUnidad = String($0.uppercased().prefix(4)) })
    }

    var body: some View {
        let problema = FacturasReglas.problemaDeConcepto(c)
        NxSheet(
            title: nuevo ? "Agregar concepto" : "Concepto",
            actionLabel: "Listo",
            actionEnabled: problema == nil,
            disabledReason: problema,
            destructiveLabel: nuevo ? nil : "Quitar concepto",
            onDestructive: onQuitar,
            size: .alta,
            onCancel: onCerrar,
            onAction: { onListo(c) }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                CampoDelineado(etiqueta: "Descripción", texto: $c.descripcion, multilinea: true, minLineas: 2, maxLargo: 1_000)
                HStack(alignment: .top, spacing: 12) {
                    CampoDelineado(etiqueta: "Cantidad", texto: decimal($c.cantidad), teclado: .decimalPad)
                    CampoDelineado(etiqueta: "Precio sin IVA", texto: decimal($c.precio), teclado: .decimalPad)
                }
                OpcionesDeFactura(titulo: "IVA", opciones: FacturasReglas.ivas, elegida: c.iva) { c.iva = $0 }
                NotaDeFactura(texto: "Importe con impuestos: \(Dinero.pesos(FacturasReglas.total([c])))")
                if fiscal {
                    datosFiscales
                } else {
                    NxAgrupada {
                        NxFila(
                            titulo: "Descuento, retenciones y claves SAT",
                            subtitulo: "Sin descuento ni retención · \(c.claveProducto) · \(c.claveUnidad)",
                            chevron: true,
                            onClick: { fiscal = true }
                        )
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var datosFiscales: some View {
        CampoDelineado(etiqueta: "Descuento en pesos (opcional)", texto: descuento, teclado: .decimalPad)
        OpcionesDeFactura(titulo: "Retención de ISR", opciones: FacturasReglas.conLaActual(FacturasReglas.retencionesIsr, inicial.retIsr), elegida: FacturasReglas.claveDeTasa(c.retIsr)) {
            c.retIsr = Double($0)
        }
        OpcionesDeFactura(titulo: "Retención de IVA", opciones: FacturasReglas.conLaActual(FacturasReglas.retencionesIva, inicial.retIva), elegida: FacturasReglas.claveDeTasa(c.retIva)) {
            c.retIva = Double($0)
        }
        CampoDelineado(etiqueta: "Clave SAT de producto o servicio", texto: claveProducto, teclado: .numberPad)
        CampoDelineado(etiqueta: "Clave SAT de unidad", texto: claveUnidad, mayusculas: true)
    }
}
