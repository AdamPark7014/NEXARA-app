import SwiftUI

/// Almacén (`/erp/almacen`) en iPhone — Android `AlmacenScreen`.
///
/// Cada quien ve lo suyo (`AlmacenReglas.Perfil`):
/// - **Dirección**: sin escáner. Existencias, bajo mínimo y movimientos con quién los hizo.
/// - **Quien opera (`stock.manage`)**: arriba el escáner (`EscanerDeAlmacen`) para
///   buscar un producto, darlo de alta y registrar entradas o salidas; debajo, lo mismo
///   que dirección.
/// - **Los demás**: consulta de existencias, sin escáner.
///
/// La pregunta en campo es «¿alcanza o hay que pedir?», así que la pantalla
/// **abre en lo que está bajo mínimo** —la lista de compras— y el inventario
/// completo queda en el otro filtro. El costo no sale: en el bolsillo no se
/// decide un precio, y sí se enseña delante de un cliente.
///
/// Es un `ScrollView` de tarjetas (nada de `List`: sus filas recortan la sombra de la tarjeta y
/// dejaban franjas rectas detrás de las esquinas redondeadas). Un solo resumen arriba —el filtro
/// «Bajo mínimo 3»— y en cada fila solo el dato: «Quedan 2 · mínimo 5 · Bodega central».
struct AlmacenView: View {
    @ObservedObject private var session = SessionStore.shared

    /// «Pedir» desde lo que está bajo el mínimo: el formulario ya lleno.
    private struct PorPedir: Identifiable {
        let id = UUID()
        let formulario: PedirCompraReglas.Formulario
    }

    /// «Entrada» o «Salida» sin leer etiqueta: la lista para elegir el artículo.
    private struct PorElegir: Identifiable {
        let sale: Bool
        var id: Int { sale ? 1 : 0 }
    }

    @StateObject private var compras = PedirCompraModelo()
    @StateObject private var conteo = ConteoAlmacenModelo()
    @StateObject private var porRecibir = PorRecibirModelo()
    @StateObject private var ordenes = OrdenCompraModelo()
    @State private var porPedir: PorPedir?
    @State private var porElegir: PorElegir?
    @State private var estado = CoreExtrasEstado<AlmacenConsulta>()
    @State private var movimientos = CoreExtrasEstado<[MovimientoDeAlmacen]>()
    @State private var vista: AlmacenReglas.Vista = .bajoMinimo
    @State private var consulta = ""
    /// «Borrar para siempre» (solo nivel alto): la existencia por confirmar y el resultado.
    @State private var porBorrar: StockNivel?
    /// Lo que se toca en la lista: hoja en el iPhone, panel derecho en el iPad acostado.
    @State private var abierto: AbiertoEnAlmacen?
    /// Con la primera lectura se decide en qué pestaña abre; después manda la persona.
    @State private var vistaElegida = false
    @State private var nuevoArticulo = false
    @State private var verLotes = false
    @State private var verMaterial = false
    @State private var verAlmacenes = false
    @State private var avisoBorrado: String?
    @State private var falloAlBorrar = false
    @State private var borrando = false

    @State private var masAbierto = false
    /// Un pedido de material esperaba respuesta y aquí no se notaba. Sin permiso o sin señal, el renglón no sale.
    @State private var materialAbierto: [SolicitudMaterial] = []

    private func cargarMaterial() async {
        guard opera, let filas = try? await MaterialRepository.shared.deTodos(soloAbiertas: true) else { return }
        materialAbierto = filas
    }

    private var perfil: AlmacenReglas.Perfil { AlmacenReglas.perfil(de: session.currentUser) }
    private var opera: Bool { AlmacenReglas.muestraEscaner(perfil) }

    /// Lo escrito ya sale en la lista: no hace falta buscarlo como código.
    private func yaEsta(_ texto: String) -> Bool {
        if vista == .movimientos {
            return !AlmacenReglas.buscarMovimientos(movimientos.datos ?? [], consulta: texto).isEmpty
        }
        if !visibles.isEmpty { return true }
        guard !Self.filtrar(estado.datos?.niveles ?? [], texto).isEmpty else { return false }
        // Existe, pero no está bajo mínimo: se abre en Inventario con lo mismo escrito.
        cambiarVista(.todo)
        consulta = texto
        return true
    }

