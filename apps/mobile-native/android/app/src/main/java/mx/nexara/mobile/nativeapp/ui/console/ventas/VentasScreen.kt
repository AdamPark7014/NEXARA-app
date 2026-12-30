package mx.nexara.mobile.nativeapp.ui.console.ventas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ColumnaEmbudoDto
import mx.nexara.mobile.nativeapp.data.api.OportunidadDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.SeguimientoPendienteDto
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.MoreSelectorDeVista
import mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla
import mx.nexara.mobile.nativeapp.ui.console.operativo.hoyMexico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFiltroEnMenu
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxCifrasVisibles
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/** Qué hoja está abierta. Una a la vez. */
private sealed interface HojaVentas {
    data object Nuevo : HojaVentas
    data class Prospecto(val p: ProspectoDto) : HojaVentas
    data class Oportunidad(val o: OportunidadDto, val etapa: String) : HojaVentas
    data class Seguimiento(val s: SeguimientoPendienteDto) : HojaVentas
}

/**
 * Ventas en el teléfono (9.1 y 9.2): los prospectos de quien vende y su embudo. Lo ve quien vende por su puesto o
 * porque le prendieron «También vende» en la web (la API lo suma a su menú). Cada quien ve lo suyo y lo que nadie ha
 * tomado; coordinación y dirección, además, al equipo.
 */
