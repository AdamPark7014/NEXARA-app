package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CotizacionDeActividadDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CotizacionAbiertaRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import retrofit2.HttpException

/**
 * «Pedirle apoyo solo en esta»: a quien la trabaja le abre su cotización; a quien la abrió le dice en qué va y le deja
 * cerrarla. Sin cotización abierta no pinta nada. Como `CotizacionAbiertaTarjeta.tsx` en la web.
 */
@Composable
internal fun CotizacionAbiertaSection(activityId: Long, refreshKey: Int, onAviso: (String) -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { CotizacionAbiertaRepository(context) }
    val scope = rememberCoroutineScope()
    var abierta by remember(activityId) { mutableStateOf<CotizacionDeActividadDto?>(null) }
    var editando by remember(activityId) { mutableStateOf(false) }
    var preguntaCerrar by remember(activityId) { mutableStateOf(false) }
    var cerrando by remember(activityId) { mutableStateOf(false) }

    LaunchedEffect(activityId, refreshKey) {
        try {
            abierta = repo.leer(activityId)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            // Sin señal o sin acceso: esta tarjeta no estorba.
        }
    }

    val a = abierta ?: return
    NxPanelShell {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(CotizacionAbiertaRules.encabezado(a), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            val sobre = listOfNotNull(a.titulo, a.cliente).filter { it.isNotBlank() }.joinToString(" · ")
            if (sobre.isNotEmpty()) Text(sobre, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            Text(CotizacionAbiertaRules.detalle(a), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            if (a.puedeEditar == true) {
                NxPrimaryButton(text = "Abrir la cotización", onClick = { editando = true }, modifier = Modifier.fillMaxWidth())
            }
            if (a.puedeCerrar == true) {
                NxTextButton("Cerrarle el acceso", onClick = { preguntaCerrar = true }, enabled = !cerrando, contentColor = NxColors.DangerText)
            }
        }
    }

    if (preguntaCerrar) {
        AlertDialog(
            onDismissRequest = { preguntaCerrar = false },
            title = { Text("¿Cerrarle el acceso?") },
            text = { Text("${a.para.orEmpty()} ya no podrá cambiar esta cotización. Lo que guardó se queda.") },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = {
                    preguntaCerrar = false
                    cerrando = true
                    scope.launch {
                        try {
                            abierta = repo.cerrar(activityId)
                            onAviso("Le cerraste el acceso a la cotización")
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            onAviso(e.toUserMessage("No se pudo cerrar"))
                        } finally {
                            cerrando = false
                        }
                    }
                }) { Text("Cerrar acceso", color = NxColors.DangerText, fontWeight = FontWeight.Bold) }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { preguntaCerrar = false }) { Text("Volver") }
            },
        )
    }

    if (editando) {
        HojaCotizacionAbierta(a, activityId, repo, onCambio = { abierta = it }, onAviso = onAviso) { editando = false }
    }
}

@Composable
private fun HojaCotizacionAbierta(
    abierta: CotizacionDeActividadDto,
    activityId: Long,
    repo: CotizacionAbiertaRepository,
    onCambio: (CotizacionDeActividadDto) -> Unit,
    onAviso: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    // Con otra versión del servidor se empieza de lo que él tiene.
    val inicial = remember(abierta.version) { CotizacionAbiertaRules.desde(abierta.partidas) }
    var partidas by remember(abierta.version) { mutableStateOf(inicial) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var preguntaSalir by remember { mutableStateOf(false) }
    val sucio = partidas.filterNot { it.enBlanco } != inicial
    val cambiar = { r: CotizacionAbiertaRules.Renglon ->
        partidas = partidas.map { if (it.clave == r.clave) r else it }
        error = null
    }

    fun guardar() {
        val version = abierta.version ?: return
        CotizacionAbiertaRules.falta(partidas)?.let {
            error = it
            return
        }
        if (guardando) return
        guardando = true
        error = null
        scope.launch {
            try {
                onCambio(repo.guardar(activityId, CotizacionAbiertaRules.cuerpo(version, partidas)))
                onAviso("Cotización guardada")
                onCerrar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo guardar. Lo que escribiste sigue aquí.")
                // Alguien más guardó: se trae lo suyo, como dice el aviso del servidor.
                if ((e as? HttpException)?.code() == 409) runCatching { repo.leer(activityId) }.getOrNull()?.let(onCambio)
            } finally {
                guardando = false
            }
        }
    }

    if (preguntaSalir) {
        AlertDialog(
            onDismissRequest = { preguntaSalir = false },
            title = { Text("¿Salir sin guardar?") },
            text = { Text("Se pierden los cambios de esta cotización.") },
            confirmButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onCerrar) {
                    Text("Salir", color = NxColors.DangerText, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { preguntaSalir = false }) { Text("Seguir") }
            },
        )
    }

    NxSheet(
        onDismiss = { if (!guardando) { if (sucio) preguntaSalir = true else onCerrar() } },
        protegida = sucio,
        titulo = abierta.folio ?: "Cotización",
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        accionHabilitada = sucio,
        accionCargando = guardando,
        onAccion = { guardar() },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            Text(
                "Quien te la pidió revisa y la envía al cliente.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            partidas.forEach { r ->
                NxPanelShell {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            NxFormTextField(
                                value = r.concepto,
                                onValueChange = { cambiar(r.copy(concepto = it.take(500))) },
                                label = "Concepto",
                                modifier = Modifier.weight(1f),
                                singleLine = false,
                            )
                            IconButton(onClick = { partidas = partidas.filter { it.clave != r.clave } }) {
                                Icon(Icons.Default.Close, contentDescription = "Quitar partida", tint = NxColors.Muted)
                            }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NxFormTextField(
                                value = r.cantidad,
                                onValueChange = { cambiar(r.copy(cantidad = it.take(7))) },
                                label = "Cant.",
                                modifier = Modifier.weight(0.8f),
                                keyboardType = KeyboardType.Number,
                            )
                            NxFormTextField(
                                value = r.unidad,
                                onValueChange = { cambiar(r.copy(unidad = it.take(40))) },
                                label = "Unidad",
                                modifier = Modifier.weight(1f),
                            )
                            NxFormTextField(
                                value = r.precio,
                                onValueChange = { cambiar(r.copy(precio = it.take(14))) },
                                label = "Precio",
                                modifier = Modifier.weight(1.2f),
                                keyboardType = KeyboardType.Decimal,
                            )
                        }
                    }
                }
            }
            if (partidas.size < CotizacionAbiertaRules.MAX_PARTIDAS) {
                NxTextButton("Agregar partida", onClick = { partidas = CotizacionAbiertaRules.conOtro(partidas) })
            }
            Text(
                "Suma antes de IVA: ${NxFormat.money(CotizacionAbiertaRules.suma(partidas))}",
                style = MaterialTheme.typography.titleMedium,
                color = NxColors.Slate,
            )
        }
    }
}
