package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.data.viaticos.ViaticosRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

data class AsignarViaticoUiState(
    val personas: List<Pair<Long, String>> = emptyList(),
    /** El retrato de cada quien, por id. */
    val fotos: Map<Long, String> = emptyMap(),
    /** Nulo mientras carga: proyectos activos y clientes de servicio. */
    val opciones: OpcionesDestino? = null,
    val vehiculos: List<Pair<Long, String>> = emptyList(),
    val actividades: List<Pair<Long, String>> = emptyList(),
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
                _state.update { s ->
                    s.copy(
                        personas = lista.map { it.id to it.nombre }.sortedBy { it.second },
                        fotos = lista.mapNotNull { p -> p.avatarUrl?.let { p.id to it } }.toMap(),
                    )
                }
            } catch (e: Throwable) {
                _state.update { it.copy(error = e.toUserMessage("No se pudo cargar al personal")) }
            }
        }
        viewModelScope.launch {
            val opciones = withContext(Dispatchers.IO) { viaticos.opcionesDestino() }
            _state.update { it.copy(opciones = opciones) }
        }
        // «Más datos» es opcional: si no cargan, se asigna sin ellos.
        viewModelScope.launch {
            val autos = withContext(Dispatchers.IO) { runCatching { viaticos.vehiculos() }.getOrDefault(emptyList()) }
            _state.update { it.copy(vehiculos = autos) }
        }
        viewModelScope.launch {
            val actividades = withContext(Dispatchers.IO) { runCatching { viaticos.actividades() }.getOrDefault(emptyList()) }
            _state.update { it.copy(actividades = actividades) }
        }
    }

    suspend fun rubros(foraneo: Boolean): List<Pair<String, String>> = viaticos.rubros(foraneo)

    fun asignar(asignacion: AsignacionDeViatico, onListo: () -> Unit) {
        if (_state.value.enviando) return
        _state.update { it.copy(enviando = true, error = null) }
        viewModelScope.launch {
            try {
                val r = withContext(Dispatchers.IO) { viaticos.asignar(asignacion) }
                _state.update { it.copy(enviando = false) }
                val ids = r.viaticos.orEmpty().mapNotNull { it.id }
                if (ids.isNotEmpty()) {
                    val total = r.montoTotal?.let(Dinero::deApi) ?: (asignacion.centavos * asignacion.personas.size)
                    Deshacer.ofrecer(
                        AsignarViaticoRules.avisoAsignado(r.creados ?: ids.size, total), Deshacer.TIPO_VIATICO, ids,
                        detalle = if (ids.size == 1) "Le avisamos en unos segundos" else "Les avisamos en unos segundos",
                    )
                }
                onListo()
            } catch (e: Throwable) {
                _state.update { it.copy(enviando = false, error = e.toUserMessage("No se pudo asignar el viático")) }
            }
        }
    }
}

