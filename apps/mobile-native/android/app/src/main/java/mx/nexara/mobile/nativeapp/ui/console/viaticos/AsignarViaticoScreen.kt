package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import android.app.Application
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.produceState
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi

data class AsignarViaticoUiState(
    val personas: List<Pair<Long, String>> = emptyList(),
    /** Nulo mientras carga: proyectos activos y clientes de servicio. */
    val opciones: OpcionesDestino? = null,
    val enviando: Boolean = false,
    val error: String? = null,
)

class AsignarViaticoViewModel(app: Application) : AndroidViewModel(app) {
    private val usuarios = ConsoleRepository(app.applicationContext)
    private val viaticos = ViaticosRepository(app.applicationContext)

    private val _state = MutableStateFlow(AsignarViaticoUiState())
    val state: StateFlow<AsignarViaticoUiState> = _state

    init {
        viewModelScope.launch {
            try {
                val lista = withContext(Dispatchers.IO) { usuarios.usersFetch() }
                _state.update { s -> s.copy(personas = lista.map { it.id to it.nombre }.sortedBy { it.second }) }
            } catch (e: Throwable) {
                _state.update { it.copy(error = e.toUserMessage("No se pudo cargar al personal")) }
            }
        }
        viewModelScope.launch {
            val opciones = withContext(Dispatchers.IO) { viaticos.opcionesDestino() }
            _state.update { it.copy(opciones = opciones) }
        }
    }

    suspend fun rubros(foraneo: Boolean): List<Pair<String, String>> = viaticos.rubros(foraneo)

    fun asignar(personaId: Long, destino: DestinoElegido, centavos: Long, categoria: String, motivo: String, onListo: () -> Unit) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, error = null) }
        viewModelScope.launch {
            try {
                val creado = withContext(Dispatchers.IO) { viaticos.asignar(personaId, destino, centavos, categoria, motivo) }
                _state.update { it.copy(enviando = false) }
                creado.id?.let {
                    Deshacer.ofrecer("Viático asignado", Deshacer.TIPO_VIATICO, listOf(it), detalle = "Le avisamos en unos segundos")
                }
                onListo()
            } catch (e: Throwable) {
                _state.update { it.copy(enviando = false, error = e.toUserMessage("No se pudo asignar el viático")) }
            }
        }
    }
}

/** Dirección le asigna un viático a alguien, cargado a un proyecto, a un servicio u operativo. */
@Composable
fun AsignarViaticoScreen(onCreado: () -> Unit, vm: AsignarViaticoViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    var consulta by remember { mutableStateOf("") }
    var personaId by remember { mutableStateOf<Long?>(null) }
    var destino by remember { mutableStateOf<DestinoGasto?>(null) }
    var eleccion by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var foraneo by remember { mutableStateOf(false) }
    var importe by remember { mutableStateOf("") }
    var categoriaElegida by remember { mutableStateOf("ALIMENTACION") }
    var motivo by remember { mutableStateOf("") }

    val rubros by produceState(DestinoGastoRules.rubros(foraneo), foraneo) { value = vm.rubros(foraneo) }
    val categoria = DestinoGastoRules.rubroVigente(categoriaElegida, rubros)
    val proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO }
    val clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO }
    val elegido = DestinoGastoRules.elegido(destino, proyectoId, clienteId, foraneo)
    val centavos = Dinero.parsearCentavos(importe) ?: 0L
    val persona = state.personas.firstOrNull { it.first == personaId }
    val completo = AsignarViaticoRules.completo(personaId, elegido, centavos, motivo)

    NxScreenScaffold {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item(key = "quien") { NxSectionHeader(title = "¿A quién?") }
            if (persona != null) {
                item(key = "persona") {
                    NxFilterChip(
                        selected = true,
                        onClick = { personaId = null },
                        label = { Text(persona.second) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            } else {
                item(key = "buscar") {
                    NxFormTextField(
                        value = consulta,
                        onValueChange = { consulta = it },
                        label = "Buscar persona",
                        singleLine = true,
                        imeAction = ImeAction.Search,
                    )
                }
                items(AsignarViaticoRules.filtrarPersonas(state.personas, consulta), key = { "p-${it.first}" }) { (id, nombre) ->
                    Text(
                        nombre,
                        fontSize = 14.sp,
                        color = NxColors.Slate,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { personaId = id }
                            .padding(vertical = 10.dp),
                    )
                }
            }

            if (persona != null) {
                item(key = "destino") {
                    SeccionDestinoGasto(
                        destino = destino,
                        onDestino = { destino = it },
                        eleccion = eleccion,
                        onEleccion = { eleccion = it },
                        foraneo = foraneo,
                        onForaneo = { foraneo = it },
                        opciones = state.opciones,
                        error = null,
                        habilitado = !state.enviando,
                    )
                }
                item(key = "importe") {
                    CampoImporte(
                        valor = importe,
                        onValorChange = { importe = it },
                        label = "¿Cuánto?",
                        enabled = !state.enviando,
                    )
                }
                item(key = "categoria") {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSectionHeader(title = "¿En qué?")
                        rubros.forEach { (clave, etiqueta) ->
                            NxFilterChip(
                                selected = categoria == clave,
                                onClick = { categoriaElegida = clave },
                                label = { Text(etiqueta) },
                                modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp),
                            )
                        }
                    }
                }
                item(key = "motivo") {
                    NxFormTextField(
                        value = motivo,
                        onValueChange = { motivo = it },
                        label = "Concepto",
                        singleLine = false,
                        minLines = 2,
                        imeAction = ImeAction.Done,
                    )
                }
            }
            state.error?.let { e -> item(key = "error") { Text(e, fontSize = 13.sp, color = NxColors.DangerText) } }
            if (persona != null) {
                item(key = "enviar") {
                    NxPrimaryButton(
                        text = "Asignar viático",
                        enabled = completo && !state.enviando,
                        loading = state.enviando,
                        onClick = {
                            val p = personaId
                            val d = elegido
                            if (p != null && d != null) vm.asignar(p, d, centavos, categoria, motivo, onCreado)
                        },
                    )
                }
            }
        }
    }
}
