package mx.nexara.mobile.nativeapp.ui.console.facturas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.FacturaDto
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoBody
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoDia
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

@Composable
internal fun NotaDeHoja(texto: String) = Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)

@Composable
internal fun ErrorDeHoja(texto: String?) {
    texto?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

/** Una pregunta con sus opciones a la vista: con una mano es más rápido que un menú. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun Opciones(titulo: String, opciones: List<Pair<String, String>>, elegida: String, conClave: Boolean = false, onElegir: (String) -> Unit) {
    Text(titulo, style = MaterialTheme.typography.labelLarge, color = NxColors.Fg2)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        opciones.forEach { (clave, texto) ->
            NxFilterPill(label = if (conClave) "$clave · $texto" else texto, count = null, selected = clave == elegida, onClick = { onElegir(clave) })
        }
    }
}

@Composable
internal fun HojaTimbrar(f: FacturaDto, state: FacturaDetalleUiState, onCerrar: () -> Unit, onTimbrar: () -> Unit) {
    val c = state.conexion
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (f.timbradoAtorado == true) "Retomar timbrado" else "¿Timbrar esta factura?",
        subtitulo = "${FacturasRules.folio(f)} · ${FacturasRules.pesos(f.totalAmount)}",
        etiquetaAccion = if (f.timbradoAtorado == true) "Retomar timbrado" else "Timbrar CFDI",
        accionCargando = state.ocupado,
        accionHabilitada = !FacturasRules.timbradoBloqueado(c),
        onAccion = onTimbrar,
        etiquetaCancelar = "Cancelar",
    ) {
        NotaDeHoja("Se emite a nombre de ${FacturasRules.quien(f)}. Ya timbrada no se edita: para corregirla hay que cancelarla ante el SAT.")
        if (c != null && c.estado == "conectado") NotaDeHoja(FacturasRules.textoDeTimbrado(c))
        if (state.ocupado) NotaDeHoja("Puede tardar hasta un minuto. No cierres la app.")
        ErrorDeHoja(state.errorAccion ?: c?.mensaje?.takeIf { c.estado != "conectado" })
    }
}

@Composable
internal fun HojaPagar(f: FacturaDto, state: FacturaDetalleUiState, vm: FacturaDetalleViewModel, onCerrar: () -> Unit) {
    val saldo = FacturasRules.saldo(f)
    var monto by rememberSaveable { mutableStateOf(Dinero.formatear(saldo).replace(",", "")) }
    var fecha by rememberSaveable { mutableStateOf(CoreActivityKinds.todayInMexico()) }
    var metodo by rememberSaveable { mutableStateOf("SPEI") }
    var referencia by rememberSaveable { mutableStateOf("") }
    var notas by rememberSaveable { mutableStateOf("") }
    var cuenta by rememberSaveable { mutableStateOf("") }
    val conComplemento = FacturasRules.esIngreso(f) && f.satPaymentMethod == "PPD" && FacturasRules.timbrada(f)
    var complemento by rememberSaveable { mutableStateOf(true) }
    LaunchedEffect(Unit) { vm.cargarCuentas() }

    val centavos = Dinero.parsearCentavos(monto) ?: 0L
    val errorMonto = when {
        centavos <= 0L -> "Escribe cuánto se pagó"
        centavos > saldo -> "Falta por pagar ${Dinero.pesos(saldo)}"
        else -> null
    }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Registrar pago",
        subtitulo = "Pendiente ${Dinero.pesos(saldo)}",
        abrirCompleta = true,
        etiquetaAccion = "Registrar pago",
        accionHabilitada = errorMonto == null,
        accionCargando = state.ocupado,
        onAccion = {
            vm.pagar(
                FacturaPagoBody(
                    amount = Dinero.aApi(centavos),
                    paymentDate = fecha,
                    method = metodo,
                    reference = referencia.trim().ifEmpty { null },
                    notes = notas.trim().ifEmpty { null },
                    bankAccountId = cuenta.toLongOrNull(),
                    stampComplement = complemento.takeIf { conComplemento },
                ),
                onCerrar,
            )
        },
        etiquetaCancelar = "Cancelar",
    ) {
        NxFormTextField(value = monto, onValueChange = { monto = Dinero.sanitizarEntrada(it) }, label = "Monto", error = errorMonto, keyboardType = KeyboardType.Decimal)
        CampoDia("Fecha del pago", fecha, { fecha = it }, Modifier.fillMaxWidth())
        Opciones("Cómo se pagó", FacturasRules.METODOS_DE_PAGO, metodo) { metodo = it }
        // Quien no ve bancos recibe la lista vacía: el campo no sale.
        if (state.cuentas.isNotEmpty()) {
            Opciones(
                "Cuenta (opcional)",
                state.cuentas.mapNotNull { c -> c.id?.let { it.toString() to listOfNotNull(c.name, c.bankName).distinct().joinToString(" · ") } },
                cuenta,
            ) { cuenta = if (cuenta == it) "" else it }
        }
        NxFormTextField(value = referencia, onValueChange = { referencia = it.take(100) }, label = "Referencia (opcional)")
        NxFormTextField(value = notas, onValueChange = { notas = it.take(500) }, label = "Notas (opcional)", singleLine = false, imeAction = ImeAction.Done)
        if (conComplemento) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Timbrar el complemento de pago", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
                Switch(checked = complemento, onCheckedChange = { complemento = it })
            }
        }
        ErrorDeHoja(state.errorAccion)
    }
}

@Composable
internal fun HojaEnviar(f: FacturaDto, pago: FacturaPagoDto?, state: FacturaDetalleUiState, vm: FacturaDetalleViewModel, onCerrar: () -> Unit) {
    var correo by rememberSaveable { mutableStateOf(f.emailSentTo?.takeIf(FacturasRules::correoValido) ?: f.correoSugerido.orEmpty()) }
    var copias by rememberSaveable { mutableStateOf("") }
    var mensaje by rememberSaveable { mutableStateOf("") }
    val copiaMala = FacturasRules.correos(copias).firstOrNull { !FacturasRules.correoValido(it) }
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (pago == null) "Enviar factura" else "Enviar complemento",
        subtitulo = "Van adjuntos el PDF y el XML",
        abrirCompleta = true,
        etiquetaAccion = "Enviar",
        accionHabilitada = FacturasRules.correoValido(correo) && copiaMala == null,
        accionCargando = state.ocupado,
        onAccion = { vm.enviar(pago?.id, correo, copias, mensaje, onCerrar) },
        etiquetaCancelar = "Cancelar",
    ) {
        NxFormTextField(
            value = correo,
            onValueChange = { correo = it },
            label = "Correo",
            keyboardType = KeyboardType.Email,
            error = "Revisa el correo".takeIf { correo.isNotBlank() && !FacturasRules.correoValido(correo) },
        )
        NxFormTextField(
            value = copias,
            onValueChange = { copias = it },
            label = "Con copia (opcional)",
            keyboardType = KeyboardType.Email,
            error = copiaMala?.let { "Revisa «$it»" },
        )
        NxFormTextField(value = mensaje, onValueChange = { mensaje = it.take(1000) }, label = "Mensaje (opcional)", singleLine = false, minLines = 3, imeAction = ImeAction.Default)
        ErrorDeHoja(state.errorAccion)
    }
}

@Composable
internal fun HojaCancelar(f: FacturaDto, pago: FacturaPagoDto?, state: FacturaDetalleUiState, vm: FacturaDetalleViewModel, onCerrar: () -> Unit) {
    var motivo by rememberSaveable { mutableStateOf("02") }
    var sustituto by rememberSaveable { mutableStateOf("") }
    val problema = FacturasRules.problemaDeCancelacion(motivo, sustituto)
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (pago == null) "Cancelar ante el SAT" else "Cancelar complemento",
        subtitulo = if (pago == null) FacturasRules.folio(f) else "Pago de ${FacturasRules.pesos(pago.amount)}",
        abrirCompleta = true,
        etiquetaAccion = if (pago == null) "Cancelar factura" else "Cancelar complemento",
        accionHabilitada = problema == null,
        accionCargando = state.ocupado,
        onAccion = { vm.cancelar(pago?.id, motivo, sustituto, onCerrar) },
        etiquetaCancelar = "Volver",
    ) {
        NotaDeHoja(
            if (pago == null) "No se puede deshacer. Si el SAT pide la aceptación del cliente, la factura sigue vigente hasta que conteste."
            else "No se puede deshacer. El pago sigue registrado y podrás timbrar otro complemento.",
        )
        Opciones("Motivo", FacturasRules.MOTIVOS, motivo, conClave = true) { motivo = it }
        if (motivo == "01") {
            NxFormTextField(
                value = sustituto,
                onValueChange = { sustituto = it },
                label = "Folio fiscal que la sustituye",
                error = problema?.takeIf { sustituto.isNotBlank() },
                imeAction = ImeAction.Done,
            )
            if (sustituto.isBlank()) NotaDeHoja("Primero timbra la factura correcta y pega aquí su folio fiscal.")
        }
        ErrorDeHoja(state.errorAccion)
    }
}

@Composable
internal fun HojaNotaDeCredito(f: FacturaDto, state: FacturaDetalleUiState, vm: FacturaDetalleViewModel, onCerrar: () -> Unit, onCreada: (Long) -> Unit) {
    var parcial by rememberSaveable { mutableStateOf("total") }
    var monto by rememberSaveable { mutableStateOf("") }
    var motivo by rememberSaveable { mutableStateOf("") }
    val total = FacturasRules.centavos(f.totalAmount)
    val centavos = Dinero.parsearCentavos(monto) ?: 0L
    val errorMonto = if (parcial == "parte" && monto.isNotBlank() && centavos > total) "La factura es de ${Dinero.pesos(total)}" else null
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Nota de crédito",
        subtitulo = FacturasRules.folio(f),
        abrirCompleta = true,
        etiquetaAccion = "Crear borrador",
        accionHabilitada = parcial == "total" || centavos in 1..total,
        accionCargando = state.ocupado,
        onAccion = { vm.acreditar(if (parcial == "total") null else Dinero.aApi(centavos), motivo, onCreada) },
        etiquetaCancelar = "Cancelar",
    ) {
        NotaDeHoja("Queda en borrador, relacionada con esta factura. Se aplica cuando la timbres.")
        Opciones("¿Por cuánto?", listOf("total" to "Toda la factura", "parte" to "Una parte"), parcial) { parcial = it }
        if (parcial == "parte") {
            NxFormTextField(
                value = monto,
                onValueChange = { monto = Dinero.sanitizarEntrada(it) },
                label = "Importe con IVA",
                error = errorMonto,
                keyboardType = KeyboardType.Decimal,
            )
        }
        NxFormTextField(value = motivo, onValueChange = { motivo = it.take(200) }, label = "Motivo (opcional)", imeAction = ImeAction.Done)
        ErrorDeHoja(state.errorAccion)
    }
}

@Composable
internal fun HojaEliminar(f: FacturaDto, state: FacturaDetalleUiState, onCerrar: () -> Unit, onEliminar: () -> Unit) = NxSheet(
    onDismiss = onCerrar,
    titulo = "¿Eliminar borrador?",
    subtitulo = FacturasRules.folio(f),
    etiquetaAccion = "Eliminar borrador",
    accionCargando = state.ocupado,
    onAccion = onEliminar,
    etiquetaCancelar = "Conservar",
) {
    NotaDeHoja("No se ha timbrado, así que no existe ante el SAT. No se puede recuperar.")
    ErrorDeHoja(state.errorAccion)
}

@Composable
internal fun HojaEximir(state: FacturaDetalleUiState, onCerrar: () -> Unit, onEximir: () -> Unit) = NxSheet(
    onDismiss = onCerrar,
    titulo = "¿Eximir el cotejo?",
    etiquetaAccion = "Eximir cotejo",
    accionCargando = state.ocupado,
    onAccion = onEximir,
    etiquetaCancelar = "Cancelar",
) {
    NotaDeHoja("Podrás pagar aunque la factura no cuadre con la orden de compra. Queda registrado que tú lo autorizaste.")
    ErrorDeHoja(state.errorAccion)
}

/** Un pago con su complemento: verlo, mandarlo, timbrarlo si falta o cancelarlo. */
@Composable
internal fun HojaDePago(
    f: FacturaDto,
    pago: FacturaPagoDto,
    edita: Boolean,
    state: FacturaDetalleUiState,
    vm: FacturaDetalleViewModel,
    onCerrar: () -> Unit,
    onHoja: (HojaDeFactura) -> Unit,
) {
    // Se relee tras cada acción: la hoja enseña el pago de ahora, no el de cuando se abrió.
    val p = f.payments.orEmpty().firstOrNull { it.id == pago.id } ?: pago
    val id = p.id
    val conComplemento = !p.cfdiPaymentUuid.isNullOrBlank()
    val falta = edita && FacturasRules.faltaComplemento(f, p)
    NxSheet(
        onDismiss = onCerrar,
        titulo = FacturasRules.pesos(p.amount),
        subtitulo = "${FacturasRules.fechaLarga(p.paymentDate)} · ${FacturasRules.metodoDePago(p.method)}",
        etiquetaAccion = if (falta) "Timbrar complemento" else null,
        accionHabilitada = !FacturasRules.timbradoBloqueado(state.conexion),
        accionCargando = state.ocupado,
        onAccion = if (falta && id != null) ({ vm.timbrarComplemento(id) }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        val datos = listOf("Referencia" to p.reference, "Notas" to p.notes, "Folio fiscal del complemento" to p.cfdiPaymentUuid).filter { !it.second.isNullOrBlank() }
        if (datos.isNotEmpty()) NxGrupo(color = NxColors.Surface) {
            datos.forEachIndexed { i, (que, valor) -> NxFila(principal = que, secundario = valor, negrita = false, separador = i < datos.lastIndex) }
        }
        if (falta) NotaDeHoja("Esta factura es a parcialidades: cada pago lleva su complemento ante el SAT.")
        if (conComplemento && id != null) {
            val acciones: List<Pair<String, () -> Unit>> = buildList {
                add("Ver PDF" to { vm.abrir("pdf", id) })
                add("Ver XML" to { vm.abrir("xml", id) })
                if (edita) {
                    add("Enviar al cliente" to { onHoja(HojaDeFactura.Enviar(p)) })
                    add("Cancelar complemento" to { onHoja(HojaDeFactura.Cancelar(p)) })
                }
            }
            NxGrupo(color = NxColors.Surface) {
                acciones.forEachIndexed { i, (texto, hacer) ->
                    NxFila(principal = texto, onClick = { if (!state.ocupado && !state.bajando) hacer() }, negrita = false, separador = i < acciones.lastIndex)
                }
            }
        }
        ErrorDeHoja(state.errorAccion)
    }
}