    private var visibles: [StockNivel] {
        guard let datos = estado.datos else { return [] }
        let base: [StockNivel]
        switch vista {
        case .bajoMinimo:
            // Primero lo agotado, después lo más cerca del mínimo.
            base = datos.bajoMinimo.sorted { a, b in
                if a.agotado != b.agotado { return a.agotado }
                let pa = a.progreso ?? 1
                let pb = b.progreso ?? 1
                if pa != pb { return pa < pb }
                return a.titulo.lowercased() < b.titulo.lowercased()
            }
        case .todo, .movimientos:
            base = datos.niveles.sorted { a, b in
                let ta = a.titulo.lowercased()
                let tb = b.titulo.lowercased()
                if ta != tb { return ta < tb }
                return a.ubicacionTexto.lowercased() < b.ubicacionTexto.lowercased()
            }
        }
        return Self.filtrar(base, consulta)
    }

    private static func filtrar(_ niveles: [StockNivel], _ consulta: String) -> [StockNivel] {
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return niveles }
        return niveles.filter { nivel in
            [nivel.product?.name, nivel.product?.sku, nivel.warehouse?.name, nivel.warehouse?.code]
                .compactMap { $0?.lowercased() }
                .contains { $0.contains(q) }
        }
    }

    /// Cuántos de lo que está bajo mínimo ya se acabaron.
    private var agotados: Int {
        estado.datos?.bajoMinimo.filter(\.agotado).count ?? 0
    }

    /// Sin leer todavía no se sabe en cuál abre: ninguna va marcada, y así no brinca de «Bajo mínimo» a «Inventario».
    private var vistaSeleccionada: Binding<AlmacenReglas.Vista?> {
        Binding(
            get: { vistaElegida ? vista : nil },
            set: { nueva in
                if let nueva { cambiarVista(nueva) }
            }
        )
    }

    /// Christian, Getzemani y Adam. El servidor lo vuelve a revisar.
    private var puedeBorrar: Bool { CoreOrg.puedeBorrarDefinitivo(session.currentUser?.email) }

    private var corrigeArticulos: Bool { AlmacenReglas.corrigeArticulos(session.currentUser) }

    private var pestanas: [NxUnderlineTab<AlmacenReglas.Vista?>] {
        // Lo que está por acabarse se ve sin entrar a la pestaña.
        let faltan = conteo(de: .bajoMinimo) ?? 0
        return AlmacenReglas.vistas(perfil).map { (v: AlmacenReglas.Vista) -> NxUnderlineTab<AlmacenReglas.Vista?> in
            let conCuenta = v == .bajoMinimo && faltan > 0
            let titulo: String = conCuenta ? "\(v.etiqueta) \(faltan)" : v.etiqueta
            let clave: AlmacenReglas.Vista? = v
            return NxUnderlineTab<AlmacenReglas.Vista?>(id: clave, title: titulo)
        }
    }

    var body: some View {
        // Ronda 3 (19-12-2026): receta de módulo compacto: título grande con la tinta del módulo y las pestañas FIJAS bajo la
        // barra (`nxEncabezadoFijo`), no apiladas sobre el scroll (que dejaría el título grande sin encogerse).
        Group {
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                    // El escáner es una tarjeta más, arriba de todo (Android `item(key = "escaner")`).
                    if AlmacenReglas.muestraEscaner(perfil) {
                        EscanerDeAlmacen(texto: $consulta, yaEsta: yaEsta, onMovimiento: { Task { await recargarTodo() } })
                        // Lo de todos los días, a un toque y sin etiqueta que leer (Android `item(key = "entrada-salida")`).
                        BotonesEntradaSalida(
                            habilitado: estado.datos != nil,
                            onEntrada: { porElegir = PorElegir(sale: false) },
                            onSalida: { porElegir = PorElegir(sale: true) }
                        )
                    }

                    // Quien opera el almacén busca y revisa todo el día; pedir, comprar y administrar van juntos en un
                    // renglón que se abre aquí mismo.
                    if opera, vista != .movimientos { materialEnEspera }
                    if opera, vista != .movimientos { acciones }

                    if porRecibir.visible {
                        PorRecibirBloque(modelo: porRecibir) { Task { await recargarTodo() } }
                    }

                    if let aviso = compras.aviso {
                        MoreAvisoHecho(mensaje: aviso) { compras.aviso = nil }
                    }
                    if let aviso = ordenes.aviso {
                        MoreAvisoHecho(mensaje: aviso) { ordenes.aviso = nil }
                    }
                    if let aviso = conteo.aviso {
                        MoreAvisoHecho(mensaje: aviso) { conteo.aviso = nil }
                    }
                    if let aviso = avisoBorrado {
                        MoreAvisoHecho(mensaje: aviso, fallo: falloAlBorrar) { avisoBorrado = nil; falloAlBorrar = false }
                    }

                    if vista == .movimientos {
                        seccionMovimientos
                    } else {
                        if let aviso = estado.avisoDesactualizado {
                            MoreAvisoDesactualizado(mensaje: aviso) { estado.avisoDesactualizado = nil }
                        }

                        if estado.mostrandoEsqueleto {
                            NxSkeletonList(itemCount: 6, itemHeight: 72)
                        }

                        if let error = estado.error, !estado.hayDatos {
                            NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                        }

                        if let datos = estado.datos {
                            contenido(datos)
                        }
                    }
                    // Primero lo que falta y luego qué hacer: estas filas iban arriba y dejaban la lista del módulo fuera de la vista.
                    // También en «Inventario»: quien no tiene nada bajo mínimo no encontraba cómo pedir ni comprar.
                    if vista == .bajoMinimo || vista == .todo { comprasYConteo }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.listGap)
                .padding(.bottom, NxSpacing.screenH)
            }
            // El teclado de la cantidad (decimal) no trae «Listo»: se baja al deslizar.
            .scrollDismissesKeyboard(.interactively)
            .nxRecargable {
                await recargarTodo()
                await compras.cargar()
                await porRecibir.cargar()
                await ordenes.cargar()
            }
        }
        // Cabecera fija: solo las pestañas (vistas). La cuenta de cada una va en su encabezado.
        .nxEncabezadoFijo {
            NxUnderlineTabs(tabs: pestanas, selection: vistaSeleccionada)
        }
        .nxScreenBackground()
        .navigationDestination(isPresented: $verMaterial) {
            HerramientasView(soloMaterial: true)
                .nxBrandNavBar(title: "Material", modulo: CoreExtraModule.herramientas.rawValue)
        }
        .task { if !estado.hayDatos { await cargar() } }
        .task {
            await compras.cargar()
        }
        .task { await conteo.cargar() }
        .task { await porRecibir.cargar() }
        .task { await ordenes.cargar() }
        // Al abrir y al volver de Material: lo que se acaba de aprobar ya no espera.
        .task(id: verMaterial) { if !verMaterial { await cargarMaterial() } }
        .sheet(item: $porPedir) { pedido in
            HojaPedirCompra(modelo: compras, inicial: pedido.formulario) {
                porPedir = nil
                // Lo recién pedido pasa a «Ya pedido».
                Task { await conteo.cargar() }
            }
        }
        .nxAbrirPrimero(vista == .todo && AlmacenReglas.muestraEscaner(perfil) ? visibles.first?.id : nil) { id in
            abierto = visibles.first { $0.id == id }.map(AbiertoEnAlmacen.existencia)
        }
        .nxHojaODetalle(
            item: $abierto,
            id: { $0.id },
            activo: abreRenglones,
            vacio: "Elige un producto o un movimiento", "Aquí ves su detalle sin perder la lista."
        ) { cual in
            detalle(cual)
        }
        .sheet(isPresented: $verLotes) {
            HojaLotes(registra: AlmacenReglas.muestraEscaner(perfil), onCerrar: { verLotes = false })
        }
        .sheet(isPresented: $verAlmacenes) {
            HojaAlmacenes(onCambio: { Task { await recargarTodo() } }, onCerrar: { verAlmacenes = false })
        }
        .sheet(isPresented: $nuevoArticulo) {
            HojaArticulo(productId: nil) { aviso in
                falloAlBorrar = false
                avisoBorrado = aviso
                Task { await recargarTodo() }
            }
        }
        .sheet(item: $porElegir) { cual in
            HojaElegirArticulo(
                sale: cual.sale,
                niveles: estado.datos?.niveles ?? [],
                daDeAlta: corrigeArticulos,
                onHecho: { aviso in
                    porElegir = nil
                    avisarDeAlmacen(aviso)
                },
                onAlta: { aviso in avisarDeAlmacen(aviso) },
                onCerrar: { porElegir = nil }
            )
        }
        .alert(
            "¿Borrar para siempre?",
            isPresented: Binding(get: { porBorrar != nil }, set: { if !$0 { porBorrar = nil } }),
            presenting: porBorrar
        ) { nivel in
            Button("Borrar", role: .destructive) { Task { await borrar(nivel) } }
            Button("Cancelar", role: .cancel) { porBorrar = nil }
        } message: { nivel in
            Text("«\(nivel.titulo)» desaparece del almacén con sus existencias y todos sus movimientos. No se puede deshacer.")
        }
    }

    /// Algo cambió en el almacén desde una hoja: se dice arriba y se vuelve a leer.
    private func avisarDeAlmacen(_ aviso: String) {
        falloAlBorrar = false
        avisoBorrado = aviso
        Task { await recargarTodo() }
    }

    /// Sin renglones que abrir, la lista usa todo el ancho del iPad.
    private var abreRenglones: Bool {
        switch vista {
        case .bajoMinimo: return false
        case .todo: return estado.datos?.niveles.isEmpty != true
        case .movimientos: return movimientos.datos?.isEmpty != true
        }
    }

    @ViewBuilder
    private func detalle(_ cual: AbiertoEnAlmacen) -> some View {
        switch cual {
        case .existencia(let nivel):
            HojaMinimo(
                nivel: nivel,
                corrige: corrigeArticulos,
                opera: AlmacenReglas.muestraEscaner(perfil),
                pide: perfil == .consulta,
                onGuardado: { aviso in
                    cerrar(cual)
                    falloAlBorrar = false
                    avisoBorrado = aviso
                    Task { await recargarTodo() }
                },
                onCerrar: { cerrar(cual) }
            )
        case .movimiento(let movimiento):
            HojaDeMovimientoHecho(
                movimiento: movimiento,
                opera: AlmacenReglas.muestraEscaner(perfil),
                onHecho: { aviso in
                    cerrar(cual)
                    falloAlBorrar = false
                    avisoBorrado = aviso
                    Task { await cargarMovimientos() }
                },
                onCerrar: { cerrar(cual) }
            )
        }
    }

    /// Si mientras guardaba se abrió otro renglón, ese se queda.
    private func cerrar(_ cual: AbiertoEnAlmacen) {
        if abierto?.id == cual.id { abierto = nil }
    }

    private func pedir(_ faltantes: [FaltanteAlmacen]) {
        compras.error = nil
        porPedir = PorPedir(formulario: ResumenAlmacenReglas.formulario(faltantes))
    }

    private func borrar(_ nivel: StockNivel) async {
        porBorrar = nil
        guard let productId = nivel.product?.id, productId > 0, !borrando else { return }
        borrando = true
        defer { borrando = false }
        do {
            falloAlBorrar = false
            avisoBorrado = try await CoreExtrasRepository.shared.borrarArticulo(productId: productId)
            await cargar()
        } catch {
            falloAlBorrar = true
            avisoBorrado = error.toUserMessage(fallback: "No se pudo borrar el artículo")
        }
    }

    private func conteo(de opcion: AlmacenReglas.Vista) -> Int? {
        switch opcion {
        case .bajoMinimo: return estado.datos?.bajoMinimo.count
        case .todo: return estado.datos?.niveles.count
        case .movimientos: return movimientos.datos?.count
        }
    }

    /// La búsqueda es de la pestaña en que se escribió: en otra lista no significa nada.
    private func cambiarVista(_ nueva: AlmacenReglas.Vista) {
        if nueva != vista { consulta = "" }
        vistaElegida = true
        vista = nueva
    }

    @ViewBuilder
    private func contenido(_ datos: AlmacenConsulta) -> some View {
        let faltantes = vista == .bajoMinimo ? conteo.resumen?.bajoMinimo : nil
        if !opera, vista == .todo || (faltantes?.count ?? datos.bajoMinimo.count) > 6 {
            NxSearchField(text: $consulta, placeholder: "Buscar por producto, clave o almacén")
        }
        // Pedir va arriba y no después de todo el inventario. Con compras son cinco renglones: se pliegan, o el inventario no se ve.
        if !opera, vista == .todo, compras.puedePedir || ordenes.visible {
            pedirYComprar
        }

        let filas = visibles
        let porComprar = faltantes.map { ResumenAlmacenReglas.filtrar($0, consulta: consulta) }
        if let porComprar, !porComprar.isEmpty {
            FaltantesDeAlmacen(filas: porComprar, puedePedir: compras.puedePedir, onPedir: pedir)
        } else if porComprar != nil || filas.isEmpty {
            vacio(total: datos.niveles.count)
        } else {
            // Tocar un producto abre su ficha; quien opera el almacén, además, lo mueve, lo aparta y cambia su mínimo.
            let conMinimo = AlmacenReglas.muestraEscaner(perfil)
            // La cuenta va en el encabezado (una sola vez) y debajo, el orden.
            MoreCabecera(
                titulo: AlmacenReglas.tituloLista(vista, total: filas.count),
                subtitulo: conMinimo && vista == .todo
                    ? "Toca un producto para darle entrada o salida, apartarlo o cambiar su mínimo."
                    : AlmacenReglas.subtituloLista(vista, agotados: vista == .bajoMinimo ? agotados : 0)
            )
            // «Borrar para siempre» solo para nivel alto y solo en «Inventario», no en la lista de compras.
            let conBorrar = puedeBorrar && vista == .todo
            NxAgrupadaLista(filas) { nivel in
                FilaDeExistencia(
                    nivel: nivel,
                    onBorrar: conBorrar && (nivel.product?.id ?? 0) > 0 ? { porBorrar = nivel } : nil,
                    onAbrir: nivel.id > 0 ? { abierto = .existencia(nivel) } : nil,
                    avisaSinMinimo: conMinimo
                )
                .nxRenglonAbierto(nivel.id)
            }
        }
    }

    /// Lo que se pide y se compra, el conteo que toca y cuánto vale lo que hay.
    @ViewBuilder
    private var comprasYConteo: some View {
        // Lo que se pide, se asigna o se compra: una sola lista, no una tarjeta por renglón. El material vive junto a
        // Herramientas.
        if !opera {
            NxFormGroup {
                // Aquí no opera el almacén: asignar y entregar no le toca.
                NxFila(titulo: "Material para el personal", subtitulo: "Pedir y comprobar", chevron: true, onClick: {
                    verMaterial = true
                })
                if vista == .todo {
                    NxInsetDivider()
                    NxFila(titulo: "Lotes y caducidad", chevron: true, onClick: { verLotes = true })
                } else if compras.puedePedir {
                    NxInsetDivider()
                    PedirCompraFilas(modelo: compras)
                }
                if ordenes.visible, vista != .todo {
                    NxInsetDivider()
                    OrdenCompraFilas(modelo: ordenes)
                }
            }
        }

        if let resumen = conteo.resumen, let aviso = ResumenAlmacenReglas.avisoDeConteo(resumen) {
            ConteoBloque(modelo: conteo, resumen: resumen, aviso: aviso, niveles: estado.datos?.niveles ?? []) {
                Task { await cargar() }
            }
        }
        if let resumen = conteo.resumen, let total = resumen.valor?.total, ResumenAlmacenReglas.seSabeElValor(resumen) {
            NxFormGroup {
                NxFila(
                    titulo: "Valor del inventario",
                    subtitulo: ResumenAlmacenReglas.detalleDelValor(resumen),
                    trailing: {
                        NxDinero.texto(
                            Dinero.pesos(Dinero.deApi(total)),
                            fuente: .system(size: 15, weight: .bold),
                            centavos: .system(size: 12, weight: .bold)
                        )
                        .foregroundStyle(NxColors.fg)
                    }
                )
            }
        }
    }

    /// Lo que espera al almacén: entregar lo apartado y aprobar lo pedido.
    @ViewBuilder
    private var materialEnEspera: some View {
        let entregar = MaterialReglas.porEntregar(materialAbierto)
        let aprobar = MaterialReglas.porAprobar(materialAbierto, miId: session.currentUser.flatMap { Int($0.id) })
        if entregar != nil || aprobar != nil {
            NxFormGroup {
                if let entregar {
                    NxFila(titulo: entregar.titulo, subtitulo: entregar.quienes, chevron: true, onClick: { verMaterial = true })
                }
                if entregar != nil, aprobar != nil { NxInsetDivider() }
                if let aprobar {
                    NxFila(titulo: aprobar.titulo, subtitulo: aprobar.quienes, chevron: true, onClick: { verMaterial = true })
                }
            }
        }
    }

    private var acciones: some View {
        NxFormGroup {
            renglonPlegable("Pedir, comprar y más", "Material, compras y lotes")
            if masAbierto { filasDeAcciones }
        }
    }

    private func renglonPlegable(_ titulo: String, _ subtitulo: String) -> some View {
        NxFila(
            titulo: titulo,
            subtitulo: masAbierto ? nil : subtitulo,
            onClick: { withAnimation(.snappy) { masAbierto.toggle() } },
            trailing: {
                Image(systemName: masAbierto ? "chevron.up" : "chevron.down")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        )
    }

    /// De quien consulta: sin compras son dos renglones a la vista; con compras, uno que se abre aquí mismo.
    @ViewBuilder
    private var pedirYComprar: some View {
        NxFormGroup {
            if ordenes.visible {
                renglonPlegable(compras.puedePedir ? "Pedir y comprar" : "Comprar", "Órdenes y proveedores")
                if masAbierto {
                    if compras.puedePedir {
                        NxInsetDivider()
                        PedirCompraFilas(modelo: compras)
                    }
                    NxInsetDivider()
                    OrdenCompraFilas(modelo: ordenes)
                }
            } else {
                PedirCompraFilas(modelo: compras)
            }
        }
    }

    @ViewBuilder
    private var filasDeAcciones: some View {
        NxInsetDivider()
        NxFila(titulo: "Material para el personal", subtitulo: "Pedir, asignar, entregar y comprobar", chevron: true, onClick: {
            verMaterial = true
        })
        if compras.puedePedir {
            NxInsetDivider()
            PedirCompraFilas(modelo: compras)
        }
        if corrigeArticulos {
            NxInsetDivider()
            NxFila(titulo: "Nuevo artículo", chevron: true, onClick: { nuevoArticulo = true })
        }
        NxInsetDivider()
        NxFila(titulo: "Lotes y caducidad", chevron: true, onClick: { verLotes = true })
        if AlmacenReglas.administraAlmacenes(session.currentUser) {
            NxInsetDivider()
            NxFila(titulo: "Almacenes", chevron: true, onClick: { verAlmacenes = true })
        }
        if ordenes.visible {
            NxInsetDivider()
            OrdenCompraFilas(modelo: ordenes)
        }
    }

    @ViewBuilder
    private func vacio(total: Int) -> some View {
        if !consulta.trimmingCharacters(in: .whitespaces).isEmpty {
            NxEmptyState(
                title: "Sin coincidencias",
                subtitle: "Ningún producto coincide con «\(consulta)».",
                systemImage: "magnifyingglass",
                actionLabel: "Limpiar búsqueda",
                onAction: { consulta = "" }
            )
        } else if vista == .bajoMinimo && total > 0 {
            // Es buena noticia, no una pantalla vacía: un renglón, y debajo lo que se pide y se compra. Sin mínimos puestos no es
            // buena noticia: se dice, para que no parezca que todo alcanza.
            let nada = AlmacenReglas.nadaBajoMinimo(perfil, hayMinimos: AlmacenReglas.hayMinimos(estado.datos?.niveles ?? []))
            NxFormGroup {
                NxFila(
                    titulo: nada.titulo,
                    subtitulo: nada.explicacion,
                    chevron: true,
                    onClick: { cambiarVista(.todo) }
                )
            }
        } else {
            NxEmptyState(
                title: "Sin existencias",
                subtitle: AlmacenReglas.vacioExistencias(perfil),
                systemImage: "shippingbox"
            )
        }
    }

    // MARK: Movimientos

    /// Qué se movió y quién lo hizo. Lista aparte: si falla, las existencias siguen ahí.
    @ViewBuilder
    private var seccionMovimientos: some View {
        if let aviso = movimientos.avisoDesactualizado {
            MoreAvisoDesactualizado(mensaje: aviso) { movimientos.avisoDesactualizado = nil }
        }
        if movimientos.mostrandoEsqueleto {
            NxSkeletonList(itemCount: 6, itemHeight: 72)
        }
        if let error = movimientos.error, !movimientos.hayDatos {
            NxErrorBlock(message: error, onRetry: { Task { await cargarMovimientos() } })
        }
        if let lista = movimientos.datos {
            if !opera, lista.count > 6 {
                NxSearchField(text: $consulta, placeholder: "Buscar por producto, persona o almacén")
            }
            let filas = AlmacenReglas.buscarMovimientos(lista, consulta: consulta)
            if lista.isEmpty {
                NxEmptyState(
                    title: "Sin movimientos",
                    subtitle: AlmacenReglas.vacioMovimientos(perfil),
                    systemImage: "arrow.left.arrow.right"
                )
            } else if filas.isEmpty {
                NxEmptyState(
                    title: "Sin coincidencias",
                    subtitle: "Ningún movimiento coincide con «\(consulta)».",
                    systemImage: "magnifyingglass",
                    actionLabel: "Limpiar búsqueda",
                    onAction: { consulta = "" }
                )
            } else {
                MoreCabecera(
                    titulo: AlmacenReglas.tituloLista(.movimientos, total: filas.count),
                    subtitulo: AlmacenReglas.subtituloLista(.movimientos, agotados: 0)
                )
                NxAgrupadaLista(filas) { fila in
                    FilaDeMovimiento(movimiento: fila, onAbrir: { abierto = .movimiento(fila) })
                        .nxRenglonAbierto(-fila.id)
                }
            }
        }
    }

    // MARK: Datos

    private func recargarTodo() async {
        await cargar()
        await conteo.cargar()
    }

    private func cargar() async {
        estado.empezar()
        do {
            let leido = try await CoreExtrasRepository.shared.almacen()
            if !vistaElegida {
                vistaElegida = true
                vista = AlmacenReglas.vistaInicial(bajoMinimo: leido.bajoMinimo.count, existencias: leido.niveles.count)
            }
            estado.exito(leido)
        } catch {
            estado.fallo(error.toUserMessage(fallback: "No se pudo cargar el almacén"))
        }
        if AlmacenReglas.vistas(perfil).contains(.movimientos) {
            await cargarMovimientos()
        }
    }

    private func cargarMovimientos() async {
        movimientos.empezar()
        do {
            movimientos.exito(try await CoreExtrasRepository.shared.movimientosAlmacen())
        } catch {
            movimientos.fallo(error.toUserMessage(fallback: "No se pudieron cargar los movimientos"))
        }
    }
}

