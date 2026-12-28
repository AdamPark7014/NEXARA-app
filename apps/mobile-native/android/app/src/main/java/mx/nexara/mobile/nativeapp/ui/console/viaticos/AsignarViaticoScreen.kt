package mx.nexara.mobile.nativeapp.ui.console.viaticos

import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividadDelGasto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import android.app.Application
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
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
import mx.nexara.mobile.nativeapp.ui.console.asignar.ActividadFija
import mx.nexara.mobile.nativeapp.ui.console.asignar.AsignarRules
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividad
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

data class AsignarViaticoUiState(
    val personas: List<Pair<Long, String>> = emptyList(),
    /** El retrato de cada quien, por id. */
    val fotos: Map<Long, String> = emptyMap(),
    val vehiculos: List<Pair<Long, String>> = emptyList(),
    /** Las listas que no se pudieron leer: «las personas», «los vehículos». */
    val noCargaron: Set<String> = emptySet(),
    val enviando: Boolean = false,
    val error: String? = null,
)

private const val PERSONAS = "las personas"
private const val VEHICULOS = "los vehículos"

class AsignarViaticoViewModel(app: Application) : AndroidViewModel(app) {
    private val usuarios = ConsoleRepository(app.applicationContext)
    private val viaticos = ViaticosRepository(app.applicationContext)

    private val _state = MutableStateFlow(AsignarViaticoUiState())
    val state: StateFlow<AsignarViaticoUiState> = _state

    init {
        cargar()
    }

    private fun <T> leer(nombre: String, pedir: suspend () -> List<T>, poner: (AsignarViaticoUiState, List<T>) -> AsignarViaticoUiState) {
        viewModelScope.launch {
            val lista = leerDeApoyo(pedir)
            _state.update { s -> if (lista == null) s.copy(noCargaron = s.noCargaron + nombre) else poner(s, lista).copy(noCargaron = s.noCargaron - nombre) }
        }
    }

    /** Todo, o solo lo que no llegó. */
    fun cargar(soloLoQueFalta: Boolean = false) {
        val s = _state.value
        fun toca(nombre: String) = !soloLoQueFalta || nombre in s.noCargaron
        if (toca(PERSONAS)) {
            leer(PERSONAS, { usuarios.usersFetch() }) { e, lista ->
                e.copy(
                    personas = lista.map { it.id to it.nombre }.sortedBy { it.second },
                    fotos = lista.mapNotNull { p -> p.avatarUrl?.let { p.id to it } }.toMap(),
                )
            }
        }
        // «Más datos» es opcional: si no cargan, se asigna sin ellos.
        if (toca(VEHICULOS)) leer(VEHICULOS, { viaticos.vehiculos() }) { e, autos -> e.copy(vehiculos = autos) }
    }

    /** Al volver a abrir la hoja, el error del intento anterior ya no dice nada. */
    fun abrir() {
        _state.update { it.copy(error = null) }
        cargar(soloLoQueFalta = true)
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
                        detalle = AsignarViaticoRules.detalleAsignado(r.viaticos.orEmpty().map { it.estatus }),
                    )
                }
                onListo()
            } catch (e: Throwable) {
                _state.update { it.copy(enviando = false, error = e.toUserMessage("No se pudo asignar el viático")) }
            }
        }
    }
}

/**
 * Asignar el mismo viático a una persona o a toda la cuadrilla, siempre ligado a una actividad: de ella sale a qué se carga. Abierto desde
 * una [actividad], la persona y el trabajo ya vienen puestos.
 */
