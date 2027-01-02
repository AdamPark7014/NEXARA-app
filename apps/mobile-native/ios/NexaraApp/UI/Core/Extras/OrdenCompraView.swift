import SwiftUI

/// Las órdenes de compra, los proveedores y lo que se está mandando. Solo para quien trae `procurement.manage`.
@MainActor
final class OrdenCompraModelo: ObservableObject {
    /// Trae el permiso y el servidor ya contestó: sin las dos, el bloque no sale.
    @Published private(set) var visible = false
    /// La carga falló y no hay nada de antes que enseñar: «Compras» lo dice y deja reintentar.
    @Published private(set) var falloAlCargar = false
    @Published private(set) var ordenes: [OrdenCompra] = []
    @Published private(set) var proveedores: [ProveedorCompra] = []
    /// El servidor ya contestó: sin eso, la fila de comparar no sale.
    @Published private(set) var comparacionesListas = false
    @Published private(set) var comparaciones: [ComparacionPrecios] = []
    @Published private(set) var requisiciones: [RequisicionCompra] = []
    @Published private(set) var comparacion: ComparacionDetalle?
    @Published private(set) var errorComparacion: String?
    @Published private(set) var enviando = false
    @Published var error: String?
    @Published var aviso: String?

    /// Elegir al proveedor crea la orden: solo quien aprueba compras.
    var aprueba: Bool { AlmacenReglas.apruebaCompras(SessionStore.shared.currentUser) }

    /// Si falla, Almacén se ve como siempre: esto es un extra.
    func cargar() async {
        guard AlmacenReglas.creaOrdenes(SessionStore.shared.currentUser) else { return }
        if falloAlCargar { falloAlCargar = false }
        let lista = Task { try await OrdenesCompraRepository.shared.ordenes() }
        let registrados = Task { try await OrdenesCompraRepository.shared.proveedores() }
        if let r = try? await (lista.value, registrados.value) {
            ordenes = r.0
            proveedores = r.1
            visible = true
        } else if !visible {
            // Con algo de antes se queda lo que ya se veía; sin nada, «Compras» dice que no cargó.
            falloAlCargar = true
        }
        // Aparte de las órdenes: si esto falla, crear una orden sigue sirviendo.
        let abiertas = Task { try await OrdenesCompraRepository.shared.comparaciones() }
        let pedidos = Task { try await OrdenesCompraRepository.shared.requisiciones() }
        if let c = try? await (abiertas.value, pedidos.value) {
            comparaciones = c.0
            requisiciones = c.1
            comparacionesListas = true
        }
    }

    func abrirComparacion(_ id: Int) async {
        if comparacion?.rfq?.id != id { comparacion = nil }
        errorComparacion = nil
        do {
            comparacion = try await OrdenesCompraRepository.shared.comparar(id)
        } catch {
            errorComparacion = error.toUserMessage(fallback: "No se pudieron cargar los precios")
        }
    }

    func crearComparacion(_ f: CompararPreciosReglas.Formulario) async -> ComparacionPrecios? {
        if let falta = CompararPreciosReglas.falta(f) {
            error = falta
            return nil
        }
        var nueva: ComparacionPrecios?
        let lista = await enviar(fallo: "No se pudo empezar la comparación. Lo que elegiste sigue aquí.") {
            nueva = try await OrdenesCompraRepository.shared.crearComparacion(CompararPreciosReglas.cuerpo(f))
            return nil
        }
        return lista ? nueva : nil
    }

    /// Uno por uno, como los pide el servidor. Si uno falla, los anteriores ya quedaron y lo escrito se conserva.
    func guardarPrecios(_ d: ComparacionDetalle, _ escrito: [Int: CompararPreciosReglas.Captura]) async -> Bool {
        guard let id = d.rfq?.id else { return false }
        if let problema = CompararPreciosReglas.problema(d, escrito) {
            error = problema
            return false
        }
        let listo = await enviar(fallo: "No se guardaron todos los precios. Lo que escribiste sigue aquí: vuelve a guardar.") {
            for precio in CompararPreciosReglas.porGuardar(d, escrito) {
                try await OrdenesCompraRepository.shared.ponerPrecio(id, linea: precio.linea, precio.cuerpo)
            }
            return nil
        }
        if let nueva = try? await OrdenesCompraRepository.shared.comparar(id) { comparacion = nueva }
        return listo
    }

