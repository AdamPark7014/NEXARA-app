package mx.nexara.mobile.nativeapp.ui.console.ventas

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material3.Icon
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
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.NuevoProspectoBody
import mx.nexara.mobile.nativeapp.data.api.NuevoSeguimientoBody
import mx.nexara.mobile.nativeapp.data.api.OportunidadDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.SeguimientoDto
import mx.nexara.mobile.nativeapp.data.api.SeguimientoPendienteDto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

// Las hojas de Ventas, espejo de `VentasHojas.swift`: dar de alta, la ficha de un prospecto, la de una oportunidad y lo que
// se hizo hoy. Cada acción es otro paso de la ficha; el error de un guardado sale dentro y no se pierde lo escrito.

@Composable
private fun Rotulo(texto: String) = Text(texto, style = MaterialTheme.typography.labelLarge, color = NxColors.Slate)

@Composable
private fun ErrorDeVentas(texto: String?) {
    texto?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun <T> Opciones(opciones: List<Pair<T, String>>, elegida: T, onElegir: (T) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        opciones.forEach { (valor, texto) ->
            NxFilterPill(label = texto, count = null, selected = valor == elegida, onClick = { onElegir(valor) })
        }
    }
}

/** «Llamar hoy», «Venció ayer»; sin seguimiento, el estado del prospecto. */
@Composable
internal fun ChipDeSeguimiento(s: SeguimientoDto?, hoy: String, estado: String? = null) {
    val texto = VentasRules.textoSeguimiento(s, hoy)
    when {
        texto != null -> NxStatusChip(texto.first, texto.second)
        estado != null -> NxStatusChip(VentasRules.etiquetaEstado(estado), VentasRules.tonoEstado(estado))
    }
}

/** Una hoja con un solo formulario: qué falta, el error del servidor y «Volver» o «Cerrar». */
@Composable
private fun HojaFormulario(
    titulo: String,
    accion: String,
    falta: String?,
    state: VentasUiState,
    salida: String,
    onSalir: () -> Unit,
    onGuardar: () -> Unit,
    contenido: @Composable () -> Unit,
) {
    NxSheet(
        onDismiss = onSalir,
        titulo = titulo,
        fraccionDeAlto = ALTO_DE_HOJA,
        etiquetaAccion = accion,
        accionHabilitada = falta == null && !state.guardando,
        accionCargando = state.guardando,
        // Junto al botón y siempre completo: al final del formulario quedaba cortado por el pie.
        motivoDeshabilitada = falta,
        onAccion = onGuardar,
        etiquetaCancelar = salida,
    ) {
        contenido()
        ErrorDeVentas(state.errorHoja)
    }
}

@Composable
internal fun HojaNuevoProspecto(vm: VentasViewModel, state: VentasUiState, onCerrar: () -> Unit) {
    var nombre by rememberSaveable { mutableStateOf("") }
    var empresa by rememberSaveable { mutableStateOf("") }
    var telefono by rememberSaveable { mutableStateOf("") }
    var correo by rememberSaveable { mutableStateOf("") }
    // Sin elegir de antemano: todos quedaban como «recomendación» aunque nadie lo hubiera dicho.
    var origen by rememberSaveable { mutableStateOf("") }
    var notas by rememberSaveable { mutableStateOf("") }
    HojaFormulario(
        titulo = "Nuevo prospecto",
        accion = "Guardar",
        falta = VentasRules.faltaEnProspecto(nombre, empresa, telefono, correo),
        state = state,
        salida = "Cancelar",
        onSalir = onCerrar,
        onGuardar = { vm.crearProspecto(NuevoProspectoBody(nombre, empresa, telefono, correo, origen, notas), onCerrar) },
    ) {
        NotaDeVentas("Queda a tu nombre. Con un teléfono o un correo basta para encontrarlo.")
        NxFormTextField(value = nombre, onValueChange = { nombre = it.take(180) }, label = "Nombre de la persona")
        NxFormTextField(value = empresa, onValueChange = { empresa = it.take(200) }, label = "Empresa")
        NxFormTextField(value = telefono, onValueChange = { telefono = it.take(60) }, label = "Teléfono", keyboardType = KeyboardType.Phone)
        NxFormTextField(value = correo, onValueChange = { correo = it.take(200) }, label = "Correo", keyboardType = KeyboardType.Email)
        Rotulo("¿Cómo llegó? (opcional)")
        Opciones(VentasRules.ORIGENES, origen) { origen = it }
        NxFormTextField(
            value = notas,
            onValueChange = { notas = it.take(4000) },
            label = "Lo que busca (opcional)",
            singleLine = false,
            minLines = 3,
            imeAction = ImeAction.Default,
        )
    }
}