@Composable
fun AsignarViaticoScreen(
    onCancelar: () -> Unit,
    onCreado: () -> Unit,
    actividad: ActividadFija? = null,
    vm: AsignarViaticoViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.abrir() }
    var consulta by remember { mutableStateOf("") }
    var personas by remember { mutableStateOf(listOfNotNull(actividad?.responsableId)) }
    /** Ya se eligió a la gente: la lista se recoge y sigue el resto. */
    var genteLista by remember { mutableStateOf(personas.isNotEmpty()) }
    var foraneo by remember { mutableStateOf(false) }
    var importe by remember { mutableStateOf("") }
    var categoriaElegida by remember { mutableStateOf("ALIMENTACION") }
    var motivo by remember { mutableStateOf("") }
    var masDatos by remember { mutableStateOf(false) }
    var actividades by remember { mutableStateOf(listOfNotNull(actividad?.let(AsignarRules::comoAsignable))) }
    var vehiculo by remember { mutableStateOf<Pair<Long, String>?>(null) }
    var desde by remember { mutableStateOf("") }
    var hasta by remember { mutableStateOf("") }

    val rubros by produceState(DestinoGastoRules.rubros(foraneo), foraneo) { value = vm.rubros(foraneo) }
    val categoria = DestinoGastoRules.rubroVigente(categoriaElegida, rubros)
    val centavos = Dinero.parsearCentavos(importe) ?: 0L
    val falta = AsignarViaticoRules.falta(personas, actividades.map { it.id }, centavos, desde, hasta)

    NxSheet(
        onDismiss = onCancelar,
        titulo = "Asignar viático",
        etiquetaAccion = when {
            genteLista -> "Asignar"
            personas.size > 1 -> "Seguir con ${personas.size} personas"
            personas.size == 1 -> "Seguir con 1 persona"
            else -> "Seguir"
        },
        accionHabilitada = if (genteLista) falta == null else personas.isNotEmpty(),
        accionCargando = state.enviando,
        motivoDeshabilitada = if (genteLista) falta else "Elige a quién",
        onAccion = {
            if (!genteLista) {
                genteLista = true
                consulta = ""
            } else {
                vm.asignar(
                    AsignacionDeViatico(personas, actividades.map { it.id }, centavos, categoria, motivo, foraneo, vehiculo?.first, desde, hasta),
                    onCreado,
                )
            }
        },
    ) {
        val aQuien = if (personas.size > 1) "¿A quién? · ${personas.size} personas" else "¿A quién?"
        if (!genteLista) {
            NxSectionHeader(title = aQuien)
            NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar persona")
            val lista = AsignarViaticoRules.filtrarPersonas(state.personas, consulta)
            NxAvisoDeApoyo(listOf(PERSONAS).filter { it in state.noCargaron }) { vm.cargar(soloLoQueFalta = true) }
            if (lista.isNotEmpty()) {
                NxGrupo {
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
            } else if (consulta.isNotBlank()) {
                Text("Nadie coincide con «$consulta».", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        } else {
            NxGrupo(titulo = aQuien) {
                personas.forEach { id ->
                    NxFila(
                        principal = state.personas.firstOrNull { it.first == id }?.second ?: "Persona $id",
                        negrita = false,
                        fin = {
                            NxTextButton(text = "Quitar", onClick = {
                                personas = personas - id
                                if (personas.isEmpty()) genteLista = false
                            })
                        },
                    )
                }
                NxFila(principal = "Agregar a alguien más", negrita = false, onClick = { genteLista = false }, separador = false)
            }
            if (actividad != null) {
                CampoActividad(actividades = null, elegida = AsignarRules.comoAsignable(actividad), onElegir = {}, habilitado = false, fija = true)
            } else {
                CampoActividadDelGasto(
                    elegidas = actividades,
                    onCambio = { actividades = it },
                    habilitado = !state.enviando,
                    varias = true,
                    terminadas = true,
                )
            }
            NxGrupo { FilaForaneo(foraneo, { foraneo = it }, habilitado = !state.enviando) }
            CampoImporte(
                valor = importe,
                onValorChange = { importe = it },
                label = if (personas.size > 1) "¿Cuánto recibe cada quien?" else "¿Cuánto?",
                enabled = !state.enviando,
            )
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it },
                label = "Para qué (opcional)",
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )
            RubrosDeGasto(rubros, categoria, habilitado = !state.enviando) { categoriaElegida = it }
            NxTextButton(
                text = if (masDatos) "Ocultar más datos" else "Más datos: periodo y vehículo",
                onClick = { masDatos = !masDatos },
            )
            if (masDatos) {
                NxAvisoDeApoyo(state.noCargaron.filter { it == VEHICULOS }) { vm.cargar(soloLoQueFalta = true) }
                DatePickerField(label = "Desde", value = desde, onValueChange = { desde = it })
                DatePickerField(label = "Hasta", value = hasta, onValueChange = { hasta = it })
                NxTextButton(
                    text = "Esta semana",
                    onClick = { AsignarViaticoRules.semana(NxFormat.hoyMexico()).let { (d, h) -> desde = d; hasta = h } },
                )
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
            if (falta == null) {
                Text(
                    AsignarViaticoRules.cuenta(personas.size, centavos, actividades.size),
                    style = MaterialTheme.typography.titleSmall,
                    color = NxColors.Slate,
                )
            }
        }
        state.error?.let { NxErrorBlock(it) }
    }
}
