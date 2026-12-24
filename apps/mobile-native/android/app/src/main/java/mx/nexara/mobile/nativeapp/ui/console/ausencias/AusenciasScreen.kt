package mx.nexara.mobile.nativeapp.ui.console.ausencias

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import java.time.YearMonth
import mx.nexara.mobile.nativeapp.data.api.AusenciaDto
import mx.nexara.mobile.nativeapp.data.api.CalendarioAusenciasDto
import mx.nexara.mobile.nativeapp.data.api.MisAusenciasDto
import mx.nexara.mobile.nativeapp.data.api.PersonaAusenciasDto
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

private sealed interface Hoja {
    data object Pedir : Hoja
    data object Dar : Hoja
    data class Persona(val persona: PersonaAusenciasDto) : Hoja
    data class Ficha(val ausencia: AusenciaDto, val nombre: String?, val puedeQuitar: Boolean) : Hoja
}

/**
 * Vacaciones y permisos (`/erp/ausencias`). Dirección y RH dan días distintos a varias personas y autorizan; quien tiene
 * equipo ve el suyo; cada quien pide y sigue lo propio. [pide]: las cuentas que no son de personal no piden días.
 */
@Composable
fun AusenciasScreen(pide: Boolean, vm: AusenciasViewModel = viewModel()) {
    val mio by vm.mio.collectAsState()
    val equipo by vm.equipo.collectAsState()
    val sinEquipo by vm.sinEquipo.collectAsState()
    val eleccion by vm.eleccion.collectAsState()
    val envio by vm.envio.collectAsState()
    val omitidos by vm.omitidos.collectAsState()
    var enEquipo by rememberSaveable { mutableStateOf(true) }
    var hoja by remember { mutableStateOf<Hoja?>(null) }
    val snackbar = rememberNxSnackbarHostState()
    val verEquipo = enEquipo && !sinEquipo

    LaunchedEffect(verEquipo) { if (verEquipo) vm.cargarEquipo() else vm.cargarMio() }
    LaunchedEffect(envio.aviso) {
        val aviso = envio.aviso ?: return@LaunchedEffect
        snackbar.showSnackbar(aviso)
        vm.descartarAviso()
    }

    Box(Modifier.fillMaxSize()) {
        Column(Modifier.fillMaxSize()) {
            if (pide && !sinEquipo) {
                NxTabs(
                    options = listOf("Equipo", "Lo mío"),
                    selectedIndex = if (verEquipo) 0 else 1,
                    onSelect = { enEquipo = it == 0 },
                    conteos = listOf(equipo.datos?.pendientes?.takeIf { it > 0 }, null),
                )
            }
            NxPullToRefreshBox(
                isRefreshing = if (verEquipo) equipo.refrescando else mio.refrescando,
                onRefresh = { if (verEquipo) vm.cargarEquipo() else vm.cargarMio() },
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                if (verEquipo) {
                    Equipo(vm, eleccion.keys, onAbrir = { hoja = it })
                } else {
                    LoMio(mio.datos, mio.error, mio.avisoRefresco, vm::cargarMio, onPedir = { hoja = Hoja.Pedir }) {
                        hoja = Hoja.Ficha(it, null, false)
                    }
                }
            }
            when {
                verEquipo && eleccion.isNotEmpty() -> Pie {
                    val dias = eleccion.values.sumOf { it.size }
                    Text(
                        "${AusenciasRules.dias(dias)} de ${if (eleccion.size == 1) "1 persona" else "${eleccion.size} personas"}",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Fg2,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSecondaryButton("Quitar selección", onClick = vm::quitarSeleccion, modifier = Modifier.weight(1f))
                        NxPrimaryButton("Dar días", onClick = { hoja = Hoja.Dar }, modifier = Modifier.weight(1f))
                    }
                }
                !verEquipo && pide -> Pie { NxPrimaryButton("Pedir días o permiso", onClick = { hoja = Hoja.Pedir }) }
            }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 80.dp))
    }

    val cerrar = {
        if (!envio.enviando) {
            vm.limpiarError()
            hoja = null
        }
    }
    when (val h = hoja) {
        Hoja.Pedir -> HojaPedir(vm, envio, onCerrar = cerrar) {
            hoja = null
            enEquipo = false
        }
        Hoja.Dar -> HojaDar(vm, envio, equipo.datos?.personas.orEmpty(), eleccion, onCerrar = cerrar) { hoja = null }
        is Hoja.Persona -> HojaPersona(
            vm = vm,
            persona = h.persona,
            datos = equipo.datos,
            elegidos = h.persona.id?.let { eleccion[it] }.orEmpty(),
            onCerrar = cerrar,
            onDar = { hoja = Hoja.Dar },
            onFicha = { hoja = Hoja.Ficha(it, h.persona.nombre, h.persona.puedeAsignar == true) },
        )
        is Hoja.Ficha -> HojaFicha(vm, envio, h, onCerrar = cerrar) { hoja = null }
        null -> if (omitidos.isNotEmpty()) {
            HojaBase("Hubo días que no se dieron", "Lo demás ya quedó guardado y avisado.", vm::descartarOmitidos) {
                omitidos.forEach { o ->
                    Column {
                        Text(o.nombre.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                        Text("${HorariosRules.diaConMayuscula(o.fecha)}: ${o.motivo.orEmpty()}", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
                    }
                }
                NxPrimaryButton("Entendido", onClick = vm::descartarOmitidos)
            }
        }
    }
}

@Composable
private fun Pie(contenido: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = contenido,
    )
}