// ── Prospecto ───────────────────────────────────────────────────────────────

private sealed interface PasoProspecto {
    data object Ficha : PasoProspecto
    data object Convertir : PasoProspecto
    data object Agendar : PasoProspecto
    data object Perder : PasoProspecto
    data class Mandar(val c: ClienteReconocidoDto) : PasoProspecto
}

@Composable
internal fun FichaDeProspecto(
    vm: VentasViewModel,
    state: VentasUiState,
    p: ProspectoDto,
    hoy: String,
    onAbrirProyecto: (Long) -> Unit,
    onCerrar: () -> Unit,
) {
    var paso by remember(p.id) { mutableStateOf<PasoProspecto>(PasoProspecto.Ficha) }
    val quien = VentasRules.quienEs(p)
    val volver = {
        vm.limpiarErrorHoja()
        paso = PasoProspecto.Ficha
    }
    when (val actual = paso) {
        PasoProspecto.Ficha -> ContenidoDeProspecto(vm, state, p, quien, hoy, onPaso = { vm.limpiarErrorHoja(); paso = it }, onCerrar = onCerrar)
        PasoProspecto.Convertir -> HojaDatosDeOportunidad(
            state = state,
            titulo = "Convertir en oportunidad",
            accion = "Crear",
            nota = "$quien pasa al embudo, en «Primer contacto».",
            queInicial = VentasRules.tituloSugerido(p.mensaje),
            valorInicial = "",
            cierreInicial = "",
            onVolver = volver,
        ) { que, valor, cierre -> vm.convertir(p, que, valor, cierre, onCerrar) }
        PasoProspecto.Agendar -> HojaAgendar(state, quien, p.seguimiento, hoy, volver) { vm.agendar(it.copy(prospectoId = p.id), onCerrar) }
        PasoProspecto.Perder -> HojaMotivo(state, "Prospecto perdido", quien, volver) { vm.perderProspecto(p, it, onCerrar) }
        is PasoProspecto.Mandar -> HojaMandarProspecto(
            prospecto = p,
            cliente = actual.c,
            guardando = state.guardando,
            error = state.errorHoja,
            onMandar = { titulo ->
                vm.mandar(p, actual.c, titulo) { r ->
                    onCerrar()
                    if (r.destino == "proyecto") r.id?.let(onAbrirProyecto)
                }
            },
            onVolver = volver,
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ContenidoDeProspecto(
    vm: VentasViewModel,
    state: VentasUiState,
    p: ProspectoDto,
    quien: String,
    hoy: String,
    onPaso: (PasoProspecto) -> Unit,
    onCerrar: () -> Unit,
) {
    val a = VentasRules.acciones(p, state.veEquipo, state.prospectos?.puedes)
    val libre = !state.guardando
    NxSheet(onDismiss = onCerrar, titulo = quien, fraccionDeAlto = ALTO_DE_HOJA, etiquetaCancelar = "Cerrar") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusChip(VentasRules.etiquetaEstado(p.estado), VentasRules.tonoEstado(p.estado))
            if (p.yaEsCliente.orEmpty().isNotEmpty()) NxStatusChip("Ya es cliente", NxTone.Success)
            ChipDeSeguimiento(p.seguimiento, hoy)
        }
        ContactoDeVentas(p.telefono, p.correo)
        LoQueDejo(p)
        p.seguimiento?.nota?.trim()?.ifEmpty { null }?.let { NotaDeVentas("Para el seguimiento: $it") }
        a.loLleva?.let { NotaDeVentas("Lo lleva $it.") }
        if (a.tomar) {
            NxPrimaryButton(text = "Tomar", loading = state.guardando, enabled = libre, onClick = { vm.tomar(p, onCerrar) })
            NotaDeVentas("Nadie lo lleva todavía. Si lo tomas queda a tu nombre.")
        }
        if (a.convertir) NxPrimaryButton(text = "Convertir en oportunidad", onClick = { onPaso(PasoProspecto.Convertir) })
        if (a.agendar) BotonAgendar(p.seguimiento) { onPaso(PasoProspecto.Agendar) }
        a.mandar.forEach { c ->
            NxSecondaryButton(text = VentasRules.textoMandar(c), onClick = { onPaso(PasoProspecto.Mandar(c)) }, modifier = Modifier.fillMaxWidth())
        }
        if (a.reabrir) NxPrimaryButton(text = "Reabrir", loading = state.guardando, enabled = libre, onClick = { vm.reabrir(p, onCerrar) })
        if (a.perder) {
            NxTextButton("Se perdió", onClick = { onPaso(PasoProspecto.Perder) }, modifier = Modifier.fillMaxWidth(), contentColor = NxColors.DangerText)
        }
        ErrorDeVentas(state.errorHoja)
    }
}

@Composable
private fun BotonAgendar(previo: SeguimientoDto?, onClick: () -> Unit) {
    NxSecondaryButton(
        text = if (previo == null) "Agendar seguimiento" else "Cambiar el seguimiento",
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
    )
}

// ── Oportunidad ─────────────────────────────────────────────────────────────

private enum class PasoOportunidad { FICHA, MOVER, AGENDAR, CORREGIR, PERDER }

@Composable
internal fun FichaDeOportunidad(vm: VentasViewModel, state: VentasUiState, o: OportunidadDto, etapa: String, hoy: String, onCerrar: () -> Unit) {
    var paso by rememberSaveable(o.id) { mutableStateOf(PasoOportunidad.FICHA) }
    val quien = o.quien?.trim()?.ifEmpty { null } ?: "Sin nombre"
    val volver = {
        vm.limpiarErrorHoja()
        paso = PasoOportunidad.FICHA
    }
    when (paso) {
        PasoOportunidad.FICHA -> ContenidoDeOportunidad(state, o, quien, etapa, hoy, onPaso = { vm.limpiarErrorHoja(); paso = it }, onCerrar = onCerrar)
        PasoOportunidad.MOVER -> HojaMover(state, etapa, volver) { destino ->
            when (destino) {
                "LOST" -> {
                    paso = PasoOportunidad.PERDER
                }
                etapa -> volver()
                else -> vm.moverOportunidad(o, destino, onCerrar)
            }
        }
        PasoOportunidad.AGENDAR -> HojaAgendar(state, quien, o.seguimiento, hoy, volver) { vm.agendar(it.copy(oportunidadId = o.id), onCerrar) }
        PasoOportunidad.CORREGIR -> HojaDatosDeOportunidad(
            state = state,
            titulo = "Corregir",
            accion = "Guardar",
            nota = null,
            queInicial = o.titulo.orEmpty(),
            valorInicial = VentasRules.montoEditable(o.valor),
            cierreInicial = o.cierre.orEmpty().take(10),
            onVolver = volver,
        ) { que, valor, cierre -> vm.corregirOportunidad(o.id, que, valor, cierre, onCerrar) }
        PasoOportunidad.PERDER -> HojaMotivo(state, "Oportunidad perdida", o.titulo ?: quien, volver) { vm.perderOportunidad(o.id, it, onCerrar) }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ContenidoDeOportunidad(
    state: VentasUiState,
    o: OportunidadDto,
    quien: String,
    etapa: String,
    hoy: String,
    onPaso: (PasoOportunidad) -> Unit,
    onCerrar: () -> Unit,
) {
    val (cierre, vencida) = VentasRules.textoCierre(o.cierre, hoy)
    NxSheet(onDismiss = onCerrar, titulo = o.titulo ?: "Oportunidad", fraccionDeAlto = ALTO_DE_HOJA, etiquetaCancelar = "Cerrar") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusChip(cierre, if (vencida) NxTone.Danger else NxTone.Neutral)
            ChipDeSeguimiento(o.seguimiento, hoy)
        }
        ContactoDeVentas(o.telefono, o.correo)
        NxGrupo {
            NxFila(principal = quien, secundario = "De quién es", negrita = false)
            NxFila(principal = VentasRules.pesos(o.valor), secundario = "Monto estimado, sin IVA", negrita = false)
            NxFila(principal = VentasRules.etiquetaEtapa(etapa), secundario = "Etapa", negrita = false, separador = false)
        }
        o.seguimiento?.nota?.trim()?.ifEmpty { null }?.let { NotaDeVentas("Para el seguimiento: $it") }
        if (o.mia != true) o.lleva?.nombre?.trim()?.ifEmpty { null }?.let { NotaDeVentas("La lleva $it.") }
        NxPrimaryButton(text = "Mover de etapa", onClick = { onPaso(PasoOportunidad.MOVER) })
        BotonAgendar(o.seguimiento) { onPaso(PasoOportunidad.AGENDAR) }
        NxSecondaryButton(text = "Corregir monto, fecha o nombre", onClick = { onPaso(PasoOportunidad.CORREGIR) }, modifier = Modifier.fillMaxWidth())
        ErrorDeVentas(state.errorHoja)
    }
}

/** A dónde va la oportunidad: las cinco etapas, ganarla o perderla (perderla pide el motivo). */
@Composable
private fun HojaMover(state: VentasUiState, actual: String, onVolver: () -> Unit, onElegir: (String) -> Unit) {
    NxSheet(onDismiss = onVolver, titulo = "Mover de etapa", fraccionDeAlto = ALTO_DE_HOJA, etiquetaCancelar = "Volver") {
        NxGrupo {
            VentasRules.ETAPAS.forEachIndexed { i, (id, etiqueta) ->
                NxFila(
                    principal = etiqueta,
                    secundario = when (id) {
                        actual -> "Aquí está ahora"
                        "WON" -> "La cierra y sale del embudo"
                        "LOST" -> "Pide el motivo y sale del embudo"
                        else -> null
                    },
                    onClick = { if (!state.guardando) onElegir(id) },
                    fin = if (id == actual) {
                        { Icon(Icons.Outlined.Check, contentDescription = null, tint = NxColors.Brand) }
                    } else {
                        null
                    },
                    flecha = false,
                    separador = i < VentasRules.ETAPAS.lastIndex,
                    negrita = id == actual,
                )
            }
        }
        ErrorDeVentas(state.errorHoja)
    }
}

/** De qué es, cuánto y para cuándo: al crear la oportunidad y al corregirla. */
@Composable
private fun HojaDatosDeOportunidad(
    state: VentasUiState,
    titulo: String,
    accion: String,
    nota: String?,
    queInicial: String,
    valorInicial: String,
    cierreInicial: String,
    onVolver: () -> Unit,
    onGuardar: (String, String, String) -> Unit,
) {
    var que by rememberSaveable { mutableStateOf(queInicial) }
    var valor by rememberSaveable { mutableStateOf(valorInicial) }
    var cierre by rememberSaveable { mutableStateOf(cierreInicial) }
    HojaFormulario(
        titulo = titulo,
        accion = accion,
        falta = VentasRules.faltaEnOportunidad(que, valor),
        state = state,
        salida = "Volver",
        onSalir = onVolver,
        onGuardar = { onGuardar(que, valor, cierre) },
    ) {
        nota?.let { NotaDeVentas(it) }
        NxFormTextField(value = que, onValueChange = { que = it.take(220) }, label = "De qué es", singleLine = false)
        NxFormTextField(
            value = valor,
            onValueChange = { valor = it.take(16) },
            label = "Monto estimado, en pesos sin IVA (opcional)",
            keyboardType = KeyboardType.Decimal,
        )
        DatePickerField(label = "Cierre esperado (opcional)", value = cierre, onValueChange = { cierre = it })
        if (cierre.isNotEmpty()) NxTextButton("Quitar la fecha", onClick = { cierre = "" })
    }
}

/** Perder siempre pide el motivo: sirve para vender mejor. */
@Composable
private fun HojaMotivo(state: VentasUiState, titulo: String, quien: String, onVolver: () -> Unit, onGuardar: (String) -> Unit) {
    var motivo by rememberSaveable { mutableStateOf("") }
    HojaFormulario(
        titulo = titulo,
        accion = "Guardar",
        falta = VentasRules.faltaEnMotivo(motivo),
        state = state,
        salida = "Volver",
        onSalir = onVolver,
        onGuardar = { onGuardar(motivo) },
    ) {
        NotaDeVentas(quien)
        NxFormTextField(
            value = motivo,
            onValueChange = { motivo = it.take(300) },
            label = "Por qué se perdió",
            singleLine = false,
            minLines = 3,
            imeAction = ImeAction.Default,
        )
        NotaDeVentas("Precio, tiempo, ya compró con otro… Lo ve dirección para vender mejor.")
    }
}

// ── Seguimientos ────────────────────────────────────────────────────────────

/** Cómo y cuándo sigue. */
private data class DatosDeSeguimiento(val tipo: String, val dia: String, val hora: String = "12:00", val nota: String = "") {
    fun cuerpo() = NuevoSeguimientoBody(tipo = tipo, cuando = VentasRules.instante(dia, hora), nota = nota.trim())
}

/** Atajos de un toque; el día y la hora exactos, si hacen falta. */
@Composable
private fun CamposDeSeguimiento(d: DatosDeSeguimiento, hoy: String, onCambio: (DatosDeSeguimiento) -> Unit) {
    Rotulo("Cómo")
    Opciones(VentasRules.TIPOS, d.tipo) { onCambio(d.copy(tipo = it)) }
    Rotulo("Cuándo")
    Opciones(VentasRules.ATAJOS.map { (dias, texto) -> VentasRules.diaEn(dias, hoy) to texto }, d.dia) { onCambio(d.copy(dia = it)) }
    DatePickerField(label = "Día", value = d.dia, onValueChange = { onCambio(d.copy(dia = it)) })
    CampoHora("Hora", d.hora, { onCambio(d.copy(hora = it)) }, Modifier.fillMaxWidth())
    NxFormTextField(
        value = d.nota,
        onValueChange = { onCambio(d.copy(nota = it.take(1000))) },
        label = "Qué hay que hablar (opcional)",
        singleLine = false,
        imeAction = ImeAction.Default,
    )
}

@Composable
private fun HojaAgendar(
    state: VentasUiState,
    quien: String,
    previo: SeguimientoDto?,
    hoy: String,
    onVolver: () -> Unit,
    onGuardar: (NuevoSeguimientoBody) -> Unit,
) {
    var d by remember {
        mutableStateOf(DatosDeSeguimiento(tipo = previo?.tipo ?: "llamada", dia = VentasRules.diaEn(1, hoy), nota = previo?.nota.orEmpty()))
    }
    HojaFormulario(
        titulo = "Agendar seguimiento",
        accion = "Agendar",
        falta = VentasRules.faltaEnDia(d.dia, hoy),
        state = state,
        salida = "Volver",
        onSalir = onVolver,
        onGuardar = { onGuardar(d.cuerpo()) },
    ) {
        NotaDeVentas(if (previo == null) quien else "$quien. Ya había uno pendiente: el nuevo lo reemplaza.")
        CamposDeSeguimiento(d, hoy) { d = it }
    }
}

/** Se buscó a la persona: qué dijo y cuándo sigue. Sin siguiente paso el prospecto se enfría; por eso viene puesto. */
@Composable
internal fun HojaSeguimientoHecho(vm: VentasViewModel, state: VentasUiState, s: SeguimientoPendienteDto, hoy: String, onCerrar: () -> Unit) {
    var resultado by rememberSaveable(s.id) { mutableStateOf("") }
    var conSiguiente by rememberSaveable(s.id) { mutableStateOf(true) }
    var d by remember(s.id) { mutableStateOf(DatosDeSeguimiento(tipo = s.tipo ?: "llamada", dia = VentasRules.diaEn(3, hoy))) }
    HojaFormulario(
        titulo = s.quien ?: "Seguimiento",
        accion = "Hecho",
        falta = if (resultado.isBlank()) "Anota en una línea qué te dijo." else if (conSiguiente) VentasRules.faltaEnDia(d.dia, hoy) else null,
        state = state,
        salida = "Cerrar",
        onSalir = onCerrar,
        onGuardar = { vm.seguimientoHecho(s.id, resultado, if (conSiguiente) d.cuerpo() else null, onCerrar) },
    ) {
        (s.nota?.trim()?.ifEmpty { null } ?: s.de?.trim()?.ifEmpty { null })?.let { NotaDeVentas(it) }
        ContactoDeVentas(s.telefono, s.correo)
        Rotulo("¿Qué te dijo?")
        Opciones(VentasRules.RESPUESTAS.map { it to it }, resultado) { resultado = it }
        NxFormTextField(
            value = resultado,
            onValueChange = { resultado = it.take(1000) },
            label = "Resultado",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Default,
        )
        Rotulo("Qué sigue")
        Opciones(listOf(true to "Agendar el siguiente", false to "Nada por ahora"), conSiguiente) { conSiguiente = it }
        if (conSiguiente) CamposDeSeguimiento(d, hoy) { d = it }
    }
}
