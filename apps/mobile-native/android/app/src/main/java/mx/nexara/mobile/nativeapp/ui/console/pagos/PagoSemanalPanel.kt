package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.enterprise.nxModoEscritorio
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import android.app.Application
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowLeft
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.ExperimentalMaterial3Api
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.PagoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.PagoFilaDto
import mx.nexara.mobile.nativeapp.data.api.PagoSemanaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PagoSemanalRepository
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.data.console.RecibosNominaRepository
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.recibos.RecibosNominaRules
import mx.nexara.mobile.nativeapp.ui.console.recibos.aNx
import mx.nexara.mobile.nativeapp.ui.console.herramientas.BotonDeHoja
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTactil
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla

/** El detalle abierto: se carga aparte y su error no tapa la lista. */
data class DetallePagoUi(
    val userId: Long,
    val nombre: String,
    val datos: PagoDetalleDto? = null,
    val error: String? = null,
    val enviando: Boolean = false,
    val errorPago: String? = null,
    val aviso: String? = null,
    /** Estado del pago de la semana de la persona (`pagado`, `parcial`…): «Emitir recibo» solo con la semana pagada. */
    val estadoFila: String? = null,
    val emitiendo: Boolean = false,
    val errorRecibo: String? = null,
)

/**
 * Los recibos de nómina de la semana por persona. Solo quien ve contabilidad los puede listar: sin permiso (403) o sin señal
 * el panel sigue igual que antes, sin etiquetas de recibo ([cargado] = false).
 */
data class RecibosSemanaUi(
    val cargado: Boolean = false,
    val porPersona: Map<Long, ReciboNominaDto> = emptyMap(),
    /** Solo el CEO emite, reenvía y anula. */
    val puedeEmitir: Boolean = false,
)

class PagoSemanalViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = PagoSemanalRepository(app.applicationContext)
    private val recibosRepo = RecibosNominaRepository(app.applicationContext)

    /** La semana que se paga es la pasada. */
    private val _lunes = MutableStateFlow(PagoSemanalRules.lunes(HorariosRules.hoy()).minusWeeks(1))
    val lunes: StateFlow<LocalDate> = _lunes

    private val _state = MutableStateFlow(CargaUiState<PagoSemanaDto>())
    val state: StateFlow<CargaUiState<PagoSemanaDto>> = _state

    private val _detalle = MutableStateFlow<DetallePagoUi?>(null)
    val detalle: StateFlow<DetallePagoUi?> = _detalle

    private val _recibos = MutableStateFlow(RecibosSemanaUi())
    val recibos: StateFlow<RecibosSemanaUi> = _recibos

    /** «Recibo enviado para firma»: se dice una vez, fuera de la hoja (que se cierra al registrar). */
    private val _avisoRecibo = MutableStateFlow<String?>(null)
    val avisoRecibo: StateFlow<String?> = _avisoRecibo

    fun descartarAvisoRecibo() { _avisoRecibo.value = null }

    fun mover(semanas: Long) {
        val nuevo = _lunes.value.plusWeeks(semanas)
        if (nuevo.isAfter(HorariosRules.hoy())) return
        // En la tableta la cuenta abierta al lado era de la otra semana; a medio pago no se cambia.
        if (_detalle.value?.let { it.enviando || it.emitiendo } == true) return
        _detalle.value = null
        _lunes.value = nuevo
        // Otra semana, otros montos: lo anterior no se queda en pantalla.
        _state.value = CargaUiState()
        _recibos.value = RecibosSemanaUi()
        _avisoRecibo.value = null
        cargar()
    }

    /**
     * Lee los recibos de la semana. Es un extra: si no hay permiso (RH sin contabilidad, 403) o falla la red, el panel sigue
     * sin etiquetas de recibo, no con un error que tape los pagos.
     */
    fun cargarRecibos() {
        val semana = _lunes.value
        viewModelScope.launch {
            try {
                val r = recibosRepo.deLaSemana(semana.toString())
                if (semana == _lunes.value) {
                    _recibos.value = RecibosSemanaUi(
                        cargado = true,
                        porPersona = RecibosNominaRules.porPersona(r.items),
                        puedeEmitir = r.puedeEmitir == true,
                    )
                }
            } catch (_: Throwable) {
                if (semana == _lunes.value) _recibos.value = RecibosSemanaUi()
            }
        }
    }

    /** Emite el recibo de una persona con la semana pagada completa (solo el CEO; el API revisa y contesta 409 si ya hay uno). */
    fun emitirRecibo() {
        val d = _detalle.value ?: return
        if (d.emitiendo) return
        val semana = _lunes.value
        _detalle.update { it?.copy(emitiendo = true, errorRecibo = null) }
        viewModelScope.launch {
            try {
                recibosRepo.emitir(semana.toString(), d.userId)
                _detalle.update { if (it?.userId == d.userId) it.copy(emitiendo = false) else it }
                _avisoRecibo.value = RecibosNominaRules.AVISO_RECIBO_ENVIADO
                cargarRecibos()
            } catch (e: Throwable) {
                _detalle.update {
                    if (it?.userId == d.userId) it.copy(emitiendo = false, errorRecibo = e.toUserMessage("No se pudo emitir el recibo")) else it
                }
                // Otro ya lo emitió, o la semana cambió: se vuelve a leer lo que hay.
                cargarRecibos()
            }
        }
    }

    fun cargar() {
        val semana = _lunes.value
        cargarRecibos()
        _state.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null) }
        viewModelScope.launch {
            try {
                val datos = repo.semana(semana.toString())
                if (semana == _lunes.value) _state.value = CargaUiState(cargando = false, datos = datos)
            } catch (e: Throwable) {
                // Con dinero no se deja un saldo viejo a la vista.
                if (semana == _lunes.value) {
                    _state.value = CargaUiState(cargando = false, error = e.toUserMessage("No se pudieron cargar los pagos"))
                }
            }
        }
    }

    fun abrir(fila: PagoFilaDto) {
        val id = fila.userId ?: return
        // Al lado de la lista se puede tocar otro renglón mientras un pago va en camino.
        if (_detalle.value?.let { it.enviando || it.emitiendo } == true) return
        _detalle.value = DetallePagoUi(id, fila.nombre.orEmpty(), estadoFila = fila.estado)
        cargarDetalle()
    }

    fun cerrar() { _detalle.value = null }

    fun cargarDetalle() {
        val d = _detalle.value ?: return
        val semana = _lunes.value.toString()
        _detalle.update { it?.copy(error = null) }
        viewModelScope.launch {
            try {
                val datos = repo.detalle(semana, d.userId)
                _detalle.update { if (it?.userId == d.userId) it.copy(datos = datos) else it }
            } catch (e: Throwable) {
                _detalle.update { if (it?.userId == d.userId) it.copy(error = e.toUserMessage("No se pudo leer el pago")) else it }
            }
        }
    }

    fun registrar(importe: String, forma: String, comprobante: ComprobanteAdjunto?) {
        val d = _detalle.value ?: return
        val centavos = Dinero.parsearCentavos(importe) ?: return
        if (d.enviando) return
        val semana = _lunes.value.toString()
        _detalle.update { it?.copy(enviando = true, errorPago = null) }
        viewModelScope.launch {
            try {
                val r = repo.registrar(semana, d.userId, centavos, forma, HorariosRules.hoy().toString(), comprobante)
                val aviso = r.aviso
                // Si este pago terminó la semana, el API ya emitió el recibo: se dice antes de cerrar la hoja.
                if (r.reciboId != null) _avisoRecibo.value = RecibosNominaRules.AVISO_RECIBO_ENVIADO
                // El pago sí quedó; si falta su póliza, se lee antes de cerrar.
                if (aviso == null) {
                    cerrar()
                } else {
                    _detalle.update { it?.copy(enviando = false, aviso = aviso) }
                    cargarDetalle()
                }
                cargar()
            } catch (e: Throwable) {
                _detalle.update { it?.copy(enviando = false, errorPago = e.toUserMessage("No se pudo registrar el pago")) }
                // Otra persona pudo pagar mientras tanto: se vuelve a leer el saldo.
                cargarDetalle()
            }
        }
    }
}

