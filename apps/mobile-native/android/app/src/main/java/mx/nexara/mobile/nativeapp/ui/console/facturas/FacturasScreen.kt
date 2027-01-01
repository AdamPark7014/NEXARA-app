package mx.nexara.mobile.nativeapp.ui.console.facturas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.lazy.LazyColumn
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
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.FacturaDto
import mx.nexara.mobile.nativeapp.data.api.FacturasResumenDto
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.EsqueletoDeCotizaciones
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto

/**
 * Facturación (`/erp/invoicing`) en el teléfono: cuánto falta por cobrar, qué falta por timbrar y cada factura a un toque.
 * Las cifras las suma el servidor sobre todas; los filtros y la búsqueda trabajan sobre las que ya se cargaron.
 */
@Composable
fun FacturasScreen(
    onAbrir: (Long) -> Unit,
    onNueva: () -> Unit,
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
    vm: FacturasViewModel = viewModel(),
) {
    val context = LocalContext.current
    val sesion = remember(context) { AuthRepository(context).loadSession() }
    val puedeFacturar = PorRol.puedeFacturar(sesion)
    val state by vm.state.collectAsState()

    LaunchedEffect(Unit) { vm.arrancar() }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    if (puedeFacturar) NxCabeceraAcciones {
        IconButton(onClick = onNueva) { Icon(Icons.Filled.Add, contentDescription = "Nueva factura", tint = NxTheme.colors.brandText) }
    }

    val todas = state.facturas
    // Sin facturas no hay qué elegir: en tableta la pantalla usa todo el ancho.
    NxSoloLista(todas?.isEmpty() == true)
    val visibles = remember(todas, state.filtro, state.consulta) { FacturasRules.aplicar(todas.orEmpty(), state.filtro, state.consulta) }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
        ) {
            item(key = "encabezado") {
                NxEncabezadoDeModulo(
                    cifras = state.resumen?.let(::cifrasDeFacturas).orEmpty(),
                    // La cifra enseña de qué facturas sale; otro toque vuelve a todas.
                    onCifra = { clave ->
                        val suyo = when {
                            clave.startsWith("por-cobrar") -> FacturasRules.Filtro.POR_COBRAR
                            clave == "vencido" -> FacturasRules.Filtro.VENCIDAS
                            clave == "cobrado" -> FacturasRules.Filtro.PAGADAS
                            else -> FacturasRules.Filtro.TODAS
                        }
                        vm.filtrar(if (state.filtro == suyo) FacturasRules.Filtro.TODAS else suyo)
                    },
                    pastillas = FacturasRules.Filtro.entries.map { f ->
                        NxPastilla(
                            etiqueta = f.etiqueta,
                            // Con más páginas en el servidor, contar las cargadas engañaría.
                            conteo = if (state.hayMas) null else todas?.count { FacturasRules.cumple(it, f) },
                            seleccionada = f == state.filtro,
                            onClick = { vm.filtrar(f) },
                        )
                    },
                    consulta = state.consulta.takeIf { !todas.isNullOrEmpty() },
                    onConsulta = vm::buscar,
                    placeholderBusqueda = "Folio, cliente, RFC o UUID",
                )
            }

            state.aviso?.let { item(key = "aviso") { MoreAvisoDesactualizado(it, onCerrar = vm::descartarAviso) } }

            state.timbrado.conexion?.let { c ->
                item(key = "timbrado") {
                    AvisoDeTimbrado(state.timbrado, puedeCrearSeries = PorRol.puedeCrearSeriesDeFactura(sesion) && c.puedeCrearSeries == true, vm)
                }
            }

            if (state.cargando && todas == null) item(key = "esqueleto") { EsqueletoDeCotizaciones() }
            state.error?.takeIf { todas == null }?.let { item(key = "error") { NxErrorBlock(it, onRetry = vm::reintentar) } }

            if (todas != null) {
                if (visibles.isEmpty()) {
                    item(key = "vacio") { VacioDeFacturas(todas.isEmpty(), state, puedeFacturar, onNueva, vm) }
                } else {
                    item(key = "lista") {
                        NxGrupo {
                            mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero(visibles.firstOrNull()?.id, abrir = onAbrir)
                            visibles.forEachIndexed { i, f ->
                                FilaDeFactura(f, separador = i < visibles.lastIndex, onAbrir = { f.id?.let(onAbrir) })
                            }
                        }
                    }
                }
                if (state.hayMas) {
                    item(key = "mas") {
                        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                            Text("${todas.size} de ${state.total} facturas cargadas", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                            NxTextButton(if (state.cargandoMas) "Cargando…" else "Cargar más", onClick = vm::cargarMas, enabled = !state.cargandoMas)
                        }
                    }
                }
            }
        }
    }
}

