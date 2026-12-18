package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxPresion
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.ui.unit.Dp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import androidx.compose.foundation.layout.Arrangement
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import androidx.compose.ui.draw.clip
import androidx.compose.material.icons.filled.Add
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ScheduleSend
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFilaDePastillas
import mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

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
 * tabular con el estado debajo en chip, y «Vence en 2 días» en ámbar cuando aplica. Secciones «Esta semana» y
 * «Antes». «Nueva» en la barra abre el flujo corto de borrador (cliente y partidas); el editor completo sigue en la computadora.
 */
@Composable
fun CotizacionesScreen(
    onAbrirCotizacion: (Long) -> Unit,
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

    LaunchedEffect(Unit) { vm.arrancar() }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    // «Nueva» como pastilla en la barra (la maqueta): la acción principal de la pantalla, siempre a la vista.
    if (onNueva != null || onArchivo != null) NxCabeceraAcciones {
        if (onArchivo != null) androidx.compose.material3.TextButton(onClick = onArchivo) { Text("Archivo") }
        if (onNueva != null) BotonNueva(onNueva)
    }

    val todas = state.datos.orEmpty()
    val visibles = remember(todas, filtro, consulta) { CotizacionesRules.aplicar(todas, filtro, consulta) }
    val conteos = remember(todas) { CotizacionesRules.conteos(todas) }
    val cifras = remember(todas) { CotizacionesRules.cifras(todas) }
    val hoy = remember { NxReloj.hoy() }
    val secciones = remember(visibles) { CotizacionesRules.porSemana(visibles) }
    val enPesos = remember(visibles) { CotizacionesRules.todasEnPesos(visibles) }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            if (state.hayDatos && todas.isNotEmpty()) {
                item(key = "cifras") { CifrasDeCotizaciones(cifras, enPesos) }
            }

            item(key = "filtros") {
                MoreFilaDePastillas(
                    CotizacionesRules.Filtro.entries.map { opcion ->
                        MorePastilla(
                            etiqueta = opcion.etiqueta,
                            conteo = conteos[opcion],
                            seleccionada = opcion == filtro,
                            onClick = { vm.cambiarFiltro(opcion) },
                        )
                    },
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
                // El buscador siempre a la vista (antes solo con más de 6): cliente, folio o quien la hizo.
                if (todas.isNotEmpty()) {
                    item(key = "buscar") {
                        NxSearchField(
                            value = consulta,
                            onValueChange = vm::buscar,
                            placeholder = "Cliente, folio o persona",
                        )
                    }
                }
                if (visibles.isEmpty()) {
                    item(key = "vacio") { VacioDeCotizaciones(todas.isEmpty(), esDireccion, consulta, filtro, vm) }
                } else {
                    secciones.forEach { (seccion, filas) ->
                        item(key = "seccion-${seccion.name}") {
                            NxGrupo(titulo = seccion.titulo) {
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

/**
 * «+ Nueva»: pastilla llena de la marca de 36 de alto (la medida de los controles de la barra) dentro de un área táctil de 48. Antes la pastilla
 * pintada medía 48-50 y era lo más grande de la cabecera, más que el título.
 */
@Composable
internal fun BotonNueva(onClick: () -> Unit) {
    val c = NxTheme.colors
    val forma = androidx.compose.foundation.shape.RoundedCornerShape(50)
    val fuente = remember { MutableInteractionSource() }
    Box(
        Modifier
            // 12 de margen a la derecha: la pastilla no se pega al borde de la pantalla.
            .padding(end = 12.dp)
            .heightIn(min = NxMedidas.Tactil)
            .nxPresion(fuente)
            .clip(forma)
            .clickable(
                interactionSource = fuente,
                indication = androidx.compose.material3.ripple(),
                role = androidx.compose.ui.semantics.Role.Button,
                onClickLabel = "Crear una cotización nueva",
                onClick = onClick,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Row(
            Modifier
                .height(36.dp)
                .clip(forma)
                .background(c.brand)
                .padding(start = 12.dp, end = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Icon(Icons.Filled.Add, contentDescription = null, tint = Color.White, modifier = Modifier.size(18.dp))
            Text("Nueva", style = MaterialTheme.typography.labelLarge, color = Color.White)
        }
    }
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

/** Una franja de dos cifras (22 en negrita, tabulares): lo que está en la mesa y lo que ya se ganó. «MXN» una sola vez. */
@Composable
internal fun CifrasDeCotizaciones(cifras: CotizacionesRules.Cifras, enPesos: Boolean) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        NxGrupo {
            Row(Modifier.fillMaxWidth().padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CifraSuelta(
                    etiqueta = "Por cerrar",
                    valor = Dinero.pesos(cifras.porCerrarCentavos),
                    pie = if (cifras.porCerrar == 1) "1 enviada" else "${cifras.porCerrar} enviadas",
                    modifier = Modifier.weight(1f),
                )
                CifraSuelta(
                    etiqueta = "Ganadas",
                    valor = Dinero.pesos(cifras.aprobadoCentavos),
                    pie = if (cifras.aprobadas == 1) "1 ganada" else "${cifras.aprobadas} ganadas",
                    modifier = Modifier.weight(1f),
                )
            }
        }
        if (enPesos) Text("Montos en MXN", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, modifier = Modifier.padding(start = 16.dp))
    }
}

@Composable
private fun CifraSuelta(etiqueta: String, valor: String, pie: String, modifier: Modifier = Modifier) {
    Column(
        modifier.semantics(mergeDescendants = true) { contentDescription = "$etiqueta: $valor, $pie" },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        Text(
            valor,
            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"),
            color = NxColors.Slate,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(pie, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
    }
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
    val contexto = CotizacionesRules.contextoTexto(cotizacion)
    val etiquetaEstado = CotizacionesRules.etiquetaEstado(cotizacion)
    val monto = CotizacionesRules.montoDeFila(cotizacion)
    val descripcion = buildString {
        append(CotizacionesRules.clienteTexto(cotizacion))
        append(", $monto, $etiquetaEstado")
        vigencia?.let { append(", $it") }
    }
    NxFila(
        principal = CotizacionesRules.clienteTexto(cotizacion),
        secundario = listOfNotNull(contexto, vigencia?.let { null }).joinToString(" · ").ifBlank { null },
        modifier = Modifier.semantics { contentDescription = descripcion },
        fin = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    monto,
                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                    color = NxColors.Slate,
                    maxLines = 1,
                )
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
                Text(
                    it,
                    style = MaterialTheme.typography.labelMedium,
                    color = vigenciaTono.fg(),
                )
            }
        },
    )
}
