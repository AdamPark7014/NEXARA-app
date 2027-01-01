package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonArchivo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCifrasCompactas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto

/** El estado de la cotización con el tono del design system. */
internal fun CotizacionesRules.Estado.tono(): NxTone = when (this) {
    CotizacionesRules.Estado.BORRADOR -> NxTone.Neutral
    CotizacionesRules.Estado.ENVIADA -> NxTone.Info
    CotizacionesRules.Estado.APROBADA -> NxTone.Success
    CotizacionesRules.Estado.RECHAZADA -> NxTone.Danger
    CotizacionesRules.Estado.VENCIDA -> NxTone.Warning
    CotizacionesRules.Estado.DESCONOCIDO -> NxTone.Neutral
}

/**
 * Cotizaciones (`/erp/cotizaciones`) en el teléfono (dirección v2, punto 7). Sin bloque de KPI gigante: una
 * tira de dos cifras. Lista agrupada sin borde: el cliente es el título, el monto va a la derecha en columna
 * tabular con el estado debajo en chip, y «Vence en 2 días» en ámbar cuando aplica. El módulo trae todas, divididas en
 * Sin sección, Proyectos, Servicios y Comercial; dentro de una sala ([sala]) o sección, «Esta semana» y «Antes». «Nueva» en la barra abre el flujo corto de borrador (cliente y partidas); el editor completo sigue en la computadora.
 */
@Composable
fun CotizacionesScreen(
    onAbrirCotizacion: (Long) -> Unit,
    /** Dentro de una sala: solo las suyas. null = el módulo, con todas divididas por sección. */
    sala: CotizacionesRules.Area? = null,
    /** «Nueva» en la barra: abre el flujo corto de «Nueva cotización». null = no se ofrece. */
    onNueva: (() -> Unit)? = null,
    /** «Archivo» en la barra: lo vencido, que se ve y se reactiva (Adam, 18-12-2026). */
    onArchivo: (() -> Unit)? = null,
    /** Se creó una cotización: la lista se relee y [onRecargaConsumida] apaga la marca. */
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
    vm: CotizacionesViewModel = viewModel(),
) {
    val context = LocalContext.current
    val esDireccion = remember(context) { PorRol.esDireccion(AuthRepository(context).loadSession()) }
    val state by vm.state.collectAsState()
    val filtro by vm.filtro.collectAsState()
    val consulta by vm.consulta.collectAsState()
    val elegida by vm.area.collectAsState()
    val area = sala ?: elegida

    LaunchedEffect(Unit) { vm.arrancar() }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    // «Nueva» como pastilla en la barra (la maqueta): la acción principal de la pantalla, siempre a la vista.
    if (onNueva != null || onArchivo != null) NxCabeceraAcciones {
        // Íconos, como en iOS: con dos palabras el título «Cotizaciones» no cabía.
        if (onArchivo != null) NxBotonArchivo(onArchivo)
        if (onNueva != null) BotonNueva(onNueva)
    }

    val recibidas = state.datos.orEmpty()
    val porArea = remember(recibidas) { CotizacionesRules.conteosPorArea(recibidas) }
    val todas = remember(recibidas, area) { CotizacionesRules.deArea(recibidas, area) }
    val visibles = remember(todas, filtro, consulta) { CotizacionesRules.aplicar(todas, filtro, consulta) }
    val conteos = remember(todas) { CotizacionesRules.conteos(todas) }
    val cifras = remember(todas) { CotizacionesRules.cifras(todas) }
    val hoy = remember { NxReloj.hoy() }
    // Con todas a la vista se dividen por sección; dentro de una, por semana.
    val secciones = remember(visibles, area) {
        if (area == null) CotizacionesRules.porArea(visibles).map { (a, filas) -> "${a.etiqueta} · ${filas.size}" to filas }
        else CotizacionesRules.porSemana(visibles).map { (s, filas) -> s.titulo to filas }
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            // Ola 1 de UI/UX (punto 4): cifras en una línea y sin ceros, UNA fila de filtros con la lupa al final (cliente, folio o
            // persona): el buscador se abre al tocarla y la primera cotización queda arriba del pliegue.
            item(key = "encabezado") {
                NxEncabezadoDeModulo(
                    cifras = if (state.hayDatos && todas.isNotEmpty()) cifrasMetricas(cifras) else emptyList(),
                    // La cifra enseña de qué cotizaciones sale; otro toque vuelve a todas.
                    onCifra = { clave ->
                        val suyo = if (clave.startsWith("ganadas")) CotizacionesRules.Filtro.APROBADAS else CotizacionesRules.Filtro.POR_CERRAR
                        vm.cambiarFiltro(if (filtro == suyo) CotizacionesRules.Filtro.TODAS else suyo)
                    },
                    pastillas = if (sala != null) {
                        CotizacionesRules.Filtro.entries.map { opcion ->
                            NxPastilla(etiqueta = opcion.etiqueta, conteo = conteos[opcion], seleccionada = opcion == filtro, onClick = { vm.cambiarFiltro(opcion) })
                        }
                    } else {
                        // Una sola fila: primero de qué sección y, tras la raya, en qué estado van. Otro toque lo quita.
                        buildList {
                            add(
                                NxPastilla(etiqueta = "Todas", conteo = recibidas.size, seleccionada = area == null && filtro == CotizacionesRules.Filtro.TODAS, onClick = {
                                    vm.cambiarArea(null)
                                    vm.cambiarFiltro(CotizacionesRules.Filtro.TODAS)
                                }),
                            )
                            // «Sin sección» solo estorba cuando ya todas tienen la suya.
                            CotizacionesRules.Area.entries.filter { it != CotizacionesRules.Area.SIN_DESTINO || it == area || (porArea[it] ?: 0) > 0 }.forEach { a ->
                                add(NxPastilla(etiqueta = a.etiqueta, conteo = porArea[a] ?: 0, seleccionada = a == area, onClick = { vm.cambiarArea(a.takeIf { it != area }) }))
                            }
                            CotizacionesRules.Filtro.entries.filter { it != CotizacionesRules.Filtro.TODAS }.forEachIndexed { i, opcion ->
                                add(
                                    NxPastilla(etiqueta = opcion.etiqueta, conteo = conteos[opcion], seleccionada = opcion == filtro, grupoNuevo = i == 0, onClick = {
                                        vm.cambiarFiltro(if (opcion == filtro) CotizacionesRules.Filtro.TODAS else opcion)
                                    }),
                                )
                            }
                        }
                    },
                    consulta = consulta.takeIf { state.hayDatos && recibidas.isNotEmpty() },
                    onConsulta = vm::buscar,
                    placeholderBusqueda = "Cliente, folio o persona",
                )
            }

            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { EsqueletoDeCotizaciones() }
            }

            // Error y vacío nunca coinciden: el error solo existe cuando no hay nada cargado.
            state.error?.takeIf { !state.hayDatos }?.let { error ->
                item(key = "error") { NxErrorBlock(error, onRetry = vm::reintentar) }
            }

            if (state.hayDatos) {
                if (visibles.isEmpty()) {
                    item(key = "vacio") { VacioDeCotizaciones(recibidas.isEmpty(), area.takeIf { todas.isEmpty() }, sala != null, esDireccion, consulta, filtro, vm) }
                } else {
                    secciones.forEach { (titulo, filas) ->
                        item(key = "seccion-$titulo") {
                            NxGrupo(titulo = titulo) {
                                if (titulo == secciones.first().first) mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(filas.firstOrNull()?.id, abrir = onAbrirCotizacion)
                                filas.forEachIndexed { i, cotizacion ->
                                    FilaDeCotizacion(
                                        cotizacion = cotizacion,
                                        hoy = hoy,
                                        separador = i < filas.lastIndex,
                                        onAbrir = { cotizacion.id?.let(onAbrirCotizacion) },
                                    )
                                }
                            }
                        }
                    }
                }
            }

        }
    }
}

