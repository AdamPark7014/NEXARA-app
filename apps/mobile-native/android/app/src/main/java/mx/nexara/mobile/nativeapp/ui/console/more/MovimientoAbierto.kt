package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.MovimientoStockDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.EscaneoRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.herramientas.EvidenciaPrestamoRules
import mx.nexara.mobile.nativeapp.ui.console.herramientas.FotosDeEvidencia
import mx.nexara.mobile.nativeapp.ui.console.herramientas.MiniaturasProtegidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/** Un movimiento ya registrado: quién, a dónde, para qué, sus series y sus fotos. A una salida se le agrega la que faltó. */
@Composable
internal fun HojaDeMovimientoHecho(
    m: MovimientoStockDto,
    opera: Boolean,
    onHecho: (String) -> Unit,
    /** `true` mientras sube las fotos: quien pinta la lista no deja abrir otro renglón. */
    alOcupar: (Boolean) -> Unit = {},
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember { EscaneoRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    var nuevas by remember { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var camara by remember { mutableStateOf(false) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val agrega = EvidenciaSalidaRules.agregaFotos(m, opera)
    DisposableEffect(guardando) {
        alOcupar(guardando)
        onDispose { alOcupar(false) }
    }

    fun guardar() {
        val id = m.id ?: return
        if (guardando || nuevas.isEmpty()) return
        guardando = true
        error = null
        alcance.launch {
            try {
                repo.evidenciaDeMovimiento(id, nuevas)
                onHecho(if (nuevas.size == 1) "Foto guardada en el movimiento." else "Fotos guardadas en el movimiento.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudieron guardar las fotos")
            } finally {
                guardando = false
            }
        }
    }

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        // En negativo: un movimiento y una existencia pueden llevar el mismo número.
        idEnPanel = m.id?.let { -it },
        titulo = AlmacenRules.etiquetaMovimiento(m.type),
        abrirCompleta = true,
        etiquetaAccion = if (agrega && nuevas.isNotEmpty()) "Guardar" else null,
        onAccion = { guardar() },
        accionHabilitada = !guardando,
        accionCargando = guardando,
    ) {
        Column(
            Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(AlmacenRules.tituloMovimiento(m), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            val datos = listOfNotNull(
                "Cantidad" to AlmacenRules.formato(AlmacenRules.numero(m.quantity)),
                AlmacenRules.rutaMovimiento(m)?.let { "Almacén" to it },
                m.recibidoPor?.nombre?.trim()?.ifEmpty { null }?.let { "Se lo llevó" to it },
                m.activity?.let { "Actividad" to EvidenciaSalidaRules.textoActividad(it) },
                "Lo registró" to AlmacenRules.quienLoHizo(m),
                m.createdAt?.takeIf { it.isNotBlank() }?.let { "Cuándo" to NxFormat.dateTime(it) },
                m.movementNumber?.trim()?.ifEmpty { null }?.let { "Folio" to it },
                m.notes?.trim()?.ifEmpty { null }?.let { "Nota" to it },
            )
            NxGrupo {
                datos.forEachIndexed { i, (que, valor) ->
                    NxFila(principal = valor, secundario = que, separador = i < datos.lastIndex)
                }
            }
            val series = m.series.orEmpty()
            if (series.isNotEmpty()) {
                Text("Números de serie", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                Text(series.joinToString("\n"), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
            val pendientes = EvidenciaSalidaRules.pendientes(m)
            if (pendientes.isNotEmpty()) {
                Text(pendientes.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            MiniaturasProtegidas(EvidenciaPrestamoRules.urls(m.fotos), descripcion = "Foto de lo que salió")
            if (agrega) {
                FotosDeEvidencia(
                    titulo = if (m.fotos.isNullOrEmpty()) "Foto de lo que salió" else "Agregar otra foto",
                    fotos = nuevas,
                    maximo = EvidenciaSalidaRules.MAX_FOTOS,
                    enabled = !guardando,
                    onTomar = { camara = true },
                    onQuitar = { quitada -> nuevas = nuevas.filter { it !== quitada } },
                )
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
    if (camara) {
        LiveCameraCaptureDialog(
            title = "Lo que salió",
            requireLocation = false,
            captureLocation = false,
            subtitle = "Que se vea el material y, si se puede, su etiqueta o número de serie.",
            onCaptured = { foto ->
                nuevas = (nuevas + foto).take(EvidenciaSalidaRules.MAX_FOTOS)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}
