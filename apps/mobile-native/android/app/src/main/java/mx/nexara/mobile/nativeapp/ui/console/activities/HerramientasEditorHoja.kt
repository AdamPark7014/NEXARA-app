package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.HerramientasChecklistDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.HerramientasDeActividadRepository
import mx.nexara.mobile.nativeapp.data.tools.HerramientasRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/** Definir o corregir lo que hay que llevar. Un solo campo: propone piezas libres del almacén y acepta lo escrito tal cual. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaHerramientas(
    activityId: Long,
    actual: HerramientasChecklistDto,
    onGuardado: (HerramientasChecklistDto, String) -> Unit,
    onCerrar: () -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { HerramientasDeActividadRepository(context) }
    val almacen = remember(context) { HerramientasRepository(context) }
    val scope = rememberCoroutineScope()
    val antes = remember { HerramientasEditorRules.desde(actual.requisitos.orEmpty()) }
    var lista by remember { mutableStateOf(antes) }
    var kit by remember { mutableStateOf(actual.usesPersonalKit == true) }
    var texto by remember { mutableStateOf("") }
    var piezas by remember { mutableStateOf<List<KitPiezaDto>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var guardando by remember { mutableStateOf(false) }

    // El almacén solo propone: sin permiso o sin red, lo escrito se agrega igual.
    LaunchedEffect(texto) {
        piezas = emptyList()
        if (texto.trim().length < 2) return@LaunchedEffect
        delay(300)
        try {
            piezas = almacen.buscarInventario(texto).take(6)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
        }
    }

    fun agregar(renglon: HerramientasEditorRules.Renglon) {
        error = HerramientasEditorRules.impedimento(lista, renglon.descripcion)
        if (error != null) return
        lista = HerramientasEditorRules.agregar(lista, renglon)
        texto = ""
    }

    fun guardar() {
        if (guardando) return
        // Lo que quedó escrito sin tocar «Agregar» también cuenta.
        if (texto.isNotBlank()) {
            agregar(HerramientasEditorRules.escrita(texto))
            if (error != null) return
        }
        guardando = true
        error = null
        scope.launch {
            try {
                val (guardada, porNombre) = repo.definir(activityId, lista, kit)
                onGuardado(guardada, HerramientasEditorRules.aviso(guardada.requisitos.orEmpty().size, porNombre))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo guardar la lista de herramientas")
            } finally {
                guardando = false
            }
        }
    }

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = "Herramientas a llevar",
        subtitulo = "Quien la ejecuta las revisa antes de iniciar.",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Guardar",
        accionHabilitada = lista != antes || kit != (actual.usesPersonalKit == true) || texto.isNotBlank(),
        accionCargando = guardando,
        onAccion = { guardar() },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            NxFormTextField(
                value = texto,
                onValueChange = {
                    texto = it.take(HerramientasEditorRules.MAX_LARGO)
                    error = null
                },
                label = "Agregar herramienta",
            )
            if (texto.isNotBlank()) {
                NxGrupo(titulo = "Agregar") {
                    NxFila(
                        principal = "«${texto.trim()}»",
                        secundario = "Tal como lo escribiste",
                        flecha = false,
                        separador = piezas.isNotEmpty(),
                        onClick = if (guardando) null else ({ agregar(HerramientasEditorRules.escrita(texto)) }),
                        fin = { Icon(Icons.Default.Add, contentDescription = "Agregar", tint = NxTheme.colors.brandText) },
                    )
                    piezas.forEachIndexed { i, p ->
                        NxFila(
                            principal = HerramientasEditorRules.dePieza(p).descripcion,
                            secundario = if (p.yaPedida == true) mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.yaPedida(p) else "Libre en almacén",
                            flecha = false,
                            separador = i < piezas.lastIndex,
                            onClick = if (guardando) null else ({ agregar(HerramientasEditorRules.dePieza(p)) }),
                            fin = { Icon(Icons.Default.Add, contentDescription = "Agregar", tint = NxTheme.colors.brandText) },
                        )
                    }
                }
            } else {
                val atajos = HerramientasEditorRules.atajos(lista)
                if (atajos.isNotEmpty()) {
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        atajos.forEach { a ->
                            NxTextButton(a, onClick = { agregar(HerramientasEditorRules.escrita(a)) }, enabled = !guardando)
                        }
                    }
                }
            }
            if (lista.isNotEmpty()) {
                NxGrupo(titulo = "Hay que llevar") {
                    lista.forEachIndexed { i, r ->
                        fun poner(paso: Int) {
                            lista = lista.mapIndexed { n, x ->
                                if (n == i) x.copy(cantidad = HerramientasEditorRules.masOMenos(x.cantidad, paso)) else x
                            }
                        }
                        NxFila(
                            principal = r.descripcion,
                            secundario = if (r.toolId != null) "Pieza del almacén" else null,
                            flecha = false,
                            separador = i < lista.lastIndex,
                            fin = {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    IconButton(onClick = { poner(-1) }, enabled = !guardando && r.cantidad > 1) {
                                        Icon(Icons.Default.Remove, contentDescription = "Uno menos de ${r.descripcion}")
                                    }
                                    Text(cantidadTexto(r.cantidad), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                                    IconButton(onClick = { poner(1) }, enabled = !guardando) {
                                        Icon(Icons.Default.Add, contentDescription = "Uno más de ${r.descripcion}")
                                    }
                                    IconButton(onClick = { lista = lista.filterIndexed { n, _ -> n != i } }, enabled = !guardando) {
                                        Icon(Icons.Default.Delete, contentDescription = "Quitar ${r.descripcion}", tint = NxColors.DangerText)
                                    }
                                }
                            },
                        )
                    }
                }
            } else if (antes.isNotEmpty()) {
                Text(
                    "Si guardas sin herramientas, la actividad puede iniciar sin revisarlas.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "El responsable lleva su kit personal",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Slate,
                    modifier = Modifier.weight(1f),
                )
                Switch(checked = kit, onCheckedChange = { kit = it }, enabled = !guardando)
            }
        }
    }
}
