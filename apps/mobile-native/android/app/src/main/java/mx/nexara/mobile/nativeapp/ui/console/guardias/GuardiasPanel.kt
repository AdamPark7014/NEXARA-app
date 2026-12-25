package mx.nexara.mobile.nativeapp.ui.console.guardias

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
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
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.GuardiaDto
import mx.nexara.mobile.nativeapp.data.api.GuardiasRangoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaGuardiaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.GuardiasRepository
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** Guardias de una semana atrás a cinco adelante. Un fallo al refrescar no borra lo que ya se veía. */
class GuardiasViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = GuardiasRepository(app.applicationContext)

    private val _estado = MutableStateFlow(CargaUiState<GuardiasRangoDto>())
    val estado: StateFlow<CargaUiState<GuardiasRangoDto>> = _estado

    private val _enviando = MutableStateFlow(false)
    val enviando: StateFlow<Boolean> = _enviando

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error

    /** «Listo: Erick tiene guardia el sáb 19 dic». Se limpia al volver a abrir la hoja. */
    private val _hecho = MutableStateFlow<String?>(null)
    val hecho: StateFlow<String?> = _hecho

    fun cargar() {
        val hoy = GuardiasRules.hoy()
        _estado.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = repo.listar(
                    hoy.minusDays(GuardiasRules.DIAS_ATRAS).toString(),
                    hoy.plusDays(GuardiasRules.DIAS_ADELANTE).toString(),
                )
                _estado.update { CargaUiState(cargando = false, datos = datos) }
            } catch (e: Throwable) {
                val texto = e.toUserMessage("No se pudieron cargar las guardias")
                _estado.update {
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

    fun limpiar() {
        _error.value = null
        _hecho.value = null
    }

    fun programar(persona: PersonaGuardiaDto, dia: LocalDate, nota: String, onListo: () -> Unit) {
        val id = persona.id ?: return
        if (_enviando.value) return
        _enviando.value = true
        _error.value = null
        viewModelScope.launch {
            try {
                repo.programar(id, dia.toString(), nota)
                _hecho.value = "Listo: ${persona.nombre.orEmpty()} tiene guardia el ${GuardiasRules.diaCorto(dia)}. Le avisamos."
                onListo()
                cargar()
            } catch (e: Throwable) {
                _error.value = e.toUserMessage("No se pudo programar la guardia")
            } finally {
                _enviando.value = false
            }
        }
    }

    fun quitar(g: GuardiaDto, onListo: () -> Unit) {
        val id = g.id ?: return
        if (_enviando.value) return
        _enviando.value = true
        _error.value = null
        viewModelScope.launch {
            try {
                repo.quitar(id)
                onListo()
                cargar()
            } catch (e: Throwable) {
                _error.value = e.toUserMessage("No se pudo quitar la guardia")
            } finally {
                _enviando.value = false
            }
        }
    }
}

/**
 * Pestaña «Guardias» de Asistencias (para quien tiene equipo). Sábado y domingo checa cualquiera: la guardia
 * dice a quién le toca, le llega el aviso «Tienes guardia hoy» y, si no llega, aquí se ve y su jefe se entera.
 */
@Composable
fun GuardiasPanel(modifier: Modifier = Modifier, vm: GuardiasViewModel = viewModel()) {
    val estado by vm.estado.collectAsState()
    val hecho by vm.hecho.collectAsState()
    var programando by rememberSaveable { mutableStateOf(false) }
    var quitando by remember { mutableStateOf<GuardiaDto?>(null) }

    LaunchedEffect(Unit) { vm.cargar() }

    val datos = estado.datos
    val hoy = GuardiasRules.fecha(datos?.hoy) ?: GuardiasRules.hoy()
    val puede = datos?.puedeProgramar == true && !datos.personas.isNullOrEmpty()

    NxPullToRefreshBox(isRefreshing = estado.refrescando, onRefresh = vm::cargar, modifier = modifier) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            item(key = "cabeza") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        "Sábado y domingo checa cualquiera. Quien tiene guardia recibe el aviso de que le toca y, si no llega, su jefe se entera.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxUi.Fg2,
                    )
                    if (puede) {
                        // A1 «Obra»: el principal de la pantalla lleva el degradado de marca, como en Inicio.
                        mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca(
                            text = "Programar guardia",
                            onClick = {
                                vm.limpiar()
                                programando = true
                            },
                        )
                    }
                    hecho?.let { texto ->
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Icon(Icons.Outlined.CheckCircle, contentDescription = null, tint = NxColors.SuccessText)
                            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.SuccessText)
                        }
                    }
                }
            }
            estado.avisoRefresco?.let { texto -> item(key = "aviso") { MoreAvisoDesactualizado(texto, onCerrar = vm::cargar) } }
            when {
                estado.error != null -> item(key = "error") { NxErrorState(message = estado.error!!, onRetry = vm::cargar) }
                estado.cargando -> item(key = "esqueleto") { NxSkeletonList(itemCount = 4, itemHeight = 64.dp) }
                else -> {
                    val items = datos?.items.orEmpty()
                    val desde = GuardiasRules.fecha(datos?.desde) ?: hoy.minusDays(GuardiasRules.DIAS_ATRAS)
                    val hasta = GuardiasRules.fecha(datos?.hasta) ?: hoy.plusDays(GuardiasRules.DIAS_ADELANTE)
                    val porDia = items.groupBy { GuardiasRules.fecha(it.fecha) }
                    // Un fin de semana pasado sin guardias no dice nada: se omite.
                    val fines = GuardiasRules.finesDeSemana(desde, hasta, hoy)
                        .filter { f -> !f.pasado || f.dias.any { !porDia[it].isNullOrEmpty() } }
                    if (items.isEmpty() && !puede) {
                        item(key = "vacio") {
                            NxEmptyState(
                                icon = Icons.Outlined.EventAvailable,
                                title = "Sin guardias programadas",
                                subtitle = "Aquí aparece quién tiene guardia el fin de semana.",
                            )
                        }
                    }
                    fines.forEach { fin ->
                        val delFin = fin.dias.flatMap { porDia[it].orEmpty() }
                        item(key = "fin-${fin.sabado}") {
                            FinDeSemana(fin, porDia, hoy, delFin) { quitando = it }
                        }
                    }
                }
            }
        }
    }

    if (programando && datos != null) {
        HojaProgramar(datos = datos, hoy = hoy, vm = vm, onCerrar = { programando = false })
    }

    quitando?.let { g ->
        val enviando by vm.enviando.collectAsState()
        val error by vm.error.collectAsState()
        val dia = GuardiasRules.fecha(g.fecha)
        AlertDialog(
            onDismissRequest = { if (!enviando) quitando = null },
            title = { Text("¿Quitar la guardia?", fontWeight = FontWeight.SemiBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        if (dia != null) GuardiasRules.textoQuitar(g.persona?.nombre ?: "Esta persona", dia) else "Ya no recibirá el aviso.",
                        color = NxUi.Fg2,
                    )
                    error?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, style = MaterialTheme.typography.bodySmall) }
                }
            },
            confirmButton = {
                TextButton(onClick = { vm.quitar(g) { quitando = null } }, enabled = !enviando) {
                    Text(if (enviando) "Quitando…" else "Quitar", color = NxColors.DangerText)
                }
            },
            dismissButton = {
                TextButton(onClick = { quitando = null }, enabled = !enviando) { Text("Cancelar") }
            },
        )
    }
}

