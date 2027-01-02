package mx.nexara.mobile.nativeapp.ui.console.pagos

import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirHorasExtra
import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Application
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.selection.selectable
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.NoteAdd
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.style.TextAlign
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import java.time.YearMonth
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.AsistenciaNominaDto
import mx.nexara.mobile.nativeapp.data.api.EquipoPeriodoDto
import mx.nexara.mobile.nativeapp.data.api.FilaPeriodoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaPeriodoDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.PagosPeriodoRepository
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.console.ausencias.CalendarioDeDias
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.more.CargaUiState
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.recibos.RecibosNominaRules
import mx.nexara.mobile.nativeapp.ui.console.recibos.aNx
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlert
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAlertBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCifrasCompactas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirUsuarios
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** La persona abierta: su cuenta se carga aparte y su error no tapa la lista. */
data class PersonaPeriodoUi(
    val userId: Long,
    val nombre: String,
    val sinSueldo: Boolean = false,
    val datos: PersonaPeriodoDto? = null,
    val error: String? = null,
    val enviando: Boolean = false,
    val errorEnvio: String? = null,
)

class PagoPeriodoViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = PagosPeriodoRepository(app.applicationContext)

    private val _tipo = MutableStateFlow(PagoPeriodoRules.Tipo.SEMANA)
    val tipo: StateFlow<PagoPeriodoRules.Tipo> = _tipo

    private val _periodo = MutableStateFlow(PagoPeriodoRules.periodoDe(PagoPeriodoRules.Tipo.SEMANA, HorariosRules.hoy()))
    val periodo: StateFlow<Periodo> = _periodo

    private val _state = MutableStateFlow(CargaUiState<EquipoPeriodoDto>())
    val state: StateFlow<CargaUiState<EquipoPeriodoDto>> = _state

    private val _persona = MutableStateFlow<PersonaPeriodoUi?>(null)
    val persona: StateFlow<PersonaPeriodoUi?> = _persona

    /** Lo que pasó con el último pago: se dice fuera de la hoja, que se cierra al pagar. */
    private val _aviso = MutableStateFlow<Pair<String, NxTone>?>(null)
    val aviso: StateFlow<Pair<String, NxTone>?> = _aviso

    fun descartarAviso() { _aviso.value = null }

    /** Otras fechas desde la lista: la cuenta abierta al lado (tableta) era de las anteriores. A medio pago no se cambia. */
    private fun desdeLaLista(cambio: () -> Unit) {
        if (_persona.value?.enviando == true) return
        _persona.value = null
        cambio()
    }

    fun elegir(tipo: PagoPeriodoRules.Tipo) = desdeLaLista { cambiar(tipo, PagoPeriodoRules.periodoDe(tipo, HorariosRules.hoy())) }

    fun elegirEnCalendario(p: Periodo) = desdeLaLista { elegirFechas(p) }

    fun elegirFechas(p: Periodo) = cambiar(PagoPeriodoRules.Tipo.FECHAS, p)

    fun mover(hacia: Int) = desdeLaLista { cambiar(_tipo.value, PagoPeriodoRules.mover(_tipo.value, _periodo.value, hacia)) }

    private fun cambiar(tipo: PagoPeriodoRules.Tipo, p: Periodo) {
        _tipo.value = tipo
        if (p == _periodo.value) return
        _periodo.value = p
        // Otras fechas, otros montos: lo anterior no se queda en pantalla.
        _state.value = CargaUiState()
        cargar()
    }

    fun cargar() {
        val p = _periodo.value
        _state.update { it.copy(cargando = !it.hayDatos, refrescando = it.hayDatos, error = null) }
        viewModelScope.launch {
            val nuevo = try {
                CargaUiState(cargando = false, datos = repo.equipo(p))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                // Con dinero no se deja una cuenta vieja a la vista.
                CargaUiState(cargando = false, error = e.toUserMessage("No se pudo cargar la nómina"))
            }
            if (p == _periodo.value) _state.value = nuevo
        }
    }

    fun abrir(fila: FilaPeriodoDto) {
        val id = fila.userId ?: return
        // Al lado de la lista se puede tocar otro renglón mientras un pago va en camino.
        if (_persona.value?.enviando == true) return
        _persona.value = PersonaPeriodoUi(id, fila.nombre.orEmpty(), sinSueldo = fila.sinSueldo == true)
        cargarPersona()
    }

    fun cerrar() { if (_persona.value?.enviando != true) _persona.value = null }

    fun cargarPersona() {
        val abierta = _persona.value ?: return
        val p = _periodo.value
        deLaPersona(abierta.userId) { it.copy(error = null) }
        viewModelScope.launch {
            try {
                val datos = repo.persona(abierta.userId, p)
                if (p == _periodo.value) deLaPersona(abierta.userId) { it.copy(datos = datos) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                // Si ya estaba la cuenta, se queda con lo que se iba llenando: el servidor revisa el total al pagar.
                deLaPersona(abierta.userId) { it.copy(error = e.toUserMessage("No se pudo leer la cuenta")) }
            }
        }
    }

    /** Lo ya pagado no se toca: se abren los días que faltan de la misma persona. */
    fun pagarLoQueFalta(p: Periodo) {
        elegirFechas(p)
        _persona.update { it?.let { x -> PersonaPeriodoUi(x.userId, x.nombre) } }
        cargarPersona()
    }

    fun pagar(forma: String, total: Long, descontar: Set<String>, ajuste: Long, motivo: String, comprobante: ComprobanteAdjunto?) {
        val p = _periodo.value
        val nombre = _persona.value?.nombre.orEmpty()
        enviar("No se pudo registrar el pago", releer = true) { userId ->
            val r = repo.pagar(userId, p, forma, HorariosRules.hoy().toString(), total, descontar, ajuste, motivo, comprobante)
            _aviso.value = r.aviso?.let { it to NxTone.Warning }
                ?: ("Pago de $nombre registrado. Su recibo ya le llegó para firmar." to NxTone.Success)
            _persona.value = null
        }
    }

    fun emitirRecibo(pagoId: Long) = enviar("No se pudo emitir el recibo", releer = true) {
        repo.emitirRecibo(pagoId)
        _aviso.value = RecibosNominaRules.AVISO_RECIBO_ENVIADO to NxTone.Success
        _persona.value = null
    }

    fun anular(pagoId: Long, motivo: String) = enviar("No se pudo anular el pago", releer = true) {
        repo.anular(pagoId, motivo)
        _aviso.value = "Pago anulado. Esos días se pueden volver a pagar." to NxTone.Success
        _persona.value = null
    }

    private fun enviar(fallo: String, releer: Boolean, hacer: suspend (Long) -> Unit) {
        val abierta = _persona.value ?: return
        if (abierta.enviando) return
        deLaPersona(abierta.userId) { it.copy(enviando = true, errorEnvio = null) }
        viewModelScope.launch {
            try {
                hacer(abierta.userId)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                deLaPersona(abierta.userId) { it.copy(enviando = false, errorEnvio = e.toUserMessage(fallo)) }
                // Sin señal no se sabe si el pago entró, y otra persona pudo pagar mientras tanto: se vuelve a leer.
                if (releer) cargarPersona()
            }
            cargar()
        }
    }

    private fun deLaPersona(userId: Long, cambio: (PersonaPeriodoUi) -> PersonaPeriodoUi) =
        _persona.update { if (it?.userId == userId) cambio(it) else it }
}

