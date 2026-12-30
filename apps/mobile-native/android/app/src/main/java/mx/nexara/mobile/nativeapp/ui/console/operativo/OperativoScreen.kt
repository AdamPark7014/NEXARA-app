package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxRelectura
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.data.api.OperativoActividadDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.ui.console.ventas.HojaMandarProspecto
import mx.nexara.mobile.nativeapp.ui.console.ventas.HojaProspectoDeOperativo
import mx.nexara.mobile.nativeapp.ui.console.ventas.VentasRules

/** Hoy en México (`aaaa-mm-dd`): las fechas de entrega se cuentan contra el día de la oficina. */
internal fun hoyMexico(): String =
    java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT)
        .apply { timeZone = java.util.TimeZone.getTimeZone("America/Mexico_City") }
        .format(java.util.Date())

/**
 * Operativo en el teléfono (reestructura 14-12): lo de la oficina que no es de un proyecto ni de un servicio.
 * Dos áreas (Interna con sus tareas; Comercial con Clientes, Ventas y Prospectos), lo vencido arriba. Aquí mismo se crean ventas y tareas, y se dan
 * de alta, corrigen y archivan clientes finales, como en la web.
 */
@Composable
fun OperativoScreen(
    vm: OperativoViewModel = viewModel(),
    onAbrirProyecto: (Long) -> Unit = {},
    onAbrirActividad: (Long) -> Unit = {},
    onAbrirCotizacion: ((Long) -> Unit)? = null,
    /** Las cotizaciones de Comercial; null = quien mira no abre Cotizaciones. */
    onCotizaciones: (() -> Unit)? = null,
    /** null = quien mira no abre Documentos. */
    onAbrirDocumentos: (() -> Unit)? = null,
) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }
    // En tableta la lista sigue a la vista: lo que se terminó o cambió a la derecha se nota aquí.
    val relectura = LocalNxRelectura.current
    LaunchedEffect(relectura) { if (relectura > 0) vm.refrescar() }
    // Comercial y Operativo son dos áreas con su propio cuadro en Módulos: cada una se abre con su título y sin selector.
    LaunchedEffect(state.vista) { OperativoRules.areaVisible.value = OperativoRules.areaDe(state.vista) }
    val snackbar = rememberNxSnackbarHostState()
    LaunchedEffect(state.listo) {
        state.listo?.let {
            vm.listoVisto()
            snackbar.showSnackbar(it)
        }
    }
    var ficha by remember { mutableStateOf<ProspectoDto?>(null) }
    var envio by remember { mutableStateOf<Pair<ProspectoDto, ClienteReconocidoDto>?>(null) }
    var buscar by rememberSaveable { mutableStateOf("") }
    val hoy = remember { hoyMexico() }

    val actividades = when (state.vista) {
        OperativoRules.Vista.COMERCIAL -> state.comercial
        OperativoRules.Vista.TAREAS -> state.tareas
        OperativoRules.Vista.CLIENTES, OperativoRules.Vista.PROSPECTOS -> null
    }
    // Las terminadas ya vienen de la más nueva a la más vieja.
    val ordenadas = remember(actividades, state.terminadas) { if (state.terminadas) actividades else actividades?.let(OperativoRules::ordenar) }
    val clientes = remember(state.clientes, buscar) { state.clientes?.let { OperativoRules.filtrarClientes(it, buscar) } }
    val cargado = when (state.vista) {
        OperativoRules.Vista.CLIENTES -> state.clientes != null
        OperativoRules.Vista.PROSPECTOS -> state.prospectos != null
        else -> actividades != null
    }

    val primera = ordenadas?.firstOrNull()?.id
    mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(primera, filtro = "${state.vista}-${state.terminadas}") { onAbrirActividad(it) }

    // Sin nada en la lista, un solo aviso a todo el ancho: con el panel salían dos vacíos lado a lado.
    mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista(
        cargado && when (state.vista) {
            OperativoRules.Vista.CLIENTES -> clientes.isNullOrEmpty()
            OperativoRules.Vista.PROSPECTOS -> true
            else -> ordenadas.isNullOrEmpty()
        },
    )

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            val vistasDelArea = OperativoRules.areaDe(state.vista).vistas
            val conBuscador = state.vista == OperativoRules.Vista.CLIENTES && (buscar.isNotEmpty() || state.clientes.orEmpty().size > 8)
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
                        } + listOfNotNull(
                            onCotizaciones?.takeIf { OperativoRules.areaDe(state.vista) == OperativoRules.Area.COMERCIAL }
                                ?.let { NxPastilla(etiqueta = "Cotizaciones", grupoNuevo = true, onClick = it) },
                        )
                    } else {
                        emptyList()
                    },
                    consulta = buscar.takeIf { conBuscador },
                    onConsulta = { buscar = it },
                    placeholderBusqueda = "Cliente, contacto, teléfono o RFC",
                )
            }
            state.aviso?.let { aviso -> item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) } }

            // Lo archivado o terminado se pide con la acción del encabezado, no con otra fila de filtros.
            if (state.vista != OperativoRules.Vista.PROSPECTOS && buscar.isBlank()) item(key = "cuales") {
                val deClientes = state.vista == OperativoRules.Vista.CLIENTES
                val otros = if (deClientes) state.archivados else state.terminadas
                NxSeccionMaqueta(
                    titulo = if (deClientes) (if (otros) "Archivados" else "Vigentes") else (if (otros) "Terminadas" else "Abiertas"),
                    accion = if (deClientes) (if (otros) "Ver vigentes" else "Ver archivados") else (if (otros) "Ver abiertas" else "Ver terminadas"),
                    onAccion = { if (deClientes) vm.verArchivados(!otros) else vm.verTerminadas(!otros) },
                ) {}
            }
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
                        item(key = "prospectos") {
                            NxGrupo(vidrio = true) {
                                l.forEachIndexed { i, p ->
                                    NxFila(
                                        principal = VentasRules.quienEs(p),
                                        secundario = VentasRules.detalle(p),
                                        onClick = { ficha = p },
                                        separador = i < l.lastIndex,
                                    )
                                }
                            }
                        }
                    }
                }
                state.vista == OperativoRules.Vista.CLIENTES -> {
                    val l = clientes.orEmpty()
                    if (l.isEmpty()) {
                        item(key = "vacio") { SinClientes(buscando = buscar.isNotBlank(), archivados = state.archivados, onArchivados = { vm.verArchivados(true) }, onNuevo = { vm.altaDeCliente() }) }
                    } else {
                        item(key = "clientes") {
                            NxGrupo(vidrio = true, pie = "${l.size} ${if (l.size == 1) "cliente" else "clientes"}") {
                                l.forEachIndexed { i, c -> FilaCliente(c, separador = i < l.lastIndex) { vm.abrirCliente(c.id) } }
                            }
                        }
                    }
                }
                ordenadas.isNullOrEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = when {
                            state.vista == OperativoRules.Vista.TAREAS -> if (state.terminadas) "Sin tareas terminadas" else "Sin tareas abiertas"
                            else -> if (state.terminadas) "Sin ventas terminadas" else "Sin ventas abiertas"
                        },
                        subtitle = when {
                            state.terminadas -> ""
                            state.vista == OperativoRules.Vista.TAREAS -> "Apunta aquí lo de la oficina que no es de un proyecto."
                            else -> "Una venta suelta a un cliente final, aunque sea una computadora."
                        },
                        actionLabel = if (state.terminadas) null else if (state.vista == OperativoRules.Vista.TAREAS) "Apuntar una tarea" else "Registrar una venta",
                        onAction = { vm.nueva(comercial = state.vista != OperativoRules.Vista.TAREAS) }.takeIf { !state.terminadas },
                        icon = IconosModulo.Operativo,
                    )
                }
                else -> {
                    val l = ordenadas.orEmpty()
                    item(key = "actividades") {
                        NxGrupo(vidrio = true) {
                            l.forEachIndexed { i, a ->
                                FilaActividad(a, hoy, comercial = state.vista == OperativoRules.Vista.COMERCIAL, separador = i < l.lastIndex) { onAbrirActividad(a.id) }
                            }
                        }
                    }
                }
            }
        }
        when (state.vista) {
            OperativoRules.Vista.TAREAS -> MoreFab(text = "Nueva tarea", onClick = { vm.nueva(comercial = false) })
            OperativoRules.Vista.COMERCIAL -> MoreFab(text = "Nueva venta", onClick = { vm.nueva(comercial = true) })
            OperativoRules.Vista.CLIENTES -> MoreFab(text = "Nuevo cliente final", onClick = { vm.altaDeCliente() })
            OperativoRules.Vista.PROSPECTOS -> Unit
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
                    ficha = null
                    if (r.destino == "proyecto") r.id?.let(onAbrirProyecto)
                }
            },
            onVolver = { envio = null; vm.limpiarErrorMandar() },
        )
    } ?: ficha?.let { p ->
        HojaProspectoDeOperativo(p, state.prospectos?.puedes, onMandar = { envio = p to it }, onCerrar = { ficha = null })
    }

    when (val hoja = state.hoja) {
        is HojaOperativo.Ficha -> HojaClienteFinal(
            vm, state, hoy,
            onAbrirActividad = { vm.soltarHoja(); onAbrirActividad(it) },
            onAbrirCotizacion = onAbrirCotizacion?.let { abrir -> { id: Long -> vm.soltarHoja(); abrir(id) } },
            onAbrirDocumentos = onAbrirDocumentos?.let { abrir -> { vm.soltarHoja(); abrir() } },
        )
        is HojaOperativo.Cliente -> HojaDatosDeCliente(vm, state, hoja)
        HojaOperativo.Nueva -> state.nueva?.let { HojaNuevaOperativa(vm, state, it) }
        null -> Unit
    }
}

