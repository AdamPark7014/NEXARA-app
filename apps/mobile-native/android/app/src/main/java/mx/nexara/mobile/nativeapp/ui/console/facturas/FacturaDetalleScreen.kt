package mx.nexara.mobile.nativeapp.ui.console.facturas

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.FacturaDto
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoDto
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoHecho
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/** Lo que está abierto encima de la ficha. */
internal sealed interface HojaDeFactura {
    data object Timbrar : HojaDeFactura
    data object Pagar : HojaDeFactura
    data object Acreditar : HojaDeFactura
    data object Eliminar : HojaDeFactura
    data object Eximir : HojaDeFactura
    /** Con pago, su complemento; sin él, la factura. */
    data class Enviar(val pago: FacturaPagoDto?) : HojaDeFactura
    data class Cancelar(val pago: FacturaPagoDto?) : HojaDeFactura
    data class Pago(val pago: FacturaPagoDto) : HojaDeFactura
}

/** Una factura por dentro: cómo está ante el SAT, cuánto falta cobrar y todo lo que se le puede hacer. */
@Composable
fun FacturaDetalleScreen(
    facturaId: Long,
    onEditar: (Long) -> Unit,
    /** Abre otra factura (la nota de crédito recién creada). */
    onAbrirOtra: (Long) -> Unit,
    /** Algo cambió: la lista se relee al volver. */
    onCambio: () -> Unit,
    onEliminada: () -> Unit,
    recargar: Boolean = false,
    onRecargaConsumida: () -> Unit = {},
    vm: FacturaDetalleViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    val edita = remember(context) { PorRol.puedeFacturar(AuthRepository(context).loadSession()) }
    val snackbar = rememberNxSnackbarHostState()
    val alcance = rememberCoroutineScope()
    var hoja by remember(facturaId) { mutableStateOf<HojaDeFactura?>(null) }

    LaunchedEffect(facturaId) { vm.cargar(facturaId) }
    LaunchedEffect(recargar) {
        if (recargar) {
            vm.refrescar()
            onRecargaConsumida()
        }
    }
    LaunchedEffect(state.hecho) {
        val hecho = state.hecho ?: return@LaunchedEffect
        vm.limpiarHecho()
        onCambio()
        // En el ámbito de la pantalla: limpiar cambia la clave y cortaría el aviso.
        alcance.launch { snackbar.showSnackbar(hecho) }
    }

    fun abrir(nueva: HojaDeFactura) {
        vm.limpiarError()
        hoja = nueva
    }
    val cerrar = {
        hoja = null
        vm.limpiarError()
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        val densidad = LocalDensity.current
        var alturaDock by remember { mutableStateOf(0.dp) }
        val f = state.factura
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 16.dp + alturaDock),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.avisoRefresco?.let { item(key = "aviso") { MoreAvisoDesactualizado(it, onCerrar = vm::descartarAviso) } }
            // Lo que falló sin hoja abierta (un PDF, consultar al SAT) se dice aquí.
            state.errorAccion?.takeIf { hoja == null }?.let { item(key = "error-accion") { MoreAvisoHecho(it, fallo = true, onCerrar = vm::limpiarError) } }
            if (state.cargando && f == null) item(key = "esqueleto") { NxSkeletonList(itemCount = 3, itemHeight = 140.dp) }
            state.error?.takeIf { f == null }?.let { item(key = "error") { NxErrorBlock(it, onRetry = { vm.cargar(facturaId) }) } }

            if (f != null) {
                item(key = "cabeza") { CabezaDeFactura(f) }
                avisosDeFactura(f, edita, state, vm, onEximir = { abrir(HojaDeFactura.Eximir) })
                conceptosDeFactura(f)
                pagosDeFactura(f) { abrir(HojaDeFactura.Pago(it)) }
                datosDeFactura(f, state.estatusSat)
                accionesDeFactura(f, edita, state.ocupado, vm, onEditar = { onEditar(facturaId) }, onHoja = ::abrir)
            }
        }

        if (f != null) {
            DockDeFactura(
                f = f,
                edita = edita,
                state = state,
                onPrincipal = {
                    abrir(
                        when (it) {
                            PrincipalDeFactura.TIMBRAR, PrincipalDeFactura.RETOMAR -> HojaDeFactura.Timbrar
                            PrincipalDeFactura.PAGAR -> HojaDeFactura.Pagar
                            PrincipalDeFactura.ENVIAR -> HojaDeFactura.Enviar(null)
                        },
                    )
                },
                onCompletar = { onEditar(facturaId) },
                onDocumento = { vm.abrir(it) },
                modifier = Modifier.align(Alignment.BottomCenter).onSizeChanged { alturaDock = with(densidad) { it.height.toDp() } },
            )
        }
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp + alturaDock))
    }

    val abierta = state.factura
    val actual = hoja
    if (abierta != null && actual != null) {
        when (actual) {
            HojaDeFactura.Timbrar -> HojaTimbrar(abierta, state, cerrar) { vm.timbrar(cerrar) }
            HojaDeFactura.Pagar -> HojaPagar(abierta, state, vm, cerrar)
            HojaDeFactura.Acreditar -> HojaNotaDeCredito(abierta, state, vm, cerrar, onCreada = { cerrar(); onAbrirOtra(it) })
            HojaDeFactura.Eliminar -> HojaEliminar(abierta, state, cerrar) { vm.eliminar { hoja = null; onEliminada() } }
            HojaDeFactura.Eximir -> HojaEximir(state, cerrar) { vm.eximirCotejo(cerrar) }
            is HojaDeFactura.Enviar -> HojaEnviar(abierta, actual.pago, state, vm, cerrar)
            is HojaDeFactura.Cancelar -> HojaCancelar(abierta, actual.pago, state, vm, cerrar)
            is HojaDeFactura.Pago -> HojaDePago(abierta, actual.pago, edita, state, vm, cerrar, onHoja = ::abrir)
        }
    }

    state.documento?.let { DocumentoDialog(archivo = it.archivo, titulo = it.titulo, mime = it.mime, onClose = vm::cerrarDocumento) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CabezaDeFactura(f: FacturaDto) {
    MoreTarjeta {
        Text(FacturasRules.quien(f), style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
        Text(
            listOf(FacturasRules.folio(f), FacturasRules.tipo(f), FacturasRules.fechaLarga(f.issueDate)).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
        )
        val estados = buildList {
            if (FacturasRules.esIngreso(f)) add(FacturasRules.estadoFiscal(f))
            val comercial = FacturasRules.estadoComercial(f)
            if (none { it.first == comercial.first }) add(comercial)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            estados.forEach { (texto, tono) -> NxStatusChip(texto, tono) }
        }
        if (!FacturasRules.esNota(f) && !FacturasRules.cancelada(f) && FacturasRules.centavos(f.paidAmount) > 0) {
            Text(
                "Pagado ${FacturasRules.pesos(f.paidAmount)} · Pendiente ${Dinero.pesos(FacturasRules.saldo(f))}",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
        }
        if (!f.dueDate.isNullOrBlank() && FacturasRules.saldo(f) > 0 && !FacturasRules.esNota(f) && !FacturasRules.cancelada(f)) {
            Text(
                (if (f.vencida == true) "Venció el " else "Vence el ") + FacturasRules.fechaLarga(f.dueDate),
                style = MaterialTheme.typography.bodyMedium,
                color = if (f.vencida == true) NxColors.DangerText else NxColors.Muted,
            )
        }
        if (!f.emailSentAt.isNullOrBlank()) {
            Text("Enviada el ${FacturasRules.fecha(f.emailSentAt)} a ${f.emailSentTo.orEmpty()}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}

@Composable
private fun AvisoDeFicha(titulo: String, texto: String, acciones: @Composable () -> Unit = {}) {
    MoreTarjeta {
        Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.WarningText)
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) { acciones() }
    }
}

private fun LazyListScope.avisosDeFactura(f: FacturaDto, edita: Boolean, state: FacturaDetalleUiState, vm: FacturaDetalleViewModel, onEximir: () -> Unit) {
    if (f.timbradoAtorado == true) item(key = "atorado") {
        AvisoDeFicha("Timbrado a medias", "El timbrado se quedó a medias. Al retomarlo se busca primero si ya se emitió, así que no se duplica.")
    }
    if (FacturasRules.cancelacionEnEspera(f)) item(key = "cancelacion") {
        AvisoDeFicha(
            "Cancelación en espera",
            "Se pidió cancelar el ${FacturasRules.fechaLarga(f.cancelRequestedAt)} y el cliente todavía no acepta. La factura sigue vigente.",
        ) { if (edita) NxTextButton(if (state.ocupado) "Revisando…" else "Revisar respuesta", onClick = vm::revisarCancelacion, enabled = !state.ocupado) }
    }
    if (FacturasRules.cotejoPendiente(f)) item(key = "cotejo") {
        AvisoDeFicha(
            "No cuadra con la orden de compra",
            f.matchNotes?.takeIf { it.isNotBlank() } ?: "Hasta que el cotejo cuadre o se exima no se puede registrar el pago.",
        ) {
            if (edita) {
                NxTextButton("Reevaluar", onClick = vm::cotejar, enabled = !state.ocupado)
                NxTextButton("Eximir cotejo", onClick = onEximir, enabled = !state.ocupado)
            }
        }
    }
    val falta = FacturasRules.faltaParaTimbrar(f)
    if (edita && falta != null) item(key = "falta") {
        AvisoDeFicha("Todavía no se puede timbrar", falta)
    }
    val c = state.conexion
    if (edita && FacturasRules.puedeTimbrar(f) && FacturasRules.timbradoBloqueado(c)) item(key = "pac") {
        AvisoDeFicha("Por ahora no se puede timbrar", c?.mensaje ?: "El servicio de timbrado no está listo.")
    }
}

private fun LazyListScope.conceptosDeFactura(f: FacturaDto) {
    val conceptos = f.items ?: return
    // Un total sin renglones parecía un error de la pantalla: se dice que así se capturó.
    if (conceptos.isEmpty()) {
        item(key = "conceptos") {
            NxGrupo(titulo = "Conceptos") {
                NxFila(
                    principal = "Un concepto sin descripción",
                    secundario = if (FacturasRules.puedeEditar(f) && FacturasRules.puedeTimbrar(f)) "Di qué se vendió en «Completar datos» para poder timbrarla." else null,
                    negrita = false,
                    separador = false,
                )
            }
        }
        return
    }
    item(key = "conceptos") {
        NxGrupo(titulo = "Conceptos") {
            conceptos.forEachIndexed { i, c ->
                val x = FacturasRules.conceptosDe(listOf(c)).first()
                NxFila(
                    principal = c.description.orEmpty(),
                    secundario = "${x.cantidad} × ${FacturasRules.pesos(c.unitPrice)} · IVA ${x.iva} %",
                    fin = {
                        NxDineroText(
                            c.subtotal?.let(FacturasRules::pesos) ?: Dinero.pesos(FacturasRules.importe(x)),
                            style = MaterialTheme.typography.titleSmall,
                            color = NxColors.Slate,
                        )
                    },
                    separador = i < conceptos.lastIndex,
                )
            }
        }
    }
}

private fun LazyListScope.pagosDeFactura(f: FacturaDto, onPago: (FacturaPagoDto) -> Unit) {
    val pagos = f.payments.orEmpty()
    if (pagos.isEmpty()) return
    item(key = "pagos") {
        NxGrupo(titulo = "Pagos") {
            pagos.forEachIndexed { i, p ->
                NxFila(
                    principal = FacturasRules.pesos(p.amount),
                    secundario = listOfNotNull(
                        FacturasRules.fecha(p.paymentDate),
                        FacturasRules.metodoDePago(p.method),
                        if (FacturasRules.faltaComplemento(f, p)) "falta el complemento" else if (!p.cfdiPaymentUuid.isNullOrBlank()) "con complemento" else null,
                    ).joinToString(" · "),
                    onClick = { onPago(p) },
                    separador = i < pagos.lastIndex,
                )
            }
        }
    }
}

private fun LazyListScope.datosDeFactura(f: FacturaDto, estatusSat: String?) {
    val datos = listOf(
        "RFC" to f.receptorRfc,
        "Código postal" to f.receptorZipCode,
        "Régimen" to f.receptorRegime?.removePrefix("R"),
        "Uso de CFDI" to f.cfdiUsage?.let { u -> FacturasRules.USOS.firstOrNull { it.first == u }?.let { "$u · ${it.second}" } ?: u },
        "Método de pago" to f.satPaymentMethod?.let { m -> FacturasRules.METODOS_SAT.firstOrNull { it.first == m }?.let { "$m · ${it.second}" } ?: m },
        "Folio fiscal" to f.cfdiUuid,
        "Estado en el SAT" to estatusSat,
    ).filter { !it.second.isNullOrBlank() }
    if (datos.isEmpty()) return
    item(key = "datos") {
        NxGrupo(titulo = "Datos fiscales") {
            datos.forEachIndexed { i, (que, valor) -> NxFila(principal = que, secundario = valor, negrita = false, separador = i < datos.lastIndex) }
        }
    }
}

private fun LazyListScope.accionesDeFactura(
    f: FacturaDto,
    edita: Boolean,
    ocupado: Boolean,
    vm: FacturaDetalleViewModel,
    onEditar: () -> Unit,
    onHoja: (HojaDeFactura) -> Unit,
) {
    val principal = principalDe(f, edita)
    val acciones: List<Pair<String, () -> Unit>> = buildList {
        if (edita && FacturasRules.puedeEditar(f)) add("Editar borrador" to onEditar)
        if (edita && FacturasRules.puedeEnviar(f) && principal != PrincipalDeFactura.ENVIAR) add("Enviar otra vez" to { onHoja(HojaDeFactura.Enviar(null)) })
        if (edita && FacturasRules.puedePagar(f) && principal != PrincipalDeFactura.PAGAR) add("Registrar pago" to { onHoja(HojaDeFactura.Pagar) })
        if (edita && FacturasRules.puedeAcreditar(f)) add("Crear nota de crédito" to { onHoja(HojaDeFactura.Acreditar) })
        if (FacturasRules.timbrada(f)) add("Consultar en el SAT" to vm::consultarSat)
        if (edita && FacturasRules.puedeCancelar(f)) add("Cancelar ante el SAT" to { onHoja(HojaDeFactura.Cancelar(null)) })
        if (edita && FacturasRules.puedeEliminar(f)) add("Eliminar borrador" to { onHoja(HojaDeFactura.Eliminar) })
    }
    if (acciones.isEmpty()) return
    item(key = "acciones") {
        NxGrupo(titulo = "Acciones") {
            acciones.forEachIndexed { i, (texto, hacer) ->
                NxFila(principal = texto, onClick = { if (!ocupado) hacer() }, negrita = false, separador = i < acciones.lastIndex)
            }
        }
    }
}

@Composable
private fun DockDeFactura(
    f: FacturaDto,
    edita: Boolean,
    state: FacturaDetalleUiState,
    onPrincipal: (PrincipalDeFactura) -> Unit,
    onCompletar: () -> Unit,
    onDocumento: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var menu by remember { mutableStateOf(false) }
    val principal = principalDe(f, edita)
    val moneda = f.currency?.trim()?.uppercase()?.takeIf { it.isNotEmpty() && it != "MXN" }
    Column(modifier.fillMaxWidth().background(NxColors.Card)) {
        HorizontalDivider(color = NxColors.Border)
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(start = 16.dp, end = 16.dp, top = 6.dp, bottom = 12.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(if (FacturasRules.esNota(f)) "A favor del cliente" else "Total", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                Spacer(Modifier.width(8.dp))
                NxDineroText(
                    FacturasRules.pesos(f.totalAmount) + (moneda?.let { " $it" } ?: ""),
                    style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                    color = NxColors.Slate,
                    modifier = Modifier.weight(1f),
                )
                if (f.tienePdf == true || f.tieneXml == true) Box {
                    NxTextButton(if (state.bajando) "Bajando…" else "PDF y XML", onClick = { menu = true }, enabled = !state.bajando, icon = Icons.Default.PictureAsPdf)
                    DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                        if (f.tienePdf == true) DropdownMenuItem(text = { Text("Ver PDF") }, onClick = { menu = false; onDocumento("pdf") })
                        if (f.tieneXml == true) DropdownMenuItem(text = { Text("Ver XML") }, onClick = { menu = false; onDocumento("xml") })
                    }
                }
            }
            if (principal != null) {
                val timbra = principal == PrincipalDeFactura.TIMBRAR || principal == PrincipalDeFactura.RETOMAR
                // Si faltan datos, el botón grande lleva a ponerlos: antes era un «Timbrar» apagado y el paso real, un enlace chico.
                val completa = timbra && FacturasRules.faltaParaTimbrar(f) != null && FacturasRules.puedeEditar(f)
                NxPrimaryButton(
                    text = if (completa) "Completar datos" else principal.etiqueta,
                    onClick = { if (completa) onCompletar() else onPrincipal(principal) },
                    enabled = !state.ocupado && !(timbra && !completa && (FacturasRules.timbradoBloqueado(state.conexion) || FacturasRules.faltaParaTimbrar(f) != null)),
                    loading = state.ocupado,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                )
            }
        }
    }
}