/** «+» de la barra, con el acento del módulo. */
@Composable
internal fun BotonNueva(onClick: () -> Unit) {
    IconButton(onClick = onClick) { Icon(Icons.Filled.Add, contentDescription = "Nueva cotización", tint = NxTheme.colors.brandText) }
}

@Composable
internal fun EsqueletoDeCotizaciones() {
    NxGrupo {
        repeat(5) { i ->
            Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSkeletonBlock(Modifier.fillMaxWidth(0.6f), height = 16.dp)
                    NxSkeletonBlock(Modifier.fillMaxWidth(0.4f), height = 12.dp)
                }
                Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSkeletonBlock(Modifier.width(76.dp), height = 16.dp)
                    NxSkeletonBlock(Modifier.width(56.dp), height = 20.dp, cornerRadius = 10.dp)
                }
            }
            if (i < 4) androidx.compose.material3.HorizontalDivider(modifier = Modifier.padding(start = 16.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
        }
    }
}

/**
 * El vacío, que es distinto según por qué está vacío: sin registros es una empresa que todavía no cotiza;
 * con registros pero sin coincidencias es una búsqueda o un filtro, y ahí lo útil es el botón que lo deshace.
 */
@Composable
private fun VacioDeCotizaciones(
    sinRegistros: Boolean,
    /** La sección que no tiene ninguna; null si el vacío es de la búsqueda o del estado. */
    areaVacia: CotizacionesRules.Area?,
    enSala: Boolean,
    esDireccion: Boolean,
    consulta: String,
    filtro: CotizacionesRules.Filtro,
    vm: CotizacionesViewModel,
) {
    when {
        sinRegistros -> NxEmptyState(
            title = "Sin cotizaciones",
            subtitle = CotizacionesRules.vacioSinRegistros(esDireccion),
            icon = IconosModulo.Cotizaciones,
        )
        areaVacia != null -> NxEmptyState(
            title = if (areaVacia == CotizacionesRules.Area.SIN_DESTINO) "Nada sin sección" else "Sin cotizaciones de ${areaVacia.etiqueta}",
            subtitle = if (areaVacia == CotizacionesRules.Area.SIN_DESTINO) "Todas dicen ya de qué sección son." else "Aquí salen solo las de ${areaVacia.etiqueta}.",
            actionLabel = if (enSala) null else "Ver todas",
            onAction = if (enSala) null else ({ vm.cambiarArea(null) }),
            icon = IconosModulo.Cotizaciones,
        )
        consulta.isNotBlank() -> NxEmptyState(
            title = "Sin coincidencias",
            subtitle = "Ninguna cotización coincide con «$consulta».",
            actionLabel = "Limpiar búsqueda",
            onAction = { vm.buscar("") },
            icon = IconosModulo.Cotizaciones,
        )
        else -> NxEmptyState(
            title = "Nada en «${filtro.etiqueta.lowercase()}»",
            subtitle = when (filtro) {
                CotizacionesRules.Filtro.POR_CERRAR -> "No hay cotizaciones enviadas esperando respuesta del cliente."
                CotizacionesRules.Filtro.BORRADORES -> "No queda ningún borrador por terminar."
                CotizacionesRules.Filtro.APROBADAS -> "Todavía no hay ninguna ganada."
                CotizacionesRules.Filtro.PERDIDAS -> "Ninguna se rechazó ni se venció. Buena señal."
                CotizacionesRules.Filtro.TODAS -> "No hay cotizaciones en este filtro."
            },
            actionLabel = "Ver todas",
            onAction = { vm.cambiarFiltro(CotizacionesRules.Filtro.TODAS) },
            icon = IconosModulo.Cotizaciones,
        )
    }
}