/// Lo abierto desde la lista. El movimiento lleva su número en negativo: puede ser el mismo de una existencia.
private enum AbiertoEnAlmacen: Identifiable, Hashable {
    case existencia(StockNivel)
    case movimiento(MovimientoDeAlmacen)

    var id: Int {
        switch self {
        case .existencia(let nivel): return nivel.id
        case .movimiento(let movimiento): return -movimiento.id
        }
    }
}

/// Una existencia en dos renglones —el nombre y «Quedan 2 · mínimo 5 · Bodega central»— con su chip de
/// estado («Agotado», «Bajo mínimo») y, si hay punto de reorden, la barra de nivel de un
/// solo color con su número.
private struct FilaDeExistencia: View {
    let nivel: StockNivel
    var onBorrar: (() -> Void)? = nil
    var onAbrir: (() -> Void)? = nil
    /// A quien puede ponerlo se le dice cuál no tiene mínimo: de ese, «Bajo mínimo» nunca avisa.
    var avisaSinMinimo = false

    var body: some View {
        let tono: NxTone = nivel.agotado ? .danger : (nivel.bajoMinimo ? .warning : .success)
        // Lo normal no lleva chip: «En existencia» en cada renglón tapaba al que sí pide algo.
        let estado: String? = nivel.agotado ? "Agotado" : (nivel.bajoMinimo ? "Bajo mínimo" : nil)
        MoreTarjeta(onClick: onAbrir) {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                // El «···» mide 44 de alto: va al lado de los dos renglones, no entre el nombre y lo que hay.
                HStack(spacing: NxSpacing.s) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(nivel.titulo)
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                        Text(AlmacenReglas.detalleExistencia(nivel, avisaSinMinimo: avisaSinMinimo))
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(2)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if let estado { NxStatusChip(text: estado, tone: tono) }
                    if let onBorrar {
                        NxMasDeFila(de: nivel.titulo, titulo: "Borrar para siempre", accion: onBorrar)
                    } else if onAbrir != nil {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                }
                if let progreso = nivel.progreso {
                    NxProgressBar(valor: progreso, tint: tono.solid)
                        .padding(.top, NxSpacing.xxs)
                }
            }
        }
        .accessibilityElement(children: onBorrar == nil ? .combine : .contain)
    }
}