    func comprarA(_ id: Int, proveedor: Int) async -> Bool {
        await enviar(fallo: "No se pudo crear la orden") {
            let o = try await OrdenesCompraRepository.shared.comprarA(id, proveedor: proveedor)
            return "\(o.poNumber ?? "Orden") creada con los precios de la comparación. Falta que la aprueben."
        }
    }

    func cancelarComparacion(_ id: Int) async -> Bool {
        await enviar(fallo: "No se pudo cancelar la comparación") {
            try await OrdenesCompraRepository.shared.cancelarComparacion(id)
            return "Comparación cancelada."
        }
    }

    /// `true` si se creó.
    func crear(_ f: OrdenCompraReglas.Formulario) async -> Bool {
        if let falta = OrdenCompraReglas.falta(f) {
            error = falta
            return false
        }
        return await enviar(fallo: "No se pudo crear la orden. Lo que escribiste sigue aquí.") {
            let hoy = NxFormat.apiDay(NxClock.now)
            let o = try await OrdenesCompraRepository.shared.crear(OrdenCompraReglas.cuerpo(f, hoy: hoy))
            return "\(o.poNumber ?? "Orden") creada. Falta que la aprueben."
        }
    }

    func guardarProveedor(nombre: String, rfc: String, nota: String, rfcAntes: String) async -> Bool {
        if let falta = OrdenCompraReglas.faltaProveedor(nombre: nombre, rfc: rfc, rfcAntes: rfcAntes) {
            error = falta
            return false
        }
        return await enviar(fallo: "No se pudo guardar el proveedor") {
            try await OrdenesCompraRepository.shared.guardarProveedor(
                OrdenCompraReglas.cuerpoProveedor(nombre: nombre, rfc: rfc, nota: nota)
            )
            return "«\(OrdenCompraReglas.limpio(nombre))» guardado."
        }
    }

    /// `accion` devuelve el aviso, o `nil` si no hace falta decir nada.
    private func enviar(fallo: String, _ accion: () async throws -> String?) async -> Bool {
        guard !enviando else { return false }
        enviando = true
        error = nil
        defer { enviando = false }
        do {
            if let texto = try await accion() { aviso = texto }
            await cargar()
            return true
        } catch {
            self.error = error.toUserMessage(fallback: fallo)
            await cargar()
            return false
        }
    }
}

/// El bloque de Almacén de quien compra: crear una orden, ver en qué van y los proveedores.
struct OrdenCompraFilas: View {
    private enum Hoja: Int, Identifiable {
        case nueva, ordenes, proveedores, comparar
        var id: Int { rawValue }
    }

    @ObservedObject var modelo: OrdenCompraModelo
    @State private var hoja: Hoja?

    private var cuantosProveedores: String {
        modelo.proveedores.count == 1 ? "1 registrado" : "\(modelo.proveedores.count) registrados"
    }

