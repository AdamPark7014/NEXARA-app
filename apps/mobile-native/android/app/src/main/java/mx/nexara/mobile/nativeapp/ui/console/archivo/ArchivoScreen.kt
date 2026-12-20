package mx.nexara.mobile.nativeapp.ui.console.archivo

import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import java.time.ZoneId
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

data class ArchivoUiState(
    val filas: List<ArchivoRules.Fila>? = null,
    val error: String? = null,
    val aviso: String? = null,
    val reactivando: Long? = null,
)

class ArchivoViewModel(app: Application) : AndroidViewModel(app) {
    private val cotizaciones = CotizacionesRepository(app.applicationContext)
    private val extras = CoreExtrasRepository(app.applicationContext)
    private val _state = MutableStateFlow(ArchivoUiState())
    val state: StateFlow<ArchivoUiState> = _state
    private var tipo: ArchivoRules.Tipo? = null

    private fun hoy(): LocalDate = LocalDate.now(ZoneId.of("America/Mexico_City"))

    fun cargar(t: ArchivoRules.Tipo, forzar: Boolean = false) {
        if (tipo == t && !forzar && _state.value.filas != null) return
        tipo = t
        _state.update { it.copy(error = null) }
        viewModelScope.launch {
            try {
                val filas = when (t) {
                    ArchivoRules.Tipo.COTIZACIONES -> cotizaciones.archivo().mapNotNull(ArchivoRules::deCotizacion)
                    ArchivoRules.Tipo.PROYECTOS -> extras.proyectosArchivo().mapNotNull { ArchivoRules.deProyecto(it, hoy()) }
                }
                _state.update { it.copy(filas = filas) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(filas = it.filas ?: emptyList(), error = e.toUserMessage("No se pudo cargar el archivo")) }
            }
        }
    }

    fun reactivar(f: ArchivoRules.Fila, fin: String? = null) {
        val t = tipo ?: return
        if (_state.value.reactivando != null) return
        _state.update { it.copy(reactivando = f.id, error = null, aviso = null) }
        viewModelScope.launch {
            try {
                when (t) {
                    ArchivoRules.Tipo.COTIZACIONES -> cotizaciones.reactivar(f.id)
                    ArchivoRules.Tipo.PROYECTOS -> extras.reactivarProyecto(f.id, fin)
                }
                val texto = if (t == ArchivoRules.Tipo.COTIZACIONES) "Regresó a Cotizaciones como borrador." else "Regresó a Proyectos."
                _state.update { s -> s.copy(reactivando = null, filas = s.filas?.filterNot { it.id == f.id }, aviso = texto) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _state.update { it.copy(reactivando = null, error = e.toUserMessage("No se pudo reactivar")) }
            }
        }
    }
}

/** El archivo de cotizaciones o de proyectos: se ve, se abre y se reactiva (Adam, 18-12-2026). */
@Composable
fun ArchivoScreen(
    tipo: ArchivoRules.Tipo,
    onAbrir: (Long) -> Unit,
    vm: ArchivoViewModel = viewModel(key = "archivo-${tipo.name}"),
) {
    val s by vm.state.collectAsState()
    LaunchedEffect(tipo) { vm.cargar(tipo) }
    var pideFecha by remember { mutableStateOf<ArchivoRules.Fila?>(null) }

    NxScreenScaffold(isRefreshing = false, onRefresh = { vm.cargar(tipo, forzar = true) }) {
        LazyColumn(
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            item(key = "explica") {
                Text(tipo.explicacion, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            }
            s.error?.let { item(key = "error") { NxErrorBlock(it, onRetry = { vm.cargar(tipo, forzar = true) }) } }
            s.aviso?.let { item(key = "aviso") { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) } }
            val filas = s.filas
            when {
                filas == null -> item(key = "cargando") { NxSkeletonList(itemCount = 4) }
                filas.isEmpty() -> item(key = "vacio") {
                    Text(tipo.vacio, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                }
                else -> item(key = "lista") {
                    NxGrupo {
                        filas.forEachIndexed { i, f ->
                            NxFila(
                                principal = f.titulo,
                                secundario = f.detalle,
                                separador = i < filas.lastIndex,
                                onClick = { onAbrir(f.id) },
                                fin = {
                                    NxSecondaryButton(
                                        text = "Reactivar",
                                        onClick = { if (f.vencioFin) pideFecha = f else vm.reactivar(f) },
                                        loading = s.reactivando == f.id,
                                        enabled = s.reactivando == null,
                                        modifier = Modifier.testTag("reactivar-${f.id}"),
                                    )
                                },
                            )
                        }
                    }
                }
            }
        }
    }

    pideFecha?.let { f ->
        var texto by remember(f.id) { mutableStateOf("") }
        val hoy = LocalDate.now(ZoneId.of("America/Mexico_City"))
        val problema = if (texto.isBlank()) null else ArchivoRules.problemaDeFecha(texto, hoy)
        AlertDialog(
            onDismissRequest = { pideFecha = null },
            title = { Text("Nueva fecha de fin") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Su fecha de fin ya pasó. ¿Para cuándo queda ahora?", style = MaterialTheme.typography.bodyMedium)
                    NxFormTextField(
                        value = texto,
                        onValueChange = { texto = it.take(10) },
                        label = "AAAA-MM-DD",
                        error = problema,
                        imeAction = ImeAction.Done,
                        modifier = Modifier.fillMaxWidth().testTag("archivo-fecha"),
                    )
                }
            },
            confirmButton = {
                TextButton(
                    enabled = texto.isNotBlank() && problema == null,
                    onClick = {
                        vm.reactivar(f, texto.trim())
                        pideFecha = null
                    },
                ) { Text("Reactivar") }
            },
            dismissButton = { TextButton(onClick = { pideFecha = null }) { Text("Cancelar") } },
        )
    }
}