/**
 * «Pagos a empleados»: pagar un periodo ([puedePagar], dirección), la semana por pagar y la lista de siempre. Sin [veLista] (RH sin contabilidad) solo queda
 * la semana: la lista pediría `employee-payments` y el servidor contesta 403.
 */
@Composable
fun PagosEmpleadosConSemana(veLista: Boolean = true, puedePagar: Boolean = false, onVerRecibo: (Long) -> Unit = {}) {
    // Quien paga empieza en «Pagar»: semana, quincena, mes o las fechas que elija.
    val vistas = listOfNotNull("Pagar".takeIf { puedePagar }, "Semana", "Lista de pagos".takeIf { veLista })
    var vista by rememberSaveable { mutableStateOf(vistas.first()) }
    if (vistas.size == 1) {
        PagoSemanalPanel(Modifier.fillMaxSize().nxFondoDePantalla(), onVerRecibo = onVerRecibo)
        return
    }
    Column(Modifier.fillMaxSize().nxFondoDePantalla()) {
        // Vistas del módulo: pestañas de subrayado, lo único fijo además de la barra de título.
        NxTabs(
            options = vistas,
            selectedIndex = vistas.indexOf(vista).coerceAtLeast(0),
            onSelect = { vista = vistas[it] },
        )
        // «Lista de pagos» no abre detalle: usa todo el ancho de la tableta.
        NxSoloLista(vista == "Lista de pagos")
        when (vista) {
            "Pagar" -> PagoPeriodoPanel(Modifier.weight(1f).fillMaxWidth(), onVerRecibo = onVerRecibo)
            "Semana" -> PagoSemanalPanel(Modifier.weight(1f).fillMaxWidth(), onVerRecibo = onVerRecibo)
            else -> PagosEmpleadosScreen()
        }
    }
}

