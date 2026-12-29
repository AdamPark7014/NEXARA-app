import SwiftUI

/// Lo pactado con un proveedor. Vive en la hoja de proveedores, que también usa el resumen en su lista.
@MainActor
final class ConvenioModelo: ObservableObject {
    /// Los proveedores con convenio, por id.
    @Published private(set) var convenios: [Int: ConvenioResumen] = [:]
    @Published private(set) var convenio: Convenio?
    @Published private(set) var precios: [PrecioVolumen] = []
    @Published private(set) var errorCarga: String?
    @Published private(set) var calculada: CompraCalculada?
    @Published private(set) var enviando = false
    @Published var error: String?

    private let repo = ConvenioRepository.shared

    /// Lo que se dice de cada uno en la lista: si falla, la lista se ve como siempre.
    func cargarLista() async {
        guard let lista = try? await repo.convenios() else { return }
        convenios = Dictionary(lista.map { ($0.id, $0) }, uniquingKeysWith: { primero, _ in primero })
    }

    func abrir(_ proveedor: Int) async {
        errorCarga = nil
        error = nil
        if convenio?.supplierId != proveedor {
            convenio = nil
            precios = []
        }
        do {
            let condiciones = Task { try await repo.convenio(proveedor) }
            let lista = Task { try await repo.precios(proveedor) }
            let r = try await (condiciones.value, lista.value)
            guard !Task.isCancelled else { return }
            convenio = r.0
            precios = r.1
        } catch {
            guard !Task.isCancelled else { return }
            errorCarga = error.toUserMessage(fallback: "No se pudieron cargar las condiciones")
        }
    }

    func limpiarCalculo() {
        calculada = nil
        error = nil
    }

    /// `true` si se hizo.
    private func enviar(_ problema: String?, fallo: String, _ accion: () async throws -> Void) async -> Bool {
        guard !enviando else { return false }
        if let problema {
            error = problema
            return false
        }
        enviando = true
        error = nil
        defer { enviando = false }
        do {
            try await accion()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: fallo)
            return false
        }
    }

    func guardar(_ proveedor: Int, _ c: ConvenioReglas.Condiciones) async -> Bool {
        let listo = await enviar(
            ConvenioReglas.falta(c),
            fallo: "No se pudieron guardar las condiciones. Lo que escribiste sigue aquí."
        ) {
            convenio = try await repo.guardar(proveedor, ConvenioReglas.cuerpo(c))
        }
        if listo { await cargarLista() }
        return listo
    }

    /// Primero el nuevo y luego se retira el anterior: si algo falla a la mitad, nunca se queda sin precio.
    func guardarPrecio(_ proveedor: Int, antes: ConvenioReglas.Precio, _ p: ConvenioReglas.Precio) async -> Bool {
        if let problema = ConvenioReglas.falta(p) {
            error = problema
            return false
        }
        let listo = await enviar(nil, fallo: "No se pudo guardar el precio. Lo que escribiste sigue aquí.") {
            try await repo.ponerPrecio(proveedor, ConvenioReglas.cuerpo(p))
            if let viejo = ConvenioReglas.porRetirar(antes: antes, ahora: p) {
                try await repo.retirarPrecio(proveedor, precio: viejo)
            }
        }
        await releerPrecios(proveedor)
        return listo
    }

    func retirarPrecio(_ proveedor: Int, _ id: Int) async -> Bool {
        let listo = await enviar(nil, fallo: "No se pudo retirar el precio") {
            try await repo.retirarPrecio(proveedor, precio: id)
        }
        await releerPrecios(proveedor)
        return listo
    }

    private func releerPrecios(_ proveedor: Int) async {
        if let lista = try? await repo.precios(proveedor) { precios = lista }
    }

    func calcular(_ proveedor: Int, _ partidas: [ConvenioReglas.Partida]) async {
        _ = await enviar(ConvenioReglas.faltaCalcular(partidas), fallo: "No se pudo calcular la compra") {
            calculada = try await repo.calcular(proveedor, ConvenioReglas.cuerpo(partidas))
        }
    }
}

