package mx.nexara.mobile.nativeapp.ui.console.operativo

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.PuedesMandarDto
import mx.nexara.mobile.nativeapp.ui.console.ventas.HojaMandarProspecto
import mx.nexara.mobile.nativeapp.ui.console.ventas.LineaSecundaria
import mx.nexara.mobile.nativeapp.ui.console.ventas.TarjetaProspecto
import mx.nexara.mobile.nativeapp.ui.console.ventas.VentasRules

/** Hoy en México (`aaaa-mm-dd`): las fechas de entrega se cuentan contra el día de la oficina. */
internal fun hoyMexico(): String =
    java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT)
        .apply { timeZone = java.util.TimeZone.getTimeZone("America/Mexico_City") }
        .format(java.util.Date())

/**
 * Operativo en el teléfono (reestructura 14-12): lo de la oficina que no es de un proyecto ni de un servicio.
 * Dos áreas (Interna con sus tareas; Comercial con Clientes, Ventas y Prospectos), lo vencido arriba, y «Nueva tarea» en dos toques. Crear clientes y
 * actividades comerciales se queda en la web: en el teléfono se consulta y se llama.
 */
@Composable
fun OperativoScreen(vm: OperativoViewModel = viewModel(), onAbrirProyecto: (Long) -> Unit = {}) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }
    val snackbar = rememberNxSnackbarHostState()
    LaunchedEffect(state.listo) {
        state.listo?.let {
            vm.listoVisto()
            snackbar.showSnackbar(it)
        }
    }
    var envio by remember { mutableStateOf<Pair<ProspectoDto, ClienteReconocidoDto>?>(null) }
    var buscar by rememberSaveable { mutableStateOf("") }
    var nueva by rememberSaveable { mutableStateOf(false) }
    val hoy = remember { hoyMexico() }

    val actividades = when (state.vista) {
        OperativoRules.Vista.COMERCIAL -> state.comercial
        OperativoRules.Vista.TAREAS -> state.tareas
        OperativoRules.Vista.CLIENTES, OperativoRules.Vista.PROSPECTOS -> null
    }
    val ordenadas = remember(actividades) { actividades?.let(OperativoRules::ordenar) }
    val clientes = remember(state.clientes, buscar) { state.clientes?.let { OperativoRules.filtrarClientes(it, buscar) } }
    val cargado = when (state.vista) {
        OperativoRules.Vista.CLIENTES -> state.clientes != null
        OperativoRules.Vista.PROSPECTOS -> state.prospectos != null
        else -> actividades != null
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "area") {
                val areas = OperativoRules.Area.entries
                NxSegmented(
                    options = areas.map { it.etiqueta },
                    selectedIndex = areas.indexOf(OperativoRules.areaDe(state.vista)),
                    onSelect = { i -> if (areas[i] != OperativoRules.areaDe(state.vista)) vm.cambiarVista(areas[i].vistas.first()) },
                )
            }
            val vistasDelArea = OperativoRules.areaDe(state.vista).vistas
            val conBuscador = state.vista == OperativoRules.Vista.CLIENTES && state.clientes.orEmpty().size > 8
            // Ola 2 (punto 6): las vistas del área en la fila compacta de filtros y, solo con más de ocho clientes, la lupa al final.
            if (vistasDelArea.size > 1 || conBuscador) item(key = "vistas") {
                val r = state.resumen
                NxEncabezadoDeModulo(
                    pastillas = if (vistasDelArea.size > 1) {
                        vistasDelArea.map { v ->
                            val n = when (v) {
                                OperativoRules.Vista.COMERCIAL -> r?.comercialAbiertas
                                OperativoRules.Vista.TAREAS -> r?.tareasAbiertas
                                OperativoRules.Vista.CLIENTES -> r?.clientesFinales
                                OperativoRules.Vista.PROSPECTOS -> r?.prospectos
                            }
                            NxPastilla(etiqueta = v.etiqueta, conteo = n?.takeIf { it > 0 }, seleccionada = v == state.vista, onClick = { vm.cambiarVista(v) })
                        }
                    } else {
                        emptyList()
                    },
                    consulta = buscar.takeIf { conBuscador },
                    onConsulta = { buscar = it },
                    placeholderBusqueda = "Cliente o teléfono",
                )
            }
            if (state.vista == OperativoRules.Vista.TAREAS) {
                item(key = "nueva") {
                    NxSecondaryButton(text = "Nueva tarea", icon = Icons.Outlined.Add, onClick = { nueva = true }, modifier = Modifier.fillMaxWidth())
                }
            }
            state.aviso?.let { aviso -> item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) } }

            when {
                !cargado && state.error != null -> item(key = "error") {
                    NxEmptyState(
                        title = nxFriendlyError(state.error),
                        subtitle = "",
                        actionLabel = "Reintentar",
                        onAction = vm::refrescar,
                        icon = IconosModulo.Operativo,
                    )
                }
                !cargado -> item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 72.dp) }
                state.vista == OperativoRules.Vista.PROSPECTOS -> {
                    val l = state.prospectos?.filas.orEmpty()
                    if (l.isEmpty()) {
                        item(key = "vacio-p") {
                            NxEmptyState(
                                title = "Nadie esperando",
                                subtitle = "Quien escriba por el sitio o llegue por la empresa aparece aquí hasta que se atiende.",
                                icon = IconosModulo.Operativo,
                            )
                        }
                    } else {
                        item(key = "cab-p") { MoreCabecera(titulo = "Esperando", trailing = "${l.size}") }
                        items(l, key = { "p${it.id}" }) { p ->
                            TarjetaProspecto(p, conEstado = false) {
                                AccionesDeOperativo(p, state.prospectos?.puedes) { c -> envio = p to c }
                            }
                        }
                    }
                }
                state.vista == OperativoRules.Vista.CLIENTES -> {
                    val l = clientes.orEmpty()
                    if (l.isEmpty()) {
                        item(key = "vacio") {
                            NxEmptyState(
                                title = if (buscar.isBlank()) "Sin clientes finales" else "Nadie se llama así",
                                subtitle = if (buscar.isBlank()) "Se dan de alta en la web, en Operativo." else "",
                                icon = IconosModulo.Clientes,
                            )
                        }
                    } else {
                        item(key = "cab-c") { MoreCabecera(titulo = "Clientes", trailing = "${l.size}") }
                        items(l, key = { "c${it.id}" }) { c -> TarjetaCliente(c) { vm.abrirCliente(c.id) } }
                    }
                }
                ordenadas.isNullOrEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = if (state.vista == OperativoRules.Vista.TAREAS) "Sin tareas abiertas" else "Sin ventas abiertas",
                        subtitle = if (state.vista == OperativoRules.Vista.TAREAS) "Apunta aquí lo de la oficina que no es de un proyecto." else "",
                        icon = IconosModulo.Operativo,
                    )
                }
                else -> {
                    val l = ordenadas.orEmpty()
                    item(key = "cab-a") { MoreCabecera(titulo = "Abiertas", trailing = "${l.size}") }
                    items(l, key = { "a${it.id}" }) { a -> TarjetaActividad(a, hoy) }
                }
            }
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 24.dp))
    }

    envio?.let { (p, c) ->
        HojaMandarProspecto(
            prospecto = p,
            cliente = c,
            guardando = state.mandando,
            error = state.errorMandar,
            onMandar = { titulo ->
                vm.mandarProspecto(p, c, titulo) { r ->
                    envio = null
                    if (r.destino == "proyecto") r.id?.let(onAbrirProyecto)
                }
            },
            onCerrar = { envio = null; vm.limpiarErrorMandar() },
        )
    }

    if (nueva) {
        HojaNuevaTarea(
            creando = state.creando,
            error = state.errorTarea,
            hoy = hoy,
            onCrear = { titulo, fecha -> vm.nuevaTarea(titulo, fecha) { nueva = false } },
            onCerrar = { nueva = false; vm.limpiarErrorTarea() },
        )
    }
    if (state.clienteAbierto != null) {
        HojaCliente(cliente = state.cliente, error = state.errorCliente, onReintentar = vm::reintentarCliente, onCerrar = { vm.abrirCliente(null) })
    }
}