/** Pago de la semana: quién falta, cuánto y por qué. Solo dirección llega a este módulo. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PagoSemanalPanel(modifier: Modifier = Modifier, onVerRecibo: (Long) -> Unit = {}, vm: PagoSemanalViewModel = viewModel()) {
    val lunes by vm.lunes.collectAsState()
    val state by vm.state.collectAsState()
    val detalle by vm.detalle.collectAsState()
    val recibos by vm.recibos.collectAsState()
    val avisoRecibo by vm.avisoRecibo.collectAsState()
    var prenomina by remember { mutableStateOf(false) }
    /** «Control de la semana»: `0` = toda la gente; otro = directo en esa persona. */
    var control by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(Unit) { vm.cargar() }
    val abrirControl = { vm.cerrar(); control = 0L }
    val abrirCuenta = { fila: PagoFilaDto -> control = null; vm.abrir(fila) }
    // En tableta el panel derecho no se queda vacío: RH entra al control de la semana; dirección, a la primera cuenta por pagar.
    val ocultos = state.datos?.montosOcultos == true
    val alLado = nxModoEscritorio()
    // Sube al corregir a alguien: la lista de RH se vuelve a leer.
    var corregidas by remember { mutableIntStateOf(0) }
    val filas = state.datos?.filas.orEmpty()
    val primera = filas.firstOrNull { PagoSemanalRules.centavos(it.saldo?.saldo) > 0 } ?: filas.firstOrNull()
    NxAbrirPrimero(if (ocultos) ID_CONTROL_SEMANA else primera?.userId, filtro = lunes.toString()) {
        if (ocultos) abrirControl() else primera?.let(abrirCuenta)
    }

    NxPullToRefreshBox(isRefreshing = state.refrescando, onRefresh = vm::cargar, modifier = modifier) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            item(key = "semana") {
                // Navegador de periodo único: la semana centrada entre las flechas de 48 dp.
                val puedeAvanzar = !lunes.plusWeeks(1).isAfter(HorariosRules.hoy())
                NxPeriodNavigator(
                    etiqueta = PagoSemanalRules.titulo(lunes),
                    detalle = PagoSemanalRules.cualEs(lunes),
                    onAnterior = { vm.mover(-1) },
                    onSiguiente = { vm.mover(1) },
                    siguienteHabilitado = puedeAvanzar,
                    motivoSiguiente = "esta es la semana actual",
                )
            }
            avisoRecibo?.let { aviso ->
                item(key = "aviso-recibo") {
                    NxAlertBanner(
                        NxAlert(
                            id = "pago-semanal-recibo",
                            title = aviso,
                            subtitle = "La persona lo firma desde su app.",
                            tone = NxTone.Success,
                            actionLabel = "Entendido",
                            onAction = vm::descartarAvisoRecibo,
                        ),
                    )
                }
            }
            val error = state.error
            val datos = state.datos
            when {
                error != null -> item(key = "error") { NxErrorBlock(error, onRetry = vm::cargar) }
                datos == null -> item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 64.dp) }
                datos.montosOcultos == true -> {
                    // RH revisa y corrige los días aunque no vea dinero: la gente va aquí mismo, con quien faltó primero. En tableta
                    // esa lista ya está en el panel de al lado.
                    item(key = "control") {
                        if (alLado) NxGrupo { FilaDeControl(separador = false, onClick = abrirControl) }
                        else key(lunes) { EquipoDeLaSemana(lunes, corregidas) { control = it } }
                    }
                    item(key = "oculto") {
                        Text("Los montos los ven dirección y contabilidad.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                    }
                }
                datos.filas.isNullOrEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = PagoSemanalRules.tituloVacio(lunes),
                        subtitle = PagoSemanalRules.SUBTITULO_VACIO,
                        icon = IconosModulo.Nomina,
                    )
                }
                else -> {
                    val (pendientes, resto) = datos.filas.partition { PagoSemanalRules.centavos(it.saldo?.saldo) > 0 }
                    item(key = "resumen") {
                        Superficie {
                            Column(Modifier.padding(16.dp)) {
                                Text("Por pagar", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                                NxDineroText(
                                    PagoSemanalRules.pesos(datos.totales?.saldo),
                                    style = MaterialTheme.typography.displaySmall,
                                    color = NxColors.Slate,
                                )
                                Text(
                                    "Pagado ${PagoSemanalRules.pesos(datos.totales?.pagado)} de ${PagoSemanalRules.pesos(datos.totales?.final)}",
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = NxUi.Fg2,
                                )
                            }
                        }
                    }
                    listOf("pendientes" to pendientes, "resto" to resto).forEach { (clave, lista) ->
                        if (lista.isNotEmpty()) {
                            item(key = clave) {
                                Superficie {
                                    lista.forEachIndexed { i, f ->
                                        if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                                        Fila(f, recibos.takeIf { it.cargado }?.let { RecibosNominaRules.etiquetaEnSemana(f.estado, it.porPersona[f.userId]) }) { abrirCuenta(f) }
                                    }
                                }
                            }
                        }
                    }
                    // Una vez por semana y de golpe: va al final, después de lo que se paga a diario.
                    item(key = "prenomina") {
                        NxGrupo {
                            FilaDeControl(separador = true, onClick = abrirControl)
                            NxFila(
                                principal = "Prenómina",
                                secundario = "Crea los pagos en borrador de todo el equipo",
                                onClick = { prenomina = true },
                                separador = false,
                            )
                        }
                    }
                }
            }
        }
    }

    detalle?.let { HojaDetallePago(it, vm, recibos, onVerRecibo) { id -> vm.cerrar(); control = id } }
    control?.let { id ->
        // Con el panel al lado se puede cambiar de semana sin cerrarlo: se lee la nueva desde cero.
        key(lunes) { ControlSemanaHoja(lunes, personaInicial = id.takeIf { it > 0 }, onCambio = { corregidas++; vm.cargar() }, onCerrar = { control = null }) }
    }
    if (prenomina) {
        PrenominaHoja(
            desdeInicial = lunes.toString(),
            hastaInicial = minOf(lunes.plusDays(6), HorariosRules.hoy()).toString(),
            onCreados = vm::cargar,
            onCerrar = { prenomina = false },
        )
    }
}