/** Pagar semana, quincena, mes o las fechas que se elijan. Solo dirección llega aquí. */
@Composable
fun PagoPeriodoPanel(modifier: Modifier = Modifier, onVerRecibo: (Long) -> Unit = {}, vm: PagoPeriodoViewModel = viewModel()) {
    val tipo by vm.tipo.collectAsState()
    val periodo by vm.periodo.collectAsState()
    val state by vm.state.collectAsState()
    val persona by vm.persona.collectAsState()
    val aviso by vm.aviso.collectAsState()
    var eligiendo by rememberSaveable { mutableStateOf(false) }
    var eligiendoTipo by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { vm.cargar() }

    val filasDelPeriodo = state.datos?.filas.orEmpty()
    val primera = filasDelPeriodo.firstOrNull { it.pagado == null && PagoSemanalRules.centavos(it.total) > 0 } ?: filasDelPeriodo.firstOrNull()
    NxAbrirPrimero(primera?.userId) { primera?.let(vm::abrir) }

    NxPullToRefreshBox(isRefreshing = state.refrescando, onRefresh = vm::cargar, modifier = modifier) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            item(key = "periodo") {
                // «Semana · 30 nov – 6 dic ▾»: el tipo de periodo y las fechas se eligen en el mismo lugar, sin otra fila de botones.
                Box(contentAlignment = Alignment.Center) {
                    NxPeriodNavigator(
                        etiqueta = if (tipo == PagoPeriodoRules.Tipo.FECHAS) PagoPeriodoRules.titulo(periodo) else "${tipo.texto} · ${PagoPeriodoRules.titulo(periodo)}",
                        onAnterior = { vm.mover(-1) },
                        onSiguiente = { vm.mover(1) },
                        onEtiqueta = { eligiendoTipo = true },
                    )
                    DropdownMenu(expanded = eligiendoTipo, onDismissRequest = { eligiendoTipo = false }) {
                        PagoPeriodoRules.Tipo.entries.forEach { t ->
                            DropdownMenuItem(
                                text = { Text(if (t == PagoPeriodoRules.Tipo.FECHAS) "Elegir fechas" else t.texto) },
                                onClick = {
                                    eligiendoTipo = false
                                    if (t == PagoPeriodoRules.Tipo.FECHAS) eligiendo = true else vm.elegir(t)
                                },
                                trailingIcon = if (t == tipo) ({ Icon(Icons.Outlined.Check, contentDescription = "Elegido", modifier = Modifier.size(18.dp)) }) else null,
                            )
                        }
                    }
                }
            }
            aviso?.let { (texto, tono) ->
                item(key = "aviso") {
                    NxAlertBanner(NxAlert(id = "pago-periodo", title = texto, subtitle = null, tone = tono, actionLabel = "Entendido", onAction = vm::descartarAviso))
                }
            }
            val error = state.error
            val datos = state.datos
            when {
                error != null -> item(key = "error") { NxErrorBlock(error, onRetry = vm::cargar) }
                datos == null -> item(key = "esqueleto") { NxSkeletonList(itemCount = 6, itemHeight = 64.dp) }
                datos.filas.isNullOrEmpty() -> item(key = "vacio") {
                    NxEmptyState(title = "Nadie en la nómina", subtitle = "Aquí salen las personas con nómina en las fechas que elijas.", icon = IconosModulo.Nomina)
                }
                else -> {
                    item(key = "resumen") {
                        NxCifrasCompactas(
                            listOf(
                                NxMetric("porPagar", "por pagar", PagoSemanalRules.pesos(datos.totales?.porPagar)),
                                NxMetric("personas", if (datos.totales?.personas == 1) "persona" else "personas", "${datos.totales?.personas ?: 0}"),
                                NxMetric("pagadas", "con pago", "${datos.totales?.pagadas ?: 0}"),
                            ),
                        )
                    }
                    val (conPago, sinPago) = datos.filas.partition { it.pagado != null }
                    val (sinMonto, porPagar) = sinPago.partition { PagoSemanalRules.centavos(it.total) <= 0 }
                    val (aMedias, pagados) = conPago.partition { PagoPeriodoRules.loQueFalta(periodo, it.pagado) != null }
                    val (sinSueldo, enCero) = sinMonto.partition { it.sinSueldo == true }
                    listOf("Por pagar" to porPagar, "Pagados en parte" to aMedias, "Ya pagados" to pagados, "Sin monto" to enCero, SIN_SUELDO to sinSueldo)
                        .filter { it.second.isNotEmpty() }
                        .forEach { (titulo, filas) ->
                            item(key = titulo) {
                                val abrirUsuarios = LocalAbrirUsuarios.current.takeIf { titulo == SIN_SUELDO }
                                NxGrupo(titulo = if (titulo == SIN_SUELDO) "$titulo · ${filas.size}" else titulo, pie = "Se captura en Usuarios, en la ficha de cada quien.".takeIf { titulo == SIN_SUELDO && abrirUsuarios == null }) {
                                    // Primero lo que resuelve la lista: al final quedaba debajo de todas las rayas.
                                    abrirUsuarios?.let { NxFila(principal = "Capturar sueldos en Usuarios", secundario = "Sin sueldo no se puede pagar: va en la ficha de cada quien", onClick = it, maxLineasSecundario = 2) }
                                    filas.forEachIndexed { i, f -> FilaPersona(f, i < filas.lastIndex) { vm.abrir(f) } }
                                }
                            }
                        }
                }
            }
        }
    }

    if (eligiendo) {
        HojaFechas(periodo, onCerrar = { eligiendo = false }) {
            eligiendo = false
            vm.elegirEnCalendario(it)
        }
    }
    persona?.let { HojaPagarPersona(it, periodo, vm, onVerRecibo) }
}

