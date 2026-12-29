import SwiftUI

/// Las comparaciones abiertas y las cerradas, con la puerta para empezar una.
struct HojaComparaciones: View {
    private enum Hoja: Identifiable {
        case nueva
        case comparar(ComparacionPrecios)
        var id: Int {
            switch self {
            case .nueva: return 0
            case .comparar(let c): return c.id
            }
        }
    }

    @ObservedObject var modelo: OrdenCompraModelo
    let onCerrar: () -> Void

    @State private var hoja: Hoja?

    var body: some View {
        NxSheet(title: "Comparar proveedores", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxTextButton("Nueva comparación") { abrir(.nueva) }
                if modelo.comparaciones.isEmpty {
                    Text("Elige algo que ya se pidió y a quién preguntarle. Anotas lo que te cotiza cada quien y se compra al que convenga.")
                        .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                        .foregroundStyle(NxColors.muted)
                }
                ForEach(CompararPreciosReglas.ordenadas(modelo.comparaciones)) { c in
                    ficha(c)
                }
            }
        }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .nueva:
                HojaNuevaComparacion(modelo: modelo, onCerrar: { hoja = nil }, onCreada: { hoja = .comparar($0) })
            case .comparar(let c):
                HojaComparar(modelo: modelo, comparacion: c) { hoja = nil }
            }
        }
    }

    private func abrir(_ cual: Hoja) {
        modelo.error = nil
        hoja = cual
    }

    private func detalle(_ c: ComparacionPrecios) -> String {
        let limite = c.dueDate.map { "responden antes del \(NxFormat.fechaLegible(String($0.prefix(10))))" }
        return [c.rfqNumber, limite].compactMap { $0 }.joined(separator: " · ")
    }

    private func ficha(_ c: ComparacionPrecios) -> some View {
        MoreTarjeta(onClick: { abrir(.comparar(c)) }) {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(CompararPreciosReglas.titulo(c))
                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                    .foregroundStyle(NxColors.fg)
                Text(detalle(c))
                    .font(NxFont.texto(12, weight: .regular, relativeTo: .caption))
                    .foregroundStyle(NxColors.muted)
                NxStatusChip(text: CompararPreciosReglas.estado(c.status), tone: tonoDeCompra(CompararPreciosReglas.tono(c.status)))
            }
        }
    }
}

func tonoDeCompra(_ tono: OrdenCompraReglas.Tono) -> NxTone {
    switch tono {
    case .espera: return .warning
    case .curso: return .info
    case .bien: return .success
    case .neutro: return .neutral
    }
}

private struct HojaNuevaComparacion: View {
    @ObservedObject var modelo: OrdenCompraModelo
    let onCerrar: () -> Void
    let onCreada: (ComparacionPrecios) -> Void

    @State private var f = CompararPreciosReglas.Formulario()
    @State private var preguntaSalir = false

    private var pedidos: [RequisicionCompra] { CompararPreciosReglas.cotizables(modelo.requisiciones) }
    private var elegido: RequisicionCompra? { pedidos.first { $0.id == f.requisicion } }

    private func crear() async {
        if let nueva = await modelo.crearComparacion(f) { onCreada(nueva) }
    }

    var body: some View {
        NxSheet(
            title: "Nueva comparación",
            actionLabel: "Empezar",
            actionEnabled: !modelo.enviando,
            actionLoading: modelo.enviando,
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: f.sucio,
            onCancel: { if f.sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { await crear() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                queSeCompra
                aQuien
                NxFechaCampo(label: "Responden antes del (opcional)", value: $f.limite, fondoEtiqueta: NxColors.elevada)
                CampoDelineado(
                    etiqueta: "Notas (opcional)",
                    texto: $f.nota,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.enviando,
                    maxLargo: 1000
                )
                nota("A los proveedores no les llega aviso: pregúntales tú y anota aquí sus precios.")
            }
        }
        .onChange(of: f) { _, _ in modelo.error = nil }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
            .foregroundStyle(NxColors.muted)
    }

    @ViewBuilder
    private var queSeCompra: some View {
        if pedidos.isEmpty {
            nota("No hay compras pedidas. Primero pídelo con «Pedir compra» y después compara precios aquí.")
        } else {
            ElegirEnMenu(
                etiqueta: "¿Qué se va a comprar?",
                valor: elegido.map { CompararPreciosReglas.nombreDe($0) },
                vacio: "Elige lo que se pidió"
            ) {
                ForEach(pedidos) { r in
                    Button(CompararPreciosReglas.nombreDe(r)) { f.requisicion = r.id }
                }
            }
            if let partidas = elegido?.items {
                nota(OrdenCompraReglas.partidas(partidas))
            }
        }
    }

    @ViewBuilder
    private var aQuien: some View {
        if modelo.proveedores.isEmpty {
            nota("Aún no hay proveedores. Da de alta el primero en «Proveedores».")
        } else {
            NxFormGroup(header: "¿A quién le preguntas?") {
                ForEach(modelo.proveedores) { p in
                    if p.id != modelo.proveedores.first?.id { NxInsetDivider() }
                    let puesto = f.proveedores.contains(p.id)
                    NxFila(titulo: p.name ?? "", onClick: { f.alternar(p.id) }, trailing: {
                        if puesto {
                            Image(systemName: "checkmark").foregroundStyle(NxColors.brandText)
                        }
                    })
                    .accessibilityAddTraits(puesto ? .isSelected : [])
                }
            }
        }
    }
}

private struct HojaComparar: View {
    @ObservedObject var modelo: OrdenCompraModelo
    let comparacion: ComparacionPrecios
    let onCerrar: () -> Void

    @State private var escrito: [Int: CompararPreciosReglas.Captura] = [:]
    @State private var preguntaSalir = false
    @State private var preguntaCancelar = false
    @State private var elegido: PreciosDeProveedor?

