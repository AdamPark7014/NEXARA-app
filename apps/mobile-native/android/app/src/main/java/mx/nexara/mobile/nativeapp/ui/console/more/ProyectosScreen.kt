package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError

/**
 * Proyectos (`/erp/proyectos`) en el teléfono.
 *
 * El vacío y el error caben en una
 * frase. Los filtros y los textos viven en [ProyectosRules], que se prueba sin Android.
 */
@Composable
fun ProyectosScreen(
    vm: ProyectosViewModel = viewModel(),
    resaltarId: Long? = null,
    onOpenProyecto: (Long) -> Unit = {},
    /** «Archivo» en la barra: lo vencido, que se ve y se reactiva (Adam, 18-12-2026). */
    onArchivo: (() -> Unit)? = null,
    /** Se volvió de una ficha que dejó de ser proyecto: se relee la lista. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
) {
    var nuevo by rememberSaveable { mutableStateOf(false) }
    var verObra by rememberSaveable { mutableStateOf(false) }
    if (onArchivo != null || vm.puedeCrear) mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones {
        onArchivo?.let { mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonArchivo(it) }
        if (vm.puedeCrear) {
            IconButton(onClick = { nuevo = true }) { Icon(Icons.Default.Add, contentDescription = "Nuevo proyecto", tint = NxTheme.colors.brandText) }
        }
    }
    val state by vm.state.collectAsState()
    val filtro by vm.filtro.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val verClientes by vm.verClientes.collectAsState()
    val cliente by vm.cliente.collectAsState()
    val situaciones by vm.situaciones.collectAsState()
    val grupoElegido by vm.grupo.collectAsState()

    LaunchedEffect(Unit) { vm.arrancar() }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }

    val todos = state.datos.orEmpty()
    val delCliente = remember(todos, cliente) { cliente?.let { c -> todos.filter { it.client?.id == c.id } } ?: todos }
    val visibles = remember(todos, filtro, consulta, resaltarId, cliente) {
        ProyectosRules.conResaltado(ProyectosRules.aplicar(todos, filtro, consulta, cliente?.id), todos, resaltarId)
    }
    val conteos = remember(delCliente) { ProyectosRules.conteos(delCliente) }
    val clientes = remember(todos) { ProyectosRules.clientes(todos) }

    if (nuevo) {
        NuevoProyectoHoja(
            clienteServicioId = cliente?.id,
            onCreado = { id ->
                nuevo = false
                vm.refrescar()
                onOpenProyecto(id)
            },
            onCerrar = { nuevo = false },
        )
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Como la web: la lista de proyectos o los clientes de proyecto con lo que tienen abierto.
            // «Obra» (tiempos de obra) solo para quien la abre en la web.
            if (clientes.isNotEmpty() || vm.veObra) {
                item(key = "vista") {
                    NxSegmented(
                        options = listOfNotNull("Proyectos", "Clientes · ${clientes.size}", "Obra".takeIf { vm.veObra }),
                        selectedIndex = if (verObra) 2 else if (verClientes) 1 else 0,
                        onSelect = {
                            verObra = it == 2
                            vm.verClientes(it == 1)
                        },
                    )
                }
            }

            if (verObra) {
                item(key = "obra") { TiemposDeObra(proyectos = todos, refrescando = state.refrescando) }
                return@LazyColumn
            }

            if (verClientes) {
                item(key = "clientes-cabecera") { MoreCabecera(titulo = "Clientes de proyecto") }
                // Actuales, programados y anteriores (2.3, 2.7; Adam 16-12): con solo actuales no hay chips y la
                // lista es la de siempre; sin actuales abre en el primer grupo con alguien.
                val cuenta = ProyectosRules.porGrupo(clientes, situaciones)
                val chips = ProyectosRules.gruposVisibles(cuenta)
                val grupo = ProyectosRules.grupoMostrado(grupoElegido, cuenta)
                if (chips.isNotEmpty()) {
                    item(key = "clientes-grupo") {
                        NxEncabezadoDeModulo(
                            pastillas = chips.map { g ->
                                NxPastilla(etiqueta = g.etiqueta, conteo = cuenta[g], seleccionada = grupo == g, onClick = { vm.elegirGrupo(g) })
                            },
                        )
                    }
                }
                val delGrupo = clientes.filter { ProyectosRules.situacionDe(situaciones, it.id).grupo == grupo }
                if (delGrupo.isEmpty()) {
                    item(key = "clientes-vacio") {
                        Text(
                            when (grupo) {
                                ProyectosRules.GrupoCliente.ACTUAL ->
                                    "No hay clientes actuales. Un cliente pasa a anteriores cuando sus proyectos terminan, su cotización no se aprueba o se archiva."
                                ProyectosRules.GrupoCliente.PROGRAMADO -> "No hay clientes programados."
                                ProyectosRules.GrupoCliente.ANTERIOR -> "No hay clientes anteriores."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = NxColors.Muted,
                        )
                    }
                }
                if (delGrupo.isNotEmpty()) item(key = "clientes-lista") { NxGrupo { delGrupo.forEachIndexed { i, c ->
                    FilaDeCliente(
                        c,
                        separador = i < delGrupo.lastIndex,
                        porQue = ProyectosRules.situacionDe(situaciones, c.id).let { s ->
                            when (s.grupo) {
                                ProyectosRules.GrupoCliente.ACTUAL -> null
                                ProyectosRules.GrupoCliente.PROGRAMADO -> s.texto ?: "Cliente programado"
                                ProyectosRules.GrupoCliente.ANTERIOR -> s.texto ?: "Cliente anterior"
                            }
                        },
                        onClick = { vm.elegirCliente(c) },
                    )
                } } }
                return@LazyColumn
            }

            // Ola 2 (punto 6): UNA fila de filtros: el cliente elegido (con «Quitar») y, tras una raya, los estados con su conteo; la
            // búsqueda detrás de la lupa del final (solo con más de seis proyectos).
            item(key = "filtros") {
                NxEncabezadoDeModulo(
                    pastillas = buildList {
                        cliente?.let { c ->
                            add(NxPastilla(etiqueta = "${c.nombre} · Quitar", seleccionada = true, onClick = { vm.elegirCliente(null) }))
                        }
                        ProyectosRules.Filtro.entries.forEachIndexed { i, opcion ->
                            add(
                                NxPastilla(
                                    etiqueta = opcion.etiqueta,
                                    conteo = conteos[opcion],
                                    seleccionada = opcion == filtro,
                                    grupoNuevo = i == 0 && cliente != null,
                                    onClick = { vm.cambiarFiltro(opcion) },
                                ),
                            )
                        }
                    },
                    consulta = consulta.takeIf { todos.size > 6 },
                    onConsulta = vm::buscar,
                    placeholderBusqueda = "Proyecto, cliente o responsable",
                )
            }

            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 4, itemHeight = 136.dp) }
            }

            state.error?.takeIf { !state.hayDatos }?.let { error ->
                item(key = "error") {
                    NxEmptyState(
                        title = unaFrase(nxFriendlyError(error)),
                        subtitle = "",
                        actionLabel = "Reintentar",
                        onAction = vm::reintentar,
                        icon = IconosModulo.Proyectos,
                    )
                }
            }

            if (state.hayDatos) {
                if (visibles.isEmpty()) {
                    item(key = "vacio") {
                        if (todos.isEmpty()) {
                            NxEmptyState(
                                title = "Sin proyectos",
                                subtitle = "Cuando haya proyectos con tu equipo, aquí ves su avance.",
                                actionLabel = if (vm.puedeCrear) "Nuevo proyecto" else null,
                                onAction = { nuevo = true },
                                icon = IconosModulo.Proyectos,
                            )
                        } else if (consulta.isNotBlank()) {
                            NxEmptyState(
                                title = "Sin coincidencias",
                                subtitle = "",
                                actionLabel = "Limpiar búsqueda",
                                onAction = { vm.buscar("") },
                                icon = IconosModulo.Proyectos,
                            )
                        } else {
                            NxEmptyState(
                                title = "Nada en «${filtro.etiqueta.lowercase()}»",
                                subtitle = "",
                                actionLabel = "Ver todos",
                                onAction = { vm.cambiarFiltro(ProyectosRules.Filtro.TODOS) },
                                icon = IconosModulo.Proyectos,
                            )
                        }
                    }
                } else {
                    // Un solo grupo, como en iOS; el chip elegido ya dice qué lista es y cuántos hay.
                    item(key = "lista") {
                        NxGrupo {
                            visibles.forEachIndexed { i, proyecto ->
                                FilaDeProyecto(
                                    proyecto,
                                    resaltado = proyecto.id != null && proyecto.id == resaltarId,
                                    separador = i < visibles.lastIndex,
                                    onOpen = onOpenProyecto,
                                )
                            }
                        }
                    }
                }
            }

        }
    }
}

/**
 * Un proyecto, igual que en iOS: nombre y UN chip de estado («Retrasado 6 días»), cliente y responsable, la barra de avance con su
 * número y una línea con el plazo y el próximo hito. El avance desconocido no se pinta como cero.
 */
@Composable
private fun FilaDeProyecto(proyecto: ProyectoResumenDto, resaltado: Boolean, separador: Boolean, onOpen: (Long) -> Unit) {
    val tono = when (ProyectosRules.saludDe(proyecto)) {
        ProyectosRules.Salud.RETRASADO -> NxTone.Danger
        ProyectosRules.Salud.EN_RIESGO -> NxTone.Warning
        ProyectosRules.Salud.EN_TIEMPO, ProyectosRules.Salud.TERMINADO -> NxTone.Success
        ProyectosRules.Salud.PLANEADO -> NxTone.Info
        else -> NxTone.Neutral
    }
    val avance = ProyectosRules.avancePct(proyecto)
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (resaltado) Modifier.background(c.brandSoft) else Modifier)
            .then(proyecto.id?.let { id -> Modifier.clickable(role = Role.Button) { onOpen(id) } } ?: Modifier)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Text(
                proyecto.title?.trim()?.ifEmpty { null } ?: "Proyecto sin título",
                style = MaterialTheme.typography.titleSmall,
                color = c.fg,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            NxStatusChip(ProyectosRules.etiquetaChip(proyecto), tono)
        }
        Text(
            ProyectosRules.contextoTexto(proyecto),
            style = MaterialTheme.typography.bodySmall,
            color = c.muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        if (avance != null) {
            Row(
                Modifier.clearAndSetSemantics { contentDescription = "Avance $avance %" },
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Box(Modifier.weight(1f).height(6.dp).clip(CircleShape).background(c.border)) {
                    Box(Modifier.fillMaxHeight().fillMaxWidth(avance / 100f).clip(CircleShape).background(NxTheme.acento))
                }
                Text("$avance %", style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"), color = c.fg2)
            }
        } else {
            Text(ProyectosRules.avanceTexto(proyecto), style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1)
        }
        ProyectosRules.lineaDeFechas(proyecto)?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
    if (separador) HorizontalDivider(Modifier.padding(start = 16.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
}

/** Un cliente de proyecto: nombre, lo que tiene abierto y si algo va en riesgo. Tocarlo filtra la lista. */
@Composable
private fun FilaDeCliente(c: ProyectosRules.ClienteDeProyecto, separador: Boolean, porQue: String? = null, onClick: () -> Unit) {
    NxFila(
        principal = c.nombre,
        // Un cliente programado o anterior dice por qué («Su proyecto arranca el 5 ene 2027», «Su proyecto ya terminó»).
        secundario = listOfNotNull(ProyectosRules.resumenCliente(c), porQue).joinToString("\n"),
        fin = if (c.enRiesgo > 0) ({ NxStatusChip("En riesgo", NxTone.Warning) }) else null,
        separador = separador,
        flecha = false,
        maxLineasSecundario = 3,
        onClick = onClick,
    )
}

/** La primera oración. El vacío y el error de esta pantalla no siguen con otra. */
private fun unaFrase(texto: String): String {
    val limpio = texto.trim()
    val corte = limpio.indexOfAny(charArrayOf('.', '!', '?'))
    if (corte < 0 || corte == limpio.lastIndex) return limpio
    return if (limpio.substring(corte + 1).isBlank()) limpio else limpio.substring(0, corte + 1)
}