    var body: some View {
        VStack(spacing: 0) {
            NxFila(titulo: "Nueva orden de compra", subtitulo: "Con proveedor y precios", chevron: true, onClick: { abrir(.nueva) })
            NxInsetDivider()
            if !modelo.ordenes.isEmpty {
                NxFila(
                    titulo: "Órdenes de compra",
                    subtitulo: OrdenCompraReglas.resumen(modelo.ordenes),
                    chevron: true,
                    onClick: { abrir(.ordenes) }
                )
                NxInsetDivider()
            }
            if modelo.comparacionesListas {
                NxFila(
                    titulo: "Comparar proveedores",
                    subtitulo: CompararPreciosReglas.resumen(modelo.comparaciones),
                    chevron: true,
                    onClick: { abrir(.comparar) }
                )
                NxInsetDivider()
            }
            NxFila(titulo: "Proveedores", subtitulo: cuantosProveedores, chevron: true, onClick: { abrir(.proveedores) })
        }
        .sheet(item: $hoja) { cual in
            switch cual {
            case .nueva: HojaNuevaOrden(modelo: modelo) { hoja = nil }
            case .ordenes: HojaOrdenesCompra(ordenes: modelo.ordenes) { hoja = nil }
            case .proveedores: HojaProveedores(modelo: modelo) { hoja = nil }
            case .comparar: HojaComparaciones(modelo: modelo) { hoja = nil }
            }
        }
    }

    private func abrir(_ cual: Hoja) {
        modelo.error = nil
        hoja = cual
    }
}

private struct HojaNuevaOrden: View {
    @ObservedObject var modelo: OrdenCompraModelo
    let onCerrar: () -> Void

    @State private var f = OrdenCompraReglas.Formulario()
    @State private var preguntaSalir = false

    var body: some View {
        NxSheet(
            title: "Nueva orden de compra",
            actionLabel: "Crear orden",
            actionEnabled: !modelo.enviando && OrdenCompraReglas.falta(f) == nil,
            actionLoading: modelo.enviando,
            disabledReason: OrdenCompraReglas.falta(f),
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: f.sucio,
            onCancel: { if f.sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { if await modelo.crear(f) { onCerrar() } } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                proveedor
                ForEach($f.renglones) { $renglon in
                    campos($renglon)
                }
                if f.renglones.count < OrdenCompraReglas.maxRenglones {
                    NxTextButton("Otro artículo") { f.agregarRenglon() }
                }
                NxFechaCampo(label: "¿Cuándo llega? (opcional)", value: $f.llega, fondoEtiqueta: NxColors.elevada)
                CampoDelineado(etiqueta: "¿Para qué obra o trabajo? (opcional)", texto: $f.paraQue, habilitado: !modelo.enviando, maxLargo: 200)
                NxFormChips(
                    opciones: [NxOpcion(id: true, titulo: "Con IVA 16 %"), NxOpcion(id: false, titulo: "Sin IVA")],
                    seleccion: f.conIva,
                    habilitado: !modelo.enviando
                ) { f.conIva = $0 }
                VStack(spacing: 4) {
                    if f.conIva {
                        renglonDeTotal("Subtotal", OrdenCompraReglas.subtotal(f))
                        renglonDeTotal("IVA 16 %", OrdenCompraReglas.iva(f))
                    }
                    renglonDeTotal("Total", OrdenCompraReglas.total(f), fuerte: true)
                }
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

    @ViewBuilder
    private var proveedor: some View {
        CampoDelineado(etiqueta: "Proveedor", texto: $f.proveedor, habilitado: !modelo.enviando, maxLargo: 255)
        let sugeridos = OrdenCompraReglas.sugerencias(modelo.proveedores, f.proveedor)
        if !sugeridos.isEmpty {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: NxSpacing.s) {
                    ForEach(sugeridos, id: \.self) { nombre in
                        NxTextButton(nombre) { f.proveedor = nombre }
                    }
                }
            }
        }
        if OrdenCompraReglas.esNuevo(modelo.proveedores, f.proveedor) {
            Text("Es un proveedor nuevo: se da de alta con la orden.")
                .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                .foregroundStyle(NxColors.muted)
        }
    }

    private func renglonDeTotal(_ que: String, _ monto: Double, fuerte: Bool = false) -> some View {
        HStack {
            Text(que)
            Spacer()
            Text(NxFormat.mxn(monto)).monospacedDigit()
        }
        .font(NxFont.texto(fuerte ? 17 : 15, weight: fuerte ? .semibold : .regular, relativeTo: fuerte ? .headline : .subheadline))
        .foregroundStyle(fuerte ? NxColors.fg : NxColors.muted)
        .accessibilityElement(children: .combine)
    }

    private func campos(_ renglon: Binding<OrdenCompraReglas.Renglon>) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            CampoDelineado(etiqueta: "Artículo", texto: renglon.articulo, habilitado: !modelo.enviando, maxLargo: 300)
            HStack(alignment: .center, spacing: NxSpacing.s) {
                CampoDelineado(
                    etiqueta: "Cant.",
                    texto: renglon.cantidad,
                    teclado: .decimalPad,
                    habilitado: !modelo.enviando,
                    maxLargo: 9
                )
                .frame(width: 88)
                CampoDelineado(
                    etiqueta: "Precio sin IVA, c/u",
                    texto: renglon.precio,
                    teclado: .decimalPad,
                    habilitado: !modelo.enviando,
                    maxLargo: 14
                )
                if f.renglones.count > 1 {
                    let clave = renglon.wrappedValue.clave
                    Button { f.quitarRenglon(clave) } label: {
                        Image(systemName: "xmark")
                            .foregroundStyle(NxColors.muted)
                            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                            .contentShape(Rectangle())
                    }
                    .accessibilityLabel("Quitar artículo")
                    .disabled(modelo.enviando)
                }
            }
        }
    }
}