/** Asignar el mismo viático a una persona o a toda la cuadrilla, cargado a un proyecto, a un servicio u operativo. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AsignarViaticoScreen(onCreado: () -> Unit, vm: AsignarViaticoViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    var consulta by remember { mutableStateOf("") }
    var personas by remember { mutableStateOf<List<Long>>(emptyList()) }
    /** Ya se eligió a la gente: la lista se recoge y sigue el resto. */
    var genteLista by remember { mutableStateOf(false) }
    var destino by remember { mutableStateOf<DestinoGasto?>(null) }
    var eleccion by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var foraneo by remember { mutableStateOf(false) }
    var importe by remember { mutableStateOf("") }
    var categoriaElegida by remember { mutableStateOf("ALIMENTACION") }
    var motivo by remember { mutableStateOf("") }
    var masDatos by remember { mutableStateOf(false) }
    var actividades by remember { mutableStateOf<List<Long>>(emptyList()) }
    var vehiculo by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var desde by remember { mutableStateOf("") }
    var hasta by remember { mutableStateOf("") }

    val rubros by produceState(DestinoGastoRules.rubros(foraneo), foraneo) { value = vm.rubros(foraneo) }
    val categoria = DestinoGastoRules.rubroVigente(categoriaElegida, rubros)
    val proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO }
    val clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO }
    val elegido = DestinoGastoRules.elegido(destino, proyectoId, clienteId, foraneo)
    val centavos = Dinero.parsearCentavos(importe) ?: 0L
    val falta = AsignarViaticoRules.falta(personas, elegido, centavos, desde, hasta)

    NxScreenScaffold {
        Column(Modifier.fillMaxSize().imePadding()) {
            LazyColumn(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "quien") { NxSectionHeader(title = if (personas.size > 1) "¿A quién? · ${personas.size} personas" else "¿A quién?") }
                if (personas.isNotEmpty()) {
                    item(key = "elegidas") {
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            personas.forEach { id ->
                                NxFilterChip(
                                    selected = true,
                                    onClick = {
                                        personas = personas - id
                                        if (personas.isEmpty()) genteLista = false
                                    },
                                    label = { Text((state.personas.firstOrNull { it.first == id }?.second ?: "Persona $id") + "  ✕") },
                                )
                            }
                        }
                    }
                }
                if (!genteLista) {
                    item(key = "buscar") {
                        NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar persona")
                    }
                    item(key = "personas") {
                        val lista = AsignarViaticoRules.filtrarPersonas(state.personas, consulta)
                        if (lista.isNotEmpty()) NxGrupo(vidrio = true) {
                            lista.forEachIndexed { i, (id, nombre) ->
                                NxFila(
                                    principal = nombre,
                                    inicio = { NxAvatar(nombre, fotoUrl = state.fotos[id], lado = 36.dp) },
                                    flecha = false,
                                    fin = if (id in personas) ({ Icon(Icons.Default.Check, contentDescription = "Elegida", tint = NxTheme.colors.brandText) }) else null,
                                    onClick = { personas = AsignarViaticoRules.alternar(personas, id) },
                                    separador = i < lista.lastIndex,
                                )
                            }
                        }
                    }
                } else {
                    item(key = "agregar") { NxTextButton(text = "Agregar a alguien más", onClick = { genteLista = false }) }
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
                            label = if (personas.size > 1) "¿Cuánto recibe cada quien?" else "¿Cuánto?",
                            enabled = !state.enviando,
                        )
                    }
                    item(key = "categoria") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            NxSectionHeader(title = "¿En qué?")
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                rubros.forEach { (clave, etiqueta) ->
                                    NxFilterChip(
                                        selected = categoria == clave,
                                        onClick = { categoriaElegida = clave },
                                        label = { Text(etiqueta) },
                                        modifier = Modifier.heightIn(min = 44.dp),
                                    )
                                }
                            }
                        }
                    }
                    item(key = "motivo") {
                        NxFormTextField(
                            value = motivo,
                            onValueChange = { motivo = it },
                            label = "Para qué (opcional)",
                            singleLine = false,
                            minLines = 2,
                            imeAction = ImeAction.Done,
                        )
                    }
                    item(key = "mas") {
                        NxTextButton(
                            text = if (masDatos) "Ocultar más datos" else "Más datos: periodo, actividades y vehículo",
                            onClick = { masDatos = !masDatos },
                        )
                    }
                    if (masDatos) {
                        item(key = "periodo") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                DatePickerField(label = "Desde", value = desde, onValueChange = { desde = it })
                                DatePickerField(label = "Hasta", value = hasta, onValueChange = { hasta = it })
                                NxTextButton(
                                    text = "Esta semana",
                                    onClick = { AsignarViaticoRules.semana(NxFormat.hoyMexico()).let { (d, h) -> desde = d; hasta = h } },
                                )
                            }
                        }
                        item(key = "actividades") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                PickerField(
                                    label = "Actividades que cubre",
                                    value = "",
                                    placeholder = if (state.actividades.isEmpty()) "No hay actividades a la vista" else "Agregar actividad",
                                    options = state.actividades.filter { it.first !in actividades },
                                    optionText = { it.second },
                                    onPick = { a -> a?.let { actividades = actividades + it.first } },
                                    allowClear = false,
                                )
                                actividades.forEach { id ->
                                    NxFila(
                                        principal = state.actividades.firstOrNull { it.first == id }?.second ?: "Actividad $id",
                                        negrita = false,
                                        fin = { NxTextButton(text = "Quitar", onClick = { actividades = actividades - id }) },
                                    )
                                }
                            }
                        }
                        item(key = "vehiculo") {
                            PickerField(
                                label = "Vehículo",
                                value = vehiculo?.second.orEmpty(),
                                placeholder = "Sin vehículo",
                                options = state.vehiculos,
                                optionText = { it.second },
                                onPick = { vehiculo = it },
                                allowClear = true,
                            )
                        }
                    }
                }
                state.error?.let { e -> item(key = "error") { Text(e, fontSize = 13.sp, color = NxColors.DangerText) } }
            }
            if (!genteLista && personas.isNotEmpty()) {
                BarraDeCaptura(
                    texto = if (personas.size == 1) "Seguir con 1 persona" else "Seguir con ${personas.size} personas",
                    motivo = null,
                    habilitado = true,
                    enviando = false,
                ) { genteLista = true; consulta = "" }
            } else if (genteLista) {
                BarraDeCaptura(
                    texto = if (personas.size > 1) "Asignar ${Dinero.pesos(centavos * personas.size)}" else "Asignar viático",
                    motivo = falta ?: AsignarViaticoRules.cuenta(personas.size, centavos, actividades.size),
                    habilitado = falta == null && !state.enviando,
                    enviando = state.enviando,
                ) {
                    elegido?.let {
                        vm.asignar(
                            AsignacionDeViatico(personas, it, centavos, categoria, motivo, actividades, vehiculo?.first, desde, hasta),
                            onCreado,
                        )
                    }
                }
            }
        }
    }
}
