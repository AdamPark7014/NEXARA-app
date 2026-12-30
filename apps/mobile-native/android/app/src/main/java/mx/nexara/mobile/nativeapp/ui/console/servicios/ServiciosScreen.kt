package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.console.activities.EvidencePhotoViewer
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraTitulo
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Login
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteDePanelDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.resolveProtectedUploadUrl
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError

/**
 * Servicios en el teléfono (reestructura 14-12): los tickets de los clientes de servicio para quien va al sitio.
 * Lista con lo suyo arriba; un toque abre el ticket con un solo botón grande (entrar o salir), las fotos de antes
 * y después con la cámara, y «dejar resuelto» cuando ya están las dos fotos.
 *
 * Quien gestiona hace además lo mismo que en la web (24-12): levanta y asigna tickets, da el visto bueno, reabre o cancela, y lleva los
 * clientes con sus sucursales, accesos y viáticos ([ClienteServicioScreen]).
 */
@Composable
fun ServiciosScreen(
    vm: ServiciosViewModel = viewModel(),
    /** Las cotizaciones de esta sala; null = quien mira no abre Cotizaciones. */
    onCotizaciones: (() -> Unit)? = null,
) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }

    var clienteId by rememberSaveable { mutableStateOf<Long?>(null) }
    /** Alta abierta: «ticket» o «cliente». */
    var alta by rememberSaveable { mutableStateOf<String?>(null) }
    /** La sucursal desde la que se levanta el ticket. */
    var sucursalAlta by rememberSaveable { mutableStateOf<Long?>(null) }

    // El ticket se abre como pantalla dentro del módulo, igual que en iPhone; al volver, la lista sigue donde estaba.
    val pantallas = rememberSaveableStateHolder()
    if (state.abiertoId != null) {
        BackHandler { vm.abrir(null) }
        FichaDeTicket(
            state = state,
            miId = vm.miId,
            vm = vm,
            // Solo quien gestiona tiene la ficha del cliente; desde ella, su ticket regresa a la misma.
            onCliente = if (state.gestion) ({ id -> clienteId = id; vm.abrir(null) }) else null,
        )
    } else {
        pantallas.SaveableStateProvider(clienteId ?: "lista") {
            clienteId?.let { id ->
                BackHandler { clienteId = null; vm.refrescar() }
                LaunchedEffect(id, state.abiertoId) { if (state.abiertoId == null) vm.cajaDeCliente(id) }
                ClienteServicioScreen(
                    clienteId = id,
                    caja = { CajaDelTicket(state, vm) },
                    personas = state.personas,
                    avisoDePersonas = if (state.personasNoCargaron) ({ NxAvisoDeApoyo(listOf("las personas"), vm::cargarPersonas) }) else null,
                    onVolver = { clienteId = null; vm.refrescar() },
                    onAbrirTicket = vm::abrir,
                    onNuevoTicket = { sucursal -> vm.limpiarAlta(); sucursalAlta = sucursal; alta = "ticket" },
                    version = state.ticket?.estado.orEmpty() + state.guardando,
                )
            }

            if (clienteId == null) {
                if (state.gestion) {
                    val deCliente = state.vista == ServiciosRules.Vista.CLIENTES
                    NxCabeceraAcciones {
                        IconButton(onClick = { vm.limpiarAlta(); alta = if (deCliente) "cliente" else "ticket" }) {
                            Icon(Icons.Default.Add, contentDescription = if (deCliente) "Nuevo cliente" else "Nuevo ticket", tint = NxTheme.colors.brandText)
                        }
                    }
                }
                ListaDeServicios(state = state, vm = vm, onCliente = { clienteId = it }, onCotizaciones = onCotizaciones)
            }
        }
    }

    when (alta) {
        "ticket" -> HojaTicketNuevo(
            clientes = state.clientes,
            clienteFijo = clienteId,
            sucursalInicial = sucursalAlta.takeIf { clienteId != null },
            personas = state.personas,
            sucursalesDe = vm::sucursalesDe,
            ocupado = state.guardando,
            error = state.errorAlta,
            onCerrar = { alta = null },
            onEnviar = { body -> vm.crearTicket(body) { id -> alta = null; vm.abrir(id) } },
        )
        "cliente" -> HojaCliente(
            inicial = null,
            personas = state.personas,
            ocupado = state.guardando,
            error = state.errorAlta,
            onCerrar = { alta = null },
            onEnviar = { body -> vm.crearCliente(body) { id -> alta = null; clienteId = id } },
        )
    }
}