private struct HojaOrdenesCompra: View {
    let ordenes: [OrdenCompra]
    let onCerrar: () -> Void

    var body: some View {
        NxSheet(title: "Órdenes de compra", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ForEach(ordenes) { FichaDeOrden(orden: $0) }
            }
        }
    }
}

private struct FichaDeOrden: View {
    let orden: OrdenCompra

    private var total: String {
        guard let valor = orden.totalAmount?.value else { return "" }
        let moneda = orden.currency ?? "MXN"
        return moneda == "MXN" ? NxFormat.mxn(valor) : "\(NxFormat.mxn(valor)) \(moneda)"
    }

    private var partidas: String { OrdenCompraReglas.partidas(orden.items ?? []) }

    var body: some View {
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                Text(orden.supplier?.name ?? "Proveedor")
                    .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                    .foregroundStyle(NxColors.fg)
                Text([orden.poNumber ?? "", total].filter { !$0.isEmpty }.joined(separator: " · "))
                    .font(NxFont.texto(12, weight: .regular, relativeTo: .caption))
                    .foregroundStyle(NxColors.muted)
                Text(partidas)
                    .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                    .foregroundStyle(NxColors.fg)
                if let llega = orden.expectedDate {
                    Text("Llega el \(NxFormat.fechaLegible(String(llega.prefix(10))))")
                        .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                        .foregroundStyle(NxColors.muted)
                }
                NxStatusChip(text: OrdenCompraReglas.estado(orden.status), tone: tonoDeCompra(OrdenCompraReglas.tono(orden.status)))
            }
        }
    }
}

private struct HojaProveedores: View {
    private enum Ficha: Identifiable {
        case nuevo
        case corregir(ProveedorCompra)
        var id: Int {
            switch self {
            case .nuevo: return 0
            case .corregir(let p): return p.id
            }
        }
    }

    @ObservedObject var modelo: OrdenCompraModelo
    let onCerrar: () -> Void

    @StateObject private var convenios = ConvenioModelo()
    @State private var ficha: Ficha?