/** Las dos cifras de la mesa en el formato del sistema ([NxMetric]): lo que está por cerrar y lo que ya se ganó. Pesos primero; otra moneda, en su propia cifra. */
internal fun cifrasMetricas(cifras: CotizacionesRules.Cifras): List<NxMetric> =
    listOf(
        NxMetric("por-cerrar", "Por cerrar · MXN", Dinero.pesos(cifras.porCerrarCentavos)),
        NxMetric("ganadas", "Ganadas · MXN", Dinero.pesos(cifras.aprobadoCentavos)),
    ) + cifras.otras.flatMap {
        listOf(
            NxMetric("por-cerrar-${it.moneda}", "Por cerrar · ${it.moneda}", Dinero.pesos(it.porCerrarCentavos)),
            NxMetric("ganadas-${it.moneda}", "Ganadas · ${it.moneda}", Dinero.pesos(it.aprobadoCentavos)),
        )
    }

/** La franja de cifras de Cotizaciones (compacta, una línea, sin ceros). Ver [NxCifrasCompactas]. */
@Composable
internal fun CifrasDeCotizaciones(cifras: CotizacionesRules.Cifras) {
    NxCifrasCompactas(cifrasMetricas(cifras))
}

/**
 * Una cotización en la lista agrupada: el cliente como título (con el contexto debajo), el monto a la
 * derecha en columna tabular y el estado en chip debajo. «Vence en 2 días» en ámbar solo en las enviadas.
 * Sin avatar ni folio: lo que importa es de quién es, cuánto y en qué va.
 */
@Composable
internal fun FilaDeCotizacion(
    cotizacion: CotizacionResumenDto,
    hoy: LocalDate,
    separador: Boolean,
    onAbrir: () -> Unit,
) {
    val estado = CotizacionesRules.estadoDe(cotizacion)
    val vigencia = CotizacionesRules.vigenciaTexto(cotizacion, hoy)
    val vigenciaTono = when {
        CotizacionesRules.vigenciaVencida(cotizacion, hoy) -> NxTone.Danger
        CotizacionesRules.vigenciaUrgente(cotizacion, hoy) -> NxTone.Warning
        else -> NxTone.Neutral
    }
    val cliente = CotizacionesRules.clientePrincipal(cotizacion)
    val etiquetaEstado = CotizacionesRules.etiquetaEstado(cotizacion)
    val monto = CotizacionesRules.montoDeFila(cotizacion)
    val descripcion = buildString {
        append(cliente)
        append(", $monto, $etiquetaEstado")
        vigencia?.let { append(", $it") }
    }
    NxFila(
        principal = cliente,
        secundario = CotizacionesRules.conceptoTexto(cotizacion),
        modifier = Modifier.nxRenglonAbierto(cotizacion.id).semantics { contentDescription = descripcion },
        fin = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                NxDineroText(monto, style = MaterialTheme.typography.titleMedium.copy(fontSize = 20.sp), color = NxColors.Slate, fontWeight = FontWeight.Bold)
                NxStatusChip(etiquetaEstado, estado.tono())
            }
        },
        onClick = onAbrir,
        separador = separador,
        flecha = false,
        maxLineasSecundario = 2,
        // La urgencia va DENTRO de su fila (tercera línea), antes del separador: debajo de él parecía de la fila siguiente.
        extra = vigencia?.let {
            {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Outlined.Schedule, contentDescription = null, tint = vigenciaTono.fg(), modifier = Modifier.size(14.dp))
                    Text(it, style = MaterialTheme.typography.labelMedium, color = vigenciaTono.fg())
                }
            }
        },
    )
}