@Composable
private fun SinClientes(buscando: Boolean, archivados: Boolean, onArchivados: () -> Unit, onNuevo: () -> Unit) {
    NxEmptyState(
        title = when {
            buscando -> "Nadie con esa búsqueda"
            archivados -> "Sin clientes archivados"
            else -> "Sin clientes finales"
        },
        subtitle = when {
            buscando && archivados -> "Tampoco está entre los archivados con ese dato."
            buscando -> "Prueba con otro dato o busca entre los archivados."
            archivados -> "Los que archives quedan aquí con sus ventas y se pueden reactivar."
            else -> "Quien te compra algo suelto, sin proyecto ni póliza de servicio."
        },
        actionLabel = if (archivados) null else if (buscando) "Buscar en archivados" else "Dar de alta un cliente",
        onAction = if (archivados) null else if (buscando) onArchivados else onNuevo,
        icon = IconosModulo.Clientes,
    )
}

@Composable
private fun FilaActividad(a: OperativoActividadDto, hoy: String, comercial: Boolean, separador: Boolean, onOpen: () -> Unit) {
    val marca = OperativoRules.marcaDeVenta(a.abierta, a.estatus, a.entrega, hoy)
    NxFila(
        modifier = Modifier.nxRenglonAbierto(a.id),
        principal = a.titulo?.trim().orEmpty().ifEmpty { "Sin título" },
        secundario = OperativoRules.subtitulo(a).takeIf { it.isNotEmpty() },
        inicio = { NxIconoTintado(if (comercial) "comercial" else "operativo") },
        fin = marca?.let { m -> { NxStatusChip(m.texto, m.tono) } },
        onClick = onOpen,
        separador = separador,
    )
}

@Composable
private fun FilaCliente(c: ClienteFinalFilaDto, separador: Boolean, onOpen: () -> Unit) {
    NxFila(
        principal = c.nombre?.trim().orEmpty().ifEmpty { "Sin nombre" },
        secundario = OperativoRules.detalleCliente(c),
        inicio = { NxAvatar(c.nombre.orEmpty(), lado = 40.dp) },
        fin = OperativoRules.conteoCliente(c.ventas, c.cotizaciones)?.let { texto ->
            { Text(texto.replace(" · ", "\n"), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, textAlign = TextAlign.End) }
        },
        onClick = onOpen,
        separador = separador,
    )
}