/// Un movimiento: qué producto, qué tipo, cuánto y de dónde a dónde, quién lo hizo y cuándo.
private struct FilaDeMovimiento: View {
    let movimiento: MovimientoDeAlmacen
    let onAbrir: () -> Void

    private var tono: NxTone {
        switch AlmacenReglas.tonoMovimiento(movimiento.type) {
        case .exito: return .success
        case .info: return .info
        case .aviso: return .warning
        case .neutro: return .neutral
        }
    }

    var body: some View {
        let ruta = AlmacenReglas.rutaMovimiento(movimiento)
        let cuando = AlmacenReglas.cuando(iso: movimiento.createdAt)
        let cantidad = AlmacenReglas.cantidad(movimiento.cantidad)
        let quien = [AlmacenReglas.quienLoHizo(movimiento), cuando].compactMap { $0 }.joined(separator: " · ")
        let pendientes = EvidenciaSalidaReglas.pendientes(movimiento)
        MoreTarjeta(onClick: onAbrir) {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(AlmacenReglas.tituloMovimiento(movimiento))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxStatusChip(text: AlmacenReglas.etiquetaMovimiento(movimiento.type), tone: tono)
                }
                Text([cantidad, ruta].compactMap { $0 }.joined(separator: " · "))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(2)
                Text(quien)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                if let resumen = EvidenciaSalidaReglas.resumen(movimiento) {
                    Text(resumen)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                if !pendientes.isEmpty {
                    Text(pendientes.joined(separator: " · "))
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                }
                if let nota = movimiento.notes?.nilSiVacio {
                    Text(nota)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}