/// Crédito, descuento y precios por volumen de un proveedor.
struct HojaConvenio: View {
    private enum Hoja: Identifiable {
        case precio(ConvenioReglas.Precio)
        case calcular
        var id: Int {
            switch self {
            case .precio(let p): return p.id ?? 0
            case .calcular: return -1
            }
        }
    }

    @ObservedObject var modelo: ConvenioModelo
    let proveedor: ProveedorCompra
    let onCerrar: () -> Void

    @State private var guardadas = ConvenioReglas.Condiciones()
    @State private var c = ConvenioReglas.Condiciones()
    @State private var hoja: Hoja?
    @State private var preguntaSalir = false

    private var convenio: Convenio? { modelo.convenio?.supplierId == proveedor.id ? modelo.convenio : nil }
    private var sucio: Bool { c != guardadas }

    var body: some View {
        NxSheet(
            title: proveedor.name ?? "Condiciones",
            actionLabel: "Guardar",
            actionEnabled: sucio && !modelo.enviando,
            actionLoading: modelo.enviando && hoja == nil,
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { if await modelo.guardar(proveedor.id, c) { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let convenio {
                    if hoja == nil { ErrorEnHoja(texto: modelo.error) }
                    condiciones(convenio)
                    preciosPorVolumen
                    NxFormGroup {
                        NxFila(
                            titulo: "¿Cuánto costaría una compra?",
                            subtitulo: "Con estos precios, antes de pedirla",
                            chevron: true,
                            onClick: {
                                modelo.limpiarCalculo()
                                hoja = .calcular
                            }
                        )
                    }
                } else if let error = modelo.errorCarga {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 72)
                }
            }
        }
        .task { await cargar() }
        .onChange(of: c) { _, _ in modelo.error = nil }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .precio(let p): HojaPrecioVolumen(modelo: modelo, proveedor: proveedor.id, antes: p) { hoja = nil }
            case .calcular:
                HojaCalcularCompra(modelo: modelo, proveedor: proveedor.id, creditoDias: convenio?.creditoDias) { hoja = nil }
            }
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func cargar() async {
        await modelo.abrir(proveedor.id)
        guard !sucio, let convenio else { return }
        guardadas = ConvenioReglas.de(convenio)
        c = guardadas
    }

    @ViewBuilder
    private func condiciones(_ convenio: Convenio) -> some View {
        if let saldo = ConvenioReglas.saldo(convenio.credito) {
            Text(saldo)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
        }
        Toggle("Tenemos convenio de mayorista", isOn: $c.convenio)
            .font(NxType.bodyLarge)
            .tint(NxColors.brand)
            .disabled(modelo.enviando)
        HStack(alignment: .top, spacing: NxSpacing.s) {
            CampoDeConvenio(etiqueta: "Días de crédito", texto: $c.credito, entero: true)
            CampoDeConvenio(etiqueta: "Límite de crédito", texto: $c.limite)
        }
        HStack(alignment: .top, spacing: NxSpacing.s) {
            CampoDeConvenio(etiqueta: "Descuento %", texto: $c.descuento)
            CampoDeConvenio(etiqueta: "Días de entrega", texto: $c.entrega, entero: true)
        }
        CampoDeConvenio(etiqueta: "Pedido mínimo", texto: $c.minimo)
        Text("Lo que no esté pactado, déjalo vacío. El límite de crédito avisa al comprar; no detiene la orden.")
            .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var preciosPorVolumen: some View {
        let hoy = NxFormat.apiDay(NxClock.now)
        return NxFormGroup(header: "Precios por volumen") {
            ForEach(ConvenioReglas.ordenados(modelo.precios, hoy: hoy)) { p in
                NxFila(
                    titulo: ConvenioReglas.nombre(name: p.product?.name, sku: p.product?.sku),
                    subtitulo: ConvenioReglas.detalle(p, hoy: hoy),
                    chevron: true,
                    onClick: { abrir(ConvenioReglas.de(p)) }
                )
                NxInsetDivider()
            }
            NxFila(titulo: "Agregar un precio", chevron: true, onClick: { abrir(ConvenioReglas.Precio()) })
        }
    }

    private func abrir(_ p: ConvenioReglas.Precio) {
        modelo.error = nil
        hoja = .precio(p)
    }
}

private struct CampoDeConvenio: View {
    let etiqueta: String
    @Binding var texto: String
    var entero = false