@Composable
private fun ListaDeServicios(state: ServiciosUiState, vm: ServiciosViewModel, onCliente: (Long) -> Unit, onCotizaciones: (() -> Unit)?) {
    val ahora = remember(state.mios, state.abiertos, state.terminados) { Instant.now() }
    val deClientes = state.vista == ServiciosRules.Vista.CLIENTES
    val lista = when (state.vista) {
        ServiciosRules.Vista.MIOS -> state.mios
        ServiciosRules.Vista.ABIERTOS -> state.abiertos
        ServiciosRules.Vista.TERMINADOS -> state.terminados
        ServiciosRules.Vista.CLIENTES -> null
    }
    val visibles = remember(lista, state.consulta, state.cifra) {
        val filtrados = lista.orEmpty().filter { t -> state.cifra?.let { ServiciosGestionRules.cumple(it, t, ahora) } ?: true }
        val encontrados = ServiciosGestionRules.buscar(filtrados, state.consulta)
        if (state.vista == ServiciosRules.Vista.TERMINADOS) ServiciosGestionRules.ordenarTerminados(encontrados) else ServiciosRules.ordenar(encontrados)
    }
    val clientes = remember(state.clientes, state.consulta) { ServiciosGestionRules.buscarClientes(state.clientes, state.consulta) }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.gestion) {
                // Ola 2 (punto 6): las vistas en la fila compacta de filtros, con su conteo.
                item(key = "vistas") {
                    NxEncabezadoDeModulo(
                        cifras = state.resumen?.let { r ->
                            ServiciosGestionRules.Cifra.entries.map { c ->
                                val n = ServiciosGestionRules.valor(c, r)
                                NxMetric(
                                    clave = c.name,
                                    etiqueta = c.etiqueta.lowercase(),
                                    valor = n.toString(),
                                    color = if (c == ServiciosGestionRules.Cifra.VENCIDOS && n > 0) 0xFFDC2626 else null,
                                )
                            }
                        }.orEmpty(),
                        seleccion = state.cifra?.name,
                        onCifra = { clave -> vm.elegirCifra(ServiciosGestionRules.Cifra.valueOf(clave)) },
                        pastillas = ServiciosRules.Vista.entries.map { v ->
                            val n = when (v) {
                                ServiciosRules.Vista.MIOS -> state.mios?.size
                                ServiciosRules.Vista.ABIERTOS -> state.abiertos?.size
                                ServiciosRules.Vista.TERMINADOS -> null
                                ServiciosRules.Vista.CLIENTES -> state.clientes.size
                            }
                            NxPastilla(etiqueta = v.etiqueta, conteo = n?.takeIf { it > 0 }, seleccionada = v == state.vista, onClick = { vm.cambiarVista(v) })
                        } + listOfNotNull(onCotizaciones?.let { NxPastilla(etiqueta = "Cotizaciones", grupoNuevo = true, onClick = it) }),
                        consulta = state.consulta,
                        onConsulta = vm::buscar,
                        placeholderBusqueda = if (deClientes) "Buscar cliente" else "Folio, cliente, sucursal o persona",
                    )
                }
            }
            if (state.gestion && state.personasNoCargaron) {
                item(key = "personas") { NxAvisoDeApoyo(listOf("las personas"), vm::cargarPersonas) }
            }
            state.aviso?.let { aviso -> item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) } }

            when {
                state.cargando && state.mios == null -> item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 84.dp) }
                state.error != null && state.mios == null -> item(key = "error") {
                    NxEmptyState(
                        title = nxFriendlyError(state.error),
                        subtitle = "",
                        actionLabel = "Reintentar",
                        onAction = vm::refrescar,
                        icon = IconosModulo.Servicios,
                    )
                }
                deClientes -> clientesDeServicio(state, clientes, vm, onCliente)
                lista == null -> item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 84.dp) }
                visibles.isEmpty() && (state.consulta.isNotBlank() || state.cifra != null) -> item(key = "sin-resultados") {
                    NxEmptyState(title = "Nada con ese filtro", subtitle = "", actionLabel = "Ver todos", onAction = vm::quitarFiltros, icon = IconosModulo.Servicios)
                }
                visibles.isEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = when (state.vista) {
                            ServiciosRules.Vista.MIOS -> "No tienes tickets abiertos"
                            ServiciosRules.Vista.TERMINADOS -> "Sin tickets terminados"
                            else -> "Sin tickets abiertos"
                        },
                        subtitle = if (state.vista == ServiciosRules.Vista.MIOS) "Cuando te asignen uno, aparece aquí." else if (state.vista == ServiciosRules.Vista.TERMINADOS) "Aquí quedan los que se cierran." else "Lo que reporta un cliente llega aquí.",
                        icon = IconosModulo.Servicios,
                        // Sin nada abierto, lo que se busca es lo que ya se atendió.
                        actionLabel = if (state.vista == ServiciosRules.Vista.TERMINADOS) null else "Ver terminados",
                        onAction = if (state.vista == ServiciosRules.Vista.TERMINADOS) null else ({ vm.cambiarVista(ServiciosRules.Vista.TERMINADOS) }),
                    )
                }
                else -> {
                    item(key = "cabecera") { MoreCabecera(titulo = state.cifra?.etiqueta ?: state.vista.etiqueta, trailing = "${visibles.size}") }
                    items(visibles, key = { it.id }) { t -> TarjetaDeTicket(t, ahora, onOpen = { vm.abrir(t.id) }) }
                }
            }
        }
    }
}