@Composable
private fun FinDeSemana(
    fin: GuardiasRules.FinDeSemana,
    porDia: Map<LocalDate?, List<GuardiaDto>>,
    hoy: LocalDate,
    delFin: List<GuardiaDto>,
    onQuitar: (GuardiaDto) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle(
            title = (if (fin.pasado) "Pasado · " else "") + "Fin de semana del ${GuardiasRules.diaCorto(fin.sabado)}",
            trailing = GuardiasRules.insigniaFin(delFin)?.let { texto ->
                { NxStatusChip(texto, tone = if (GuardiasRules.faltaron(delFin) > 0) NxTone.Danger else NxTone.Brand) }
            },
        )
        // Vidrio sobre el fondo profundo de Asistencia: el fin de semana se lee como una tarjeta del Inicio.
        mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio(contentPadding = PaddingValues(0.dp)) {
            val dias = fin.dias.filter { !fin.pasado || !porDia[it].isNullOrEmpty() }
            dias.forEachIndexed { i, d ->
                if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                Text(
                    GuardiasRules.etiquetaDia(d, hoy).replaceFirstChar { it.titlecase() },
                    style = MaterialTheme.typography.labelLarge,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 12.dp, bottom = 4.dp),
                )
                val lista = porDia[d].orEmpty()
                if (lista.isEmpty()) {
                    Text(
                        "Nadie de guardia",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Muted,
                        modifier = Modifier.padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 12.dp),
                    )
                } else {
                    lista.forEach { g -> FilaGuardia(g, onQuitar) }
                }
            }
        }
    }
}

