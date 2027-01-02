import SwiftUI

/// «Compras» en Almacén, para quien compra: lo que pide la persona, las órdenes y los proveedores en una sola hoja, en
/// vez de seis renglones sobre el inventario. Lo que se acaba de hacer se dice aquí mismo, sin cerrar la hoja
/// (Android `HojaCompras`).
struct HojaCompras: View {
    @ObservedObject var compras: PedirCompraModelo
    @ObservedObject var ordenes: OrdenCompraModelo
    let onCerrar: () -> Void

    var body: some View {
        NxSheet(title: ComprasReglas.titulo, cancelLabel: "Cerrar", onCancel: onCerrar) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let aviso = compras.aviso {
                    MoreAvisoHecho(mensaje: aviso) { compras.aviso = nil }
                }
                if let aviso = ordenes.aviso {
                    MoreAvisoHecho(mensaje: aviso) { ordenes.aviso = nil }
                }
                if compras.puedePedir || ordenes.visible {
                    NxFormGroup {
                        if compras.puedePedir {
                            PedirCompraFilas(modelo: compras)
                            if ordenes.visible { NxInsetDivider() }
                        }
                        if ordenes.visible { OrdenCompraFilas(modelo: ordenes) }
                    }
                }
                // Las órdenes y los proveedores llegan del servidor: mientras llegan se ve que faltan, y si no llegaron se dice.
                if !ordenes.visible { loQueFalta }
            }
        }
    }

    @ViewBuilder
    private var loQueFalta: some View {
        if ordenes.falloAlCargar {
            NxErrorBlock(message: "No se pudieron cargar las órdenes ni los proveedores.", onRetry: reintentar)
        } else {
            NxSkeletonList(itemCount: 2, itemHeight: 56)
        }
    }

    private func reintentar() {
        Task { await ordenes.cargar() }
    }
}