private fun LazyListScope.clientesDeServicio(
    state: ServiciosUiState,
    clientes: List<ServicioClienteDePanelDto>,
    vm: ServiciosViewModel,
    onCliente: (Long) -> Unit,
) {
    if (clientes.isEmpty()) {
        item(key = "sin-clientes") {
            NxEmptyState(
                title = if (state.consulta.isBlank()) "Sin clientes de servicio" else "Ningún cliente con ese nombre",
                subtitle = if (state.consulta.isBlank()) "Da de alta el primero con el «+» de arriba." else "",
                icon = IconosModulo.Servicios,
            )
        }
    } else {
        item(key = "clientes") {
            NxGrupo {
                clientes.forEachIndexed { i, c ->
                    NxFila(
                        principal = c.nombre.orEmpty(),
                        secundario = ServiciosGestionRules.resumen(c),
                        fin = c.urgentes?.takeIf { it > 0 }?.let { n -> { NxStatusChip(if (n == 1) "1 urgente" else "$n urgentes", NxTone.Danger) } },
                        separador = i < clientes.lastIndex,
                        onClick = { c.id?.let(onCliente) },
                    )
                }
            }
        }
    }
    if (state.archivadosConteo > 0) {
        item(key = "archivados") {
            val archivados = state.archivados
            NxGrupo {
                NxFila(
                    principal = "Archivados",
                    secundario = if (state.archivadosConteo == 1) "1 cliente" else "${state.archivadosConteo} clientes",
                    separador = !archivados.isNullOrEmpty(),
                    onClick = { if (archivados == null) vm.cargarArchivados() else vm.cerrarArchivados() },
                )
                archivados.orEmpty().forEachIndexed { i, c ->
                    NxFila(
                        principal = c.nombre.orEmpty(),
                        secundario = if (c.tickets == 1) "1 ticket" else "${c.tickets} tickets",
                        negrita = false,
                        separador = i < archivados.orEmpty().lastIndex,
                        onClick = { onCliente(c.id) },
                    )
                }
            }
        }
    }
}

