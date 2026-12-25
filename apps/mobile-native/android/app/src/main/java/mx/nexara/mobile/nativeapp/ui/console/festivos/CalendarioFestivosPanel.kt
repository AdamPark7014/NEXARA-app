package mx.nexara.mobile.nativeapp.ui.console.festivos

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.DiaFestivoDto
import mx.nexara.mobile.nativeapp.data.api.FestivosRangoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.FestivosRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.guardias.GuardiasRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/** Festivos de hoy a doce meses. Un fallo al refrescar no borra lo que ya se veía. */
class CalendarioFestivosViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = FestivosRepository(app.applicationContext)

    private val _estado = MutableStateFlow(CargaUiState<FestivosRangoDto>())
    val estado: StateFlow<CargaUiState<FestivosRangoDto>> = _estado

    private val _enviando = MutableStateFlow(false)
    val enviando: StateFlow<Boolean> = _enviando

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error

    private val _hecho = MutableStateFlow<String?>(null)
    val hecho: StateFlow<String?> = _hecho

    fun cargar() {
        _estado.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null, avisoRefresco = null) }
        viewModelScope.launch {
            try {
                val datos = repo.listar()
                _estado.update { CargaUiState(cargando = false, datos = datos) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                val texto = e.toUserMessage("No se pudieron cargar los días festivos")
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

    fun guardar(b: BorradorFestivo, onListo: () -> Unit) =
        mandar("No se pudo guardar el día", "Listo: el ${CalendarioFestivosRules.fechaLarga(b.fecha)} quedó guardado.", onListo) {
            repo.guardar(b.fecha, CalendarioFestivosRules.cuerpo(b))
        }

    fun quitar(b: BorradorFestivo, onListo: () -> Unit) =
        mandar("No se pudo quitar el día", CalendarioFestivosRules.textoQuitar(b), onListo) { repo.quitar(b.fecha) }

    private fun mandar(fallo: String, listo: String, onListo: () -> Unit, accion: suspend () -> Unit) {
        if (_enviando.value) return
        _enviando.value = true
        _error.value = null
        viewModelScope.launch {
            try {
                accion()
                _hecho.value = listo
                onListo()
                cargar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                _error.value = e.toUserMessage(fallo)
            } finally {
                _enviando.value = false
            }
        }
    }
}

/** Pestaña «Festivos» de Asistencias (para quien tiene equipo): qué días no se laboran; dirección los cambia. */
@Composable
fun CalendarioFestivosPanel(modifier: Modifier = Modifier, vm: CalendarioFestivosViewModel = viewModel()) {
    val estado by vm.estado.collectAsState()
    val hecho by vm.hecho.collectAsState()
    var borrador by remember { mutableStateOf<BorradorFestivo?>(null) }

    LaunchedEffect(Unit) { vm.cargar() }

    val datos = estado.datos
    val hoy = CalendarioFestivosRules.fecha(datos?.hoy) ?: GuardiasRules.hoy()
    val puede = datos?.puedeEditar == true
    val abrir: (DiaFestivoDto?) -> Unit = {
        vm.limpiar()
        borrador = CalendarioFestivosRules.borrador(it, hoy)
    }

    NxPullToRefreshBox(isRefreshing = estado.refrescando, onRefresh = vm::cargar, modifier = modifier) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(NxMedidas.MargenLateral),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            item(key = "cabeza") {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        "Los de ley ya vienen cargados. Lo que diga aquí lo usan la nómina, el desempeño y el recordatorio de entrada.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxUi.Fg2,
                    )
                    if (puede) NxBotonMarca(text = "Agregar día de la empresa", onClick = { abrir(null) })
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
                estado.cargando -> item(key = "esqueleto") { NxSkeletonList(itemCount = 6, itemHeight = 64.dp) }
                datos?.items.isNullOrEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        icon = Icons.Outlined.EventAvailable,
                        title = "Sin días festivos",
                        subtitle = "Aquí aparecen los de los próximos doce meses.",
                    )
                }
                else -> item(key = "lista") {
                    val dias = datos?.items.orEmpty()
                    NxGrupo {
                        dias.forEachIndexed { i, f ->
                            NxFila(
                                principal = f.nombre ?: "Día festivo",
                                secundario = "${CalendarioFestivosRules.fechaCorta(f.fecha)}. ${CalendarioFestivosRules.quienTrabaja(f)}.",
                                fin = {
                                    NxStatusChip(
                                        CalendarioFestivosRules.comoSeTrabaja(f),
                                        if (CalendarioFestivosRules.seLabora(f)) NxTone.Warning else NxTone.Neutral,
                                    )
                                },
                                separador = i < dias.lastIndex,
                                onClick = if (puede) ({ abrir(f) }) else null,
                            )
                        }
                    }
                }
            }
        }
    }

    borrador?.let { b ->
        HojaFestivo(b, datos ?: return@let, hoy, vm, onCambio = { borrador = it }, onCerrar = { borrador = null })
    }
}

