package mx.nexara.mobile.nativeapp.ui.console.horarios

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.DiaHorarioDto
import mx.nexara.mobile.nativeapp.data.api.HorariosEquipoDto
import mx.nexara.mobile.nativeapp.data.api.MiHorarioDto
import mx.nexara.mobile.nativeapp.data.api.PersonaHorarioDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.HorariosRepository
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.ProgramarHorarioRequest
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSangrado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Icon
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextOverflow

/** Mi horario y los de mi gente. Un fallo al refrescar no borra lo que ya se veía. */
class HorariosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = HorariosRepository(app.applicationContext)

    private val _mio = MutableStateFlow(CargaUiState<MiHorarioDto>())
    val mio: StateFlow<CargaUiState<MiHorarioDto>> = _mio

    private val _equipo = MutableStateFlow(CargaUiState<HorariosEquipoDto>())
    val equipo: StateFlow<CargaUiState<HorariosEquipoDto>> = _equipo

    private val _enviando = MutableStateFlow(false)
    val enviando: StateFlow<Boolean> = _enviando

    private val _errorCambio = MutableStateFlow<String?>(null)
    val errorCambio: StateFlow<String?> = _errorCambio

    fun cargarMio() {
        val hoy = HorariosRules.hoy()
        cargar(_mio, "No se pudo cargar tu horario") { repo.mio(hoy.toString(), hoy.plusDays(7).toString()) }
    }

    /** El día del equipo que se mira: hoy o uno que viene, para dejar puesta la hora de entrada. */
    private val _dia = MutableStateFlow(HorariosRules.hoy())
    val dia: StateFlow<LocalDate> = _dia

    /** Lo que el servidor avisó al programar: se lee y se confirma. */
    private val _avisos = MutableStateFlow<List<String>>(emptyList())
    val avisos: StateFlow<List<String>> = _avisos

    fun cargarEquipo() {
        val dia = _dia.value.toString()
        cargar(_equipo, "No se pudieron cargar los horarios", vigente = { dia == _dia.value.toString() }) { repo.equipo(dia, dia) }
    }

    fun moverDia(dias: Long) {
        val nuevo = _dia.value.plusDays(dias)
        if (nuevo.isBefore(HorariosRules.hoy())) return
        _dia.value = nuevo
        _equipo.value = CargaUiState()
        cargarEquipo()
    }

    fun limpiarError() {
        _errorCambio.value = null
        _avisos.value = emptyList()
    }

    fun programar(persona: PersonaHorarioDto, entrada: String, salida: String, motivo: String, onListo: () -> Unit) =
        cambiar(persona, onListo) { id, fecha ->
            val r = repo.programar(
                ProgramarHorarioRequest(
                    userIds = listOf(id),
                    fechas = listOf(fecha),
                    horaEntrada = entrada,
                    horaSalida = salida,
                    motivo = motivo.trim().ifEmpty { null },
                    forzarSolapes = _avisos.value.isNotEmpty(),
                ),
            )
            if (r.requiereConfirmacion == true) _avisos.value = HorariosRules.avisos(r.avisos)
            r.requiereConfirmacion != true
        }

    fun volverAlDeSiempre(persona: PersonaHorarioDto, onListo: () -> Unit) = cambiar(persona, onListo) { id, fecha ->
        repo.quitar(id, fecha)
        true
    }

    fun cambiarSalida(persona: PersonaHorarioDto, hasta: String, motivo: String, extender: Boolean, onListo: () -> Unit) =
        cambiar(persona, onListo) { id, fecha ->
            repo.cambiarSalida(id, fecha, hasta, motivo, extender)
            true
        }

    /** Un cambio a la vez. [hacer] contesta si quedó guardado; si no, la hoja sigue abierta. */
    private fun cambiar(persona: PersonaHorarioDto, onListo: () -> Unit, hacer: suspend (Long, String) -> Boolean) {
        val id = persona.id ?: return
        val fecha = persona.dias?.firstOrNull()?.fecha ?: return
        if (_enviando.value) return
        _enviando.value = true
        _errorCambio.value = null
        viewModelScope.launch {
            try {
                if (hacer(id, fecha)) {
                    onListo()
                    cargarEquipo()
                }
            } catch (e: Throwable) {
                _errorCambio.value = e.toUserMessage("No se pudo cambiar el horario")
            } finally {
                _enviando.value = false
            }
        }
    }

    private fun <T> cargar(estado: MutableStateFlow<CargaUiState<T>>, fallo: String, vigente: () -> Boolean = { true }, pedir: suspend () -> T) {
        estado.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = pedir()
                if (vigente()) estado.update { CargaUiState(cargando = false, datos = datos) }
            } catch (e: Throwable) {
                val texto = e.toUserMessage(fallo)
                if (vigente()) estado.update {
                    it.copy(
                        cargando = false,
                        refrescando = false,
                        error = if (it.hayDatos) null else texto,
                        avisoRefresco = if (it.hayDatos) texto else null,
                    )
                }
            }
        }
    }
}

