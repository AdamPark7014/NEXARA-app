package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.ProductoPorCodigoDto
import mx.nexara.mobile.nativeapp.data.api.StockAlmacenDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/**
 * Un movimiento sin leer etiqueta: el artículo se eligió de la lista y se busca por su clave, así
 * que lo que se ve y lo que se registra es lo mismo que en el escáner ([MovimientoPorCodigo]).
 */
@Composable
internal fun HojaMovimiento(
    clave: String,
    /** Con qué movimiento abre: «Salida» cuando se llegó por ese botón. */
    inicial: EscaneoRules.Movimiento = EscaneoRules.Movimiento.ENTRADA,
    onHecho: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember { EscaneoRepository(contexto.applicationContext) }
    var producto by remember { mutableStateOf<ProductoPorCodigoDto?>(null) }
    var almacenes by remember { mutableStateOf<List<StockAlmacenDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var ocupado by remember { mutableStateOf(false) }
    LaunchedEffect(clave, intento) {
        error = null
        // Sin la lista de almacenes se ofrecen los que ya tienen el artículo.
        almacenes = try {
            repo.almacenes()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            null
        }
        try {
            producto = repo.productoPorCodigo(clave)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir el artículo")
        }
    }
    NxSheet(
        onDismiss = { if (!ocupado) onCerrar() },
        titulo = "Registrar movimiento",
        abrirCompleta = true,
    ) {
        // La hoja ya trae sus márgenes: con otros 16 aquí el formulario quedaba más angosto que en las demás.
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val encontrado = producto
            val fallo = error
            when {
                encontrado != null -> {
                    ProductoEscaneado(encontrado)
                    MovimientoPorCodigo(
                        r = encontrado,
                        almacenes = almacenes,
                        repo = repo,
                        inicial = inicial,
                        onOcupado = { ocupado = it },
                        onHecho = onHecho,
                    )
                }
                fallo != null -> NxErrorBlock(message = fallo, onRetry = { intento++ })
                else -> NxSkeletonList(itemCount = 3, itemHeight = 56.dp)
            }
        }
    }
}