@Composable
private fun HojaFestivo(
    b: BorradorFestivo,
    datos: FestivosRangoDto,
    hoy: java.time.LocalDate,
    vm: CalendarioFestivosViewModel,
    onCambio: (BorradorFestivo) -> Unit,
    onCerrar: () -> Unit,
) {
    val enviando by vm.enviando.collectAsState()
    val error by vm.error.collectAsState()
    var confirmando by remember { mutableStateOf(false) }
    var buscar by remember { mutableStateOf("") }
    val falta = CalendarioFestivosRules.falta(b, hoy, datos.items.orEmpty().mapNotNull { it.fecha?.take(10) }.toSet())
    val finDeSemana = CalendarioFestivosRules.esFinDeSemana(b.fecha)
    val labora = !finDeSemana && b.modo != CalendarioFestivosRules.NO_SE_LABORA

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = if (b.nuevo) "Agregar día de la empresa" else b.nombre,
        subtitulo = if (b.nuevo) null else CalendarioFestivosRules.fechaLarga(b.fecha),
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Guardar día",
        onAccion = { if (falta == null) vm.guardar(b, onCerrar) },
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        etiquetaDestructiva = if (b.guardado) CalendarioFestivosRules.etiquetaQuitar(b.deLey) else null,
        onDestructiva = if (b.guardado) ({ confirmando = true }) else null,
    ) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (b.nuevo) {
                DatePickerField(label = "Fecha", value = b.fecha, onValueChange = { onCambio(b.copy(fecha = it)) })
                NxFormTextField(
                    value = b.nombre,
                    onValueChange = { onCambio(b.copy(nombre = it.take(CalendarioFestivosRules.NOMBRE_MAX))) },
                    label = "Nombre del día",
                    readOnly = enviando,
                )
            }
            if (finDeSemana) {
                Nota("Cae en fin de semana: ya es descanso. Quien trabaje necesita una guardia.")
            } else {
                Text("¿Se labora ese día?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                NxGrupo {
                    CalendarioFestivosRules.MODOS.forEachIndexed { i, (modo, titulo, texto) ->
                        NxFila(
                            principal = titulo,
                            secundario = texto,
                            fin = { if (b.modo == modo) Icon(Icons.Outlined.CheckCircle, contentDescription = "Elegido", tint = NxColors.Brand) },
                            separador = i < CalendarioFestivosRules.MODOS.lastIndex,
                            onClick = if (enviando) null else ({ onCambio(b.copy(modo = modo)) }),
                        )
                    }
                }
            }
            if (labora && b.modo == CalendarioFestivosRules.HORARIO) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    CampoHora("Entrada", b.horaEntrada, { onCambio(b.copy(horaEntrada = it)) }, Modifier.weight(1f))
                    CampoHora("Salida", b.horaSalida, { onCambio(b.copy(horaSalida = it)) }, Modifier.weight(1f))
                }
            }
            if (labora) {
                Text("¿Quién trabaja?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(false to "Todo el equipo", true to "Solo algunos").forEach { (algunos, texto) ->
                        NxFilterChip(
                            selected = b.soloAlgunos == algunos,
                            onClick = { onCambio(b.copy(soloAlgunos = algunos)) },
                            enabled = !enviando,
                            label = { Text(texto) },
                            modifier = Modifier.heightIn(min = 48.dp),
                        )
                    }
                }
                if (b.soloAlgunos) {
                    val todas = datos.personas.orEmpty().filter { it.id != null }
                    if (todas.size > 8) NxFormTextField(value = buscar, onValueChange = { buscar = it.take(60) }, label = "Buscar por nombre")
                    val visibles = todas.filter { buscar.isBlank() || it.nombre.orEmpty().contains(buscar.trim(), ignoreCase = true) }
                    if (visibles.isEmpty()) Nota("Nadie con ese nombre")
                    else NxGrupo {
                        visibles.forEachIndexed { i, p ->
                            val id = p.id ?: 0L
                            val va = id in b.personas
                            NxFila(
                                principal = p.nombre.orEmpty(),
                                secundario = p.puesto?.trim()?.ifEmpty { null },
                                fin = { if (va) Icon(Icons.Outlined.CheckCircle, contentDescription = "Trabaja", tint = NxColors.Brand) },
                                separador = i < visibles.lastIndex,
                                onClick = if (enviando) null else ({ onCambio(b.copy(personas = if (va) b.personas - id else b.personas + id)) }),
                            )
                        }
                    }
                }
            }
            Interruptor("Pagar como festivo trabajado", "Salario doble además del sueldo del día, para quien trabaje.", b.pagoDoble, !enviando) {
                onCambio(b.copy(pagoDoble = it))
            }
            Interruptor("Avisar al equipo", "Por la app, ${CalendarioFestivosRules.DIAS_DE_AVISO} días antes.", b.avisar, !enviando) {
                onCambio(b.copy(avisar = it))
            }
            NxFormTextField(
                value = b.nota,
                onValueChange = { onCambio(b.copy(nota = it.take(CalendarioFestivosRules.NOTA_MAX))) },
                label = "Nota para quien trabaja (opcional)",
                singleLine = false,
                minLines = 2,
                readOnly = enviando,
                imeAction = ImeAction.Default,
            )
            if (!confirmando) error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }

    if (confirmando) {
        AlertDialog(
            onDismissRequest = { if (!enviando) confirmando = false },
            title = { Text(CalendarioFestivosRules.etiquetaQuitar(b.deLey), fontWeight = FontWeight.SemiBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(CalendarioFestivosRules.textoQuitar(b), color = NxUi.Fg2)
                    error?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxColors.DangerText, style = MaterialTheme.typography.bodySmall) }
                }
            },
            confirmButton = {
                TextButton(onClick = { vm.quitar(b, onCerrar) }, enabled = !enviando) {
                    Text(if (b.deLey) "Volver" else "Quitar", color = NxColors.DangerText)
                }
            },
            dismissButton = { TextButton(onClick = { confirmando = false }, enabled = !enviando) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun Interruptor(titulo: String, detalle: String, valor: Boolean, habilitado: Boolean, onCambio: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
            Text(detalle, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        Switch(checked = valor, onCheckedChange = onCambio, enabled = habilitado)
    }
}