/** Pestaña «Horarios» de Asistencias. [checa]: lleva horario propio; [gestiona]: tiene gente a su cargo. [onAusencias] abre vacaciones y permisos. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HorariosPanel(
    checa: Boolean,
    gestiona: Boolean,
    modifier: Modifier = Modifier,
    onAusencias: (() -> Unit)? = null,
    vm: HorariosViewModel = viewModel(),
) {
    var enEquipo by rememberSaveable { mutableStateOf(gestiona) }
    val mio by vm.mio.collectAsState()
    val equipo by vm.equipo.collectAsState()
    val dia by vm.dia.collectAsState()
    var cambiando by remember { mutableStateOf<PersonaHorarioDto?>(null) }
    var deSiempre by remember { mutableStateOf<PersonaHorarioDto?>(null) }
    val verEquipo = gestiona && (enEquipo || !checa)

    LaunchedEffect(verEquipo) { if (verEquipo) vm.cargarEquipo() else vm.cargarMio() }

    val refrescando = if (verEquipo) equipo.refrescando else mio.refrescando
    NxPullToRefreshBox(
        isRefreshing = refrescando,
        onRefresh = { if (verEquipo) vm.cargarEquipo() else vm.cargarMio() },
        modifier = modifier,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            if (checa && gestiona) {
                item(key = "cual") {
                    // Vistas: pestañas de subrayado a todo lo ancho (se sangran del margen de la lista).
                    NxTabs(
                        options = listOf("Mi equipo", "Mi horario"),
                        selectedIndex = if (verEquipo) 0 else 1,
                        onSelect = { enEquipo = it == 0 },
                        modifier = Modifier.nxSangrado(NxMedidas.MargenLateral),
                    )
                }
            }
            onAusencias?.let { abrir ->
                item(key = "ausencias") {
                    NxGrupo {
                        NxFila(principal = "Vacaciones y permisos", secundario = "Pide días, sal antes o mira quién descansa", onClick = abrir, separador = false)
                    }
                }
            }
            if (verEquipo) {
                item(key = "dia") {
                    val esHoy = dia == HorariosRules.hoy()
                    NxPeriodNavigator(
                        etiqueta = (if (esHoy) "Hoy, " else "") + HorariosRules.dia(dia.toString()),
                        onAnterior = { vm.moverDia(-1) },
                        onSiguiente = { vm.moverDia(1) },
                        anteriorHabilitado = !esHoy,
                        motivoAnterior = "los días que ya pasaron no se cambian",
                    )
                }
            }
            val aviso = if (verEquipo) equipo.avisoRefresco else mio.avisoRefresco
            val error = if (verEquipo) equipo.error else mio.error
            val cargando = if (verEquipo) equipo.cargando else mio.cargando
            aviso?.let { texto -> item(key = "aviso") { MoreAvisoDesactualizado(texto, onCerrar = { if (verEquipo) vm.cargarEquipo() else vm.cargarMio() }) } }
            when {
                error != null -> item(key = "error") {
                    NxErrorState(message = error, onRetry = { if (verEquipo) vm.cargarEquipo() else vm.cargarMio() })
                }
                cargando -> item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 64.dp) }
                verEquipo -> {
                    val personas = equipo.datos?.personas.orEmpty()
                    if (personas.isEmpty()) {
                        item(key = "vacio") {
                            NxEmptyState(
                                icon = NxGlyph.PERSON.icon,
                                title = "No tienes personas a tu cargo",
                                subtitle = "Aquí aparece el horario de tu equipo.",
                            )
                        }
                    } else {
                        item(key = "titulo") {
                            NxSectionTitle(
                                title = "Quién entra y a qué hora",
                                subtitle = "Toca a una persona para cambiar su entrada o su salida de ese día.",
                            )
                        }
                        item(key = "equipo") {
                            Superficie {
                                personas.forEachIndexed { i, p ->
                                    if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                                    FilaPersona(p) { cambiando = p }
                                }
                            }
                        }
                    }
                }
                else -> {
                    val dias = mio.datos?.dias.orEmpty()
                    if (dias.isEmpty()) {
                        item(key = "vacio") {
                            NxEmptyState(
                                icon = Icons.Outlined.Schedule,
                                title = "Sin horario que mostrar",
                                subtitle = "Desliza hacia abajo para volver a cargarlo.",
                            )
                        }
                    } else {
                        item(key = "hoy") { TarjetaHoy(dias.first(), mio.datos?.entradaHoyAt) }
                        item(key = "proximos") { NxSectionTitle(title = "Próximos días") }
                        item(key = "lista") {
                            Superficie {
                                dias.drop(1).forEachIndexed { i, d ->
                                    if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                                    FilaDia(d)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    cambiando?.let { persona ->
        HojaCambiarHorario(
            persona = persona,
            vm = vm,
            onDeSiempre = {
                cambiando = null
                vm.limpiarError()
                deSiempre = persona
            },
            onCerrar = {
                cambiando = null
                vm.limpiarError()
            },
        )
    }
    deSiempre?.let { persona -> HojaHorarioDeSiempre(persona, onGuardado = vm::cargarEquipo) { deSiempre = null } }
}

/** La tarjeta única de la app, sin relleno: las filas traen el suyo y se separan con una línea. */
@Composable
private fun Superficie(content: @Composable () -> Unit) {
    NxCard(contentPadding = PaddingValues(0.dp)) { content() }
}

