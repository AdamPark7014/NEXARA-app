package mx.nexara.mobile.nativeapp.ui.console.asignar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.bg

/** Algo del almacén que se puede elegir. [bloqueo] dice por qué no; [unidad] y [disponible] solo los lleva el material. */
internal data class PiezaElegible(
    val id: Long,
    val nombre: String,
    val detalle: String? = null,
    val foto: String? = null,
    val bloqueo: String? = null,
    val unidad: String = "pz",
    val disponible: Double = 0.0,
)

internal enum class TipoDePieza(val titulo: String, val elegir: String, val agregar: String, val buscar: String, val icono: ImageVector, val ayuda: String) {
    HERRAMIENTA("Herramienta", "Elige la herramienta", "Agregar otra", "Nombre, modelo o serie", IconosModulo.Herramientas,
        "Escribe el nombre, el modelo o la serie. Solo salen las que están libres."),
    MATERIAL("Material", "Elige el material", "Agregar otro", "Nombre o código", IconosModulo.Almacen,
        "Escribe al menos dos letras del nombre o el código."),
}

/** Una petición por tecla es una pantalla parpadeando: se busca al dejar de escribir. */
private const val ESPERA_MS = 300L

@Composable
internal fun FotoDePieza(url: String?, tipo: TipoDePieza) {
    Box(
        Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(NxTone.Neutral.bg()),
        contentAlignment = Alignment.Center,
    ) {
        if (url.isNullOrBlank()) {
            Icon(tipo.icono, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
        } else {
            ProtectedImage(url = url, contentDescription = null, modifier = Modifier.fillMaxSize())
        }
    }
}

/** Lo elegido del almacén y la fila para agregar más. Lo usan herramienta y material, al pedir y al asignar. Web: `ElegirPiezas.tsx`. */
@Composable
internal fun ElegirPiezas(
    tipo: TipoDePieza,
    elegidas: List<PiezaElegible>,
    maximo: Int,
    habilitado: Boolean,
    buscar: suspend (String) -> List<PiezaElegible>,
    onCambio: (List<PiezaElegible>) -> Unit,
    /** Enseña lo que hay antes de escribir. */
    alAbrir: Boolean = false,
    /** Lo que lleva cada elegida debajo de su nombre, por ejemplo la cantidad. */
    extra: (@Composable (PiezaElegible) -> Unit)? = null,
) {
    var eligiendo by remember { mutableStateOf(false) }
    val lleno = elegidas.size >= maximo
    NxGrupo(titulo = tipo.titulo) {
        elegidas.forEachIndexed { i, p ->
            NxFila(
                principal = p.nombre,
                secundario = p.detalle,
                inicio = { FotoDePieza(p.foto, tipo) },
                fin = {
                    IconButton(onClick = { onCambio(elegidas.filter { it.id != p.id }) }, enabled = habilitado) {
                        Icon(Icons.Default.Close, contentDescription = "Quitar ${p.nombre}", tint = NxColors.Muted)
                    }
                },
                extra = extra?.let { { it(p) } },
                separador = i < elegidas.lastIndex || !lleno,
            )
        }
        if (!lleno) {
            NxFila(
                principal = if (elegidas.isEmpty()) tipo.elegir else tipo.agregar,
                negrita = false,
                colorPrincipal = if (elegidas.isEmpty()) NxColors.Muted else NxColors.Slate,
                inicio = if (elegidas.isEmpty()) null else {
                    { Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Icon(Icons.Default.Add, null, tint = NxTheme.colors.brandText) } }
                },
                onClick = { eligiendo = true }.takeIf { habilitado },
                separador = false,
            )
        }
    }
    if (eligiendo) HojaElegirPiezas(tipo, elegidas, maximo, alAbrir, buscar, onCambio, onCerrar = { eligiendo = false })
}

/** Con una sola, tocarla la elige y cierra; con varias se van palomeando y «Listo» regresa al formulario. */
@Composable
private fun HojaElegirPiezas(
    tipo: TipoDePieza,
    elegidas: List<PiezaElegible>,
    maximo: Int,
    alAbrir: Boolean,
    buscar: suspend (String) -> List<PiezaElegible>,
    onCambio: (List<PiezaElegible>) -> Unit,
    onCerrar: () -> Unit,
) {
    var consulta by remember { mutableStateOf("") }
    var halladas by remember { mutableStateOf<List<PiezaElegible>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    val q = consulta.trim()
    val busca = q.length >= 2 || (alAbrir && q.isEmpty())
    val varias = maximo > 1

    LaunchedEffect(q, intento) {
        error = null
        halladas = null
        if (!busca) return@LaunchedEffect
        if (q.isNotEmpty()) delay(ESPERA_MS)
        try {
            halladas = buscar(q)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudo buscar. Inténtalo de nuevo.")
        }
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = tipo.elegir,
        fraccionDeAlto = 0.92f,
        etiquetaCancelar = if (varias) null else "Cancelar",
        etiquetaAccion = "Listo".takeIf { varias },
        onAccion = onCerrar.takeIf { varias },
    ) {
        NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = tipo.buscar)
        val lista = halladas
        val fallo = error
        when {
            fallo != null -> NxErrorBlock(fallo, onRetry = { intento += 1 })
            !busca -> Aviso(tipo.ayuda)
            lista == null -> NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
            lista.isEmpty() -> Aviso(if (q.isEmpty()) "El almacén aún no tiene existencias." else "No hay nada disponible con «$q».")
            else -> NxGrupo {
                lista.forEachIndexed { i, p ->
                    val puesta = elegidas.any { it.id == p.id }
                    val sePuede = puesta || (p.bloqueo == null && elegidas.size < maximo)
                    NxFila(
                        principal = p.nombre,
                        secundario = p.detalle,
                        inicio = { FotoDePieza(p.foto, tipo) },
                        fin = when {
                            puesta -> ({ Icon(Icons.Default.Check, contentDescription = "Elegida", tint = NxTheme.colors.brandText) })
                            p.bloqueo != null -> ({ Text(p.bloqueo, style = MaterialTheme.typography.labelMedium, color = NxColors.WarningText) })
                            else -> null
                        },
                        flecha = false,
                        separador = i < lista.lastIndex,
                        onClick = {
                            onCambio(if (puesta) elegidas.filter { it.id != p.id } else elegidas + p)
                            if (!varias) onCerrar()
                        }.takeIf { sePuede },
                    )
                }
            }
        }
    }
}

@Composable
private fun Aviso(texto: String) =
    Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(vertical = 12.dp))
