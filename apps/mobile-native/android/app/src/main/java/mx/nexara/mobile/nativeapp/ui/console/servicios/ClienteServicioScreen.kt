package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioPersonaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioViaticosDto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirChat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError

private enum class SeccionCliente(val etiqueta: String) { TICKETS("Tickets"), SUCURSALES("Sucursales"), VIATICOS("Viáticos"), DATOS("Datos") }

/** Ficha de un cliente de servicio: lo mismo que `/erp/servicios/:id` en la web, en cuatro secciones y con el «+» de cada una. */
@Composable
internal fun ClienteServicioScreen(
    clienteId: Long,
    personas: List<ServicioPersonaDto>,
    /** Si las personas no se pudieron leer, se dice aquí: las hojas de viático, estancia y datos las necesitan. */
    avisoDePersonas: (@Composable () -> Unit)?,
    onVolver: () -> Unit,
    onAbrirTicket: (Long) -> Unit,
    /** Con la sucursal ya elegida si se levanta desde la suya. */
    onNuevoTicket: (Long?) -> Unit,
    /** Cambia cuando un ticket se movió desde su hoja: la lista del cliente se vuelve a leer. */
    version: String,
    /** Contraseñas del cliente, al final de «Datos». */
    caja: @Composable () -> Unit = {},
    vm: ClienteServicioViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    var seccion by rememberSaveable { mutableStateOf(SeccionCliente.TICKETS) }
    /** Hoja abierta: sucursal · viatico · estancia · datos · acceso. */
    var hoja by rememberSaveable { mutableStateOf<String?>(null) }
    /** La sucursal que se corrige o a la que se le da acceso. */
    var sucursalId by rememberSaveable { mutableStateOf<Long?>(null) }
    var buscaSucursal by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(clienteId, version) { vm.abrir(clienteId) }
    val c = state.cliente?.takeIf { it.id == clienteId }
    fun abrirHoja(cual: String, sucursal: Long? = null) {
        vm.limpiarHoja()
        sucursalId = sucursal
        hoja = cual
    }
    val cerrar = { hoja = null }

    if (c != null && c.archivadoEn == null && seccion != SeccionCliente.DATOS) {
        NxCabeceraAcciones {
            IconButton(
                onClick = {
                    when (seccion) {
                        SeccionCliente.TICKETS -> onNuevoTicket(null)
                        SeccionCliente.SUCURSALES -> abrirHoja("sucursal")
                        else -> abrirHoja("viatico")
                    }
                },
            ) {
                Icon(
                    Icons.Default.Add,
                    contentDescription = when (seccion) {
                        SeccionCliente.TICKETS -> "Nuevo ticket"
                        SeccionCliente.SUCURSALES -> "Nueva sucursal"
                        else -> "Pedir viático"
                    },
                    tint = NxTheme.colors.brandText,
                )
            }
        }
    }

    NxScreenScaffold(isRefreshing = state.cargando && c != null, onRefresh = { vm.refrescar() }) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Al buscar una sucursal el nombre se quita: con el teclado abierto caben más.
            if (seccion != SeccionCliente.SUCURSALES || buscaSucursal.isEmpty()) item(key = "volver") {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(c?.nombre ?: "Cliente", style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
                        c?.let {
                            Text(
                                listOfNotNull(it.prefijo, it.encargado?.nombre?.ifBlank { null }?.let { e -> "lo lleva $e" }).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                        }
                    }
                    if (c?.archivadoEn != null) NxStatusChip("Archivado", NxTone.Neutral)
                }
            }
            avisoDePersonas?.let { item(key = "personas") { it() } }
            state.hecho?.let { item(key = "hecho") { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.SuccessText) } }
            state.aviso?.let { item(key = "aviso") { MoreAvisoDesactualizado(it, onCerrar = vm::descartarAviso) } }
            if (c == null) {
                item(key = "cargando") {
                    if (state.error != null) {
                        NxEmptyState(
                            title = nxFriendlyError(state.error), subtitle = "", actionLabel = "Reintentar", onAction = { vm.refrescar() }, icon = IconosModulo.Servicios,
                        )
                    } else {
                        NxSkeletonList(itemCount = 5, itemHeight = 72.dp)
                    }
                }
                return@LazyColumn
            }
            item(key = "secciones") {
                NxEncabezadoDeModulo(
                    pastillas = SeccionCliente.entries.map { s ->
                        NxPastilla(
                            etiqueta = s.etiqueta,
                            conteo = when (s) {
                                SeccionCliente.TICKETS -> state.tickets?.size
                                SeccionCliente.SUCURSALES -> c.sucursales?.size
                                else -> null
                            }?.takeIf { it > 0 },
                            seleccionada = s == seccion,
                            onClick = { seccion = s },
                        )
                    },
                )
            }
            when (seccion) {
                SeccionCliente.TICKETS -> {
                    val ahora = Instant.now()
                    val lista = ServiciosGestionRules.ordenarTerminados(ServiciosRules.ordenar(state.tickets.orEmpty()))
                    if (state.tickets != null && lista.isEmpty()) item(key = "sin-tickets") {
                        NxEmptyState(title = "Sin tickets", subtitle = "Aquí queda cada servicio que pide este cliente.", actionLabel = "Nuevo ticket".takeIf { c.archivadoEn == null }, onAction = { onNuevoTicket(null) }, icon = IconosModulo.Servicios)
                    }
                    items(lista, key = { "t-${it.id}" }) { t -> TarjetaDeTicket(t, ahora, onOpen = { onAbrirTicket(t.id) }) }
                }
                SeccionCliente.SUCURSALES -> item(key = "sucursales") {
                    Sucursales(c, buscaSucursal, { buscaSucursal = it }, onNueva = { abrirHoja("sucursal") }, onCorregir = { abrirHoja("sucursal", it) }, onAcceso = { abrirHoja("acceso", it) })
                }
                SeccionCliente.VIATICOS -> item(key = "viaticos") {
                    Viaticos(state, onPedir = { abrirHoja("viatico") }.takeIf { c.archivadoEn == null }, onEstancia = { abrirHoja("estancia") })
                }
                SeccionCliente.DATOS -> item(key = "datos") {
                    Datos(
                        caja, c, state.viaticos, state.ocupado, state.errorHoja.takeIf { hoja == null }, vm,
                        onCorregir = { abrirHoja("datos") }, onAcceso = { abrirHoja("acceso") }, onBorrado = onVolver,
                    )
                }
            }
        }
    }

    if (c == null) return
    val sucursal = c.sucursales.orEmpty().firstOrNull { it.id == sucursalId }
    when (hoja) {
        "sucursal" -> HojaSucursal(
            sucursal, state.ocupado, state.errorHoja, cerrar,
            onAcceso = sucursal?.id?.takeIf { c.administraAccesos }?.let { id -> { abrirHoja("acceso", id) } },
            onTicket = sucursal?.id?.takeIf { c.archivadoEn == null }?.let { id -> { cerrar(); onNuevoTicket(id) } },
        ) { vm.sucursal(sucursal?.id, it, cerrar) }
        "viatico" -> HojaViatico(personas, state.ocupado, state.errorHoja, cerrar) { quien, categoria, monto, motivo, actividadId ->
            vm.viatico(quien, categoria, monto, motivo, actividadId, cerrar)
        }
        "estancia" -> HojaEstancia(personas, state.ocupado, state.errorHoja, cerrar) { vm.estancia(it, cerrar) }
        "datos" -> HojaCliente(ServiciosGestionRules.formDe(c), personas, state.ocupado, state.errorHoja, cerrar) { vm.editar(it, cerrar) }
        "acceso" -> {
            val acceso = (if (sucursal == null) c.acceso else sucursal.acceso)?.takeIf { it.activo }
            HojaAcceso(
                deQuien = sucursal?.nombre ?: c.nombre.orEmpty(),
                correoActual = acceso?.correo,
                ocupado = state.ocupado,
                error = state.errorHoja,
                onCerrar = cerrar,
                onQuitar = if (acceso == null) null else ({ vm.quitarAcceso(sucursal?.id, cerrar) }),
                onEnviar = { correo, contrasena -> vm.acceso(sucursal?.id, correo, contrasena, cerrar) },
            )
        }
    }
}