/** Las cifras (horas, rangos) van de ancho fijo: no bailan al cambiar de fila. */
private fun TextStyle.cifras(): TextStyle = copy(fontFeatureSettings = "tnum")

@Composable
private fun TarjetaHoy(d: DiaHorarioDto, entradaIso: String?) {
    Superficie {
        Column(Modifier.padding(NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Hoy, ${HorariosRules.dia(d.fecha)}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            Text(
                HorariosRules.rango(d).replace("–", " a "),
                style = MaterialTheme.typography.headlineMedium.cifras(),
                color = NxColors.Slate,
            )
            HorariosRules.ausencia(d)?.takeIf { !HorariosRules.faltaTodoElDia(d) }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxUi.Fg2)
            }
            HorariosRules.quienYPorQue(d)?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxUi.Fg2)
            }
            val partes = listOfNotNull(
                HorariosRules.horaDe(entradaIso)?.let { "Entraste $it." },
                (d.extraMin ?: 0).takeIf { it > 0 }?.let { "Horas extra previstas: ${HorariosRules.horas(it)}, por aprobar." },
            )
            if (partes.isNotEmpty()) {
                Text(partes.joinToString(" "), style = MaterialTheme.typography.bodyMedium, color = NxUi.Fg2)
            }
        }
    }
}

@Composable
private fun FilaDia(d: DiaHorarioDto) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(HorariosRules.diaConMayuscula(d.fecha), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            val nota = HorariosRules.ausencia(d)?.takeIf { !HorariosRules.faltaTodoElDia(d) } ?: HorariosRules.quienYPorQue(d)
            nota?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        Text(
            HorariosRules.rango(d),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold).cifras(),
            color = NxColors.Slate,
        )
    }
}

@Composable
private fun FilaPersona(p: PersonaHorarioDto, onTocar: () -> Unit) {
    val hoy = p.dias?.firstOrNull()
    val falta = hoy != null && HorariosRules.faltaTodoElDia(hoy)
    val puede = p.puedeProgramar == true && hoy != null && !falta
    Row(
        Modifier
            .fillMaxWidth()
            .then(if (puede) Modifier.clickable(onClickLabel = "Cambiar su horario", onClick = onTocar) else Modifier)
            .heightIn(min = 56.dp)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                p.nombre.orEmpty(),
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                HorariosRules.horaDe(p.entradaHoyAt)?.let { "Entró $it" } ?: hoy?.let { HorariosRules.ausencia(it) }?.takeIf { !falta } ?: hoy?.horario?.motivo ?: p.puesto ?: "Sin entrada",
                style = MaterialTheme.typography.bodySmall.cifras(),
                color = NxColors.Muted,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text(
            hoy?.let { if (it.trabaja == false && !falta) "Descansa" else HorariosRules.rango(it) }.orEmpty(),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold).cifras(),
            color = NxColors.Slate,
        )
        // Solo las filas que se pueden tocar llevan flecha: así se ve cuáles abren algo.
        if (puede) {
            Icon(
                Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                contentDescription = null,
                tint = NxColors.Muted,
            )
        }
    }
}

private const val ENTRADA = 0
private const val MAS_TARDE = 1

