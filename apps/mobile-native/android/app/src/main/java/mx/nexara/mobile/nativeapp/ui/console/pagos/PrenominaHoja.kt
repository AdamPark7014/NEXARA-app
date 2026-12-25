package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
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
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.PrenominaFilaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PagoSemanalRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

/** «Prenómina»: lo sugerido de cada quien en el periodo y un borrador por persona elegida. Espejo: `PrenominaView.swift`. */
@Composable
internal fun PrenominaHoja(desdeInicial: String, hastaInicial: String, onCreados: () -> Unit, onCerrar: () -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { PagoSemanalRepository(context) }
    val scope = rememberCoroutineScope()
    var desde by remember { mutableStateOf(desdeInicial) }
    var hasta by remember { mutableStateOf(hastaInicial) }
    var filas by remember { mutableStateOf<List<PrenominaFilaDto>?>(null) }
    var elegidas by remember { mutableStateOf<Set<Long>>(emptySet()) }
    var errorCarga by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var resultado by remember { mutableStateOf<String?>(null) }
    val faltaPeriodo = PrenominaRules.faltaPeriodo(desde, hasta)

    LaunchedEffect(desde, hasta, intento) {
        filas = null
        errorCarga = null
        error = null
        if (faltaPeriodo != null) return@LaunchedEffect
        try {
            val leidas = repo.prenomina(desde, hasta)
            elegidas = leidas.filter(PrenominaRules::seElige).mapNotNull { it.userId }.toSet()
            filas = leidas
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            errorCarga = e.toUserMessage("No se pudo calcular la prenómina")
        }
    }

    resultado?.let { texto ->
        NxSheet(onDismiss = onCerrar, titulo = "Prenómina", etiquetaAccion = "Listo", onAccion = onCerrar) {
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        }
        return
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Prenómina",
        subtitulo = "Crea un pago en borrador por persona. El dinero no se mueve hasta marcarlo pagado.",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = when (elegidas.size) {
            0 -> "Crear borradores"
            1 -> "Crear 1 borrador"
            else -> "Crear ${elegidas.size} borradores"
        },
        accionHabilitada = filas != null && elegidas.isNotEmpty() && !enviando,
        accionCargando = enviando,
        onAccion = {
            val leidas = filas
            if (leidas != null && !enviando) {
                enviando = true
                error = null
                scope.launch {
                    runCatching { repo.crearBorradores(desde, hasta, elegidas.toList()) }
                        .onSuccess {
                            resultado = PrenominaRules.resultado(it, leidas)
                            onCreados()
                        }
                        .onFailure { error = it.toUserMessage("No se pudieron crear los borradores") }
                    enviando = false
                }
            }
        },
    ) {
        DatePickerField(label = "Desde", value = desde, onValueChange = { if (!enviando) desde = it })
        DatePickerField(label = "Hasta", value = hasta, onValueChange = { if (!enviando) hasta = it })
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        val leidas = filas
        val falla = errorCarga
        when {
            faltaPeriodo != null -> Text(faltaPeriodo, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            falla != null -> NxErrorBlock(falla, onRetry = { intento++ })
            leidas == null -> NxSkeletonList(itemCount = 5, itemHeight = 56.dp)
            leidas.isEmpty() -> Text("No hay personal en esta empresa.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            else -> {
                PrenominaRules.aviso(leidas)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
                Text(
                    "${Dinero.pesos(PrenominaRules.total(leidas, elegidas))} entre ${elegidas.size} de ${leidas.size}",
                    style = MaterialTheme.typography.titleMedium,
                    color = NxColors.Slate,
                )
                NxGrupo {
                    leidas.forEachIndexed { i, f ->
                        val id = f.userId
                        val puede = PrenominaRules.seElige(f)
                        val marcada = id != null && id in elegidas
                        NxFila(
                            principal = f.nombre.orEmpty().ifEmpty { "Sin nombre" },
                            secundario = PrenominaRules.detalle(f),
                            inicio = {
                                Icon(
                                    if (marcada) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked,
                                    contentDescription = if (marcada) "Elegida" else "Sin elegir",
                                    tint = if (marcada) NxColors.BrandDark else NxColors.Muted,
                                    modifier = Modifier.size(24.dp),
                                )
                            },
                            fin = {
                                Text(
                                    PrenominaRules.monto(f),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = if (puede) NxColors.Slate else NxColors.Muted,
                                )
                            },
                            onClick = if (puede && id != null && !enviando) {
                                { elegidas = if (marcada) elegidas - id else elegidas + id }
                            } else {
                                null
                            },
                            separador = i < leidas.lastIndex,
                        )
                    }
                }
            }
        }
    }
}
