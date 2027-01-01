package mx.nexara.mobile.nativeapp.ui.console.facturas

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.ui.console.facturas.FacturasRules.Concepto
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoDia
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

private const val A_LA_VISTA = 40

/** Una factura nueva (o un borrador que se corrige). Guardar deja un borrador: timbrar es otro paso, en su ficha. */
@Composable
fun NuevaFacturaScreen(
    editarId: Long? = null,
    onGuardada: (Long) -> Unit,
    onSalir: () -> Unit,
    vm: NuevaFacturaViewModel = viewModel(),
) {
    val s by vm.state.collectAsState()
    var eligiendo by rememberSaveable { mutableStateOf(false) }
    var concepto by remember { mutableStateOf<Concepto?>(null) }
    var confirmaSalir by rememberSaveable { mutableStateOf(false) }
    var ajustes by rememberSaveable { mutableStateOf(editarId != null) }

    LaunchedEffect(Unit) { vm.arrancar(editarId) }

    val b = s.borrador
    val falta = FacturasRules.falta(b)
    val abierto = !s.cargando && s.errorCarga == null
    NxSheet(
        onDismiss = { if (!s.guardando) { if (s.hayCambios) confirmaSalir = true else onSalir() } },
        titulo = if (editarId == null) "Nueva factura" else "Editar factura",
        protegida = s.hayCambios || s.guardando,
        etiquetaCancelar = "Cancelar",
        pie = if (!abierto) null else ({
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(if (b.moneda == "MXN") "Total con IVA" else "Total con IVA · ${b.moneda}", style = MaterialTheme.typography.titleSmall, color = NxColors.Fg2, modifier = Modifier.weight(1f))
                NxDineroText(Dinero.pesos(FacturasRules.total(b.conceptos)), style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
            }
            (falta ?: FacturasRules.faltaDespues(b))?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
            ErrorDeHoja(s.error)
            NxPrimaryButton(
                text = if (editarId == null) "Guardar borrador" else "Guardar cambios",
                onClick = { vm.guardar(onGuardada) },
                enabled = falta == null,
                loading = s.guardando,
            )
        }),
    ) {
        val errorCarga = s.errorCarga
        if (errorCarga != null) {
            NxErrorBlock(errorCarga, onRetry = vm::abrirBorrador)
        } else if (s.cargando) {
            NxSkeletonList(itemCount = 4, itemHeight = 96.dp)
        } else {
            if (editarId == null) {
                NxSegmented(
                    options = listOf("La emitimos", "La recibimos"),
                    selectedIndex = if (b.ingreso) 0 else 1,
                    onSelect = { i -> vm.cambiar { if (it.ingreso == (i == 0)) it else it.copy(ingreso = i == 0, contraparteId = null, nombre = "", rfc = "") } },
                )
                NxGrupo {
                    NxFila(
                        principal = if (b.ingreso) "Elegir cliente" else "Elegir proveedor",
                        secundario = if (b.ingreso) "Rellena los datos de su constancia" else "Rellena su nombre y RFC",
                        onClick = { eligiendo = true },
                        separador = false,
                    )
                }
            }
            NxFormTextField(
                value = b.nombre,
                onValueChange = { t -> vm.cambiar { it.copy(nombre = t.take(254)) } },
                label = if (b.ingreso) "Razón social del cliente" else "Nombre del proveedor",
            )
            var tuvoFoco by remember { mutableStateOf(false) }
            NxFormTextField(
                value = b.rfc,
                onValueChange = { t -> vm.cambiar { it.copy(rfc = t.uppercase().filterNot(Char::isWhitespace).take(13)) } },
                label = "RFC",
                error = s.rfc?.takeIf { !s.rfcValido },
                modifier = Modifier.fillMaxWidth().onFocusChanged {
                    if (tuvoFoco && !it.isFocused) vm.validarRfc()
                    tuvoFoco = it.isFocused
                },
            )
            NxFormTextField(
                value = b.cp,
                onValueChange = { t -> vm.cambiar { it.copy(cp = t.filter(Char::isDigit).take(5)) } },
                label = "Código postal fiscal",
                keyboardType = KeyboardType.Number,
                imeAction = ImeAction.Done,
            )

            NxGrupo(titulo = "Conceptos") {
                b.conceptos.forEach { c ->
                    NxFila(
                        principal = c.descripcion.ifBlank { "Falta la descripción" },
                        colorPrincipal = if (c.descripcion.isBlank()) NxColors.WarningText else NxColors.Slate,
                        secundario = "${c.cantidad} × ${Dinero.pesos(FacturasRules.importe(c.copy(cantidad = "1")))} · IVA ${c.iva} %",
                        fin = { NxDineroText(Dinero.pesos(FacturasRules.importe(c)), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate) },
                        onClick = { concepto = c },
                    )
                }
                NxFila(
                    principal = if (b.conceptos.isEmpty()) "Agregar concepto" else "Agregar otro",
                    onClick = { concepto = Concepto(clave = (b.conceptos.maxOfOrNull { it.clave } ?: 0L) + 1L) },
                    separador = false,
                )
            }

            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CampoDia("Emisión", b.emision, { d -> vm.cambiar { it.copy(emision = d) } }, Modifier.weight(1f))
                CampoDia("Vence", b.vencimiento, { d -> vm.cambiar { it.copy(vencimiento = d) } }, Modifier.weight(1f))
            }
            if (b.moneda != "MXN") {
                NxFormTextField(
                    value = b.tipoCambio,
                    onValueChange = { t -> vm.cambiar { it.copy(tipoCambio = decimal(t)) } },
                    label = "Tipo de cambio del DOF (pesos por ${b.moneda})",
                    keyboardType = KeyboardType.Decimal,
                    imeAction = ImeAction.Done,
                )
            }
            Opciones("Cómo se paga", FacturasRules.METODOS_SAT, b.metodo) { m -> vm.cambiar { it.copy(metodo = m) } }
            FacturasRules.avisoDePue(b.metodo, b.emision, b.vencimiento)?.let { NotaDeHoja(it) }
            if (b.metodo == "PUE") {
                Opciones("Forma de pago", FacturasRules.FORMAS_SAT, b.forma) { f -> vm.cambiar { it.copy(forma = f) } }
            } else {
                NotaDeHoja("Cada pago que registres llevará su complemento ante el SAT.")
            }
            if (ajustes) {
                Opciones("Uso de CFDI", FacturasRules.USOS, b.uso, conClave = true) { u -> vm.cambiar { it.copy(uso = u) } }
                NxFormTextField(
                    value = b.regimen,
                    onValueChange = { t -> vm.cambiar { it.copy(regimen = t.filter(Char::isDigit).take(3)) } },
                    label = "Clave de régimen fiscal",
                    keyboardType = KeyboardType.Number,
                    imeAction = ImeAction.Done,
                )
            } else {
                NxTextButton("Uso ${b.uso} y régimen ${b.regimen}: cambiar", onClick = { ajustes = true })
            }
            s.emisor?.emisorName?.takeIf { b.ingreso }?.let {
                Text("Emite $it · ${s.emisor?.emisorRfc.orEmpty()}", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
        }
    }

    if (eligiendo) HojaContraparte(s, vm) { eligiendo = false }
    concepto?.let { c ->
        HojaConcepto(
            inicial = c,
            nuevo = s.borrador.conceptos.none { it.clave == c.clave },
            onCerrar = { concepto = null },
            onListo = { vm.guardarConcepto(it); concepto = null },
            onQuitar = { vm.quitarConcepto(c.clave); concepto = null },
        )
    }
    if (confirmaSalir) {
        AlertDialog(
            onDismissRequest = { confirmaSalir = false },
            title = { Text(if (editarId != null) "¿Descartar los cambios?" else "¿Descartar la factura?") },
            text = { Text("Lo que capturaste no se ha guardado.") },
            confirmButton = { TextButton(onClick = { confirmaSalir = false; onSalir() }) { Text("Descartar", color = NxColors.DangerText) } },
            dismissButton = { TextButton(onClick = { confirmaSalir = false }) { Text("Seguir editando") } },
        )
    }
}

@Composable
private fun HojaContraparte(s: NuevaFacturaUiState, vm: NuevaFacturaViewModel, onCerrar: () -> Unit) {
    val ingreso = s.borrador.ingreso
    var busca by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(Unit) { vm.cargarContrapartes() }
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (ingreso) "¿A quién le facturas?" else "¿De qué proveedor es?",
        fraccionDeAlto = 0.88f,
        etiquetaCancelar = "Cerrar",
    ) {
        NxSearchField(value = busca, onValueChange = { busca = it }, placeholder = "Nombre o RFC")
        // Lo mismo para clientes y proveedores: nombre, RFC y qué pasa al tocarlo.
        val filas: List<Triple<String, String?, () -> Unit>>? =
            if (ingreso) s.clientes?.map { c -> Triple(c.legalName?.ifBlank { null } ?: c.name.orEmpty(), c.taxId) { vm.elegirCliente(c) } }
            else s.proveedores?.map { p -> Triple(p.name.orEmpty(), p.rfc) { vm.elegirProveedor(p) } }
        val error = s.errorLista
        if (filas == null) {
            if (error != null) NxErrorBlock(error, onRetry = { vm.cargarContrapartes(forzar = true) }) else NxSkeletonList(itemCount = 6, itemHeight = 56.dp)
            return@NxSheet
        }
        val q = busca.trim()
        val halladas = filas.filter { it.first.contains(q, ignoreCase = true) || it.second.orEmpty().contains(q, ignoreCase = true) }
        if (halladas.isEmpty()) {
            NotaDeHoja(if (q.isEmpty()) "No hay ninguno dado de alta. Cierra y escribe sus datos a mano." else "Nada con «$q». Cierra y escribe sus datos a mano.")
            return@NxSheet
        }
        NxGrupo(pie = if (halladas.size > A_LA_VISTA) "Hay más. Escribe parte del nombre para encontrarlos." else null) {
            val visibles = halladas.take(A_LA_VISTA)
            visibles.forEachIndexed { i, (nombre, rfc, elegir) ->
                NxFila(
                    principal = nombre,
                    secundario = rfc?.ifBlank { null } ?: "Sin RFC guardado",
                    onClick = { elegir(); vm.validarRfc(); onCerrar() },
                    separador = i < visibles.lastIndex,
                )
            }
        }
    }
}