@Composable
private fun Equipo(vm: AusenciasViewModel, conSeleccion: Set<Long>, onAbrir: (Hoja) -> Unit) {
    val estado by vm.equipo.collectAsState()
    val mes by vm.mes.collectAsState()
    var busca by rememberSaveable { mutableStateOf("") }
    val datos = estado.datos
    val error = estado.error
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        estado.avisoRefresco?.let { item(key = "aviso") { MoreAvisoDesactualizado(it, onCerrar = vm::cargarEquipo) } }
        if (datos == null) {
            item(key = "carga") {
                if (error != null) NxErrorBlock(error, onRetry = vm::cargarEquipo) else NxSkeletonList(itemCount = 6, itemHeight = 64.dp)
            }
            return@LazyColumn
        }
        val personas = datos.personas.orEmpty()
        val nombres = personas.associate { it.id to it.nombre }
        val porDecidir = datos.ausencias.orEmpty().filter { it.puedeDecidir == true }
        if (porDecidir.isNotEmpty()) {
            item(key = "por-autorizar") {
                NxGrupo(titulo = "Por autorizar") {
                    porDecidir.forEachIndexed { i, a ->
                        NxFila(
                            principal = nombres[a.userId].orEmpty(),
                            secundario = "${a.etiqueta.orEmpty()}: ${AusenciasRules.cuando(a)}",
                            onClick = { onAbrir(Hoja.Ficha(a, nombres[a.userId], false)) },
                            separador = i < porDecidir.lastIndex,
                        )
                    }
                }
            }
        }
        val decididas = datos.decididas.orEmpty()
        if (decididas.isNotEmpty()) {
            item(key = "decididas") {
                NxGrupo(titulo = "Contestadas hace poco") {
                    decididas.forEachIndexed { i, a ->
                        NxFila(
                            principal = nombres[a.userId].orEmpty(),
                            secundario = "${a.etiqueta.orEmpty()}: ${AusenciasRules.cuando(a)}",
                            fin = { Estado(a.estado) },
                            onClick = { onAbrir(Hoja.Ficha(a, nombres[a.userId].orEmpty(), false)) },
                            separador = i < decididas.lastIndex,
                        )
                    }
                }
            }
        }
        item(key = "mes") {
            NxPeriodNavigator(
                etiqueta = AusenciasRules.tituloMes(mes),
                onAnterior = { vm.mover(mes.minusMonths(1)) },
                onSiguiente = { vm.mover(mes.plusMonths(1)) },
            )
        }
        if (personas.size > 6) {
            item(key = "busca") { NxSearchField(value = busca, onValueChange = { busca = it }, placeholder = "Buscar persona") }
        }
        val visibles = personas.filter { it.nombre.orEmpty().contains(busca.trim(), ignoreCase = true) }
        item(key = "personas") {
            if (visibles.isEmpty()) {
                NxEmptyState(title = "Nadie coincide", subtitle = "Prueba con otro nombre.", icon = Icons.Outlined.CalendarMonth)
            } else {
                NxGrupo(pie = if (datos.administra == true) "Toca a una persona para darle días. Cada quien puede tener los suyos." else null) {
                    visibles.forEachIndexed { i, p ->
                        val suyas = delMes(datos, p.id, mes)
                        NxFila(
                            principal = p.nombre.orEmpty(),
                            secundario = if (suyas.isEmpty()) "Sin días este mes" else suyas.joinToString("\n") { "${it.etiqueta.orEmpty()}: ${AusenciasRules.cuando(it)}" },
                            inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl) },
                            fin = if (p.id in conSeleccion) ({ NxStatusChip("Elegido", NxTone.Brand) }) else null,
                            onClick = { onAbrir(Hoja.Persona(p)) },
                            separador = i < visibles.lastIndex,
                            maxLineasSecundario = 4,
                        )
                    }
                }
            }
        }
    }
}