    var body: some View {
        CampoDelineado(etiqueta: etiqueta, texto: $texto, teclado: entero ? .numberPad : .decimalPad, maxLargo: 14)
    }
}

private struct HojaPrecioVolumen: View {
    @ObservedObject var modelo: ConvenioModelo
    let proveedor: Int
    let antes: ConvenioReglas.Precio
    let onCerrar: () -> Void

    @State private var p: ConvenioReglas.Precio
    @State private var eligiendo = false
    @State private var preguntaSalir = false

    init(modelo: ConvenioModelo, proveedor: Int, antes: ConvenioReglas.Precio, onCerrar: @escaping () -> Void) {
        self.modelo = modelo
        self.proveedor = proveedor
        self.antes = antes
        self.onCerrar = onCerrar
        _p = State(initialValue: antes)
    }

    private var sucio: Bool { p != antes }

    var body: some View {
        NxSheet(
            title: antes.id == nil ? "Nuevo precio" : antes.nombre,
            actionLabel: antes.retirado ? "Volver a usarlo" : "Guardar",
            actionEnabled: (antes.retirado || sucio) && !modelo.enviando,
            actionLoading: modelo.enviando,
            size: .alta,
            dismissDisabled: modelo.enviando,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { cerrar() } },
            onAction: { Task { if await modelo.guardarPrecio(proveedor, antes: antes, p) { cerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                if antes.id == nil {
                    NxFormGroup {
                        NxFila(
                            titulo: p.nombre.isEmpty ? "Elegir el producto" : p.nombre,
                            chevron: true,
                            onClick: { eligiendo = true }
                        )
                    }
                }
                HStack(alignment: .top, spacing: NxSpacing.s) {
                    CampoDeConvenio(etiqueta: "Desde cuántas", texto: $p.desde)
                    CampoDeConvenio(etiqueta: "Precio por pieza", texto: $p.precio)
                }
                NxFechaCampo(label: "Válido hasta (opcional)", value: $p.vence, fondoEtiqueta: NxColors.elevada)
                Text("Al comprar se usa el de la cantidad más alta que se alcance, en lugar del descuento.")
                    .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if let id = antes.id, !antes.retirado {
                    NxTextButton("Retirar este precio", tint: NxColors.dangerText) {
                        Task { if await modelo.retirarPrecio(proveedor, id) { cerrar() } }
                    }
                    .disabled(modelo.enviando)
                }
            }
        }
        .onChange(of: p) { _, _ in modelo.error = nil }
        .sheet(isPresented: $eligiendo) {
            HojaElegirProducto(onCerrar: { eligiendo = false }) { id, nombre in
                eligiendo = false
                p.producto = id
                p.nombre = nombre
            }
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { cerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }

    private func cerrar() {
        modelo.error = nil
        onCerrar()
    }
}

private struct HojaCalcularCompra: View {
    @ObservedObject var modelo: ConvenioModelo
    let proveedor: Int
    let creditoDias: Int?
    let onCerrar: () -> Void

    @State private var partidas: [ConvenioReglas.Partida] = []
    @State private var eligiendo = false

    var body: some View {
        NxSheet(
            title: "¿Cuánto costaría?",
            cancelLabel: "Cerrar",
            actionLabel: "Calcular",
            actionEnabled: !partidas.isEmpty && !modelo.enviando,
            actionLoading: modelo.enviando,
            size: .completa,
            dismissDisabled: modelo.enviando,
            onCancel: {
                modelo.limpiarCalculo()
                onCerrar()
            },
            onAction: { Task { await modelo.calcular(proveedor, partidas) } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                ForEach($partidas) { $partida in
                    renglon($partida)
                }
                NxTextButton(partidas.isEmpty ? "Agregar un producto" : "Otro producto") { eligiendo = true }
                if let calculada = modelo.calculada { resultado(calculada) }
            }
        }
        .onChange(of: partidas) { _, _ in modelo.limpiarCalculo() }
        .sheet(isPresented: $eligiendo) {
            HojaElegirProducto(onCerrar: { eligiendo = false }) { id, nombre in
                eligiendo = false
                if !partidas.contains(where: { $0.producto == id }) {
                    partidas.append(ConvenioReglas.Partida(producto: id, nombre: nombre))
                }
            }
        }
    }

    private func renglon(_ partida: Binding<ConvenioReglas.Partida>) -> some View {
        let id = partida.wrappedValue.producto
        let nombre = partida.wrappedValue.nombre
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(spacing: NxSpacing.s) {
                Text(nombre)
                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                    .foregroundStyle(NxColors.fg)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button { partidas.removeAll { $0.producto == id } } label: {
                    Image(systemName: "xmark")
                        .foregroundStyle(NxColors.muted)
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel("Quitar \(nombre)")
            }
            HStack(alignment: .top, spacing: NxSpacing.s) {
                CampoDeConvenio(etiqueta: "Cant.", texto: partida.cantidad)
                    .frame(width: 88)
                CampoDeConvenio(etiqueta: "Precio de lista (opcional)", texto: partida.lista)
            }
        }
        .disabled(modelo.enviando)
    }

    @ViewBuilder
    private func resultado(_ calculada: CompraCalculada) -> some View {
        NxFormGroup(header: "Costaría \(NxFormat.mxn(calculada.importe ?? 0))") {
            ForEach(Array((calculada.lineas ?? []).enumerated()), id: \.offset) { indice, linea in
                if indice > 0 { NxInsetDivider() }
                NxFila(titulo: ConvenioReglas.nombre(name: linea.nombre, sku: linea.sku), subtitulo: ConvenioReglas.detalle(linea)) {
                    EmptyView()
                } trailing: {
                    Text(NxFormat.mxn(linea.importe ?? 0))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                }
            }
        }
        ForEach(calculada.avisos ?? [], id: \.self) { aviso in
            Text(aviso)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
        }
        ForEach(ConvenioReglas.notas(calculada, paga: diaDePago), id: \.self) { nota in
            Text(nota)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var diaDePago: String? {
        guard let dias = creditoDias, dias > 0 else { return nil }
        return NxFormat.apiDay(NxClock.now.addingTimeInterval(Double(dias) * 86_400))
    }
}

/// Busca un producto del catálogo por nombre o clave.
struct HojaElegirProducto: View {
    let onCerrar: () -> Void
    let onElegido: (Int, String) -> Void

    @State private var consulta = ""
    @State private var encontrados: [ProductoCodigo]?
    @State private var error: String?

    private var q: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var lista: [ProductoCodigo] { (encontrados ?? []).filter { $0.id != nil } }

    var body: some View {
        NxSheet(title: "Elegir producto", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                NxSearchField(text: $consulta, placeholder: "Buscar por nombre o clave")
                ErrorEnHoja(texto: error)
                if q.count >= 2, error == nil, lista.isEmpty {
                    Text(encontrados == nil ? "Buscando…" : "Ningún producto coincide con «\(q)».")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if !lista.isEmpty {
                    NxFormGroup {
                        ForEach(Array(lista.enumerated()), id: \.offset) { indice, producto in
                            if indice > 0 { NxInsetDivider() }
                            NxFila(titulo: producto.nombre, subtitulo: producto.sku?.nilSiVacio, chevron: true, onClick: { elegir(producto) })
                        }
                    }
                }
            }
        }
        .task(id: consulta) { await buscar() }
    }

    private func elegir(_ producto: ProductoCodigo) {
        guard let id = producto.id else { return }
        onElegido(id, producto.nombre)
    }

    @MainActor
    private func buscar() async {
        encontrados = nil
        error = nil
        guard q.count >= 2 else { return }
        try? await Task.sleep(nanoseconds: 300_000_000)
        guard !Task.isCancelled else { return }
        do {
            let productos = try await EscaneoRepository.shared.buscarProductos(q)
            guard !Task.isCancelled else { return }
            encontrados = productos
        } catch {
            guard !Task.isCancelled else { return }
            self.error = error.toUserMessage(fallback: "No se pudo buscar el producto")
        }
    }
}
