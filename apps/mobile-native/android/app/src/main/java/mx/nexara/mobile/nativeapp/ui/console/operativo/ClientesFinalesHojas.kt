package mx.nexara.mobile.nativeapp.ui.console.operativo

import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalBody
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalDto
import mx.nexara.mobile.nativeapp.data.api.ClienteFinalFilaDto
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.util.NxContactoAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoFecha
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun TextoError(texto: String?) {
    texto?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

/** Un renglón de la ficha, ya en palabras. */
private data class Renglon(val titulo: String, val detalle: String?, val marca: OperativoRules.Marca?, val onClick: (() -> Unit)?)

/** Cuántos renglones se ven de cada cosa antes de «Ver las 12». */
private const val DE_UN_VISTAZO = 4

/** Un cliente final con todo lo suyo: llamarle, sus datos, ventas, cotizaciones y documentos. */
@Composable
internal fun HojaClienteFinal(
    vm: OperativoViewModel,
    state: OperativoUiState,
    hoy: String,
    onAbrirActividad: (Long) -> Unit,
    onAbrirCotizacion: ((Long) -> Unit)?,
    onAbrirDocumentos: (() -> Unit)?,
) {
    val c = state.cliente
    NxSheet(
        onDismiss = vm::cerrarHoja,
        titulo = c?.nombre ?: "Cliente final",
        subtitulo = c?.let { OperativoRules.desdeCuando(it.createdAt, hoy) + if (it.archivadoAt != null) " · Archivado" else "" },
        fraccionDeAlto = 0.88f,
        etiquetaCancelar = "Cerrar",
    ) {
        when {
            c == null && state.errorCliente != null -> NxErrorBlock(state.errorCliente, onRetry = { vm.reintentarCliente() })
            c == null -> NxSkeletonList(itemCount = 4, itemHeight = 64.dp)
            else -> {
                TextoError(state.errorHoja)
                NxContactoAcciones(telefono = c.telefono, correo = c.correo, direccion = null)
                DatosDelCliente(c)
                if (c.archivadoAt != null) {
                    Nota("Está archivado. Reactívalo para venderle otra vez.")
                    NxPrimaryButton(text = "Reactivar", onClick = { vm.archivar(c, false) }, modifier = Modifier.fillMaxWidth(), loading = state.guardando)
                } else {
                    NxPrimaryButton(text = "Nueva venta", onClick = { vm.nueva(comercial = true, cliente = c) }, modifier = Modifier.fillMaxWidth(), enabled = !state.guardando)
                }
                Seccion(
                    "Ventas", OperativoRules.ventasQueCuentan(c), "Todavía no hay ventas.",
                    c.actividades.orEmpty().map { a ->
                        Renglon(a.titulo.orEmpty(), OperativoRules.detalleVenta(a), OperativoRules.marcaDeVenta(a.abierta, a.estatus, a.fechaEntregaEsperada, hoy)) { onAbrirActividad(a.id) }
                    },
                )
                Seccion(
                    "Cotizaciones", c.cotizaciones.orEmpty().size, "Aquí aparecen las que mandes a este cliente final.",
                    c.cotizaciones.orEmpty().map { q ->
                        Renglon(
                            listOfNotNull(q.quoteNumber, q.projectName?.trim()?.ifEmpty { null }).joinToString(" · "),
                            OperativoRules.detalleCotizacion(q),
                            OperativoRules.estadoCotizacion(q.status),
                            onAbrirCotizacion?.let { abrir -> { abrir(q.id) } },
                        )
                    },
                )
                val documentos = c.documentos.orEmpty()
                if (documentos.isNotEmpty()) {
                    Seccion(
                        "Documentos", documentos.size, "",
                        documentos.map { d ->
                            Renglon(
                                d.titulo.orEmpty(),
                                listOfNotNull(d.folio, OperativoRules.diaCorto(d.emitidoAt ?: d.createdAt).ifEmpty { null }).joinToString(" · "),
                                OperativoRules.estadoDocumento(d.estado),
                                onAbrirDocumentos,
                            )
                        },
                    )
                }
                NxSecondaryButton(text = "Editar datos", onClick = { vm.editarCliente(c) }, modifier = Modifier.fillMaxWidth(), enabled = !state.guardando)
                if (c.archivadoAt == null) {
                    NxTextButton(text = "Archivar", onClick = { vm.archivar(c, true) }, modifier = Modifier.fillMaxWidth(), enabled = !state.guardando)
                }
            }
        }
    }
}

@Composable
private fun DatosDelCliente(c: ClienteFinalDto) {
    val datos = listOf("Contacto" to c.contacto, "Teléfono" to c.telefono, "Correo" to c.correo, "RFC" to c.rfc, "Notas" to c.notas)
        .mapNotNull { (k, v) -> v?.trim()?.ifEmpty { null }?.let { k to it } }
    if (datos.isEmpty()) {
        Nota("Sin contacto, teléfono ni correo. Agrégalos en «Editar datos».")
    } else {
        NxGrupo {
            datos.forEachIndexed { i, (k, v) ->
                NxFila(principal = k, secundario = v, separador = i < datos.lastIndex, negrita = false, maxLineasSecundario = 12)
            }
        }
    }
}

@Composable
private fun Seccion(titulo: String, cuantas: Int, vacio: String, renglones: List<Renglon>) {
    var todas by remember { mutableStateOf(false) }
    val visibles = if (todas) renglones else renglones.take(DE_UN_VISTAZO)
    NxGrupo(titulo = "$titulo · $cuantas") {
        if (renglones.isEmpty()) NxFila(principal = vacio, separador = false, negrita = false)
        visibles.forEachIndexed { i, r ->
            NxFila(
                principal = r.titulo,
                secundario = r.detalle,
                fin = r.marca?.let { { NxStatusChip(it.texto, it.tono) } },
                onClick = r.onClick,
                separador = i < visibles.lastIndex,
            )
        }
    }
    if (renglones.size > visibles.size) NxTextButton(text = "Ver las ${renglones.size}", onClick = { todas = true })
}

/** Alta y edición. En el alta primero se revisa si ya existe: usar el que está evita partir sus ventas en dos. */
@Composable
internal fun HojaDatosDeCliente(vm: OperativoViewModel, state: OperativoUiState, hoja: HojaOperativo.Cliente) {
    val inicial = remember(hoja) { hoja.cliente?.let(OperativoRules::datosDe) }
    var nombre by rememberSaveable { mutableStateOf(inicial?.nombre.orEmpty()) }
    var contacto by rememberSaveable { mutableStateOf(inicial?.contacto.orEmpty()) }
    var telefono by rememberSaveable { mutableStateOf(inicial?.telefono.orEmpty()) }
    var correo by rememberSaveable { mutableStateOf(inicial?.correo.orEmpty()) }
    var rfc by rememberSaveable { mutableStateOf(inicial?.rfc.orEmpty()) }
    var notas by rememberSaveable { mutableStateOf(inicial?.notas.orEmpty()) }
    val datos = ClienteFinalBody(nombre.trim(), contacto.trim(), telefono.trim(), correo.trim(), rfc.trim(), notas.trim())
    val falta = OperativoRules.faltaCliente(datos)
    val parecidos = state.parecidos

    NxSheet(
        onDismiss = vm::cerrarHoja,
        titulo = if (hoja.cliente == null) "Nuevo cliente final" else "Editar datos",
        subtitulo = hoja.cliente?.nombre ?: "Quien compra algo suelto, sin proyecto ni póliza de servicio",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null && parecidos.isEmpty(),
        accionCargando = state.guardando,
        motivoDeshabilitada = if (parecidos.isNotEmpty()) "Di primero si es alguno de estos" else falta,
        onAccion = { vm.guardarCliente(datos) },
        etiquetaCancelar = if (hoja.cliente != null || hoja.paraVenta) "Volver" else "Cancelar",
    ) {
        TextoError(state.errorHoja)
        if (parecidos.isNotEmpty()) {
            NxGrupo(titulo = if (parecidos.size == 1) "¿Es este cliente?" else "¿Es alguno de estos?") {
                parecidos.forEachIndexed { i, p ->
                    NxFila(
                        principal = p.nombre.orEmpty(),
                        secundario = OperativoRules.detalleParecido(p),
                        fin = {
                            NxTextButton(text = if (p.archivado == true) "Reactivar y usar" else "Usar este", onClick = { vm.usarParecido(p) }, enabled = !state.guardando)
                        },
                        separador = i < parecidos.lastIndex,
                    )
                }
            }
            if (!OperativoRules.esElMismo(parecidos)) {
                NxSecondaryButton(text = "No, es otro: crearlo", onClick = { vm.guardarCliente(datos, aunque = true) }, modifier = Modifier.fillMaxWidth(), enabled = !state.guardando)
            }
        }
        // Cambiar el nombre o el RFC vuelve a revisar.
        NxFormTextField(value = nombre, onValueChange = { nombre = it.take(200); vm.olvidarParecidos() }, label = "Nombre o razón social")
        NxFormTextField(value = contacto, onValueChange = { contacto = it.take(160) }, label = "Contacto (opcional)")
        NxFormTextField(value = telefono, onValueChange = { telefono = it.take(40) }, label = "Teléfono (opcional)", keyboardType = KeyboardType.Phone)
        NxFormTextField(value = correo, onValueChange = { correo = it.take(200) }, label = "Correo (opcional)", keyboardType = KeyboardType.Email)
        NxFormTextField(value = rfc, onValueChange = { rfc = it.uppercase().take(13); vm.olvidarParecidos() }, label = "RFC, solo si pide factura (opcional)")
        NxFormTextField(value = notas, onValueChange = { notas = it.take(2000) }, label = "Notas (opcional)", singleLine = false, minLines = 3, imeAction = ImeAction.Default)
    }
}

/** Una venta suelta o una tarea: lo indispensable. Lo demás se llena en la actividad. */
@Composable
internal fun HojaNuevaOperativa(vm: OperativoViewModel, state: OperativoUiState, n: OperativoRules.Nueva) {
    var eligiendo by rememberSaveable { mutableStateOf(false) }
    if (eligiendo) {
        ElegirCliente(vm, state, onVolver = { eligiendo = false }) { c ->
            vm.cambiarNueva(n.copy(clienteId = c.id, clienteNombre = c.nombre))
            eligiendo = false
        }
        return
    }
    val falta = OperativoRules.faltaNueva(n, state.gente)
    val gente = state.gente?.let { OperativoRules.quienLaLleva(it, vm.yo) }
    NxSheet(
        onDismiss = vm::cerrarHoja,
        titulo = if (n.comercial) "Nueva venta" else "Nueva tarea",
        subtitulo = if (n.comercial) "Venta suelta a un cliente final" else "Trabajo interno, sin proyecto ni servicio",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = if (n.comercial) "Crear venta" else "Crear tarea",
        accionHabilitada = falta == null,
        accionCargando = state.guardando,
        motivoDeshabilitada = falta,
        onAccion = vm::crear,
    ) {
        TextoError(state.errorHoja)
        NxFormTextField(
            value = n.titulo,
            onValueChange = { vm.cambiarNueva(n.copy(titulo = it.take(200))) },
            label = if (n.comercial) "¿Qué se vende?" else "¿Qué hay que hacer?",
        )
        if (n.comercial) {
            NxGrupo {
                NxFila(
                    principal = n.clienteNombre ?: "Elige el cliente final",
                    secundario = "Cliente final".takeIf { n.clienteId != null },
                    onClick = { eligiendo = true },
                    separador = false,
                )
            }
        }
        NxAvisoDeApoyo(if (state.genteNoCargo) listOf("las personas") else emptyList(), vm::cargarGente)
        if (!vm.soloMia) {
            PickerField(
                label = "Quién la lleva",
                value = gente?.firstOrNull { it.first == n.responsableId }?.second,
                placeholder = if (gente == null) "Cargando…" else "Elige",
                options = gente.orEmpty(),
                optionText = { it.second },
                onPick = { p -> vm.cambiarNueva(n.copy(responsableId = p?.first)) },
                allowClear = false,
            )
        }
        NxCampoFecha("Para cuándo", n.fecha, { vm.cambiarNueva(n.copy(fecha = it)) })
        NxFormTextField(
            value = n.nota,
            onValueChange = { vm.cambiarNueva(n.copy(nota = it.take(4000))) },
            label = "Nota (opcional)", singleLine = false, minLines = 3, imeAction = ImeAction.Default,
        )
    }
}

@Composable
private fun ElegirCliente(vm: OperativoViewModel, state: OperativoUiState, onVolver: () -> Unit, onElegir: (ClienteFinalFilaDto) -> Unit) {
    var buscar by rememberSaveable { mutableStateOf("") }
    NxSheet(onDismiss = onVolver, titulo = "¿A quién se le vende?", fraccionDeAlto = 0.88f, etiquetaCancelar = "Volver") {
        NxSecondaryButton(text = "Nuevo cliente final", onClick = { vm.altaDeCliente(paraVenta = true) }, modifier = Modifier.fillMaxWidth())
        val vigentes = state.vigentes
        if (vigentes == null) {
            if (state.errorHoja != null) NxErrorBlock(state.errorHoja, onRetry = vm::cargarVigentes) else NxSkeletonList(itemCount = 5, itemHeight = 56.dp)
            return@NxSheet
        }
        NxSearchField(value = buscar, onValueChange = { buscar = it }, placeholder = "Cliente, contacto, teléfono o RFC")
        val hallados = OperativoRules.filtrarClientes(vigentes, buscar)
        if (hallados.isEmpty()) {
            Nota(if (vigentes.isEmpty()) "Todavía no hay clientes finales." else "Nadie con esa búsqueda.")
        } else {
            NxGrupo {
                hallados.forEachIndexed { i, c ->
                    NxFila(principal = c.nombre.orEmpty(), secundario = c.contacto?.trim()?.ifEmpty { null } ?: c.telefono, onClick = { onElegir(c) }, separador = i < hallados.lastIndex)
                }
            }
        }
    }
}