@Composable
private fun FilaDeControl(separador: Boolean, onClick: () -> Unit) = NxFila(
    principal = "Control de la semana",
    secundario = "Días, descuentos y cierre de cada persona",
    onClick = onClick,
    separador = separador,
)

@Composable
private fun Superficie(content: @Composable () -> Unit) {
    val forma = NxShapes.Card
    Column(Modifier.fillMaxWidth().clip(forma).background(NxColors.Card).border(1.dp, NxColors.Border, forma)) { content() }
}

@Composable
private fun Fila(f: PagoFilaDto, etiquetaRecibo: String?, onTocar: () -> Unit) {
    val debe = PagoSemanalRules.centavos(f.saldo?.saldo) > 0
    Row(
        Modifier
            .fillMaxWidth()
            .nxRenglonAbierto(f.userId)
            .clickable(onClickLabel = "Ver cómo se calculó", onClick = onTocar)
            .heightIn(min = 56.dp)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                f.nombre.orEmpty(),
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
            )
            Text(
                listOfNotNull(PagoSemanalRules.estado(f.estado), etiquetaRecibo).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
        NxDineroText(
            PagoSemanalRules.pesos(if (debe) f.saldo?.saldo else f.saldo?.final),
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.Slate,
        )
    }
}

@Composable
private fun Renglon(titulo: String, detalle: String?, monto: String) {
    Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.weight(1f)) {
            Text(titulo, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            detalle?.takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
        NxDineroText(monto, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate)
    }
}

