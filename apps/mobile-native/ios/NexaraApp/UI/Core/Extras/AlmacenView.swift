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

    @State private var estado = CoreExtrasEstado<AlmacenConsulta>()
    @State private var movimientos = CoreExtrasEstado<[MovimientoDeAlmacen]>()
    @State private var vista: AlmacenReglas.Vista = .bajoMinimo
    @State private var consulta = ""

    private var perfil: AlmacenReglas.Perfil { AlmacenReglas.perfil(de: session.currentUser) }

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
        let q = consulta.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard !q.isEmpty else { return base }
        return base.filter { nivel in
            [nivel.product?.name, nivel.product?.sku, nivel.warehouse?.name, nivel.warehouse?.code]
                .compactMap { $0?.lowercased() }
                .contains { $0.contains(q) }
        }
    }

    /// Cuántos de lo que está bajo mínimo ya se acabaron.
    private var agotados: Int {
        estado.datos?.bajoMinimo.filter(\.agotado).count ?? 0
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                // El escáner es una tarjeta más, arriba de todo (Android `item(key = "escaner")`).
                if AlmacenReglas.muestraEscaner(perfil) {
                    EscanerDeAlmacen(onMovimiento: { Task { await cargar() } })
                }

                HerrFilaDePastillas(pastillas: AlmacenReglas.vistas(perfil).map { opcion in
                    HerrPastilla(
                        id: opcion.etiqueta,
                        etiqueta: opcion.etiqueta,
                        conteo: conteo(de: opcion),
                        seleccionada: opcion == vista,
                        onClick: { cambiarVista(opcion) }
                    )
                })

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

                MoreNotaDeAlcance(texto: AlmacenReglas.limite(perfil))
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        // El teclado de la cantidad (decimal) no trae «Listo»: se baja al deslizar.
        .scrollDismissesKeyboard(.interactively)
        .refreshable { await cargar() }
        .nxScreenBackground()
        .task { if !estado.hayDatos { await cargar() } }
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
        vista = nueva
    }

    @ViewBuilder
    private func contenido(_ datos: AlmacenConsulta) -> some View {
        if vista == .todo || datos.bajoMinimo.count > 6 {
            NxSearchField(text: $consulta, placeholder: "Buscar por producto, SKU o almacén")
        }

        let filas = visibles
        if filas.isEmpty {
            vacio(total: datos.niveles.count)
        } else {
            // El filtro de arriba ya dice cuántos son: aquí solo, el orden.
            Text(AlmacenReglas.subtituloLista(vista, agotados: vista == .bajoMinimo ? agotados : 0))
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            LazyVStack(spacing: NxSpacing.listGap) {
                ForEach(filas) { FilaDeExistencia(nivel: $0) }
            }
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
            NxEmptyState(
                title: "Nada bajo mínimo",
                subtitle: "Ningún producto con punto de reorden está por acabarse.",
                systemImage: "shippingbox",
                actionLabel: "Ver el inventario",
                onAction: { vista = .todo }
            )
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
            if lista.count > 6 {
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
                Text(AlmacenReglas.subtituloLista(.movimientos, agotados: 0))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                LazyVStack(spacing: NxSpacing.listGap) {
                    ForEach(filas) { FilaDeMovimiento(movimiento: $0) }
                }
            }
        }
    }

    // MARK: Datos

    private func cargar() async {
        estado.empezar()
        do {
            estado.exito(try await CoreExtrasRepository.shared.almacen())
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

/// Barra de nivel: cuánto hay contra el punto de reorden. Mismo trazo que `MoreBarra`, sin su
/// texto (la fila ya dice los números una vez).
private struct BarraDeNivel: View {
    let progreso: Double
    let tono: NxTone

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(tono.bg)
                Capsule()
                    .fill(tono.solid)
                    .frame(width: geo.size.width * CGFloat(min(max(progreso, 0), 1)))
            }
        }
        .frame(height: 8)
        .accessibilityHidden(true)
    }
}

/// Una existencia en dos renglones —el nombre y «Quedan 2 · mínimo 5 · Bodega central»— y, si
/// hay punto de reorden, la barra de nivel. El estado no se repite con un chip en cada fila:
/// lo dice el filtro de arriba; solo «Agotado» se marca, porque es lo que hay que pedir ya.
private struct FilaDeExistencia: View {
    let nivel: StockNivel

    var body: some View {
        let tono: NxTone = nivel.agotado ? .danger : (nivel.bajoMinimo ? .warning : .success)
        MoreTarjeta {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .firstTextBaseline, spacing: NxSpacing.s) {
                    Text(nivel.titulo)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if nivel.agotado {
                        NxStatusChip(text: "Agotado", tone: .danger)
                    }
                }
                Text(AlmacenReglas.detalleExistencia(nivel))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
                if let progreso = nivel.progreso {
                    BarraDeNivel(progreso: progreso, tono: tono)
                        .padding(.top, NxSpacing.xxs)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Un movimiento: qué producto, qué tipo, cuánto y de dónde a dónde, quién lo hizo y cuándo.
private struct FilaDeMovimiento: View {
    let movimiento: MovimientoDeAlmacen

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
        MoreTarjeta {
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
