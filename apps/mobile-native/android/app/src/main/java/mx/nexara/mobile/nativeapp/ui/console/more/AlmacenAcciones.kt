package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.Box
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * La barra de Almacén: «⋯» guarda lo que se usa de vez en cuando (lotes, almacenes) y «+» da de alta un artículo. Antes
 * vivían en un renglón que se abría sobre la lista y la sacaba de la vista.
 */
@Composable
internal fun AccionesDeAlmacen(onNuevo: (() -> Unit)?, onLotes: () -> Unit, onAlmacenes: (() -> Unit)?) {
    NxCabeceraAcciones {
        var menu by remember { mutableStateOf(false) }
        // La caja ancla el menú debajo de su botón: suelto en la barra se abría del otro lado de la pantalla.
        Box {
            IconButton(onClick = { menu = true }) {
                Icon(Icons.Outlined.MoreHoriz, contentDescription = "Más opciones", tint = NxTheme.colors.brandText)
            }
            DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text("Lotes y caducidad") }, onClick = { menu = false; onLotes() })
                if (onAlmacenes != null) {
                    DropdownMenuItem(text = { Text("Almacenes") }, onClick = { menu = false; onAlmacenes() })
                }
            }
        }
        // El «+» queda a la derecha, como en los demás módulos.
        if (onNuevo != null) {
            IconButton(onClick = onNuevo) {
                Icon(Icons.Default.Add, contentDescription = "Nuevo artículo", tint = NxTheme.colors.brandText)
            }
        }
    }
}

/**
 * Lo que se pide y se compra, en el mismo lugar para todos los perfiles: el material del personal y las compras. Quien
 * compra las trae juntas en un renglón que abre [HojaCompras]; quien solo pide, a un toque.
 */
@Composable
internal fun MaterialYCompras(
    /** Opera el almacén: asigna y entrega, y aquí lee lo que le espera. */
    opera: Boolean,
    /** «2 por entregar · 1 por aprobar»; `null` si nada espera. */
    materialEnEspera: String?,
    /** `null` si la persona no tiene el módulo de Herramientas, donde vive el material. */
    onMaterial: (() -> Unit)?,
    /** Compra: se sabe por el rol, sin esperar al servidor, y así el renglón no cambia de lugar al cargar. */
    esComprador: Boolean,
    compras: PedirCompraEstado,
    comprasVm: PedirCompraViewModel,
    ordenes: OrdenCompraEstado,
    onCompras: () -> Unit,
) {
    val conPedir = compras.puedePedir && !esComprador
    NxGrupo {
        if (onMaterial != null) {
            NxFila(
                principal = "Material para el personal",
                secundario = when {
                    // Lo que espera va en su lugar, en ámbar: el renglón no crece.
                    materialEnEspera != null -> null
                    // Quien no opera el almacén no asigna ni entrega.
                    opera -> "Pedir, asignar, entregar y comprobar"
                    else -> "Pedir y comprobar"
                },
                onClick = onMaterial,
                separador = esComprador || conPedir,
                extra = if (materialEnEspera == null) null else ({
                    Text(materialEnEspera, style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText)
                }),
            )
        }
        if (esComprador) {
            NxFila(
                principal = ComprasRules.TITULO,
                secundario = ComprasRules.resumen(
                    puedePedir = compras.puedePedir,
                    pedidosEnEspera = compras.pedidos.count { PedirCompraRules.tono(it.estado) == PedirCompraRules.Tono.ESPERA },
                    ordenesEnEspera = ordenes.ordenes.count { OrdenCompraRules.tono(it.status) == OrdenCompraRules.Tono.ESPERA },
                ),
                onClick = onCompras,
                separador = false,
            )
        } else if (conPedir) {
            PedirCompraFilas(compras, comprasVm, separador = false)
        }
    }
}

/**
 * «Compras»: lo que pide la persona, las órdenes y los proveedores en una sola hoja, en vez de seis renglones sobre el
 * inventario. Lo que se acaba de hacer se dice aquí mismo, sin cerrar la hoja.
 */
@Composable
internal fun HojaCompras(
    compras: PedirCompraEstado,
    comprasVm: PedirCompraViewModel,
    ordenes: OrdenCompraEstado,
    ordenesVm: OrdenCompraViewModel,
    onCerrar: () -> Unit,
) {
    NxSheet(onDismiss = onCerrar, titulo = ComprasRules.TITULO) {
        compras.aviso?.let { aviso -> MoreAvisoHecho(aviso, onCerrar = comprasVm::descartarAviso) }
        ordenes.aviso?.let { aviso -> MoreAvisoHecho(aviso, onCerrar = ordenesVm::descartarAviso) }
        if (compras.puedePedir || ordenes.visible) {
            NxGrupo {
                if (compras.puedePedir) PedirCompraFilas(compras, comprasVm, separador = ordenes.visible)
                if (ordenes.visible) OrdenCompraFilas(ordenes, ordenesVm)
            }
        }
        // Las órdenes y los proveedores llegan del servidor: mientras llegan se ve que faltan, y si no llegaron se dice.
        when {
            ordenes.visible -> Unit
            ordenes.falloAlCargar -> NxErrorBlock("No se pudieron cargar las órdenes ni los proveedores.", onRetry = ordenesVm::cargar)
            else -> NxSkeletonList(itemCount = 2, itemHeight = 56.dp)
        }
    }
}
