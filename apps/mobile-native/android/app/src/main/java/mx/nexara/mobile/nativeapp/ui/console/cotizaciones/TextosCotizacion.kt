package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.History
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.CotizacionVersionDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaCotizacionDto
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.usuarios.recordarEnvio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

@Composable
private fun Mosaico(icono: androidx.compose.ui.graphics.vector.ImageVector) =
    NxMosaico(ModulosRules.tintaDe(CoreExtraModule.COTIZACIONES.key, NxTheme.colors.isDark), icono, lado = 40.dp)

// ── En «Nueva cotización» ───────────────────────────────────────────────────

@Composable
internal fun SeccionPlantilla(b: Borrador, habilitada: Boolean, onElegir: () -> Unit) {
    NxGrupo(titulo = "Plantilla") {
        NxFila(
            principal = b.plantilla?.nombre ?: "Empezar desde una plantilla",
            secundario = if (b.plantilla == null) "Textos y términos ya armados; tú pones el cliente" else "En uso. Toca para cambiarla",
            inicio = { Mosaico(Icons.Outlined.ContentCopy) },
            onClick = onElegir.takeIf { habilitada },
            separador = false,
        )
    }
}

@Composable
internal fun SeccionTextos(b: Borrador, habilitada: Boolean, onAbrir: () -> Unit) {
    NxGrupo(titulo = "Textos de la propuesta") {
        NxFila(
            principal = if (TextosCotizacionRules.sinTextos(b.textos)) "Redactar con IA o escribirlos" else "Ver o cambiar los textos",
            secundario = TextosCotizacionRules.resumen(b.textos),
            inicio = { Mosaico(Icons.Outlined.EditNote) },
            onClick = onAbrir.takeIf { habilitada },
            separador = false,
        )
    }
}

