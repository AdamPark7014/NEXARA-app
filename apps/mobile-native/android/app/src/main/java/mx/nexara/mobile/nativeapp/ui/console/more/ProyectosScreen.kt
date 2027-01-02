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
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto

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
    /** Las cotizaciones de esta sala; null = quien mira no abre Cotizaciones. */
    onCotizaciones: (() -> Unit)? = null,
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
            // Una sola fila, igual que en iPhone: el cliente elegido, los estados con su conteo y, tras una raya, las otras dos
            // vistas: los clientes de proyecto y «Obra» (tiempos de obra, solo para quien la abre en la web).
            item(key = "filtros") {
                val enLista = !verObra && !verClientes
                NxEncabezadoDeModulo(
                    pastillas = buildList {
                        cliente?.let { c ->
                            add(NxPastilla(etiqueta = "${c.nombre} · Quitar", seleccionada = enLista, onClick = { vm.elegirCliente(null) }))
                        }
                        ProyectosRules.filtrosConAlgo(conteos, filtro).forEachIndexed { i, opcion ->
                            add(
                                NxPastilla(
                                    etiqueta = opcion.etiqueta,
                                    conteo = conteos[opcion],
                                    seleccionada = enLista && opcion == filtro,
                                    grupoNuevo = i == 0 && cliente != null,
                                    onClick = {
                                        verObra = false
                                        vm.verClientes(false)
                                        vm.cambiarFiltro(opcion)
                                    },
                                ),
                            )
                        }
                        onCotizaciones?.let { add(NxPastilla(etiqueta = "Cotizaciones", grupoNuevo = true, onClick = it)) }
                        if (clientes.isNotEmpty()) {
                            add(
                                NxPastilla(etiqueta = "Clientes", conteo = clientes.size, seleccionada = verClientes && !verObra, grupoNuevo = onCotizaciones == null, onClick = {
                                    verObra = false
                                    vm.verClientes(true)
                                }),
                            )
                        }
                        if (vm.veObra) add(NxPastilla(etiqueta = "Obra", seleccionada = verObra, grupoNuevo = clientes.isEmpty() && onCotizaciones == null, onClick = { verObra = true }))
                    },
                    consulta = consulta.takeIf { enLista && todos.size > 6 },
                    onConsulta = vm::buscar,
                    placeholderBusqueda = "Proyecto, cliente o responsable",
                )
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
                            mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(visibles.firstOrNull()?.id, abrir = onOpenProyecto)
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
 * Un proyecto, igual que en iOS (lista de la maqueta v4): nombre con su avance a la derecha, el estado en su color con el cliente y
 * el responsable, la barra delgada y una línea con el plazo y el próximo hito. El avance desconocido no se pinta como cero.
 */
@Composable
private fun FilaDeProyecto(proyecto: ProyectoResumenDto, resaltado: Boolean, separador: Boolean, onOpen: (Long) -> Unit) {
    val c = NxTheme.colors
    val tinta = when (ProyectosRules.saludDe(proyecto)) {
        ProyectosRules.Salud.RETRASADO -> c.dangerText
        ProyectosRules.Salud.EN_RIESGO -> c.warningText
        ProyectosRules.Salud.EN_TIEMPO, ProyectosRules.Salud.TERMINADO -> c.successText
        // Sin fecha de fin o con datos por llenar no se puede saber cómo va: es algo por hacer, no un dato más.
        ProyectosRules.Salud.INCOMPLETO, ProyectosRules.Salud.SIN_PLAN -> c.warningText
        else -> c.muted
    }
    val avance = ProyectosRules.avancePct(proyecto)
    Column(
        Modifier
            .fillMaxWidth()
            .then(if (resaltado) Modifier.background(c.brandSoft) else Modifier)
            .nxRenglonAbierto(proyecto.id)
            .then(proyecto.id?.let { id -> Modifier.clickable(role = Role.Button) { onOpen(id) } } ?: Modifier)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
            Text(
                proyecto.title?.trim()?.ifEmpty { null } ?: "Proyecto sin título",
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            if (avance != null) {
                Text(
                    "$avance %",
                    style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.Bold,
                    color = c.fg,
                    modifier = Modifier.clearAndSetSemantics { contentDescription = "Avance $avance %" },
                )
            }
        }
        // De quién es, completo; cómo va, abajo junto a sus fechas. En un renglón se cortaba el responsable.
        Text(
            ProyectosRules.contextoTexto(proyecto),
            style = MaterialTheme.typography.bodySmall,
            fontSize = 13.sp,
            color = c.muted,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        if (avance != null) {
            Box(Modifier.padding(vertical = 3.dp).fillMaxWidth().height(4.dp).clip(CircleShape).background(c.border)) {
                Box(Modifier.fillMaxHeight().fillMaxWidth(avance / 100f).clip(CircleShape).background(NxTheme.acento))
            }
        } else {
            Text(ProyectosRules.avanceTexto(proyecto), style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1)
        }
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(color = tinta, fontWeight = FontWeight.Medium)) { append(ProyectosRules.etiquetaChip(proyecto)) }
                ProyectosRules.lineaDeFechas(proyecto)?.let { append(" · $it") }
            },
            style = MaterialTheme.typography.bodySmall,
            fontSize = 13.sp,
            color = c.muted,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
    }
    if (separador) HorizontalDivider(Modifier.padding(start = 14.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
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