private fun delMes(datos: CalendarioAusenciasDto?, userId: Long?, mes: YearMonth): List<AusenciaDto> =
    datos?.ausencias.orEmpty().filter { a ->
        val desde = AusenciasRules.fecha(a.desde)
        val hasta = AusenciasRules.fecha(a.hasta) ?: desde
        a.userId == userId && desde != null && hasta != null && !desde.isAfter(mes.atEndOfMonth()) && !hasta.isBefore(mes.atDay(1))
    }

@Composable
private fun LoMio(
    datos: MisAusenciasDto?,
    error: String?,
    aviso: String?,
    onReintentar: () -> Unit,
    onPedir: () -> Unit,
    onAbrir: (AusenciaDto) -> Unit,
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(NxMedidas.MargenLateral),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
    ) {
        aviso?.let { item(key = "aviso") { MoreAvisoDesactualizado(it, onCerrar = onReintentar) } }
        if (datos == null) {
            item(key = "carga") {
                if (error != null) NxErrorBlock(error, onRetry = onReintentar) else NxSkeletonList(itemCount = 4, itemHeight = 64.dp)
            }
            return@LazyColumn
        }
        val proximas = datos.proximas.orEmpty()
        val anteriores = datos.anteriores.orEmpty()
        if (proximas.isEmpty() && anteriores.isEmpty()) {
            item(key = "vacio") {
                NxEmptyState(
                    title = "No tienes días pedidos",
                    subtitle = "Pide vacaciones, un día o permiso para salir antes. Dirección o Recursos Humanos lo autoriza y te avisamos.",
                    icon = Icons.Outlined.CalendarMonth,
                )
            }
            return@LazyColumn
        }
        item(key = "anio") {
            NxCard {
                Text("Vacaciones de este año", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                Text(AusenciasRules.dias(datos.vacacionesDelAnio ?: 0), style = MaterialTheme.typography.headlineMedium, color = NxColors.Slate)
            }
        }
        listOf("Próximos" to proximas, "Anteriores" to anteriores).forEach { (titulo, lista) ->
            if (lista.isNotEmpty()) {
                item(key = titulo) {
                    NxGrupo(titulo = titulo) {
                        lista.forEachIndexed { i, a ->
                            NxFila(
                                principal = a.etiqueta.orEmpty(),
                                secundario = listOfNotNull(
                                    AusenciasRules.cuando(a),
                                    a.motivoRechazo?.takeIf { a.estado == "REJECTED" && it.isNotBlank() },
                                ).joinToString("\n"),
                                fin = { Estado(a.estado) },
                                onClick = { onAbrir(a) },
                                separador = i < lista.lastIndex,
                                maxLineasSecundario = 3,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Estado(estado: String?) {
    val tono = when (estado) {
        "PENDING" -> NxTone.Warning
        "APPROVED" -> NxTone.Success
        "REJECTED" -> NxTone.Danger
        else -> NxTone.Neutral
    }
    NxStatusChip(AusenciasRules.estado(estado), tono)
}

// ── Hojas ────────────────────────────────────────────────────────────────────

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaBase(titulo: String, detalle: String?, onCerrar: () -> Unit, contenido: @Composable ColumnScope.() -> Unit) {
    NxModalSheet(onDismissRequest = onCerrar, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Column {
                Text(titulo, style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
                detalle?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
            }
            contenido()
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun <T> Opciones(opciones: List<Pair<T, String>>, elegida: T, onElegir: (T) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        opciones.forEach { (valor, texto) ->
            NxFilterChip(
                selected = valor == elegida,
                onClick = { onElegir(valor) },
                label = { Text(texto) },
                modifier = Modifier.heightIn(min = NxMedidas.Tactil),
            )
        }
    }
}

@Composable
private fun Horas(desde: String, hasta: String, onDesde: (String) -> Unit, onHasta: (String) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        CampoHora("Se va", desde, onDesde, Modifier.weight(1f))
        CampoHora("Regresa", hasta, onHasta, Modifier.weight(1f))
    }
    if (hasta == "18:00") Nota("18:00 es la salida: ya no regresa.")
}

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun TextoError(texto: String?) {
    texto?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

@Composable
private fun HojaPedir(vm: AusenciasViewModel, envio: EnvioAusencias, onCerrar: () -> Unit, onListo: () -> Unit) {
    val hoy = HorariosRules.hoy()
    var que by rememberSaveable { mutableStateOf(AusenciasRules.Que.VACACIONES) }
    var conGoce by rememberSaveable { mutableStateOf(true) }
    var mes by remember { mutableStateOf(YearMonth.from(hoy)) }
    var fechas by remember { mutableStateOf(emptySet<LocalDate>()) }
    var desde by rememberSaveable { mutableStateOf("16:00") }
    var hasta by rememberSaveable { mutableStateOf("18:00") }
    var motivo by rememberSaveable { mutableStateOf("") }
    var falta by remember { mutableStateOf<String?>(null) }
    val porHoras = que == AusenciasRules.Que.HORAS

    HojaBase("Pedir días o permiso", null, onCerrar) {
        Opciones(AusenciasRules.Que.entries.map { it to it.texto }, que) {
            que = it
            falta = null
            // Un permiso por horas es de un solo día.
            if (it == AusenciasRules.Que.HORAS) fechas = fechas.minOrNull()?.let(::setOf).orEmpty()
        }
        CalendarioDeDias(
            mes = mes,
            onMes = { mes = it },
            elegidos = fechas,
            onTocar = { d ->
                falta = null
                fechas = if (porHoras) setOf(d) else if (d in fechas) fechas - d else fechas + d
            },
            // Una incapacidad se avisa después de que empezó.
            minimo = hoy.takeIf { que != AusenciasRules.Que.INCAPACIDAD },
        )
        if (fechas.isNotEmpty()) Nota(AusenciasRules.fechasEnPalabras(fechas))
        if (porHoras) Horas(desde, hasta, { desde = it }, { hasta = it })
        if (porHoras || que == AusenciasRules.Que.DIA) Opciones(listOf(true to "Con goce", false to "Sin goce"), conGoce) { conGoce = it }
        NxFormTextField(
            value = motivo,
            onValueChange = { motivo = it.take(500) },
            label = if (que == AusenciasRules.Que.VACACIONES) "Motivo (opcional)" else "Motivo",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Done,
        )
        TextoError(falta ?: envio.error)
        NxPrimaryButton(
            "Enviar solicitud",
            loading = envio.enviando,
            onClick = {
                falta = AusenciasRules.faltaParaPedir(que, fechas, desde, hasta, motivo)
                if (falta == null) {
                    vm.pedir(
                        tipo = AusenciasRules.tipoDe(que, conGoce),
                        fechas = fechas,
                        horas = if (porHoras) desde to hasta else null,
                        motivo = motivo,
                        onFaltan = { fechas = it },
                        onListo = onListo,
                    )
                }
            },
        )
    }
}

@Composable
private fun HojaPersona(
    vm: AusenciasViewModel,
    persona: PersonaAusenciasDto,
    datos: CalendarioAusenciasDto?,
    elegidos: Set<LocalDate>,
    onCerrar: () -> Unit,
    onDar: () -> Unit,
    onFicha: (AusenciaDto) -> Unit,
) {
    val mes by vm.mes.collectAsState()
    val id = persona.id
    val suyas = delMes(datos, id, mes)
    HojaBase(persona.nombre.orEmpty(), persona.puesto, onCerrar) {
        if (suyas.isEmpty()) {
            Nota("No tiene vacaciones ni permisos este mes.")
        } else {
            NxGrupo {
                suyas.forEachIndexed { i, a ->
                    NxFila(
                        principal = a.etiqueta.orEmpty(),
                        secundario = AusenciasRules.cuando(a),
                        onClick = { onFicha(a) },
                        separador = i < suyas.lastIndex,
                    )
                }
            }
        }
        if (persona.puedeAsignar == true && id != null) {
            Text("Darle días", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
            CalendarioDeDias(
                mes = mes,
                onMes = vm::mover,
                elegidos = elegidos,
                onTocar = { vm.alternar(id, it) },
                ocupados = suyas.flatMap { a -> AusenciasRules.diasDe(a).map { it to a.etiqueta.orEmpty() } }.toMap(),
            )
            if (elegidos.isNotEmpty()) Nota(AusenciasRules.fechasEnPalabras(elegidos))
            NxPrimaryButton("Dar días", onClick = onDar, enabled = elegidos.isNotEmpty())
            NxTextButton("Elegir a alguien más", onClick = onCerrar, modifier = Modifier.fillMaxWidth())
        } else if (datos?.administra == true) {
            Nota("Tus propios días los autoriza dirección. Pídelos en «Lo mío».")
        }
    }
}

@Composable
private fun HojaDar(
    vm: AusenciasViewModel,
    envio: EnvioAusencias,
    personas: List<PersonaAusenciasDto>,
    eleccion: Map<Long, Set<LocalDate>>,
    onCerrar: () -> Unit,
    onListo: () -> Unit,
) {
    var tipo by rememberSaveable { mutableStateOf(AusenciasRules.VACACIONES) }
    var porHoras by rememberSaveable { mutableStateOf(false) }
    var desde by rememberSaveable { mutableStateOf("16:00") }
    var hasta by rememberSaveable { mutableStateOf("18:00") }
    var motivo by rememberSaveable { mutableStateOf("") }
    val conHoras = porHoras && AusenciasRules.admiteHoras(tipo)
    val falta = if (conHoras) AusenciasRules.horasMal(desde, hasta) else null
    val total = eleccion.values.sumOf { it.size }

    HojaBase("Dar días", "${AusenciasRules.dias(total)} de ${if (eleccion.size == 1) "1 persona" else "${eleccion.size} personas"}", onCerrar) {
        NxGrupo {
            eleccion.entries.forEachIndexed { i, (id, fechas) ->
                NxFila(
                    principal = personas.firstOrNull { it.id == id }?.nombre.orEmpty(),
                    secundario = "${AusenciasRules.fechasEnPalabras(fechas)} · ${AusenciasRules.dias(fechas.size)}",
                    separador = i < eleccion.size - 1,
                )
            }
        }
        Opciones(AusenciasRules.TIPOS.map { it.first to it.second }, tipo) { tipo = it }
        AusenciasRules.TIPOS.firstOrNull { it.first == tipo }?.let { Nota(it.third) }
        if (AusenciasRules.admiteHoras(tipo)) {
            Opciones(listOf(false to "Todo el día", true to "Unas horas"), porHoras) { porHoras = it }
            if (porHoras) Horas(desde, hasta, { desde = it }, { hasta = it })
        }
        NxFormTextField(value = motivo, onValueChange = { motivo = it.take(300) }, label = "Motivo (opcional)", imeAction = ImeAction.Done)
        TextoError(falta ?: envio.error)
        NxPrimaryButton(
            if (total == 1) "Dar el día" else "Dar ${AusenciasRules.dias(total)}",
            loading = envio.enviando,
            enabled = falta == null && total > 0,
            onClick = { vm.dar(tipo, if (conHoras) desde to hasta else null, motivo, onListo) },
        )
    }
}

@Composable
private fun HojaFicha(vm: AusenciasViewModel, envio: EnvioAusencias, ficha: Hoja.Ficha, onCerrar: () -> Unit, onListo: () -> Unit) {
    val a = ficha.ausencia
    val propia = ficha.nombre == null
    var rechazando by rememberSaveable { mutableStateOf(false) }
    var motivo by rememberSaveable { mutableStateOf("") }
    HojaBase(a.etiqueta.orEmpty(), ficha.nombre, onCerrar) {
        Text(AusenciasRules.cuando(a), style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
        a.motivo?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2) }
        Nota(
            when (a.estado) {
                "PENDING" -> "Falta que lo autoricen."
                "REJECTED" -> a.motivoRechazo?.takeIf { it.isNotBlank() }?.let { "No se autorizó: $it" } ?: "No se autorizó."
                "APPROVED" -> a.decidio?.takeIf { it.isNotBlank() }?.let { "Lo autorizó $it." } ?: "Autorizado."
                else -> "Cancelado."
            },
        )
        TextoError(envio.error)
        when {
            a.puedeDecidir == true && rechazando -> {
                NxFormTextField(value = motivo, onValueChange = { motivo = it.take(300) }, label = "Por qué no se autoriza", imeAction = ImeAction.Done)
                NxPrimaryButton(
                    "Rechazar",
                    loading = envio.enviando,
                    enabled = motivo.trim().length >= 3,
                    onClick = { vm.decidir(a, aprobar = false, motivo = motivo.trim(), onListo = onListo) },
                )
                NxTextButton("Volver", onClick = { rechazando = false }, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
            }
            a.puedeDecidir == true -> {
                NxPrimaryButton("Autorizar", loading = envio.enviando, onClick = { vm.decidir(a, aprobar = true, motivo = null, onListo = onListo) })
                NxSecondaryButton("Rechazar", onClick = { rechazando = true }, enabled = !envio.enviando, modifier = Modifier.fillMaxWidth())
            }
            propia && a.estado == "PENDING" ->
                NxSecondaryButton("Cancelar solicitud", loading = envio.enviando, onClick = { vm.cancelar(a, onListo) }, modifier = Modifier.fillMaxWidth())
            ficha.puedeQuitar && a.estado == "APPROVED" ->
                NxSecondaryButton(
                    if (a.desde == a.hasta) "Quitar" else "Quitar todos los días",
                    loading = envio.enviando,
                    onClick = { vm.quitar(a, onListo) },
                    modifier = Modifier.fillMaxWidth(),
                    contentColor = NxColors.DangerText,
                )
        }
        if (a.id != null && (a.estado == "APPROVED" || a.estado == "REJECTED")) {
            CorregirBoton(
                modulo = ModuloCorreccion.PERMISO,
                registro = a.id.toString(),
                version = a.estado,
                onHecho = { if (propia) vm.cargarMio() else vm.cargarEquipo() },
            )
        }
    }
}