/** Cambiar el día de una persona: a qué hora entra, que se quede más tarde o que termine antes. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun HojaCambiarHorario(persona: PersonaHorarioDto, vm: HorariosViewModel, onDeSiempre: () -> Unit, onCerrar: () -> Unit) {
    val enviando by vm.enviando.collectAsState()
    val error by vm.errorCambio.collectAsState()
    val avisos by vm.avisos.collectAsState()
    val dia = persona.dias?.firstOrNull()
    val entrada = dia?.horario?.horaEntrada
    val salida = dia?.horario?.horaSalida
    val trabaja = dia?.trabaja == true
    var modo by rememberSaveable { mutableStateOf(ENTRADA) }
    var nuevaEntrada by rememberSaveable { mutableStateOf(entrada ?: "10:00") }
    var nuevaSalida by rememberSaveable { mutableStateOf(salida ?: "18:00") }
    var hora by rememberSaveable { mutableStateOf("") }
    var motivo by rememberSaveable { mutableStateOf("") }
    val extender = modo == MAS_TARDE
    val sugerencias = if (extender) HorariosRules.sugerenciasExtender(salida) else HorariosRules.sugerenciasRecortar(entrada, salida)
    val falta = if (modo == ENTRADA) {
        HorariosRules.faltaParaProgramar(nuevaEntrada, nuevaSalida)
    } else {
        HorariosRules.falta(hora, entrada, salida, extender)
    }

    NxModalSheet(
        onDismissRequest = { if (!enviando) onCerrar() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                persona.nombre.orEmpty(),
                style = MaterialTheme.typography.titleMedium,
                color = NxColors.Slate,
            )
            Text(
                "${HorariosRules.diaConMayuscula(dia?.fecha)}: ${if (trabaja) dia?.let { HorariosRules.rango(it) }.orEmpty() else "descansa"}",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            // En un día de descanso no hay salida que mover: solo se le pone horario.
            if (trabaja) {
                NxSegmented(
                    options = listOf("Hora de entrada", "Sale más tarde", "Sale antes"),
                    selectedIndex = modo,
                    onSelect = {
                        modo = it
                        hora = when (it) {
                            ENTRADA -> ""
                            MAS_TARDE -> HorariosRules.sugerenciasExtender(salida).firstOrNull().orEmpty()
                            else -> HorariosRules.sugerenciasRecortar(entrada, salida).firstOrNull().orEmpty()
                        }
                        vm.limpiarError()
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (modo == ENTRADA) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    CampoHora("Entra", nuevaEntrada, { nuevaEntrada = it; vm.limpiarError() }, Modifier.weight(1f))
                    CampoHora("Sale", nuevaSalida, { nuevaSalida = it; vm.limpiarError() }, Modifier.weight(1f))
                }
            } else {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    sugerencias.forEach { s ->
                        NxFilterChip(
                            selected = hora == s,
                            onClick = { hora = s },
                            enabled = !enviando,
                            label = { Text(s) },
                            modifier = Modifier.heightIn(min = 48.dp),
                        )
                    }
                }
                NxFormTextField(value = hora, onValueChange = { hora = it.take(5) }, label = "Hora de salida (24 h)")
            }
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(200) },
                label = "Motivo (opcional)",
                imeAction = ImeAction.Done,
            )
            avisos.forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText) }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            NxPrimaryButton(
                text = when {
                    modo == ENTRADA && avisos.isNotEmpty() -> "Dejarlo así"
                    modo == ENTRADA -> "Entra a las $nuevaEntrada"
                    extender -> "Extender hasta $hora"
                    else -> "Terminar a las $hora"
                },
                loading = enviando,
                enabled = falta == null,
                onClick = {
                    if (modo == ENTRADA) {
                        vm.programar(persona, nuevaEntrada, nuevaSalida, motivo, onCerrar)
                    } else {
                        vm.cambiarSalida(persona, hora, motivo, extender, onCerrar)
                    }
                },
            )
            Text(
                falta ?: "Le avisamos. Sus retardos se miden con esta hora; lo que trabaje fuera de 10:00 a 18:00 es extra y se paga si se aprueba.",
                style = MaterialTheme.typography.bodySmall,
                color = if (falta != null) NxColors.WarningText else NxColors.Muted,
            )
            if (dia?.programado == true) {
                TextButton(
                    onClick = { vm.volverAlDeSiempre(persona, onCerrar) },
                    enabled = !enviando,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) { Text("Volver a su horario de siempre") }
            }
            TextButton(onClick = onDeSiempre, enabled = !enviando, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text("Cambiar el de todos los días")
            }
            TextButton(onClick = onCerrar, enabled = !enviando, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text("Cancelar")
            }
        }
    }
}
