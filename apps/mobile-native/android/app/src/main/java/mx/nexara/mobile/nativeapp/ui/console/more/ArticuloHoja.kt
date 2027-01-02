package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ArticulosRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/** Nuevo artículo, o corregir uno ([productId]). Se lee del servidor al abrir para no pisar lo que otro cambió. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaArticulo(
    productId: Long?,
    onGuardado: (String) -> Unit,
    onCerrar: () -> Unit,
    /** Alta desde «Entrada»: con la clave nueva y su aviso se sigue directo a la primera entrada. Sin esto, [onGuardado]. */
    onDadoDeAlta: ((String, String) -> Unit)? = null,
) {
    val context = LocalContext.current
    val repo = remember(context) { ArticulosRepository(context) }
    val scope = rememberCoroutineScope()
    val alta = productId == null
    var antes by remember(productId) { mutableStateOf(if (alta) ArticuloRules.Formulario() else null) }
    var f by remember(productId) { mutableStateOf(ArticuloRules.Formulario()) }
    var categorias by remember { mutableStateOf<List<String>>(emptyList()) }
    var vuelta by remember(productId) { mutableIntStateOf(0) }
    var errorDeCarga by remember(productId) { mutableStateOf<String?>(null) }
    var error by remember(productId) { mutableStateOf<String?>(null) }
    var guardando by remember { mutableStateOf(false) }

    // Solo para proponer: si no llegan, la categoría se escribe igual.
    LaunchedEffect(Unit) { runCatching { repo.categorias() }.onSuccess { categorias = it } }
    LaunchedEffect(productId, vuelta) {
        val id = productId ?: return@LaunchedEffect
        errorDeCarga = null
        try {
            val leido = ArticuloRules.desde(repo.articulo(id))
            antes = leido
            f = leido
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            errorDeCarga = e.toUserMessage("No se pudo cargar el artículo")
        }
    }

    val poner = { nuevo: ArticuloRules.Formulario ->
        f = nuevo
        error = null
    }

    fun guardar() {
        if (guardando) return
        val falta = ArticuloRules.falta(f, antes.takeIf { !alta })
        val cuerpo = ArticuloRules.cuerpo(f, alta)
        if (falta != null || cuerpo == null) {
            error = falta
            return
        }
        guardando = true
        error = null
        scope.launch {
            try {
                val r = repo.guardar(productId, cuerpo)
                val aviso = if (alta) ArticuloRules.avisoDeAlta(r) else "«${r.name.orEmpty()}» quedó corregido."
                val clave = r.sku?.trim().orEmpty()
                if (alta && onDadoDeAlta != null && clave.isNotEmpty()) onDadoDeAlta(clave, aviso) else onGuardado(aviso)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage(if (alta) "No se pudo dar de alta el artículo" else "No se pudo guardar el artículo")
            } finally {
                guardando = false
            }
        }
    }

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = if (alta) "Nuevo artículo" else "Corregir artículo",
        subtitulo = if (alta) null else f.sku.ifEmpty { null },
        fraccionDeAlto = 0.92f,
        etiquetaAccion = if (alta) "Dar de alta" else "Guardar",
        accionHabilitada = antes != null && f != antes,
        accionCargando = guardando,
        onAccion = { guardar() },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val fallo = errorDeCarga
            if (antes == null) {
                if (fallo != null) NxErrorState(message = fallo, onRetry = { vuelta++ }) else NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
                return@Column
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            NxFormTextField(value = f.nombre, onValueChange = { poner(f.copy(nombre = it.take(200))) }, label = "Nombre")
            NxGrupo(titulo = "Qué es") {
                val tipos = ArticuloRules.Tipo.entries
                tipos.forEachIndexed { i, t ->
                    NxFila(
                        principal = t.etiqueta,
                        secundario = t.ayuda,
                        separador = i < tipos.lastIndex,
                        flecha = false,
                        onClick = if (guardando) null else ({ poner(f.copy(tipo = t)) }),
                        fin = {
                            if (f.tipo == t) Icon(Icons.Default.Check, contentDescription = "Elegido", tint = NxTheme.colors.brandText)
                        },
                    )
                }
            }
            if (alta) {
                Text(
                    "Las herramientas se dan de alta en Herramientas, porque se prestan y regresan.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            f.tipo?.empaque?.let { etiqueta ->
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    NxFormTextField(
                        value = f.empaque,
                        onValueChange = { poner(f.copy(empaque = it.take(60))) },
                        label = etiqueta,
                        modifier = Modifier.weight(1f),
                    )
                    NxFormTextField(
                        value = f.trae,
                        onValueChange = { poner(f.copy(trae = it.take(9))) },
                        label = if (f.tipo == ArticuloRules.Tipo.MEDIDA) "Trae (metros)" else "Trae (piezas)",
                        modifier = Modifier.weight(1f),
                        keyboardType = KeyboardType.Decimal,
                    )
                }
                Text(
                    ArticuloRules.previa(f) ?: "Opcional: ${f.tipo?.ejemplos.orEmpty()} y cuánto trae.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            NxFormTextField(value = f.categoria, onValueChange = { poner(f.copy(categoria = it.take(80))) }, label = "Categoría (opcional)")
            val propuestas = ArticuloRules.sugerencias(categorias, f.categoria)
            if (propuestas.isNotEmpty()) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    propuestas.forEach { c -> NxTextButton(c, onClick = { poner(f.copy(categoria = c)) }, enabled = !guardando) }
                }
            }
            if (alta) {
                NxFormTextField(value = f.sku, onValueChange = { poner(f.copy(sku = it.take(60))) }, label = "Clave (opcional)")
                Text(
                    "Si la dejas vacía se genera sola. Después ya no se cambia.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
        }
    }
}