/** Mandar a quien ya es cliente, si tu puesto puede; si no, a quién pedírselo. Lo que no reconocemos queda sin atajo. */
@Composable
private fun AccionesDeOperativo(p: ProspectoDto, puedes: PuedesMandarDto?, onMandar: (ClienteReconocidoDto) -> Unit) {
    p.tomadoPor?.nombre?.trim()?.ifEmpty { null }?.let { LineaSecundaria("Lo lleva $it") }
    p.yaEsCliente.orEmpty().forEach { c ->
        if (VentasRules.puede(puedes, c)) {
            NxPrimaryButton(text = VentasRules.textoMandar(c), onClick = { onMandar(c) })
            LineaSecundaria("Lo reconocimos por: ${VentasRules.razonEnPalabras(c.por)}")
        } else {
            LineaSecundaria("Pide a tu jefe mandarlo a ${c.vertiente.orEmpty()} de ${c.nombre.orEmpty()}.")
        }
    }
}

@Composable
private fun TarjetaActividad(a: OperativoActividadDto, hoy: String) {
    MoreTarjeta {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Text(
                a.titulo?.trim().orEmpty().ifEmpty { "Sin título" },
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            OperativoRules.entrega(a.entrega, hoy)?.let { (texto, tono) -> NxStatusChip(texto, tono) }
        }
        OperativoRules.subtitulo(a).takeIf { it.isNotEmpty() }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun TarjetaCliente(c: ClienteFinalFilaDto, onOpen: () -> Unit) {
    MoreTarjeta(onClick = onOpen) {
        Text(
            c.nombre?.trim().orEmpty().ifEmpty { "Sin nombre" },
            style = MaterialTheme.typography.titleSmall,
            color = NxColors.Slate,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        val pie = listOfNotNull(c.contacto?.trim()?.ifEmpty { null }, OperativoRules.conteoCliente(c.ventas, c.cotizaciones)).joinToString(" · ")
        if (pie.isNotEmpty()) Text(pie, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaNuevaTarea(creando: Boolean, error: String?, hoy: String, onCrear: (String, String?) -> Unit, onCerrar: () -> Unit) {
    var titulo by rememberSaveable { mutableStateOf("") }
    var cuando by rememberSaveable { mutableStateOf(OperativoRules.Cuando.HOY) }
    NxModalSheet(onDismissRequest = { if (!creando) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Nueva tarea", style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
            NxFormTextField(
                value = titulo,
                onValueChange = { titulo = it },
                label = "¿Qué hay que hacer?",
                error = error,
                imeAction = ImeAction.Done,
                onImeAction = { onCrear(titulo, OperativoRules.fecha(cuando, hoy)) },
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OperativoRules.Cuando.entries.forEach { c ->
                    NxFilterChip(selected = c == cuando, onClick = { cuando = c }, label = { Text(c.etiqueta) })
                }
            }
            NxPrimaryButton(
                text = "Crear tarea",
                loading = creando,
                enabled = !creando,
                onClick = { onCrear(titulo, OperativoRules.fecha(cuando, hoy)) },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaCliente(cliente: ClienteFinalDto?, error: String?, onReintentar: () -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    NxModalSheet(onDismissRequest = onCerrar) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            when {
                cliente == null && error != null -> NxErrorBlock(error, onRetry = onReintentar)
                cliente == null -> NxSkeletonList(itemCount = 3, itemHeight = 64.dp)
                else -> {
                    Text(cliente.nombre.orEmpty(), style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
                    OperativoRules.marcar(cliente.telefono)?.let { tel ->
                        NxPrimaryButton(
                            text = "Llamar",
                            icon = Icons.Outlined.Call,
                            onClick = { runCatching { contexto.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse(tel))) } },
                        )
                    }
                    OperativoRules.whatsapp(cliente.telefono)?.let { wa ->
                        NxSecondaryButton(
                            text = "WhatsApp",
                            onClick = { runCatching { contexto.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(wa))) } },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                    val datos = listOfNotNull(
                        cliente.contacto?.trim()?.ifEmpty { null }?.let { "Contacto" to it },
                        cliente.telefono?.trim()?.ifEmpty { null }?.let { "Teléfono" to it },
                        cliente.correo?.trim()?.ifEmpty { null }?.let { "Correo" to it },
                        cliente.direccion?.trim()?.ifEmpty { null }?.let { "Dirección" to it },
                    )
                    if (datos.isNotEmpty()) {
                        NxGrupo(titulo = "Datos") {
                            datos.forEachIndexed { i, (k, v) -> NxFila(principal = v, secundario = k, separador = i < datos.lastIndex, negrita = false) }
                        }
                    }
                    val abiertas = cliente.actividades.orEmpty().filter { it.abierta == true }
                    if (abiertas.isNotEmpty()) {
                        NxGrupo(titulo = "Actividades abiertas") {
                            abiertas.forEachIndexed { i, a ->
                                NxFila(principal = a.titulo.orEmpty(), secundario = a.anNumber, separador = i < abiertas.lastIndex)
                            }
                        }
                    }
                    val cots = cliente.cotizaciones.orEmpty()
                    if (cots.isNotEmpty()) {
                        NxGrupo(titulo = "Cotizaciones") {
                            cots.take(10).forEachIndexed { i, q ->
                                NxFila(
                                    principal = q.projectName?.trim()?.ifEmpty { null } ?: q.quoteNumber.orEmpty(),
                                    secundario = listOfNotNull(q.quoteNumber, q.total?.let { OperativoRules.pesos(it) }).joinToString(" · "),
                                    separador = i < minOf(cots.size, 10) - 1,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
