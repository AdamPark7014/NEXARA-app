import SwiftUI

/// Los dos movimientos de todos los días, a la mano bajo el buscador: antes había que leer una etiqueta o abrir el
/// producto para encontrar «Registrar movimiento». Apagados mientras el inventario no se ha leído.
/// Android `BotonesEntradaSalida`.
struct BotonesEntradaSalida: View {
    let habilitado: Bool
    let onEntrada: () -> Void
    let onSalida: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            NxSecondaryButton("Entrada", systemImage: "arrow.down", enabled: habilitado, fullWidth: true, action: onEntrada)
            NxSecondaryButton("Salida", systemImage: "arrow.up", enabled: habilitado, fullWidth: true, action: onSalida)
        }
    }
}

/// «¿Qué entra?» / «¿Qué sale?»: un renglón por artículo del almacén, con buscador. Una entrada también busca en el
/// catálogo (lo que todavía no tiene existencias) y deja dar de alta lo que no está. Elegir abre ENCIMA el mismo
/// formulario del lector (`HojaMovimiento`); si se cancela, la lista sigue ahí para elegir otro.
/// Android `HojaElegirArticulo`.
struct HojaElegirArticulo: View {
    let sale: Bool
    let niveles: [StockNivel]
    /// Puede dar de alta artículos (`catalog.manage`): en una entrada se ofrece «Nuevo artículo».
    let daDeAlta: Bool
    /// El movimiento quedó registrado: la pantalla cierra esta hoja y recarga.
    let onHecho: (String) -> Void
    /// Un artículo quedó dado de alta desde aquí: la pantalla lo avisa y recarga.
    let onAlta: (String) -> Void
    let onCerrar: () -> Void

    private struct ClaveElegida: Identifiable {
        let clave: String
        var id: String { clave }
    }

    @State private var consulta = ""
    @State private var hallados: [ProductoCodigo] = []
    @State private var buscando = false
    @State private var errorDeCatalogo: String?
    @State private var intento = 0
    @State private var porMover: ClaveElegida?
    @State private var dandoDeAlta = false
    /// Lo recién dado de alta sigue con su primera entrada en cuanto su hoja termina de cerrarse.
    @State private var claveNueva: String?

    private var q: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        let propios = EntradaSalidaReglas.deInventario(niveles, sale: sale)
        let coinciden = EntradaSalidaReglas.filtrar(propios, consulta)
        let otros = EntradaSalidaReglas.delCatalogo(hallados, yaEstan: propios)
        NxSheet(title: EntradaSalidaReglas.titulo(sale: sale), size: .completa, onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSearchField(text: $consulta, placeholder: "Buscar por nombre o clave")
                if !coinciden.isEmpty {
                    grupo(Array(coinciden.prefix(EntradaSalidaReglas.aLaVista)), titulo: otros.isEmpty ? nil : "En el almacén")
                    if let resto = EntradaSalidaReglas.losDeMas(coinciden.count) { nota(resto) }
                }
                if !otros.isEmpty { grupo(otros, titulo: "Del catálogo") }
                if let errorDeCatalogo {
                    NxErrorBlock(message: errorDeCatalogo, onRetry: { intento += 1 })
                } else if coinciden.isEmpty, otros.isEmpty {
                    nota(buscando ? "Buscando…" : EntradaSalidaReglas.vacio(sale: sale, consulta: consulta))
                }
                if daDeAlta, !sale {
                    NxFormGroup {
                        NxFila(
                            titulo: "Nuevo artículo",
                            subtitulo: "Si no está en la lista",
                            chevron: true,
                            onClick: { dandoDeAlta = true }
                        )
                    }
                }
            }
        }
        .task(id: "\(q)#\(intento)") { await buscar() }
        .sheet(item: $porMover) { elegida in
            HojaMovimiento(
                clave: elegida.clave,
                inicial: sale ? .salida : .entrada,
                onHecho: { aviso in
                    porMover = nil
                    onHecho(aviso)
                },
                onCerrar: { porMover = nil }
            )
        }
        .sheet(isPresented: $dandoDeAlta, onDismiss: seguirConLaEntrada) {
            HojaArticulo(
                productId: nil,
                onGuardado: { aviso in onAlta(aviso) },
                onDadoDeAlta: { clave, aviso in
                    claveNueva = clave
                    onAlta(aviso)
                }
            )
        }
    }

    private func grupo(_ lista: [EntradaSalidaReglas.Articulo], titulo: String?) -> some View {
        NxFormGroup(header: titulo) {
            ForEach(Array(lista.enumerated()), id: \.element.id) { indice, articulo in
                if indice > 0 { NxInsetDivider() }
                fila(articulo)
            }
        }
    }

    private func fila(_ articulo: EntradaSalidaReglas.Articulo) -> some View {
        let clave: String? = articulo.bloqueo == nil ? articulo.clave : nil
        var alTocar: (() -> Void)?
        if let clave { alTocar = { porMover = ClaveElegida(clave: clave) } }
        return NxFila(
            titulo: articulo.nombre,
            subtitulo: articulo.detalle,
            chevron: clave != nil,
            onClick: alTocar,
            trailing: {
                if let motivo = articulo.motivoAlFinal {
                    Text(motivo).font(NxType.bodySmall).foregroundStyle(NxColors.warningText)
                }
            }
        )
    }

    private func nota(_ texto: String) -> some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.muted)
            .padding(.vertical, 12)
            .fixedSize(horizontal: false, vertical: true)
    }

    /// Una petición por tecla es una lista parpadeando: se busca al dejar de escribir.
    @MainActor
    private func buscar() async {
        hallados = []
        errorDeCatalogo = nil
        let texto = q
        let enCatalogo = EntradaSalidaReglas.buscaEnCatalogo(sale: sale, consulta: texto)
        buscando = enCatalogo
        guard enCatalogo else { return }
        try? await Task.sleep(nanoseconds: 300_000_000)
        guard !Task.isCancelled else { return }
        do {
            let productos = try await EscaneoRepository.shared.buscarProductos(texto)
            guard !Task.isCancelled else { return }
            hallados = productos
        } catch {
            guard !Task.isCancelled else { return }
            errorDeCatalogo = error.toUserMessage(fallback: "No se pudo buscar en el catálogo")
        }
        buscando = false
    }

    /// El alta ya se cerró: su primera entrada se abre aquí mismo, sin volver a buscar el artículo.
    private func seguirConLaEntrada() {
        guard let clave = claveNueva else { return }
        claveNueva = nil
        porMover = ClaveElegida(clave: clave)
    }
}