internal fun cifrasDeFacturas(r: FacturasResumenDto): List<NxMetric> = listOfNotNull(
    // Lo vencido va primero y en rojo: es lo que hay que reclamar hoy. En cero no se pinta. Si es todo lo que se debe, una sola cifra lo dice.
    NxMetric("vencido", if (FacturasRules.todoVencido(r)) "Por cobrar, ya vencido" else "Vencido", FacturasRules.pesos(r.vencido), color = 0xFFDC2626),
    NxMetric("por-cobrar", "Por cobrar", FacturasRules.pesos(r.porCobrar)).takeUnless { FacturasRules.todoVencido(r) },
    NxMetric("facturado", "Facturado en total", FacturasRules.pesos(r.facturado)),
    NxMetric("cobrado", "Cobrado", FacturasRules.pesos(r.cobrado)),
) + r.otrasMonedas.orEmpty().map { NxMetric("por-cobrar-${it.moneda}", "Por cobrar · ${it.moneda}", FacturasRules.pesos(it.porCobrar)) }

/** Si se puede timbrar o no, dicho antes de intentarlo. Conectado en producción no dice nada: no hay de qué avisar. */
@Composable
private fun AvisoDeTimbrado(t: TimbradoUiState, puedeCrearSeries: Boolean, vm: FacturasViewModel) {
    val c = t.conexion ?: return
    if (c.estado == "conectado") {
        if (c.proveedor == "mock" || c.ambiente == "pruebas") {
            Text(FacturasRules.textoDeTimbrado(c), style = MaterialTheme.typography.titleSmall, color = NxColors.WarningText)
        }
        return
    }
    MoreTarjeta {
        Text(
            if (FacturasRules.timbradoBloqueado(c)) "Por ahora no se puede timbrar" else "El servicio de timbrado no contesta",
            style = MaterialTheme.typography.titleSmall,
            color = NxColors.WarningText,
        )
        c.mensaje?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2) }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxTextButton(if (t.revisando) "Revisando…" else "Revisar otra vez", onClick = { vm.revisarTimbrado(forzar = true) }, enabled = !t.revisando)
            if (puedeCrearSeries && !c.seriesFaltantes.isNullOrEmpty()) {
                NxTextButton("Crear series", onClick = vm::crearSeries, enabled = !t.revisando)
            }
        }
    }
}

@Composable
private fun VacioDeFacturas(sinRegistros: Boolean, state: FacturasUiState, puedeFacturar: Boolean, onNueva: () -> Unit, vm: FacturasViewModel) {
    when {
        sinRegistros -> NxEmptyState(
            title = "Sin facturas",
            subtitle = if (puedeFacturar) "Crea la primera: queda en borrador hasta que la timbres." else "Todavía no hay ninguna.",
            actionLabel = if (puedeFacturar) "Nueva factura" else null,
            onAction = if (puedeFacturar) onNueva else null,
            icon = IconosModulo.Facturas,
        )
        state.consulta.isNotBlank() -> NxEmptyState(
            title = "Sin coincidencias",
            subtitle = if (state.hayMas) "Ninguna de las cargadas coincide con «${state.consulta}». Carga más para seguir buscando."
            else "Ninguna factura coincide con «${state.consulta}».",
            actionLabel = "Limpiar búsqueda",
            onAction = { vm.buscar("") },
            icon = IconosModulo.Facturas,
        )
        else -> NxEmptyState(
            title = "Nada en «${state.filtro.etiqueta.lowercase()}»",
            subtitle = "No hay facturas en este filtro.",
            actionLabel = "Ver todas",
            onAction = { vm.filtrar(FacturasRules.Filtro.TODAS) },
            icon = IconosModulo.Facturas,
        )
    }
}

@Composable
internal fun FilaDeFactura(f: FacturaDto, separador: Boolean, onAbrir: () -> Unit) {
    val (texto, tono) = FacturasRules.estadoDeFila(f)
    val monto = FacturasRules.importe(f)
    val detalle = FacturasRules.secundario(f)
    NxFila(
        principal = FacturasRules.quien(f),
        secundario = detalle,
        modifier = Modifier.nxRenglonAbierto(f.id).semantics { contentDescription = "${FacturasRules.quien(f)}, $detalle, $monto, $texto" },
        fin = {
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                NxDineroText(monto, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                NxStatusChip(texto, tono)
            }
        },
        onClick = onAbrir,
        separador = separador,
        flecha = false,
    )
}
