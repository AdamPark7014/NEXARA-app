package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.ProductoCodigoDto
import mx.nexara.mobile.nativeapp.data.api.StockLevelDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * Los dos movimientos de todos los días, a la mano bajo el buscador: antes había que leer una etiqueta o abrir el
 * producto para encontrar «Registrar movimiento». Apagados mientras el inventario no se ha leído.
 */
@Composable
internal fun BotonesEntradaSalida(habilitado: Boolean, onEntrada: () -> Unit, onSalida: () -> Unit, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSecondaryButton(
            text = "Entrada",
            onClick = onEntrada,
            modifier = Modifier.weight(1f),
            enabled = habilitado,
            icon = Icons.Outlined.ArrowDownward,
        )
        NxSecondaryButton(
            text = "Salida",
            onClick = onSalida,
            modifier = Modifier.weight(1f),
            enabled = habilitado,
            icon = Icons.Outlined.ArrowUpward,
        )
    }
}

/** Lo que se abre encima de la lista: el alta de un artículo que no estaba, o el formulario del movimiento. */
private sealed interface EncimaDeLaLista {
    data object Alta : EncimaDeLaLista

    data class Mover(val clave: String) : EncimaDeLaLista
}

/**
 * «¿Qué entra?» / «¿Qué sale?»: un renglón por artículo del almacén, con buscador. Una entrada también busca en el
 * catálogo (lo que todavía no tiene existencias) y deja dar de alta lo que no está. Elegir abre ENCIMA el mismo
 * formulario del lector ([HojaMovimiento]); si se cancela, la lista sigue ahí para elegir otro.
 */
@Composable
internal fun HojaElegirArticulo(
    sale: Boolean,
    niveles: List<StockLevelDto>,
    /** Puede dar de alta artículos (`catalog.manage`): en una entrada se ofrece «Nuevo artículo». */
    daDeAlta: Boolean,
    /** El movimiento quedó registrado: la pantalla cierra esta hoja y recarga. */
    onHecho: (String) -> Unit,
    /** Un artículo quedó dado de alta desde aquí: la pantalla lo avisa y recarga. */
    onAlta: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember { EscaneoRepository(contexto.applicationContext) }
    var consulta by remember { mutableStateOf("") }
    var hallados by remember { mutableStateOf<List<ProductoCodigoDto>>(emptyList()) }
    var buscando by remember { mutableStateOf(false) }
    var errorDeCatalogo by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var encima by remember { mutableStateOf<EncimaDeLaLista?>(null) }

    val q = consulta.trim()
    val propios = remember(niveles, sale) { EntradaSalidaRules.deInventario(niveles, sale) }
    val coinciden = EntradaSalidaRules.filtrar(propios, q)
    val enCatalogo = EntradaSalidaRules.buscaEnCatalogo(sale, q)

    LaunchedEffect(q, intento) {
        hallados = emptyList()
        errorDeCatalogo = null
        buscando = enCatalogo
        if (!enCatalogo) return@LaunchedEffect
        // Una petición por tecla es una lista parpadeando: se busca al dejar de escribir.
        delay(300)
        try {
            hallados = repo.buscarProductos(q)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            errorDeCatalogo = e.toUserMessage("No se pudo buscar en el catálogo")
        }
        buscando = false
    }
    val otros = EntradaSalidaRules.delCatalogo(hallados, propios)
    val elegir = { clave: String -> encima = EncimaDeLaLista.Mover(clave) }

    NxSheet(onDismiss = onCerrar, titulo = EntradaSalidaRules.titulo(sale), fraccionDeAlto = 0.92f, etiquetaCancelar = "Cancelar") {
        NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar por nombre o clave")
        if (coinciden.isNotEmpty()) {
            ArticulosParaElegir(
                titulo = if (otros.isEmpty()) null else "En el almacén",
                lista = coinciden.take(EntradaSalidaRules.A_LA_VISTA),
                onElegido = elegir,
            )
            EntradaSalidaRules.losDeMas(coinciden.size)?.let { NotaDeLaLista(it) }
        }
        if (otros.isNotEmpty()) ArticulosParaElegir(titulo = "Del catálogo", lista = otros, onElegido = elegir)
        val fallo = errorDeCatalogo
        when {
            fallo != null -> NxErrorBlock(fallo, onRetry = { intento += 1 })
            coinciden.isEmpty() && otros.isEmpty() -> NotaDeLaLista(if (buscando) "Buscando…" else EntradaSalidaRules.vacio(sale, q))
        }
        if (daDeAlta && !sale) {
            NxGrupo {
                NxFila(
                    principal = "Nuevo artículo",
                    secundario = "Si no está en la lista",
                    onClick = { encima = EncimaDeLaLista.Alta },
                    separador = false,
                )
            }
        }
    }

    when (val abierta = encima) {
        is EncimaDeLaLista.Mover -> HojaMovimiento(
            clave = abierta.clave,
            inicial = if (sale) EscaneoRules.Movimiento.SALIDA else EscaneoRules.Movimiento.ENTRADA,
            onHecho = { aviso ->
                encima = null
                onHecho(aviso)
            },
            onCerrar = { encima = null },
        )
        EncimaDeLaLista.Alta -> HojaArticulo(
            productId = null,
            onGuardado = { aviso ->
                encima = null
                onAlta(aviso)
            },
            onCerrar = { encima = null },
            // Lo recién dado de alta sigue con su primera entrada, sin volver a buscarlo.
            onDadoDeAlta = { clave, aviso ->
                onAlta(aviso)
                encima = EncimaDeLaLista.Mover(clave)
            },
        )
        null -> Unit
    }
}

@Composable
private fun ArticulosParaElegir(titulo: String?, lista: List<EntradaSalidaRules.Articulo>, onElegido: (String) -> Unit) {
    NxGrupo(titulo = titulo) {
        lista.forEachIndexed { i, articulo ->
            val motivo = articulo.motivoAlFinal
            val clave = articulo.clave?.takeIf { articulo.bloqueo == null }
            NxFila(
                principal = articulo.nombre,
                secundario = articulo.detalle,
                fin = if (motivo != null) {
                    { Text(motivo, style = MaterialTheme.typography.labelMedium, color = NxColors.WarningText) }
                } else {
                    null
                },
                onClick = if (clave != null) {
                    { onElegido(clave) }
                } else {
                    null
                },
                separador = i < lista.lastIndex,
                flecha = clave != null,
            )
        }
    }
}

@Composable
private fun NotaDeLaLista(texto: String) =
    Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(vertical = 12.dp))