@Composable
internal fun TarjetaDeTicket(t: ServicioTicketFilaDto, ahora: Instant, onOpen: () -> Unit) {
    MoreTarjeta(onClick = onOpen) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Text(
                t.titulo?.trim().orEmpty().ifEmpty { "Sin título" },
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            // Ya pasó su tiempo límite: «Va tarde» dice más que la prioridad (y no caben tres chips en el renglón).
            if (t.vencido == true) NxStatusChip("Va tarde", NxTone.Danger)
            else ServiciosRules.marcaPrioridad(t.prioridad)?.let { (texto, tono) -> NxStatusChip(texto, tono) }
            NxStatusChip(ServiciosRules.etiquetaEstado(t.estado), ServiciosRules.tonoEstado(t.estado))
        }
        // Cuándo vence, como en la web; lo que ya dice el estado no se repite.
        val plazo = ServiciosGestionRules.plazo(t.estado, t.limite, t.vencido, ahora)
            ?.takeIf { t.estado == "ASIGNADO" || t.estado == "EN_SITIO" || t.estado == "RESUELTO" }
        val lugar = ServiciosRules.lugar(t)
        Text(
            listOfNotNull(t.folio, lugar.ifEmpty { null }).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        val quien = listOfNotNull(t.atiende?.nombre?.ifBlank { null }, plazo?.first).joinToString(" · ")
        if (quien.isNotEmpty()) {
            Text(
                quien,
                style = MaterialTheme.typography.bodySmall,
                color = if (plazo?.second == NxTone.Danger) NxColors.DangerText else NxColors.Muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun FichaDeTicket(state: ServiciosUiState, miId: Long?, vm: ServiciosViewModel, onCliente: ((Long) -> Unit)? = null) {
    val contexto = LocalContext.current
    var camara by remember { mutableStateOf<String?>(null) }
    // «Salir» y «Dejar resuelto» comparten el renglón de nota; null = cerrado.
    var formulario by rememberSaveable { mutableStateOf<String?>(null) }
    var nota by rememberSaveable { mutableStateOf("") }

    NxCabeceraTitulo("Ticket")
    NxScreenScaffold(isRefreshing = false, onRefresh = vm::reintentarTicket) {
        Column(
            Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            val t = state.ticket
            when {
                t == null && state.errorTicket != null -> NxErrorBlock(state.errorTicket, onRetry = vm::reintentarTicket)
                t == null -> NxSkeletonList(itemCount = 3, itemHeight = 72.dp)
                else -> {
                    Cabecera(t, onCliente?.let { abrir -> t.cliente?.id?.let { id -> { abrir(id) } } })
                    state.errorAccion?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
                    val ocupado = state.ocupado != null
                    when (ServiciosRules.accion(t, miId)) {
                        ServiciosRules.Accion.ENTRADA -> NxPrimaryButton(
                            text = "Registrar entrada",
                            icon = Icons.AutoMirrored.Outlined.Login,
                            loading = state.ocupado == "entrada",
                            enabled = !ocupado,
                            onClick = vm::entrada,
                        )
                        ServiciosRules.Accion.SALIDA -> if (formulario == null) {
                            NxPrimaryButton(
                                text = "Registrar salida",
                                icon = Icons.AutoMirrored.Outlined.Logout,
                                enabled = !ocupado,
                                onClick = { formulario = "salida" },
                            )
                        }
                        ServiciosRules.Accion.NINGUNA -> Unit
                    }
                    PasosDeGestion(t, state, vm)

                    val fotos = ServiciosRules.fotos(t)
                    if (ServiciosRules.puedeSubirFotos(t)) {
                        NxGrupo(titulo = "Fotos") {
                            FilaDeFotos(t, "ANTES", "Antes", fotos.antes, state.ocupado == "foto-ANTES", !ocupado) { camara = "ANTES" }
                            FilaDeFotos(t, "DESPUES", "Después", fotos.despues, state.ocupado == "foto-DESPUES", !ocupado, separador = false) {
                                camara = "DESPUES"
                            }
                        }
                    }

                    if (formulario != null) {
                        FormularioDeCierre(
                            salida = formulario == "salida",
                            nota = nota,
                            onNota = { nota = it },
                            falta = ServiciosRules.faltaParaResolver(fotos),
                            ocupado = state.ocupado,
                            onSalir = { vm.salida(nota, resuelto = false); formulario = null },
                            onResolver = {
                                if (formulario == "salida") vm.salida(nota, resuelto = true) else vm.resolver(nota)
                                formulario = null
                            },
                            onCancelar = { formulario = null },
                        )
                    } else if (ServiciosRules.puedeResolver(t) && ServiciosRules.accion(t, miId) != ServiciosRules.Accion.SALIDA &&
                        (t.atiende?.id == miId || t.puedeGestionar == true)
                    ) {
                        NxSecondaryButton(text = "Dejar resuelto", enabled = !ocupado, onClick = { formulario = "resolver" }, modifier = Modifier.fillMaxWidth())
                    }

                    CorregirBoton(
                        modulo = ModuloCorreccion.TICKET,
                        registro = t.id.toString(),
                        version = "${t.estado}-${t.visitas.orEmpty().count { it.salida == null }}-${t.visitas?.size}",
                        onHecho = {
                            formulario = null
                            vm.reintentarTicket()
                            vm.refrescar()
                        },
                    )

                    t.descripcion?.trim()?.takeIf { it.isNotEmpty() }?.let {
                        NxGrupo(titulo = "Qué reportaron") {
                            Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.padding(16.dp))
                        }
                    }
                    t.sucursal?.direccion?.trim()?.takeIf { it.isNotEmpty() }?.let { dir ->
                        NxGrupo(titulo = "Dónde") {
                            NxFila(
                                principal = dir,
                                secundario = t.sucursal.ciudad,
                                negrita = false,
                                separador = false,
                                onClick = {
                                    val q = Uri.encode(listOfNotNull(dir, t.sucursal.ciudad).joinToString(", "))
                                    runCatching { contexto.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=$q"))) }
                                },
                            )
                        }
                    }
                    ComoQuedo(t)
                    CajaDelTicket(state, vm)
                    val visitas = t.visitas.orEmpty()
                    if (visitas.isNotEmpty()) {
                        NxGrupo(titulo = "Visitas", pie = ServiciosRules.duracion(t.minutosEnSitio)?.let { "$it en sitio" }) {
                            visitas.forEachIndexed { i, v ->
                                NxFila(
                                    principal = v.persona?.ifBlank { null } ?: "Visita",
                                    secundario = listOfNotNull(
                                        if (v.salida == null) "En sitio ahora" else ServiciosRules.duracion(v.minutos),
                                        v.nota?.trim()?.ifEmpty { null },
                                    ).joinToString(" · "),
                                    negrita = false,
                                    separador = i < visitas.lastIndex,
                                )
                            }
                        }
                    }
                    DineroEHistoria(t)
                }
            }
        }
    }

    camara?.let { momento ->
        LiveCameraCaptureDialog(
            title = if (momento == "ANTES") "Foto de antes" else "Foto de después",
            requireLocation = false,
            subtitle = "Encuadra el equipo o el área de trabajo.",
            onCaptured = { foto ->
                camara = null
                vm.foto(momento, foto)
            },
            onDismiss = { camara = null },
        )
    }
}

@Composable
private fun Cabecera(t: ServicioTicketDto, onCliente: (() -> Unit)?) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(t.titulo?.trim().orEmpty().ifEmpty { "Sin título" }, style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
        val lugar = ServiciosRules.lugar(t.cliente?.nombre, t.sucursal?.nombre, t.sucursal?.clave)
        if (onCliente != null && lugar.isNotEmpty()) {
            t.folio?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
            NxRenglonFicha("Cliente", lugar, onClick = onCliente)
        } else {
            Text(
                listOfNotNull(t.folio, lugar.ifEmpty { null }).joinToString(" · "),
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusChip(ServiciosRules.etiquetaEstado(t.estado), ServiciosRules.tonoEstado(t.estado))
            ServiciosRules.marcaPrioridad(t.prioridad)?.let { (texto, tono) -> NxStatusChip(texto, tono) }
            if (t.vencido == true) NxStatusChip("Va tarde", NxTone.Danger)
        }
    }
}

@Composable
private fun FilaDeFotos(
    t: ServicioTicketDto,
    momento: String,
    etiqueta: String,
    cuantas: Int,
    subiendo: Boolean,
    habilitado: Boolean,
    separador: Boolean = true,
    onTomar: () -> Unit,
) {
    val urls = t.evidencias.orEmpty().filter { it.momento == momento }.mapNotNull { it.url }
    var abierta by remember(t.id, momento) { mutableStateOf<Int?>(null) }
    abierta?.let { cual ->
        EvidencePhotoViewer(
            fotos = urls.map { u -> CoreActivityRules.EvidencePhoto(url = u, titulo = etiqueta, at = null, lat = null, lng = null) },
            startIndex = cual,
            onClose = { abierta = null },
        )
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text(etiqueta, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Text(
                    when (cuantas) {
                        0 -> "Sin foto"
                        1 -> "1 foto"
                        else -> "$cuantas fotos"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (cuantas == 0) NxColors.WarningText else NxColors.Muted,
                )
            }
            NxSecondaryButton(
                text = if (cuantas == 0) "Tomar foto" else "Otra",
                icon = Icons.Outlined.PhotoCamera,
                loading = subiendo,
                enabled = habilitado,
                onClick = onTomar,
            )
        }
        if (urls.isNotEmpty()) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                urls.forEachIndexed { i, u ->
                    NxAsyncImage(
                        model = resolveProtectedUploadUrl(u),
                        contentDescription = "Foto de ${etiqueta.lowercase()}",
                        modifier = Modifier.size(72.dp).clip(RoundedCornerShape(8.dp))
                            .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Ver en grande") { abierta = i },
                    )
                }
            }
        }
    }
    if (separador) androidx.compose.material3.HorizontalDivider(color = NxColors.Border, modifier = Modifier.padding(start = 16.dp))
}

@Composable
private fun FormularioDeCierre(
    salida: Boolean,
    nota: String,
    onNota: (String) -> Unit,
    falta: String?,
    ocupado: String?,
    onSalir: () -> Unit,
    onResolver: () -> Unit,
    onCancelar: () -> Unit,
) {
    NxGrupo(titulo = if (salida) "Registrar salida" else "Dejar resuelto") {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxFormTextField(
                value = nota,
                onValueChange = { onNota(it.take(600)) },
                label = "Qué se hizo",
                singleLine = false,
                minLines = 3,
            )
            if (falta != null) Text(falta, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
            NxPrimaryButton(
                text = if (salida) "Salir y dejar resuelto" else "Dejar resuelto",
                enabled = ocupado == null && falta == null && nota.isNotBlank(),
                onClick = onResolver,
            )
            if (salida) {
                NxSecondaryButton(
                    text = "Salir, sigue pendiente",
                    enabled = ocupado == null,
                    onClick = onSalir,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            NxSecondaryButton(text = "Cancelar", enabled = ocupado == null, onClick = onCancelar, modifier = Modifier.fillMaxWidth())
        }
    }
}