    private var detalle: ComparacionDetalle? {
        guard let d = modelo.comparacion, d.rfq?.id == comparacion.id else { return nil }
        return d
    }

    private var abierta: Bool { CompararPreciosReglas.abierta(detalle?.rfq) }

    private var conCambios: Bool {
        guard let detalle else { return false }
        return CompararPreciosReglas.hayCambios(detalle, escrito)
    }

    private func guardar() async {
        guard let detalle else { return }
        if await modelo.guardarPrecios(detalle, escrito) { escrito = [:] }
    }

    var body: some View {
        NxSheet(
            title: CompararPreciosReglas.titulo(comparacion),
            cancelLabel: "Cerrar",
            actionLabel: abierta ? "Guardar" : nil,
            actionEnabled: conCambios && !modelo.enviando,
            actionLoading: modelo.enviando,
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: conCambios,
            onCancel: { if conCambios { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                if let detalle {
                    precios(detalle)
                } else if let error = modelo.errorComparacion {
                    NxErrorBlock(message: error, onRetry: { Task { await modelo.abrirComparacion(comparacion.id) } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 120)
                }
            }
        }
        .task { await modelo.abrirComparacion(comparacion.id) }
        .onChange(of: escrito) { _, _ in modelo.error = nil }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
        .alert("¿Cancelar la comparación?", isPresented: $preguntaCancelar) {
            Button("Cancelar comparación", role: .destructive) {
                Task { if await modelo.cancelarComparacion(comparacion.id) { onCerrar() } }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Los precios que anotaste se quedan guardados, pero ya no se podrá comprar con ellos.")
        }
    }

    @ViewBuilder
    private func precios(_ d: ComparacionDetalle) -> some View {
        if let folio = d.rfq?.awardedPurchaseOrder?.poNumber {
            Text("Se compró con la orden \(folio).")
                .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                .foregroundStyle(NxColors.fg)
        }
        if let notas = d.rfq?.notes, !notas.isEmpty {
            Text(notas)
                .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                .foregroundStyle(NxColors.muted)
        }
        if abierta {
            Text("Anota lo que te cotizó cada quien. La orden sale con estos precios, sin sumarles IVA.")
                .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                .foregroundStyle(NxColors.muted)
        }
        ForEach(d.suppliers ?? []) { p in
            tarjeta(d, p)
        }
        if abierta {
            NxTextButton("Cancelar la comparación", tint: NxColors.dangerText) { preguntaCancelar = true }
                .disabled(modelo.enviando)
        }
    }

    private func tarjeta(_ d: ComparacionDetalle, _ p: PreciosDeProveedor) -> some View {
        let motivo = CompararPreciosReglas.motivoParaNoComprar(p, conCambios: conCambios, aprueba: modelo.aprueba)
        return MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text(p.supplierName ?? "Proveedor")
                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                    .foregroundStyle(NxColors.fg)
                Text("\(NxFormat.mxn(p.totalPrice ?? 0)) · \(CompararPreciosReglas.avance(p))")
                    .font(NxFont.texto(12, weight: .regular, relativeTo: .caption))
                    .foregroundStyle(NxColors.muted)
                ForEach(CompararPreciosReglas.ventajas(d, p), id: \.self) { ventaja in
                    NxStatusChip(text: ventaja, tone: .success)
                }
                ForEach(p.lines ?? []) { r in
                    renglon(r)
                }
                if abierta {
                    NxSecondaryButton("Comprarle a este proveedor", enabled: motivo == nil && !modelo.enviando) { elegido = p }
                    if let motivo {
                        Text(motivo)
                            .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                            .foregroundStyle(NxColors.muted)
                    }
                }
            }
        }
        .alert("¿Comprar a \(p.supplierName ?? "este proveedor")?", isPresented: preguntaCompra(p)) {
            Button("Crear la orden") {
                Task { if await modelo.comprarA(comparacion.id, proveedor: p.supplierId) { onCerrar() } }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Se crea la orden de compra por \(NxFormat.mxn(p.totalPrice ?? 0)) y las demás propuestas quedan descartadas. Falta que aprueben la orden.")
        }
    }

    private func preguntaCompra(_ p: PreciosDeProveedor) -> Binding<Bool> {
        Binding(get: { elegido?.supplierId == p.supplierId }, set: { if !$0 { elegido = nil } })
    }

    private func renglon(_ r: RenglonDePrecio) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.xs) {
            Text("\(AlmacenReglas.cantidad(r.quantity?.value ?? 0)) × \(r.description ?? "")")
                .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                .foregroundStyle(NxColors.fg)
            HStack(alignment: .center, spacing: NxSpacing.s) {
                CampoDelineado(
                    etiqueta: "Precio por pieza",
                    texto: campo(r, \.precio),
                    teclado: .decimalPad,
                    habilitado: abierta && !modelo.enviando,
                    maxLargo: 14
                )
                CampoDelineado(
                    etiqueta: "Días",
                    texto: campo(r, \.dias),
                    teclado: .numberPad,
                    habilitado: abierta && !modelo.enviando,
                    maxLargo: 3
                )
                .frame(width: 96)
            }
        }
    }

    private func campo(_ r: RenglonDePrecio, _ parte: WritableKeyPath<CompararPreciosReglas.Captura, String>) -> Binding<String> {
        Binding(
            get: { CompararPreciosReglas.captura(r, escrito)[keyPath: parte] },
            set: { nuevo in
                var c = CompararPreciosReglas.captura(r, escrito)
                guard c[keyPath: parte] != nuevo else { return }
                c[keyPath: parte] = nuevo
                escrito[r.id] = c
            }
        )
    }
}