/** «Empezar desde una plantilla». Reemplazar algo ya capturado se confirma; quitarla de la lista también, porque es de toda la empresa. */
@Composable
internal fun HojaPlantillas(
    plantillas: List<PlantillaCotizacionDto>,
    b: Borrador,
    onUsar: suspend (Long) -> Unit,
    onQuitar: suspend (Long) -> Unit,
    onCerrar: () -> Unit,
) {
    val envio = recordarEnvio()
    val haptics = rememberNxHaptics()
    var reemplaza by remember { mutableStateOf<PlantillaCotizacionDto?>(null) }
    var quita by remember { mutableStateOf<PlantillaCotizacionDto?>(null) }
    val usar = { p: PlantillaCotizacionDto ->
        envio.enviar("No se pudo usar la plantilla") {
            onUsar(p.id)
            haptics.exito()
            onCerrar()
        }
    }
    NxSheet(onDismiss = onCerrar, titulo = "Empezar desde una plantilla", abrirCompleta = true, etiquetaCancelar = "Cerrar") {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            if (plantillas.isEmpty()) {
                Text("Ya no quedan plantillas. Guarda una desde la ficha de una cotización.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            } else {
                NxGrupo {
                    plantillas.forEachIndexed { i, p ->
                        NxFila(
                            principal = p.nombre?.trim().orEmpty().ifEmpty { "Plantilla" },
                            secundario = TextosCotizacionRules.detalleDePlantilla(p),
                            fin = { NxTextButton(text = "Quitar", onClick = { quita = p }, enabled = !envio.ocupado, contentColor = NxColors.DangerText) },
                            flecha = false,
                            onClick = if (envio.ocupado) null else ({
                                haptics.tick()
                                if (TextosCotizacionRules.loQueReemplaza(b, p.conPartidas == true) != null) reemplaza = p else usar(p)
                            }),
                            separador = i < plantillas.lastIndex,
                        )
                    }
                }
                Text("El cliente y las fechas los pones tú.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
    }
    reemplaza?.let { p ->
        AlertDialog(
            onDismissRequest = { reemplaza = null },
            title = { Text("¿Usar «${p.nombre.orEmpty()}»?") },
            text = { Text(TextosCotizacionRules.loQueReemplaza(b, p.conPartidas == true).orEmpty()) },
            confirmButton = { TextButton(onClick = { reemplaza = null; usar(p) }) { Text("Usar plantilla") } },
            dismissButton = { TextButton(onClick = { reemplaza = null }) { Text("Cancelar") } },
        )
    }
    quita?.let { p ->
        AlertDialog(
            onDismissRequest = { quita = null },
            title = { Text("¿Quitar «${p.nombre.orEmpty()}»?") },
            text = { Text("Deja de aparecer para toda la empresa. Las cotizaciones hechas con ella no cambian.") },
            confirmButton = {
                TextButton(onClick = { quita = null; envio.enviar("No se pudo quitar la plantilla") { onQuitar(p.id) } }) { Text("Quitar", color = NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { quita = null }) { Text("Cancelar") } },
        )
    }
}

/**
 * Los textos de la propuesta: la IA los escribe con las partidas y aquí se corrigen. Lo escrito queda en el borrador al momento (cerrar no pierde
 * nada) y viaja al guardar.
 */
@Composable
internal fun HojaTextos(
    b: Borrador,
    onCambio: (TextosCotizacionRules.Textos) -> Unit,
    onRedactar: suspend (String) -> String?,
    onDeshacer: (Borrador) -> Unit,
    onCerrar: () -> Unit,
) {
    val envio = recordarEnvio()
    val haptics = rememberNxHaptics()
    var indicacion by rememberSaveable { mutableStateOf("") }
    var aviso by remember { mutableStateOf<String?>(null) }
    var antes by remember { mutableStateOf<Borrador?>(null) }
    val t = b.textos
    val libre = !envio.ocupado
    NxSheet(onDismiss = { if (libre) onCerrar() }, titulo = "Textos de la propuesta", abrirCompleta = true, etiquetaAccion = "Listo", onAccion = onCerrar, accionHabilitada = libre) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (b.partidas.isEmpty()) {
                Text("Agrega partidas y la IA escribe los textos con ellas.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            } else {
                NxFormTextField(
                    value = indicacion,
                    onValueChange = { indicacion = it.take(TextosCotizacionRules.MAX_INDICACION) },
                    label = "Algo que deba decir (opcional)",
                    singleLine = false,
                )
                NxPrimaryButton(
                    text = if (TextosCotizacionRules.sinTextos(t)) "Redactar con IA" else "Redactar de nuevo",
                    onClick = {
                        haptics.tick()
                        val previo = b
                        aviso = null
                        envio.enviar("No se pudo redactar") {
                            val via = onRedactar(indicacion)
                            antes = previo
                            aviso = TextosCotizacionRules.avisoDeRedaccion(via, previo.partidas.size)
                            haptics.exito()
                        }
                    },
                    enabled = libre,
                    loading = envio.ocupado,
                    icon = Icons.Outlined.AutoAwesome,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                )
            }
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            aviso?.let { a ->
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
                    Text(a, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    antes?.let { previo -> NxTextButton(text = "Deshacer", onClick = { onDeshacer(previo); antes = null; aviso = null }) }
                }
            }
            Text("Alcance ejecutivo", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            NxFormTextField(t.intro, { onCambio(t.copy(intro = it)) }, "Introducción", singleLine = false, minLines = 3, readOnly = !libre)
            NxFormTextField(t.beneficios, { onCambio(t.copy(beneficios = it)) }, "Beneficios, uno por renglón", singleLine = false, minLines = 3, readOnly = !libre)
            NxFormTextField(t.cierre, { onCambio(t.copy(cierre = it)) }, "Resultado esperado", singleLine = false, minLines = 2, readOnly = !libre)
            t.bloques.forEachIndexed { i, bloque ->
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Apartado ${i + 1}", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, modifier = Modifier.weight(1f))
                    NxTextButton(
                        text = "Quitar",
                        onClick = { haptics.tick(); onCambio(TextosCotizacionRules.sinBloque(t, bloque.clave)) },
                        enabled = libre,
                        contentColor = NxColors.DangerText,
                    )
                }
                NxFormTextField(bloque.titulo, { onCambio(TextosCotizacionRules.conBloque(t, bloque.copy(titulo = it))) }, "Título", singleLine = false, readOnly = !libre)
                NxFormTextField(bloque.texto, { onCambio(TextosCotizacionRules.conBloque(t, bloque.copy(texto = it))) }, "Texto", singleLine = false, minLines = 3, readOnly = !libre)
                NxFormTextField(bloque.vinetas, { onCambio(TextosCotizacionRules.conBloque(t, bloque.copy(vinetas = it))) }, "Puntos, uno por renglón", singleLine = false, minLines = 2, readOnly = !libre)
            }
            NxTextButton(text = "Agregar un apartado", onClick = { haptics.tick(); onCambio(TextosCotizacionRules.conBloqueNuevo(t)) }, enabled = libre, icon = Icons.Default.Add)
            Text("Lo que dejes vacío lo completa el PDF con el texto general.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}

// ── En la ficha ─────────────────────────────────────────────────────────────

/** «Guardar como plantilla» y, si las hay, las versiones que ya vio el cliente. Sin respuesta, las versiones no se enseñan (como la web). */
@Composable
internal fun PlantillaYVersiones(cotizacionId: Long, cambio: String?, onAviso: (String) -> Unit) {
    val contexto = LocalContext.current
    val repo = remember { CotizacionesRepository(contexto) }
    var versiones by remember(cotizacionId) { mutableStateOf<List<CotizacionVersionDto>>(emptyList()) }
    var abierta by remember { mutableStateOf(false) }
    LaunchedEffect(cotizacionId, cambio) {
        try {
            versiones = repo.versiones(cotizacionId)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (versiones.isNotEmpty()) {
            NxGrupo(titulo = "Versiones anteriores") {
                versiones.forEachIndexed { i, v ->
                    NxFila(
                        principal = TextosCotizacionRules.tituloDeVersion(v),
                        secundario = TextosCotizacionRules.detalleDeVersion(v, NxFormat.dateTime(v.at)).ifEmpty { null },
                        inicio = { Mosaico(Icons.Outlined.History) },
                        separador = i < versiones.lastIndex,
                    )
                }
            }
        }
        NxGrupo {
            NxFila(
                principal = "Guardar como plantilla",
                secundario = "Para empezar otras con sus textos y términos",
                inicio = { Mosaico(Icons.Outlined.ContentCopy) },
                onClick = { abierta = true },
                flecha = false,
                separador = false,
            )
        }
    }
    if (abierta) {
        HojaGuardarPlantilla(
            onGuardar = { nombre, conPartidas -> repo.guardarPlantilla(nombre, cotizacionId, conPartidas) },
            onHecha = { abierta = false; onAviso("Plantilla guardada. Aparece al empezar una cotización nueva.") },
            onCerrar = { abierta = false },
        )
    }
}

@Composable
private fun HojaGuardarPlantilla(onGuardar: suspend (String, Boolean) -> Unit, onHecha: () -> Unit, onCerrar: () -> Unit) {
    val envio = recordarEnvio()
    val haptics = rememberNxHaptics()
    var nombre by rememberSaveable { mutableStateOf("") }
    var conPartidas by rememberSaveable { mutableStateOf(true) }
    val limpio = TextosCotizacionRules.nombreDePlantilla(nombre)
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Guardar como plantilla",
        etiquetaAccion = "Guardar",
        onAccion = {
            limpio?.let { n ->
                envio.enviar("No se pudo guardar la plantilla") {
                    onGuardar(n, conPartidas)
                    haptics.exito()
                    onHecha()
                }
            }
        },
        accionHabilitada = limpio != null && !envio.ocupado,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (limpio == null) "Ponle nombre a la plantilla" else null,
    ) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxFormTextField(nombre, { nombre = it.take(TextosCotizacionRules.MAX_NOMBRE_PLANTILLA) }, "Nombre")
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Con partidas y precios", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                    Text("Apagado, solo textos y términos", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                Switch(checked = conPartidas, onCheckedChange = { conPartidas = it }, enabled = !envio.ocupado)
            }
            Text("No se lleva al cliente, el folio ni las fechas. La ve toda la empresa.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
}