@Composable
fun VentasScreen(
    vm: VentasViewModel = viewModel(),
    onAbrirProyecto: (Long) -> Unit = {},
    /** Las cotizaciones de Comercial; null = quien mira no abre Cotizaciones. */
    onCotizaciones: (() -> Unit)? = null,
) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }
    val snackbar = rememberNxSnackbarHostState()
    LaunchedEffect(state.aviso) {
        state.aviso?.let {
            vm.avisoVisto()
            snackbar.showSnackbar(it)
        }
    }
    var hoja by remember { mutableStateOf<HojaVentas?>(null) }
    val cerrar = { hoja = null; vm.limpiarErrorHoja() }
    // Si la hoja se cerró mientras guardaba y falló, el motivo no se pierde.
    LaunchedEffect(state.errorHoja, hoja) {
        val error = state.errorHoja
        if (hoja == null && error != null) {
            vm.limpiarErrorHoja()
            snackbar.showSnackbar(error)
        }
    }
    val hoy = remember { hoyMexico() }
    val esEmbudo = state.seccion == VentasRules.Seccion.EMBUDO
    val cargado = if (esEmbudo) state.embudo != null else state.prospectos != null
    val vistas = VentasRules.vistas(state.seccion, state.veEquipo)
    val vistaActual = if (esEmbudo) VentasRules.vistaDelEmbudo(state.vista) else state.vista

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
      Column(Modifier.fillMaxSize()) {
        // QUÉ se ve (Prospectos · Embudo): las pestañas de subrayado del sistema, no otra fila de chips.
        MoreSelectorDeVista(
            VentasRules.Seccion.entries.map { s ->
                val n = if (s == VentasRules.Seccion.PROSPECTOS) state.resumen?.prospectosMios else state.resumen?.oportunidades
                MorePastilla(etiqueta = s.etiqueta, conteo = n?.takeIf { it > 0 }, seleccionada = s == state.seccion) { vm.cambiarSeccion(s) }
            } + listOfNotNull(onCotizaciones?.let { abrir -> MorePastilla(etiqueta = "Cotizaciones", seleccionada = false) { abrir() } }),
        )
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Ola 1 de UI/UX (punto 4): cifras en una línea y sin ceros, UNA fila de filtros (vista y estado) con la lupa al final.
            val cifras = state.resumen?.let { r ->
                listOf(
                    NxMetric("mios", "Mis prospectos", "${r.prospectosMios ?: 0}"),
                    NxMetric("sin", "Sin dueño", "${r.prospectosSinDueno ?: 0}"),
                    NxMetric("opo", "Oportunidades", "${r.oportunidades ?: 0}"),
                    NxMetric("juego", "En juego", VentasRules.pesos(r.valorAbierto)),
                )
            }.orEmpty()
            val deQuien = if (vistas.size > 1) {
                vistas.map { v -> NxPastilla(etiqueta = v.etiqueta, seleccionada = v == vistaActual, onClick = { vm.cambiarVista(v) }) }
            } else {
                emptyList()
            }
            val estados = if (esEmbudo) {
                emptyList()
            } else {
                VentasRules.Estado.entries.map { e -> NxPastilla(etiqueta = e.etiqueta, seleccionada = e == state.estado, onClick = { vm.cambiarEstado(e) }) }
            }
            if (nxCifrasVisibles(cifras).isNotEmpty() || deQuien.isNotEmpty() || !esEmbudo) {
                item(key = "encabezado") {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        NxEncabezadoDeModulo(
                            cifras = cifras,
                            onCifra = { clave ->
                                when (clave) {
                                    "mios" -> vm.verProspectos(VentasRules.Vista.MIOS)
                                    "sin" -> vm.verProspectos(VentasRules.Vista.SIN_DUENO)
                                    else -> vm.cambiarSeccion(VentasRules.Seccion.EMBUDO)
                                }
                            },
                            consulta = state.buscar.takeIf { !esEmbudo },
                            onConsulta = vm::buscar,
                            placeholderBusqueda = "Nombre, empresa, correo o teléfono",
                        )
                        // Bajo las pestañas, de quién y en qué estado son dos menús: nunca una segunda fila de chips.
                        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            NxFiltroEnMenu(deQuien)
                            NxFiltroEnMenu(estados)
                        }
                    }
                }
            }
            tocaHoy(state.pendientes) { hoja = HojaVentas.Seguimiento(it) }
            when {
                !cargado && state.error != null -> item(key = "error") {
                    NxEmptyState(title = nxFriendlyError(state.error), subtitle = "", actionLabel = "Reintentar", onAction = vm::refrescar)
                }
                !cargado -> item(key = "esqueleto") { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                esEmbudo -> embudo(state, hoy) { o, etapa -> hoja = HojaVentas.Oportunidad(o, etapa) }
                else -> {
                    val filas = state.prospectos?.filas.orEmpty()
                    if (filas.isEmpty()) {
                        item(key = "vacio") {
                            val v = VentasRules.vacio(state.seccion, state.estado, state.vista, state.buscar.isNotBlank())
                            // En tableta el alta es solo un «+» arriba: vacía, la pantalla la ofrece con su nombre.
                            val alta = state.estado == VentasRules.Estado.ABIERTOS && state.buscar.isBlank() &&
                                mx.nexara.mobile.nativeapp.ui.enterprise.nxVentanaDeEscritorio()
                            NxEmptyState(
                                title = v.titulo,
                                subtitle = v.texto,
                                actionLabel = "Nuevo prospecto".takeIf { alta },
                                onAction = { hoja = HojaVentas.Nuevo }.takeIf { alta },
                            )
                        }
                    } else {
                        item(key = "prospectos") {
                            NxGrupo {
                                filas.forEachIndexed { i, p ->
                                    NxFila(
                                        principal = VentasRules.quienEs(p),
                                        secundario = VentasRules.detalle(p),
                                        fin = { ChipDeSeguimiento(p.seguimiento, hoy, p.estado) },
                                        onClick = { hoja = HojaVentas.Prospecto(p) },
                                        separador = i < filas.lastIndex,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
      }
        MoreFab(text = "Nuevo prospecto", icon = Icons.Outlined.PersonAdd, onClick = { hoja = HojaVentas.Nuevo })
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp))
    }

    when (val h = hoja) {
        null -> Unit
        HojaVentas.Nuevo -> HojaNuevoProspecto(vm, state, cerrar)
        is HojaVentas.Prospecto -> FichaDeProspecto(vm, state, h.p, hoy, onAbrirProyecto, cerrar)
        is HojaVentas.Oportunidad -> FichaDeOportunidad(vm, state, h.o, h.etapa, hoy, cerrar)
        is HojaVentas.Seguimiento -> HojaSeguimientoHecho(vm, state, h.s, hoy, cerrar)
    }
}

/** A quién llamar, escribir o visitar hoy, con lo atrasado primero. */
private fun LazyListScope.tocaHoy(pendientes: List<SeguimientoPendienteDto>, onAbrir: (SeguimientoPendienteDto) -> Unit) {
    if (pendientes.isEmpty()) return
    item(key = "toca-hoy") {
        NxGrupo(titulo = "Hoy toca dar seguimiento") {
            pendientes.forEachIndexed { i, s ->
                val que = s.nota?.trim()?.ifEmpty { null } ?: s.de?.trim()?.ifEmpty { null }
                val ajeno = s.lleva?.nombre?.trim()?.ifEmpty { null }?.takeIf { s.mio != true }?.let { "Lo lleva $it" }
                NxFila(
                    principal = s.quien ?: "Sin nombre",
                    secundario = listOfNotNull(que, ajeno).joinToString(" · ").ifEmpty { null },
                    fin = { VentasRules.textoVence(s.cuando, java.time.Instant.now())?.let { NxStatusChip(it.first, it.second) } },
                    onClick = { onAbrir(s) },
                    separador = i < pendientes.lastIndex,
                )
            }
        }
    }
}

/** El embudo: lo que está en juego arriba y un grupo por etapa; las vacías no ocupan lugar. */
private fun LazyListScope.embudo(state: VentasUiState, hoy: String, onAbrir: (OportunidadDto, String) -> Unit) {
    val e = state.embudo ?: return
    val abierto = e.abierto
    if ((abierto?.cuantas ?: 0) == 0) {
        item(key = "vacio-embudo") {
            val v = VentasRules.vacio(VentasRules.Seccion.EMBUDO, state.estado, state.vista, false)
            NxEmptyState(title = v.titulo, subtitle = v.texto)
        }
    } else {
        item(key = "suma") {
            NxGrupo(pie = "El esperado cuenta cada oportunidad según la etapa en la que va.") {
                NxFila(
                    principal = "${VentasRules.pesos(abierto?.total)} en juego",
                    secundario = "${VentasRules.oportunidades(abierto?.cuantas ?: 0)} · ${VentasRules.pesos(abierto?.esperado)} esperado",
                    separador = false,
                )
            }
        }
        e.columnas.orEmpty().forEach { c ->
            val suyas = c.oportunidades.orEmpty()
            if (suyas.isNotEmpty()) item(key = "etapa-${c.etapa}") { GrupoDeEtapa(c, suyas, hoy) { onAbrir(it, c.etapa.orEmpty()) } }
        }
    }
    e.ganadas?.takeIf { (it.cuantas ?: 0) > 0 }?.let { g ->
        item(key = "ganadas") {
            NxGrupo(titulo = "Ganadas este mes") {
                NxFila(
                    principal = VentasRules.pesos(g.total),
                    secundario = if (g.cuantas == 1) "1 oportunidad" else "${g.cuantas} oportunidades",
                    separador = false,
                )
            }
        }
    }
}

@Composable
private fun GrupoDeEtapa(c: ColumnaEmbudoDto, suyas: List<OportunidadDto>, hoy: String, onAbrir: (OportunidadDto) -> Unit) {
    NxGrupo(titulo = "${c.etiqueta ?: VentasRules.etiquetaEtapa(c.etapa)} · ${VentasRules.pesos(c.total)}") {
        suyas.forEachIndexed { i, o ->
            NxFila(
                principal = o.titulo.orEmpty(),
                secundario = listOfNotNull(o.quien?.trim()?.ifEmpty { null }, VentasRules.textoCierre(o.cierre, hoy).first).joinToString(" · "),
                fin = {
                    Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        NxDineroText(VentasRules.pesos(o.valor), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                        ChipDeSeguimiento(o.seguimiento, hoy)
                    }
                },
                onClick = { onAbrir(o) },
                separador = i < suyas.lastIndex,
            )
        }
    }
}