/** El título lo dice una vez para todos; cada renglón ya no lo repite. */
private const val SIN_SUELDO = "Sin sueldo capturado"

@Composable
private fun FilaPersona(f: FilaPeriodoDto, separador: Boolean, onTocar: () -> Unit) {
    val recibo = f.pago?.recibo
    val sugeridos = f.sugeridos ?: 0
    // Sin nada que enseñar a la derecha va la flecha: el renglón se abre igual que los demás.
    val conDinero = f.pago != null || f.pagado != null || f.sinSueldo != true
    val conAlgo = conDinero || recibo != null || sugeridos > 0
    NxFila(
        modifier = Modifier.nxRenglonAbierto(f.userId),
        principal = f.nombre.orEmpty(),
        secundario = f.pagado?.texto ?: PagoPeriodoRules.asistenciaCorta(f.asistencia),
        inicio = { NxAvatar(f.nombre, modifier = Modifier.abrePersona(f.userId, f.nombre), fotoUrl = f.avatarUrl) },
        flecha = !conAlgo,
        fin = if (!conAlgo) null else { {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                // Sin sueldo no se sabe cuánto toca: «$0.00» se leía como si no se le pagara nada, y once rayas no decían nada que no diga el título.
                if (conDinero) {
                    NxDineroText(
                        PagoSemanalRules.pesos(f.pago?.total ?: f.total),
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = NxColors.Slate,
                    )
                }
                if (recibo != null) {
                    NxStatusChip(RecibosNominaRules.etiquetaEstado(recibo.estado), RecibosNominaRules.tonoEstado(recibo.estado).aNx())
                } else if (f.pagado == null && sugeridos > 0) {
                    Text(
                        if (sugeridos == 1) "1 descuento" else "$sugeridos descuentos",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
        } },
        onClick = onTocar,
        separador = separador,
    )
}

@Composable
private fun HojaFechas(actual: Periodo, onCerrar: () -> Unit, onElegir: (Periodo) -> Unit) {
    var desde by remember { mutableStateOf(actual.desde) }
    var hasta by remember { mutableStateOf<LocalDate?>(actual.hasta) }
    var mes by remember { mutableStateOf(YearMonth.from(actual.hasta)) }
    val elegido = Periodo(desde, hasta ?: desde)
    val muchos = elegido.dias > PagoPeriodoRules.MAX_DIAS
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Elegir fechas",
        abrirCompleta = true,
        etiquetaAccion = if (elegido.dias == 1) "Ver 1 día" else "Ver ${elegido.dias} días",
        onAccion = { onElegir(elegido) },
        accionHabilitada = !muchos,
        motivoDeshabilitada = "Se pagan hasta ${PagoPeriodoRules.MAX_DIAS} días a la vez.",
    ) {
        Text(
            if (hasta == null) "Ahora toca el último día." else "Toca el primer día y luego el último.",
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
        )
        CalendarioDeDias(
            mes = mes,
            onMes = { mes = it },
            elegidos = PagoPeriodoRules.diasEntre(elegido.desde, elegido.hasta),
            onTocar = { dia ->
                val (a, b) = PagoPeriodoRules.tocar(desde, hasta, dia)
                desde = a
                hasta = b
            },
        )
        Text(PagoPeriodoRules.titulo(elegido), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
    }
}

/** Lo que se va llenando para pagar. Vive en la hoja porque el botón «Pagar» va fijo abajo. */
private class FormaDeCuenta(
    descontar: MutableState<Set<String>>,
    ajustando: MutableState<Boolean>,
    resta: MutableState<Boolean>,
    importe: MutableState<String>,
    motivo: MutableState<String>,
    forma: MutableState<String>,
    comprobante: MutableState<ComprobanteAdjunto?>,
) {
    var descontar by descontar
    var ajustando by ajustando
    var resta by resta
    var importe by importe
    var motivo by motivo
    var forma by forma
    var comprobante by comprobante

    val ajuste: Long get() = if (ajustando) (Dinero.parsearCentavos(importe) ?: 0L) * (if (resta) -1 else 1) else 0L

    fun total(d: PersonaPeriodoDto): Long = PagoPeriodoRules.totalElegido(d.total, d.sugeridos.orEmpty(), descontar, ajuste)

    fun falta(d: PersonaPeriodoDto): String? =
        PagoPeriodoRules.faltaParaPagar(total(d), forma, comprobante != null, ajuste.takeIf { ajustando }, motivo)
}

@Composable
private fun recordarCuenta(userId: Long) = FormaDeCuenta(
    descontar = remember(userId) { mutableStateOf(emptySet<String>()) },
    ajustando = rememberSaveable(userId) { mutableStateOf(false) },
    resta = rememberSaveable(userId) { mutableStateOf(false) },
    importe = rememberSaveable(userId) { mutableStateOf("") },
    motivo = rememberSaveable(userId) { mutableStateOf("") },
    forma = rememberSaveable(userId) { mutableStateOf("transferencia") },
    comprobante = remember(userId) { mutableStateOf<ComprobanteAdjunto?>(null) },
)

@Composable
private fun HojaPagarPersona(ui: PersonaPeriodoUi, periodo: Periodo, vm: PagoPeriodoViewModel, onVerRecibo: (Long) -> Unit) {
    val d = ui.datos
    val cuenta = recordarCuenta(ui.userId)
    val porPagar = d?.takeIf { it.pagado == null }
    val falta = porPagar?.let { cuenta.falta(it) }
    var capturando by rememberSaveable(ui.userId) { mutableStateOf(false) }
    if (capturando) {
        val contexto = androidx.compose.ui.platform.LocalContext.current
        val personal = remember(contexto) { mx.nexara.mobile.nativeapp.data.console.PersonalRepository(contexto) }
        mx.nexara.mobile.nativeapp.ui.console.usuarios.HojaExpediente(personal, ui.userId, ui.nombre, capturarSueldo = true) {
            capturando = false
            vm.cargarPersona()
        }
    }
    // Sin sueldo no hay nada que pagar: lo que sigue es capturarlo en SU expediente, no un «Pagar $0.00» apagado ni la lista de todos.
    val capturarSueldo = LocalAbrirUsuarios.current.takeIf { ui.sinSueldo && porPagar != null && cuenta.total(porPagar) <= 0L }?.let { fun() { capturando = true } }
    NxSheet(
        onDismiss = vm::cerrar,
        titulo = ui.nombre,
        abrirCompleta = true,
        idEnPanel = ui.userId,
        etiquetaAccion = if (capturarSueldo != null) "Capturar sueldo" else porPagar?.let { "Pagar ${Dinero.pesos(cuenta.total(it).coerceAtLeast(0L))}" },
        onAccion = capturarSueldo ?: porPagar?.let { persona ->
            fun() {
                vm.pagar(
                    cuenta.forma,
                    cuenta.total(persona),
                    cuenta.descontar,
                    cuenta.ajuste,
                    cuenta.motivo,
                    cuenta.comprobante.takeIf { cuenta.forma != PagoPeriodoRules.EFECTIVO },
                )
            }
        },
        accionHabilitada = (falta == null || capturarSueldo != null) && !ui.enviando,
        accionCargando = ui.enviando,
        motivoDeshabilitada = falta.takeIf { capturarSueldo == null },
    ) {
        Text(PagoPeriodoRules.titulo(periodo), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        when {
            d == null && ui.error != null -> NxErrorBlock(ui.error, onRetry = vm::cargarPersona)
            d == null -> NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
            d.pagado != null -> Pagado(ui, d, periodo, vm, onVerRecibo)
            else -> Cuenta(ui, d, cuenta)
        }
    }
}

@Composable
private fun Asistencia(a: AsistenciaNominaDto?, dias: List<mx.nexara.mobile.nativeapp.data.api.DiaDeNominaDto>) {
    if (a == null) return
    NxGrupo(titulo = "Asistencia") {
        val datos = PagoPeriodoRules.asistenciaEnDatos(a, dias)
        datos.forEachIndexed { i, (nombre, valor) -> DatoDeAsistencia(nombre, valor, i < datos.lastIndex) }
    }
}

/** Nombre a la izquierda y valor a la derecha; lo usa también el recibo. */
@Composable
internal fun DatoDeAsistencia(nombre: String, valor: String, separador: Boolean) {
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(nombre, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        Text(
            valor,
            modifier = Modifier.widthIn(max = 180.dp),
            textAlign = TextAlign.End,
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.Slate,
        )
    }
    if (separador) HorizontalDivider(Modifier.padding(start = 16.dp), color = NxColors.Border)
}

@Composable
private fun Pagado(ui: PersonaPeriodoUi, d: PersonaPeriodoDto, periodo: Periodo, vm: PagoPeriodoViewModel, onVerRecibo: (Long) -> Unit) {
    val pagado = d.pagado ?: return
    val pago = if (pagado.tipo == "periodo") d.historial.orEmpty().firstOrNull { it.id == pagado.id } else null
    val falta = PagoPeriodoRules.loQueFalta(periodo, pagado)
    var anulando by rememberSaveable { mutableStateOf(false) }
    var motivo by rememberSaveable { mutableStateOf("") }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Filled.CheckCircle, contentDescription = null, tint = NxColors.SuccessText, modifier = Modifier.size(20.dp))
            Text(pagado.texto?.takeIf { it.isNotBlank() } ?: "Ya pagado", style = MaterialTheme.typography.titleSmall, color = NxColors.SuccessText)
        }
        Text(
            pago?.let {
                listOfNotNull(
                    "${PagoSemanalRules.pesos(it.total)}, ${PagoPeriodoRules.forma(it.forma).lowercase()} del ${NxFormat.date(it.fecha)}.",
                    it.pagadoPor?.takeIf { p -> p.isNotBlank() }?.let { p -> "Lo registró $p." },
                ).joinToString(" ")
            } ?: if (pagado.tipo == "semana") "Se pagó en la pestaña «Semana»." else "Se pagó en la lista de pagos.",
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Fg2,
        )
    }
    if (falta != null) {
        NxPrimaryButton("Pagar lo que falta: ${PagoPeriodoRules.titulo(falta)}", onClick = { vm.pagarLoQueFalta(falta) }, enabled = !ui.enviando)
    }
    ui.errorEnvio?.let { TextoError(it) }
    val pagoId = pago?.id
    if (pagoId != null) {
        val recibo = pago?.recibo
        val reciboId = recibo?.id
        if (reciboId != null) {
            NxSecondaryButton(
                "Ver recibo ${recibo?.folio.orEmpty()}",
                onClick = {
                    vm.cerrar()
                    onVerRecibo(reciboId)
                },
                modifier = Modifier.fillMaxWidth(),
                icon = Icons.Outlined.Description,
            )
        } else {
            NxSecondaryButton("Emitir recibo", onClick = { vm.emitirRecibo(pagoId) }, icon = Icons.AutoMirrored.Outlined.NoteAdd, loading = ui.enviando && !anulando, modifier = Modifier.fillMaxWidth())
        }
    }
    Asistencia(d.asistencia, d.dias.orEmpty())
    if (pagoId != null) {
        if (anulando) {
            NxFormTextField(value = motivo, onValueChange = { motivo = it.take(500) }, label = "Por qué se anula", imeAction = ImeAction.Done)
            Text("Se anulan también su recibo y su póliza. Esos días se pueden volver a pagar.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            NxSecondaryButton(
                "Anular pago",
                onClick = { vm.anular(pagoId, motivo) },
                enabled = motivo.trim().length >= 5,
                loading = ui.enviando,
                contentColor = NxColors.DangerText,
                modifier = Modifier.fillMaxWidth(),
            )
            NxSecondaryButton("No anular", onClick = { anulando = false }, enabled = !ui.enviando, modifier = Modifier.fillMaxWidth())
        } else {
            NxSecondaryButton("Anular pago", onClick = { anulando = true }, contentColor = NxColors.DangerText, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun TextoError(texto: String) = Text(texto, modifier = Modifier.nxSeVe(texto), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)

/** Conceptos, descuentos por decidir, ajuste, asistencia y cómo se paga, en el orden de iPhone. */
@Composable
private fun Cuenta(ui: PersonaPeriodoUi, d: PersonaPeriodoDto, cuenta: FormaDeCuenta) {
    val sugeridos = d.sugeridos.orEmpty()
    val libre = !ui.enviando

    d.avisos.orEmpty().forEach { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText) }
    // Lo que falta se resuelve desde aquí: el aviso decía qué faltaba y no a dónde ir. Solo a quien tiene esas pantallas.
    // El sueldo que falta se captura con el botón de abajo.
    val abrirHoras = LocalAbrirHorasExtra.current
    if (abrirHoras != null && PagoPeriodoRules.faltanHorasPorAprobar(d.avisos)) {
        NxSecondaryButton("Aprobar horas extra", onClick = abrirHoras, enabled = libre, modifier = Modifier.fillMaxWidth())
    }
    ui.errorEnvio?.let { TextoError(it) }

    NxGrupo(titulo = "Conceptos") {
        d.renglones.orEmpty().forEach { r ->
            NxFila(
                principal = r.concepto.orEmpty(),
                secundario = r.detalle?.takeIf { it.isNotBlank() },
                fin = { NxDineroText(PagoSemanalRules.pesos(r.importe), style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate) },
                negrita = false,
            )
        }
        NxFila(
            principal = "Total",
            fin = { NxDineroText(PagoSemanalRules.pesos(cuenta.total(d) / 100.0), style = MaterialTheme.typography.titleLarge, color = NxColors.Slate) },
            separador = false,
        )
    }

    if (sugeridos.isNotEmpty()) {
        NxGrupo(titulo = "Descuentos por decidir", pie = "Marca solo los que quieras descontar.") {
            sugeridos.forEach { s ->
                val fecha = s.fecha.orEmpty()
                val marcado = fecha in cuenta.descontar
                val alternar = { cuenta.descontar = if (marcado) cuenta.descontar - fecha else cuenta.descontar + fecha }
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable(enabled = libre, role = Role.Checkbox, onClick = alternar)
                        .heightIn(min = 56.dp)
                        .padding(start = 4.dp, end = 16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Checkbox(checked = marcado, onCheckedChange = { alternar() }, enabled = libre)
                    Text(s.concepto.orEmpty(), modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    NxDineroText(PagoSemanalRules.pesos(-(s.monto ?: 0.0)), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                }
            }
        }
    }

    if (cuenta.ajustando) {
        // Arriba y chico: al final quedaba cortado bajo «Registrar pago».
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text("Ajuste", modifier = Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            NxTextButton("Quitar ajuste", onClick = { cuenta.ajustando = false }, enabled = libre)
        }
        NxSegmented(
            options = listOf("Sumar", "Restar"),
            selectedIndex = if (cuenta.resta) 1 else 0,
            onSelect = { cuenta.resta = it == 1 },
            modifier = Modifier.fillMaxWidth(),
        )
        CampoImporte(valor = cuenta.importe, onValorChange = { cuenta.importe = it }, label = "¿Cuánto?", enabled = libre)
        NxFormTextField(value = cuenta.motivo, onValueChange = { cuenta.motivo = it.take(300) }, label = "Motivo del ajuste", imeAction = ImeAction.Done)
        Text("Se guarda al registrar el pago.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
    } else {
        NxSecondaryButton("Agregar un ajuste", onClick = { cuenta.ajustando = true }, enabled = libre, icon = Icons.Outlined.Add, modifier = Modifier.fillMaxWidth())
    }

    Asistencia(d.asistencia, d.dias.orEmpty())

    if (cuenta.total(d) <= 0L) return
    NxGrupo(titulo = "Cómo se paga") {
        PagoPeriodoRules.FORMAS.forEachIndexed { i, (clave, texto) ->
            val elegida = cuenta.forma == clave
            Row(
                Modifier
                    .fillMaxWidth()
                    .selectable(selected = elegida, enabled = libre, role = Role.RadioButton, onClick = { cuenta.forma = clave })
                    .heightIn(min = 48.dp)
                    .padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    texto,
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = if (elegida) FontWeight.SemiBold else FontWeight.Normal),
                    color = if (elegida) NxColors.BrandDark else NxColors.Slate,
                )
                if (elegida) Icon(Icons.Outlined.Check, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(20.dp))
            }
            if (i < PagoPeriodoRules.FORMAS.lastIndex) HorizontalDivider(Modifier.padding(start = 16.dp), color = NxColors.Border)
        }
    }
    if (cuenta.forma != PagoPeriodoRules.EFECTIVO) {
        CampoDeComprobante(comprobante = cuenta.comprobante, enabled = libre, onCambio = { cuenta.comprobante = it }, titulo = "Comprobante")
    }
    Text(
        "Queda con fecha de hoy. Se emite su recibo con la firma de Christian y le llega para firmar.",
        style = MaterialTheme.typography.bodySmall,
        color = NxColors.Muted,
    )
}