    var body: some View {
        NxSheet(title: "Proveedores", cancelLabel: "Cerrar", size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxTextButton("Nuevo proveedor") { abrir(.nuevo) }
                if !modelo.proveedores.isEmpty {
                    NxFormGroup {
                        ForEach(modelo.proveedores) { p in
                            if p.id != modelo.proveedores.first?.id { NxInsetDivider() }
                            NxFila(titulo: p.name ?? "", subtitulo: detalle(p), chevron: true, onClick: { abrir(.corregir(p)) })
                        }
                    }
                }
            }
        }
        .sheet(item: $ficha) { cual in
            switch cual {
            case .nuevo: HojaProveedor(modelo: modelo, convenios: convenios, proveedor: nil) { ficha = nil }
            case .corregir(let p): HojaProveedor(modelo: modelo, convenios: convenios, proveedor: p) { ficha = nil }
            }
        }
        .task { await convenios.cargarLista() }
    }

    private func detalle(_ p: ProveedorCompra) -> String {
        convenios.convenios[p.id].map(ConvenioReglas.resumen) ?? p.rfc ?? "Sin RFC"
    }

    private func abrir(_ cual: Ficha) {
        modelo.error = nil
        ficha = cual
    }
}

private struct HojaProveedor: View {
    @ObservedObject var modelo: OrdenCompraModelo
    @ObservedObject var convenios: ConvenioModelo
    let proveedor: ProveedorCompra?
    let onCerrar: () -> Void

    @State private var nombre: String
    @State private var rfc: String
    @State private var nota: String
    @State private var preguntaSalir = false
    @State private var condiciones = false

    init(modelo: OrdenCompraModelo, convenios: ConvenioModelo, proveedor: ProveedorCompra?, onCerrar: @escaping () -> Void) {
        self.modelo = modelo
        self.convenios = convenios
        self.proveedor = proveedor
        self.onCerrar = onCerrar
        _nombre = State(initialValue: proveedor?.name ?? "")
        _rfc = State(initialValue: proveedor?.rfc ?? "")
        _nota = State(initialValue: proveedor?.description ?? "")
    }

    private func guardar() async {
        let listo = await modelo.guardarProveedor(nombre: nombre, rfc: rfc, nota: nota, rfcAntes: proveedor?.rfc ?? "")
        if listo { onCerrar() }
    }

    private var sucio: Bool {
        nombre != (proveedor?.name ?? "") || rfc != (proveedor?.rfc ?? "") || nota != (proveedor?.description ?? "")
    }

    var body: some View {
        NxSheet(
            title: proveedor?.name ?? "Nuevo proveedor",
            actionLabel: "Guardar",
            actionEnabled: sucio && !modelo.enviando,
            actionLoading: modelo.enviando,
            size: .alta,
            dismissDisabled: modelo.enviando,
            swipeDisabled: sucio,
            onCancel: { if sucio { preguntaSalir = true } else { onCerrar() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                ErrorEnHoja(texto: modelo.error)
                // El servidor lo reconoce por el nombre: cambiarlo daría de alta a otro.
                if proveedor == nil {
                    CampoDelineado(etiqueta: "Nombre o razón social", texto: $nombre, habilitado: !modelo.enviando, maxLargo: 255)
                }
                CampoDelineado(etiqueta: "RFC (opcional)", texto: $rfc, habilitado: !modelo.enviando, maxLargo: 13)
                CampoDelineado(
                    etiqueta: "Qué vende o cómo contactarlo (opcional)",
                    texto: $nota,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.enviando,
                    maxLargo: 1000
                )
                if let proveedor {
                    NxFormGroup {
                        NxFila(
                            titulo: "Condiciones y precios por volumen",
                            subtitulo: convenios.convenios[proveedor.id].map(ConvenioReglas.resumen)
                                ?? "Crédito, descuento y tiempo de entrega",
                            chevron: true,
                            onClick: { condiciones = true }
                        )
                    }
                }
            }
        }
        .onChange(of: nombre + rfc) { _, _ in modelo.error = nil }
        .sheet(isPresented: $condiciones) {
            if let proveedor { HojaConvenio(modelo: convenios, proveedor: proveedor) { condiciones = false } }
        }
        .alert("¿Salir sin guardar?", isPresented: $preguntaSalir) {
            Button("Salir", role: .destructive) { onCerrar() }
            Button("Seguir", role: .cancel) {}
        } message: {
            Text("Se pierde lo que escribiste.")
        }
    }
}
