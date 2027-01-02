import SwiftUI

/// Un movimiento sin leer etiqueta: el artículo se eligió de la lista y se busca por su clave, así
/// que lo que se ve y lo que se registra es lo mismo que en el escáner (`MovimientoPorCodigoVista`).
/// Espejo de `MovimientoDeArticulo.kt` en Android.
struct HojaMovimiento: View {
    let clave: String
    /// Con qué movimiento abre: «Salida» cuando se llegó por ese botón.
    var inicial: EscaneoReglas.Movimiento = .entrada
    let onHecho: (String) -> Void
    let onCerrar: () -> Void

    @State private var producto: ProductoPorCodigo?
    @State private var almacenes: [StockAlmacenRef]?
    @State private var error: String?
    @State private var ocupado = false

    var body: some View {
        NxSheet(
            title: "Registrar movimiento",
            size: .alta,
            dismissDisabled: ocupado,
            onCancel: onCerrar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                if let producto {
                    ProductoEscaneadoVista(r: producto)
                    MovimientoPorCodigoVista(
                        r: producto,
                        almacenes: almacenes,
                        inicial: inicial,
                        onOcupado: { ocupado = $0 },
                        onHecho: onHecho
                    )
                } else if let error {
                    NxErrorBlock(message: error, onRetry: { Task { await cargar() } })
                } else {
                    NxSkeletonList(itemCount: 3, itemHeight: 56)
                }
            }
        }
        .task { if producto == nil { await cargar() } }
    }

    @MainActor
    private func cargar() async {
        error = nil
        // Sin la lista de almacenes se ofrecen los que ya tienen el artículo.
        almacenes = try? await EscaneoRepository.shared.almacenes()
        do {
            producto = try await EscaneoRepository.shared.productoPorCodigo(clave)
        } catch is CancellationError {
            return
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo abrir el artículo")
        }
    }
}