@Composable
private fun Sucursales(
    c: ServicioClienteFichaDto,
    consulta: String,
    onConsulta: (String) -> Unit,
    onNueva: () -> Unit,
    onCorregir: (Long) -> Unit,
    onAcceso: (Long) -> Unit,
) {
    val lista = c.sucursales.orEmpty()
    val ahora = remember(c) { Instant.now() }
    if (lista.isEmpty()) {
        NxEmptyState(title = "Sin sucursales", subtitle = "Con su dirección, el técnico llega sin preguntar.", actionLabel = "Nueva sucursal".takeIf { c.archivadoEn == null }, onAction = onNueva, icon = IconosModulo.Servicios)
        return
    }
    val halladas = remember(lista, consulta) { ServiciosGestionRules.buscarSucursales(lista, consulta) }
    var tope by remember(consulta) { mutableIntStateOf(ServiciosGestionRules.SUCURSALES_POR_TANDA) }
    val visibles = halladas.take(tope)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (ServiciosGestionRules.conBuscador(lista.size)) {
            NxSearchField(value = consulta, onValueChange = onConsulta, placeholder = "Número o nombre")
        }
        if (halladas.isEmpty()) {
            NxEmptyState(title = "Ninguna sucursal coincide", subtitle = "Prueba con su número o parte del nombre.", actionLabel = "Ver todas", onAction = { onConsulta("") }, icon = IconosModulo.Servicios)
        } else NxGrupo(pie = if (c.administraAccesos) "Toca una sucursal para levantar un ticket, llamar, corregirla o darle acceso al portal." else "Toca una sucursal para levantar un ticket, llamar o corregirla.") {
            visibles.forEachIndexed { i, s ->
                NxFila(
                    principal = ServiciosGestionRules.nombre(s),
                    secundario = ServiciosGestionRules.datos(s),
                    fin = when {
                        !s.activa -> ({ NxStatusChip("Sin servicio", NxTone.Neutral) })
                        s.abiertos > 0 -> ({ NxStatusChip(if (s.abiertos == 1) "1 abierto" else "${s.abiertos} abiertos", NxTone.Info) })
                        else -> null
                    },
                    separador = i < visibles.lastIndex,
                    onClick = { onCorregir(s.id) },
                    // Solo si ya entra al portal: darlo de nuevo está dentro de la sucursal y no repetido en cada renglón.
                    extra = if (!c.administraAccesos || s.acceso?.activo != true) null else ({
                        NxTextButton(
                            text = ServiciosGestionRules.estadoDeAcceso(s.acceso, ahora),
                            onClick = { onAcceso(s.id) },
                            // El texto alineado con el nombre: el botón trae su propio margen.
                            modifier = Modifier.offset(x = (-14).dp),
                        )
                    }),
                )
            }
        }
        if (halladas.size > tope) VerMasSucursales(halladas.size - tope) { tope += ServiciosGestionRules.SUCURSALES_POR_TANDA }
    }
}