@Composable
private fun FilaGuardia(g: GuardiaDto, onQuitar: (GuardiaDto) -> Unit) {
    val nombre = g.persona?.nombre ?: "Persona"
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 56.dp)
            .padding(start = NxMedidas.MargenLateral, end = 4.dp, top = 6.dp, bottom = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        NxAvatar(nombre = nombre, fotoUrl = g.persona?.avatarUrl, lado = 36.dp, semilla = g.userId?.toString())
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                nombre,
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val detalle = g.nota?.trim()?.takeIf { it.isNotEmpty() } ?: g.persona?.puesto
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GuardiasRules.estado(g)?.let { (texto, tono) ->
                    NxStatusChip(
                        texto,
                        tone = when (tono) {
                            GuardiasRules.Tono.Exito -> NxTone.Success
                            GuardiasRules.Tono.Peligro -> NxTone.Danger
                            GuardiasRules.Tono.Aviso -> NxTone.Warning
                            GuardiasRules.Tono.Ninguno -> NxTone.Neutral
                        },
                    )
                }
                detalle?.let {
                    Text(
                        it,
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f, fill = false),
                    )
                }
            }
        }
        if (g.puedeQuitar == true) {
            IconButton(onClick = { onQuitar(g) }) {
                Icon(Icons.Outlined.Close, contentDescription = "Quitar la guardia de $nombre", tint = NxColors.Muted)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun HojaProgramar(datos: GuardiasRangoDto, hoy: LocalDate, vm: GuardiasViewModel, onCerrar: () -> Unit) {
    val enviando by vm.enviando.collectAsState()
    val error by vm.error.collectAsState()
    val personas = datos.personas.orEmpty()
    val hasta = GuardiasRules.fecha(datos.hasta) ?: hoy.plusDays(GuardiasRules.DIAS_ADELANTE)
    val dias = GuardiasRules.diasProgramables(hoy, hasta)
    var personaId by rememberSaveable { mutableStateOf<Long?>(null) }
    var dia by rememberSaveable { mutableStateOf(dias.firstOrNull()?.toString()) }
    var nota by rememberSaveable { mutableStateOf("") }
    var buscar by rememberSaveable { mutableStateOf("") }
    val elegido = GuardiasRules.fecha(dia)
    val persona = personas.firstOrNull { it.id == personaId }
    // Quien ya tiene guardia ese día no se ofrece dos veces.
    val ocupados = datos.items.orEmpty().filter { GuardiasRules.fecha(it.fecha) == elegido }.mapNotNull { it.userId }.toSet()
    val visibles = personas.filter { p ->
        buscar.isBlank() || p.nombre.orEmpty().contains(buscar.trim(), ignoreCase = true)
    }
    val falta = GuardiasRules.falta(personaId, elegido)

    NxModalSheet(
        onDismissRequest = { if (!enviando) onCerrar() },
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
    ) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Programar guardia", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            Text("Día", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                dias.forEach { d ->
                    NxFilterChip(
                        selected = elegido == d,
                        onClick = { dia = d.toString() },
                        enabled = !enviando,
                        label = { Text(GuardiasRules.etiquetaDia(d, hoy).replaceFirstChar { it.titlecase() }) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    )
                }
            }
            Text("Persona", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
            if (personas.size > 8) {
                NxFormTextField(value = buscar, onValueChange = { buscar = it.take(60) }, label = "Buscar por nombre")
            }
            NxCard(contentPadding = PaddingValues(0.dp)) {
                visibles.forEachIndexed { i, p ->
                    if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                    val yaTiene = p.id in ocupados
                    val marcado = p.id == personaId
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .selectable(
                                selected = marcado,
                                enabled = !yaTiene && !enviando,
                                role = Role.RadioButton,
                                onClick = { personaId = p.id },
                            )
                            .heightIn(min = 56.dp)
                            .padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        NxAvatar(nombre = p.nombre, fotoUrl = p.avatarUrl, lado = 36.dp, semilla = p.id?.toString())
                        Column(Modifier.weight(1f)) {
                            Text(
                                p.nombre.orEmpty(),
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = if (marcado) FontWeight.SemiBold else FontWeight.Normal),
                                color = if (yaTiene) NxColors.Muted else NxColors.Slate,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            val sub = if (yaTiene) "Ya tiene guardia ese día" else p.puesto
                            sub?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1) }
                        }
                        if (marcado) Icon(Icons.Outlined.CheckCircle, contentDescription = null, tint = NxColors.Brand)
                    }
                }
                if (visibles.isEmpty()) {
                    Text(
                        "Nadie con ese nombre",
                        color = NxColors.Muted,
                        modifier = Modifier.padding(NxMedidas.MargenLateral),
                    )
                }
            }
            NxFormTextField(
                value = nota,
                onValueChange = { nota = it.take(GuardiasRules.NOTA_MAX) },
                label = "Nota (opcional)",
                imeAction = ImeAction.Done,
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            NxPrimaryButton(
                text = if (persona != null && elegido != null) "Programar a ${persona.nombre.orEmpty().substringBefore(' ')}" else "Programar guardia",
                loading = enviando,
                enabled = falta == null,
                onClick = { if (persona != null && elegido != null) vm.programar(persona, elegido, nota, onCerrar) },
            )
            Text(
                falta ?: "Le llega el aviso «Tienes guardia» al programarla y ese día a su hora de entrada.",
                style = MaterialTheme.typography.bodySmall,
                color = if (falta != null) NxColors.WarningText else NxColors.Muted,
            )
            TextButton(onClick = onCerrar, enabled = !enviando, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                Text("Cancelar")
            }
        }
    }
}