@Composable
private fun HojaConcepto(inicial: Concepto, nuevo: Boolean, onCerrar: () -> Unit, onListo: (Concepto) -> Unit, onQuitar: () -> Unit) {
    var c by remember(inicial.clave) { mutableStateOf(inicial) }
    var descuento by remember(inicial.clave) { mutableStateOf(FacturasRules.claveDeTasa(inicial.descuento)) }
    // Lo de siempre a la vista; lo fiscal se abre si hace falta. Una clave SAT mal escrita no se queda escondida.
    var fiscal by remember(inicial.clave) { mutableStateOf(inicial.descuento != null || inicial.retIsr != null || inicial.retIva != null) }
    val problema = FacturasRules.problemaDeConcepto(c)
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (nuevo) "Agregar concepto" else "Concepto",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Listo",
        accionHabilitada = problema == null,
        motivoDeshabilitada = problema,
        onAccion = { onListo(c) },
        etiquetaDestructiva = if (nuevo) null else "Quitar concepto",
        onDestructiva = if (nuevo) null else onQuitar,
        etiquetaCancelar = "Cancelar",
    ) {
        NxFormTextField(value = c.descripcion, onValueChange = { c = c.copy(descripcion = it.take(1000)) }, label = "Descripción", singleLine = false, minLines = 2)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            NxFormTextField(value = c.cantidad, onValueChange = { c = c.copy(cantidad = decimal(it)) }, label = "Cantidad", keyboardType = KeyboardType.Decimal, modifier = Modifier.weight(1f))
            NxFormTextField(value = c.precio, onValueChange = { c = c.copy(precio = decimal(it)) }, label = "Precio sin IVA", keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done, modifier = Modifier.weight(1.4f))
        }
        Opciones("IVA", FacturasRules.IVAS, c.iva) { c = c.copy(iva = it) }
        NotaDeHoja("Importe con impuestos: ${Dinero.pesos(FacturasRules.total(listOf(c)))}")
        if (!fiscal) {
            NxGrupo {
                NxFila(
                    principal = "Descuento, retenciones y claves SAT",
                    secundario = "Sin descuento ni retención · ${c.claveProducto} · ${c.claveUnidad}",
                    onClick = { fiscal = true },
                    separador = false,
                )
            }
            return@NxSheet
        }
        NxFormTextField(value = descuento, onValueChange = {
            descuento = decimal(it)
            c = c.copy(descuento = descuento.toDoubleOrNull()?.takeIf { n -> n > 0.0 })
        }, label = "Descuento en pesos (opcional)", keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done)
        Opciones("Retención de ISR", FacturasRules.conLaActual(FacturasRules.RETENCIONES_ISR, inicial.retIsr), FacturasRules.claveDeTasa(c.retIsr)) { c = c.copy(retIsr = it.toDoubleOrNull()) }
        Opciones("Retención de IVA", FacturasRules.conLaActual(FacturasRules.RETENCIONES_IVA, inicial.retIva), FacturasRules.claveDeTasa(c.retIva)) { c = c.copy(retIva = it.toDoubleOrNull()) }
        NxFormTextField(value = c.claveProducto, onValueChange = { c = c.copy(claveProducto = it.filter(Char::isDigit).take(8)) }, label = "Clave SAT de producto o servicio", keyboardType = KeyboardType.Number)
        NxFormTextField(value = c.claveUnidad, onValueChange = { c = c.copy(claveUnidad = it.uppercase().take(4)) }, label = "Clave SAT de unidad", imeAction = ImeAction.Done)
    }
}