@Composable
private fun Viaticos(state: ClienteServicioUiState, onPedir: (() -> Unit)?, onEstancia: () -> Unit) {
    val v = state.viaticos
    if (v == null) {
        NxSkeletonList(itemCount = 3, itemHeight = 64.dp)
        return
    }
    val viaticos = v.viaticos.orEmpty()
    val estancias = v.estancias.orEmpty()
    val fichas = LocalAbrirFicha.current
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (viaticos.isEmpty() && estancias.isEmpty()) {
            NxEmptyState(title = "Sin viáticos", subtitle = "Aquí se juntan los de sus visitas.", actionLabel = "Pedir viático".takeIf { onPedir != null }, onAction = onPedir, icon = IconosModulo.Servicios)
        }
        if (viaticos.isNotEmpty()) {
            NxGrupo(titulo = "Viáticos", pie = "${ServiciosGestionRules.pesos(viaticos.sumOf { it.monto })} pedidos") {
                viaticos.forEachIndexed { i, x ->
                    NxFila(
                        principal = ServiciosGestionRules.conceptoDeViatico(x.categoria),
                        secundario = listOfNotNull(x.persona, x.ticket?.folio, x.estatus?.ifBlank { null }, x.motivo?.ifBlank { null })
                            .joinToString(" · "),
                        fin = { Text(ServiciosGestionRules.pesos(x.aprobado ?: x.monto), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) },
                        onClick = fichas.viatico.con(x.id),
                        flecha = fichas.viatico.con(x.id) != null,
                        negrita = false,
                        separador = i < viaticos.lastIndex,
                    )
                }
            }
        }
        if (estancias.isNotEmpty()) {
            NxGrupo(titulo = "Estancias") {
                estancias.forEachIndexed { i, e ->
                    NxFila(
                        principal = e.nombre?.ifBlank { null } ?: e.ciudad?.ifBlank { null } ?: "Estancia",
                        secundario = listOfNotNull(
                            ServiciosGestionRules.rango(e.desde, e.hasta),
                            e.personas.orEmpty().mapNotNull { it.nombre }.joinToString(", ").ifEmpty { null },
                            "${ServiciosGestionRules.pesos(e.porPersona)} por persona",
                        ).joinToString(" · "),
                        negrita = false,
                        maxLineasSecundario = 3,
                        separador = i < estancias.lastIndex,
                    )
                }
            }
        }
        if (state.cliente?.archivadoEn == null) NxSecondaryButton(text = "Nueva estancia", onClick = onEstancia, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun Datos(
    caja: @Composable () -> Unit,
    c: ServicioClienteFichaDto,
    viaticos: ServicioViaticosDto?,
    ocupado: Boolean,
    error: String?,
    vm: ClienteServicioViewModel,
    onCorregir: () -> Unit,
    onAcceso: () -> Unit,
    onBorrado: () -> Unit,
) {
    val ahora = remember(c) { Instant.now() }
    val chat = LocalAbrirChat.current
    var confirmar by remember(c.archivadoEn) { mutableStateOf(false) }
    val datos = listOf(
        "Encargado" to c.encargado?.nombre, "Contacto" to c.contactoNombre, "Teléfono" to c.contactoTelefono, "Correo" to c.contactoCorreo,
        "Razón social" to c.razonSocial, "RFC" to c.rfc,
    ).mapNotNull { (e, v) -> v?.trim()?.ifEmpty { null }?.let { e to it } }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxGrupo(titulo = "Datos", pie = "Folios ${c.prefijo.orEmpty()}, van ${c.ultimoFolio}.") {
            if (datos.isEmpty()) Text("Sin datos de contacto todavía.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(16.dp))
            datos.forEachIndexed { i, (e, v) -> NxFila(principal = v, secundario = e, negrita = false, separador = i < datos.lastIndex) }
        }
        NxSecondaryButton(text = "Corregir datos", enabled = !ocupado, onClick = onCorregir, modifier = Modifier.fillMaxWidth())
        NxGrupo(titulo = "Portal del cliente") {
            NxFila(
                principal = ServiciosGestionRules.estadoDeAcceso(c.acceso, ahora),
                secundario = if (c.administraAccesos) "Toca para dar, cambiar o quitar el acceso." else "Lo dan dirección y sistemas.",
                negrita = false,
                separador = false,
                onClick = if (c.administraAccesos) onAcceso else null,
            )
        }
        caja()
        if (chat != null) NxSecondaryButton(text = "Sala del cliente", enabled = !ocupado, onClick = { vm.sala(chat.abrirCanal) }, modifier = Modifier.fillMaxWidth())
        // Solo quien administra accesos archiva o borra (la API lo vuelve a revisar).
        if (!c.administraAccesos) return@Column
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        if (c.archivadoEn != null) {
            NxSecondaryButton(text = "Reactivar cliente", enabled = !ocupado, onClick = vm::reactivar, modifier = Modifier.fillMaxWidth())
            return@Column
        }
        // Sin movimientos es un alta equivocada y se borra; con historia se archiva.
        val vacio = ServiciosGestionRules.sePuedeBorrar(c, viaticos)
        val verbo = if (vacio) "Borrar cliente" else "Archivar cliente"
        NxTextButton(
            text = if (confirmar) "Confirmar: ${verbo.lowercase()}" else verbo,
            enabled = !ocupado,
            contentColor = NxColors.DangerText,
            onClick = {
                when {
                    !confirmar -> confirmar = true
                    vacio -> vm.borrar(onBorrado)
                    else -> vm.archivar()
                }
            },
        )
        if (confirmar) {
            Text(
                if (vacio) "Se borra con sus sucursales y no se puede deshacer." else "Sale de la lista y su portal se cierra. Se puede reactivar.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
        }
    }
}