@Composable
private fun HojaDetallePago(ui: DetallePagoUi, vm: PagoSemanalViewModel, recibos: RecibosSemanaUi, onVerRecibo: (Long) -> Unit, onCorregir: (Long) -> Unit) {
    var registrando by rememberSaveable(ui.userId) { mutableStateOf(false) }
    val d = ui.datos
    val puede = d?.puedeRegistrar == true && PagoSemanalRules.centavos(d.saldo?.saldo) > 0
    val pagando = puede && registrando
    val saldo = d?.saldo?.saldo
    var importe by rememberSaveable(ui.userId, saldo) { mutableStateOf(Dinero.formatear(PagoSemanalRules.centavos(saldo))) }
    var forma by rememberSaveable(ui.userId) { mutableStateOf("transferencia") }
    var comprobante by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    val falta = PagoSemanalRules.faltaParaPagar(importe, saldo)
    NxSheet(
        onDismiss = { if (!ui.enviando) vm.cerrar() },
        titulo = ui.nombre.ifBlank { "Pago" },
        idEnPanel = ui.userId,
        etiquetaCancelar = if (pagando) "Cancelar" else "Cerrar",
        etiquetaAccion = if (pagando) "Registrar" else null,
        onAccion = if (pagando) ({ vm.registrar(importe, forma, comprobante) }) else null,
        accionHabilitada = falta == null,
        accionCargando = ui.enviando,
        motivoDeshabilitada = falta,
    ) {
        when {
            d == null && ui.error != null -> NxErrorBlock(ui.error, onRetry = vm::cargarDetalle)
            d == null -> NxSkeletonList(itemCount = 3, itemHeight = 48.dp)
            else -> {
                Text("Saldo por pagar", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                NxDineroText(
                    PagoSemanalRules.pesos(d.saldo?.saldo),
                    style = MaterialTheme.typography.displaySmall,
                    color = NxColors.Slate,
                )
                if (puede) {
                    NxSegmented(
                        options = listOf("Cómo se calculó", "Registrar pago"),
                        selectedIndex = if (registrando) 1 else 0,
                        onSelect = { registrando = it == 1 },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                ui.aviso?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
                if (pagando) {
                    FormularioPago(ui, importe, { importe = it }, forma, { forma = it }, comprobante, { comprobante = it })
                } else {
                    Calculo(d)
                    NxSecondaryButton("Corregir días y descuentos", onClick = { onCorregir(ui.userId) }, modifier = Modifier.fillMaxWidth())
                    BloqueRecibo(ui, vm, recibos, onVerRecibo)
                }
            }
        }
    }
}

/**
 * El recibo de nómina de la persona en esa semana: su estado, «Ver recibo» si ya hay uno y «Emitir recibo» solo si el CEO puede
 * emitir, la semana quedó pagada y no hay un recibo vigente (con uno anulado sí se puede volver a emitir).
 */
@Composable
private fun BloqueRecibo(ui: DetallePagoUi, vm: PagoSemanalViewModel, recibos: RecibosSemanaUi, onVerRecibo: (Long) -> Unit) {
    if (!recibos.cargado) return
    val recibo = recibos.porPersona[ui.userId]
    val puedeEmitir = RecibosNominaRules.puedeEmitir(recibos.puedeEmitir, ui.estadoFila, recibo)
    if (recibo == null && !puedeEmitir) return
    HorizontalDivider(color = NxUi.Border)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "Recibo de nómina",
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
            if (recibo != null) NxStatusChip(RecibosNominaRules.etiquetaEstado(recibo.estado), RecibosNominaRules.tonoEstado(recibo.estado).aNx())
        }
        recibo?.folio?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
        ui.errorRecibo?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        val reciboId = recibo?.id
        if (reciboId != null) {
            NxSecondaryButton(text = "Ver recibo", onClick = { onVerRecibo(reciboId) }, modifier = Modifier.fillMaxWidth())
        }
        if (puedeEmitir) {
            BotonDeHoja(
                texto = if (recibo != null) "Emitir otro recibo" else "Emitir recibo",
                enviando = ui.emitiendo,
                habilitado = !ui.emitiendo,
                onClick = vm::emitirRecibo,
            )
            Text(
                "Se manda al correo de la persona y a su app para que lo revise y lo firme.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}

@Composable
private fun Calculo(d: PagoDetalleDto) {
    Column {
        d.comoSeCalculo.orEmpty().forEach { Renglon(it.titulo.orEmpty(), it.detalle, PagoSemanalRules.pesos(it.monto)) }
        val movs = d.movimientos.orEmpty()
        movs.filter { it.tipo == "ajuste" }.forEach {
            Renglon("Ajuste manual", listOfNotNull(it.motivo, it.autorNombre?.let { a -> "Lo puso $a" }).joinToString(". "), PagoSemanalRules.ajuste(it.monto))
        }
        HorizontalDivider(color = NxUi.Border)
        Renglon("A pagar", null, PagoSemanalRules.pesos(d.saldo?.final))
        movs.filter { it.tipo == "pago" }.forEach {
            Renglon(
                PagoSemanalRules.forma(it.forma),
                listOfNotNull(HorariosRules.dia(it.fecha).ifEmpty { null }, it.autorNombre?.let { a -> "la registró $a" }).joinToString(", "),
                PagoSemanalRules.pesos(-(it.monto ?: 0.0)),
            )
        }
        val pendiente = d.extraPendienteMin ?: 0
        if (pendiente > 0) {
            Text(
                "Quedan ${HorariosRules.horas(pendiente)} extra sin aprobar; no se pagan hasta que su jefe los apruebe.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FormularioPago(
    ui: DetallePagoUi,
    importe: String,
    onImporte: (String) -> Unit,
    forma: String,
    onForma: (String) -> Unit,
    comprobante: ComprobanteAdjunto?,
    onComprobante: (ComprobanteAdjunto?) -> Unit,
) {
    CampoImporte(valor = importe, onValorChange = onImporte, label = "¿Cuánto?", enabled = !ui.enviando)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        PagoSemanalRules.FORMAS.forEach { (clave, texto) ->
            NxFilterChip(
                selected = forma == clave,
                onClick = { onForma(clave) },
                enabled = !ui.enviando,
                label = { Text(texto) },
                modifier = Modifier.heightIn(min = 48.dp),
            )
        }
    }
    CampoDeComprobante(comprobante = comprobante, enabled = !ui.enviando, onCambio = onComprobante)
    ui.errorPago?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    Text(
        "Queda con fecha de hoy. Puedes pagar una parte; al completar se marca pagado en la lista.",
        style = MaterialTheme.typography.bodySmall,
        color = NxColors.Muted,
    )
}
