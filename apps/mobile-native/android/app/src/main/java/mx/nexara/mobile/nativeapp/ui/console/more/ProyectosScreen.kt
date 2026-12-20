package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Flag
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import androidx.compose.foundation.border
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError

/**
 * Proyectos (`/erp/proyectos`) en el teléfono.
 *
 * Cada dato de la tarjeta va en su renglón. El vacío y el error caben en una
 * frase. Los filtros y los textos viven en [ProyectosRules], que se prueba sin Android.
 */
@Composable
fun ProyectosScreen(
    vm: ProyectosViewModel = viewModel(),
    resaltarId: Long? = null,
    onOpenProyecto: (Long) -> Unit = {},
    /** «Archivo» en la barra: lo vencido, que se ve y se reactiva (Adam, 18-12-2026). */
    onArchivo: (() -> Unit)? = null,
) {
    if (onArchivo != null) mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones {
        mx.nexara.mobile.nativeapp.ui.enterprise.TextButton(onClick = onArchivo, modifier = Modifier.padding(end = 8.dp)) { Text("Archivo") }
    }
    val state by vm.state.collectAsState()
    val filtro by vm.filtro.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val verClientes by vm.verClientes.collectAsState()
    val cliente by vm.cliente.collectAsState()
    val situaciones by vm.situaciones.collectAsState()
    val grupoElegido by vm.grupo.collectAsState()

    LaunchedEffect(Unit) { vm.arrancar() }

    val todos = state.datos.orEmpty()
    val delCliente = remember(todos, cliente) { cliente?.let { c -> todos.filter { it.client?.id == c.id } } ?: todos }
    val visibles = remember(todos, filtro, consulta, resaltarId, cliente) {
        ProyectosRules.conResaltado(ProyectosRules.aplicar(todos, filtro, consulta, cliente?.id), todos, resaltarId)
    }
    val conteos = remember(delCliente) { ProyectosRules.conteos(delCliente) }
    val clientes = remember(todos) { ProyectosRules.clientes(todos) }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Como la web: la lista de proyectos o los clientes de proyecto con lo que tienen abierto.
            if (clientes.isNotEmpty()) {
                item(key = "vista") {
                    NxSegmented(
                        options = listOf("Proyectos", "Clientes · ${clientes.size}"),
                        selectedIndex = if (verClientes) 1 else 0,
                        onSelect = { vm.verClientes(it == 1) },
                    )
                }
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
                items(delGrupo, key = { "cliente-${it.id}" }) { c ->
                    TarjetaDeCliente(
                        c,
                        porQue = ProyectosRules.situacionDe(situaciones, c.id).let { s ->
                            when (s.grupo) {
                                ProyectosRules.GrupoCliente.ACTUAL -> null
                                ProyectosRules.GrupoCliente.PROGRAMADO -> s.texto ?: "Cliente programado"
                                ProyectosRules.GrupoCliente.ANTERIOR -> s.texto ?: "Cliente anterior"
                            }
                        },
                        onClick = { vm.elegirCliente(c) },
                    )
                }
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
                    item(key = "cabecera") {
                        MoreCabecera(
                            titulo = filtro.etiqueta,
                            trailing = "${visibles.size}",
                        )
                    }
                    items(visibles, key = { it.id ?: it.hashCode().toLong() }) { proyecto ->
                        TarjetaDeProyecto(proyecto, resaltado = proyecto.id != null && proyecto.id == resaltarId, onOpen = onOpenProyecto)
                    }
                }
            }

        }
    }
}

/**
 * Un proyecto: nombre y UNA señal de estado arriba, cliente, la barra de avance y el plazo. El avance
 * desconocido no se pinta como cero. Menos renglones que antes: equipo y requerimientos van en una
 * sola línea, y «Retrasado» se dice una vez (el chip), no dos.
 */
@Composable
private fun TarjetaDeProyecto(proyecto: ProyectoResumenDto, resaltado: Boolean = false, onOpen: (Long) -> Unit = {}) {
    val salud = ProyectosRules.saludDe(proyecto)
    val tono = when (salud) {
        ProyectosRules.Salud.RETRASADO -> NxTone.Danger
        ProyectosRules.Salud.EN_RIESGO -> NxTone.Warning
        ProyectosRules.Salud.EN_TIEMPO -> NxTone.Success
        ProyectosRules.Salud.TERMINADO -> NxTone.Success
        ProyectosRules.Salud.PLANEADO -> NxTone.Info
        else -> NxTone.Neutral
    }
    val avance = ProyectosRules.avancePct(proyecto)

    MoreTarjeta(
        modifier = if (resaltado) Modifier.border(2.dp, NxColors.Brand, NxShapes.Card) else Modifier,
        onClick = proyecto.id?.let { id -> { onOpen(id) } },
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Text(
                proyecto.title?.trim()?.ifEmpty { null } ?: "Proyecto sin título",
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            NxStatusChip(ProyectosRules.etiquetaSalud(proyecto), tono)
        }
        Text(
            ProyectosRules.contextoTexto(proyecto),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        // La barra de avance: el dato que decide si un proyecto va bien, a la vista.
        MoreBarra(
            progreso = avance?.let { it / 100f },
            etiqueta = if (avance != null) "$avance % · ${ProyectosRules.avanceTexto(proyecto)}" else ProyectosRules.avanceTexto(proyecto),
            tono = when (tono) {
                NxTone.Danger, NxTone.Warning -> tono
                else -> NxTone.Brand
            },
        )
        Text(
            ProyectosRules.plazoDeTarjeta(proyecto),
            style = MaterialTheme.typography.labelMedium,
            color = if (tono == NxTone.Danger || tono == NxTone.Warning) tono.fg() else NxColors.Muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )

        ProyectosRules.proximoHitoTexto(proyecto)?.let { hito ->
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    Icons.Default.Flag,
                    contentDescription = null,
                    tint = NxColors.BrandDark,
                    modifier = Modifier.size(14.dp),
                )
                Text(
                    hito,
                    style = MaterialTheme.typography.labelMedium,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        ProyectosRules.detalleCorto(proyecto)?.let { detalle ->
            Text(
                detalle,
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/** Un cliente de proyecto: nombre, lo que tiene abierto y si algo va en riesgo. Tocarlo filtra la lista. */
@Composable
private fun TarjetaDeCliente(c: ProyectosRules.ClienteDeProyecto, porQue: String? = null, onClick: () -> Unit) {
    MoreTarjeta(onClick = onClick) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                c.nombre,
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (c.enRiesgo > 0) NxStatusChip("En riesgo", NxTone.Warning)
        }
        Text(
            ProyectosRules.resumenCliente(c),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        // Un cliente programado o anterior dice por qué («Su proyecto arranca el 5 ene 2027», «Su proyecto ya terminó»).
        porQue?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
        }
    }
}

/** La primera oración. El vacío y el error de esta pantalla no siguen con otra. */
private fun unaFrase(texto: String): String {
    val limpio = texto.trim()
    val corte = limpio.indexOfAny(charArrayOf('.', '!', '?'))
    if (corte < 0 || corte == limpio.lastIndex) return limpio
    return if (limpio.substring(corte + 1).isBlank()) limpio else limpio.substring(0, corte + 1)
}
