package mx.nexara.mobile.nativeapp.ui.console.servicios

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteBody
import mx.nexara.mobile.nativeapp.data.api.ServicioClienteDePanelDto
import mx.nexara.mobile.nativeapp.data.api.ServicioEstanciaBody
import mx.nexara.mobile.nativeapp.data.api.ServicioPersonaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalBody
import mx.nexara.mobile.nativeapp.data.api.ServicioSucursalFichaDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketNuevoBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.asignar.CampoActividadDelGasto
import mx.nexara.mobile.nativeapp.ui.console.util.NxContactoAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.CampoQueAbre
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaInterruptor

/** Un formulario: el error arriba, los campos y la acción fija abajo con el porqué cuando todavía no se puede. */
@Composable
private fun HojaDeForma(
    titulo: String,
    accion: String,
    falta: String?,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEnviar: () -> Unit,
    contenido: @Composable () -> Unit,
) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = titulo,
        abrirCompleta = true,
        etiquetaAccion = accion,
        onAccion = onEnviar,
        accionHabilitada = falta == null && !ocupado,
        accionCargando = ocupado,
        motivoDeshabilitada = falta,
    ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (error != null) Text(error, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
            contenido()
        }
    }
}

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
internal fun CampoPersona(etiqueta: String, vacio: String, personas: List<ServicioPersonaDto>, elegida: Long?, conNadie: Boolean = true, onElegir: (Long?) -> Unit) {
    PickerField(
        label = etiqueta,
        value = personas.firstOrNull { it.id == elegida }?.nombre,
        placeholder = vacio,
        options = personas,
        optionText = { it.nombre.orEmpty() },
        onPick = { onElegir(it?.id) },
        allowClear = conNadie,
    )
}

@Composable
internal fun CampoDeLista(etiqueta: String, vacio: String, opciones: List<Pair<String, String>>, elegida: String?, conNada: Boolean, onElegir: (String?) -> Unit) {
    PickerField(
        label = etiqueta,
        // Sin elegir también se lee qué va a pasar: el campo de Material solo enseña su nombre.
        value = opciones.firstOrNull { it.first == elegida }?.second ?: vacio.takeIf { conNada },
        placeholder = vacio,
        options = opciones,
        optionText = { it.second },
        onPick = { onElegir(it?.first) },
        allowClear = conNada,
    )
}

/** La sucursal del ticket. Un cliente puede tener cientos: con más de unas cuantas se busca por número o nombre. */
@Composable
private fun CampoSucursal(sucursales: List<ServicioSucursalFichaDto>, elegida: Long?, onElegir: (Long?) -> Unit) {
    val actual = sucursales.firstOrNull { it.id == elegida }
    if (!ServiciosGestionRules.conBuscador(sucursales.size)) {
        PickerField(
            label = "Sucursal (opcional)",
            value = actual?.nombre,
            placeholder = "Sin sucursal",
            options = sucursales,
            optionText = ServiciosGestionRules::nombre,
            onPick = { onElegir(it?.id) },
        )
        return
    }
    var eligiendo by rememberSaveable { mutableStateOf(false) }
    CampoQueAbre(
        etiqueta = "Sucursal (opcional)",
        mostrado = actual?.let(ServiciosGestionRules::nombre).orEmpty(),
        icono = Icons.Default.Search,
        vacio = "sin sucursal",
        onLimpiar = if (actual != null) ({ onElegir(null) }) else null,
        onAbrir = { eligiendo = true },
    )
    if (eligiendo) {
        HojaElegirSucursal(sucursales, elegida, onElegir = { onElegir(it); eligiendo = false }, onCerrar = { eligiendo = false })
    }
}

@Composable
private fun HojaElegirSucursal(sucursales: List<ServicioSucursalFichaDto>, elegida: Long?, onElegir: (Long?) -> Unit, onCerrar: () -> Unit) {
    var consulta by rememberSaveable { mutableStateOf("") }
    val halladas = remember(sucursales, consulta) { ServiciosGestionRules.buscarSucursales(sucursales, consulta) }
    val foco = remember { FocusRequester() }
    val teclado = LocalSoftwareKeyboardController.current
    LaunchedEffect(Unit) { if (consulta.isEmpty()) runCatching { foco.requestFocus() } }
    var tope by remember(consulta) { mutableIntStateOf(ServiciosGestionRules.SUCURSALES_POR_TANDA) }
    NxSheet(onDismiss = onCerrar, titulo = "¿Qué sucursal?", etiquetaCancelar = "Cancelar", desplazable = false) {
        // El buscador se queda quieto arriba y la hoja no cambia de alto con lo que se encuentra.
        NxSearchField(
            value = consulta,
            onValueChange = { consulta = it },
            placeholder = "Número o nombre",
            modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral).padding(top = 16.dp, bottom = 12.dp).focusRequester(foco),
            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { teclado?.hide() }),
        )
        Column(
            Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (halladas.isEmpty()) {
                Nota("Ninguna sucursal coincide con «${consulta.trim()}».")
            } else {
                val visibles = halladas.take(tope)
                NxGrupo {
                    visibles.forEachIndexed { i, s ->
                        NxFila(
                            principal = ServiciosGestionRules.nombre(s),
                            secundario = ServiciosGestionRules.datos(s),
                            fin = if (s.id == elegida) ({ Icon(Icons.Default.Check, contentDescription = "Elegida", tint = NxTheme.colors.brandText) }) else null,
                            flecha = false,
                            separador = i < visibles.lastIndex,
                            onClick = { onElegir(s.id) },
                        )
                    }
                }
                if (halladas.size > tope) VerMasSucursales(halladas.size - tope) { tope += ServiciosGestionRules.SUCURSALES_POR_TANDA }
            }
        }
    }
}

@Composable
internal fun VerMasSucursales(faltan: Int, onMas: () -> Unit) = NxTextButton(text = "Ver más ($faltan)", onClick = onMas)

/** Campos del viático: los usan el ticket y la ficha del cliente. */
@Composable
internal fun CamposDeViatico(
    personas: List<ServicioPersonaDto>,
    usuarioId: Long?,
    onUsuario: (Long?) -> Unit,
    categoria: String,
    onCategoria: (String) -> Unit,
    monto: String,
    onMonto: (String) -> Unit,
    motivo: String,
    onMotivo: (String) -> Unit,
) {
    CampoPersona("Para quién", "Para mí", personas, usuarioId, onElegir = onUsuario)
    CampoDeLista("Concepto", "", ServiciosGestionRules.CATEGORIAS_VIATICO, categoria, conNada = false) { c -> c?.let(onCategoria) }
    NxFormTextField(monto, { onMonto(it.take(12)) }, label = "Monto en pesos", keyboardType = KeyboardType.Decimal)
    NxFormTextField(motivo, { onMotivo(it.take(300)) }, label = "Para qué (opcional)", singleLine = false, minLines = 2)
}

/** Ticket nuevo. Con [clienteFijo] se levanta desde la ficha de ese cliente. */
@Composable
internal fun HojaTicketNuevo(
    clientes: List<ServicioClienteDePanelDto>,
    clienteFijo: Long?,
    /** La sucursal desde la que se levanta: ya va elegida. */
    sucursalInicial: Long? = null,
    personas: List<ServicioPersonaDto>,
    sucursalesDe: suspend (Long) -> List<ServicioSucursalFichaDto>,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEnviar: (ServicioTicketNuevoBody) -> Unit,
) {
    var clienteId by rememberSaveable { mutableStateOf(clienteFijo) }
    var sucursalId by rememberSaveable { mutableStateOf(sucursalInicial) }
    var titulo by rememberSaveable { mutableStateOf("") }
    var descripcion by rememberSaveable { mutableStateOf("") }
    var categoria by rememberSaveable { mutableStateOf<String?>(null) }
    var prioridad by rememberSaveable { mutableStateOf<String?>(null) }
    var atiendeId by rememberSaveable { mutableStateOf<Long?>(null) }
    var sucursales by remember { mutableStateOf<List<ServicioSucursalFichaDto>>(emptyList()) }
    var errorSucursales by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(clienteId) {
        sucursales = emptyList()
        errorSucursales = null
        val id = clienteId ?: return@LaunchedEffect
        runCatching { sucursalesDe(id) }
            .onSuccess { sucursales = it.filter { s -> s.activa } }
            .onFailure { errorSucursales = it.toUserMessage("No se pudieron cargar las sucursales") }
    }
    HojaDeForma(
        titulo = "Nuevo ticket",
        accion = "Levantar ticket",
        falta = when {
            clienteId == null -> "Elige el cliente."
            titulo.isBlank() -> "Escribe qué pasa."
            else -> null
        },
        ocupado = ocupado,
        error = error,
        onCerrar = onCerrar,
        onEnviar = {
            clienteId?.let {
                onEnviar(ServicioTicketNuevoBody(it, sucursalId, titulo.trim(), descripcion.trim(), categoria, prioridad, atiendeId))
            }
        },
    ) {
        if (clienteFijo == null) {
            PickerField(
                label = "Cliente",
                value = clientes.firstOrNull { it.id == clienteId }?.nombre,
                placeholder = "Elige el cliente",
                options = clientes,
                optionText = { it.nombre.orEmpty() },
                onPick = { clienteId = it?.id; sucursalId = null },
                allowClear = false,
            )
        } else {
            clientes.firstOrNull { it.id == clienteFijo }?.nombre?.let { Nota("Para $it") }
        }
        if (sucursales.isNotEmpty()) {
            CampoSucursal(sucursales, sucursalId) { sucursalId = it }
        }
        errorSucursales?.let { Nota(it) }
        NxFormTextField(titulo, { titulo = it.take(200) }, label = "Qué pasa")
        NxFormTextField(descripcion, { descripcion = it.take(4000) }, label = "Detalles (opcional)", singleLine = false, minLines = 3)
        CampoDeLista("Tipo", "Que lo decida el sistema", ServiciosGestionRules.CATEGORIAS, categoria, conNada = true) { categoria = it }
        CampoDeLista("Prioridad", "Que la decida el sistema", ServiciosGestionRules.PRIORIDADES, prioridad, conNada = true) { prioridad = it }
        CampoPersona("Quién lo atiende", "Sin asignar", personas.filter { it.atiende != false }, atiendeId) { atiendeId = it }
    }
}

/** Alta y corrección de un cliente: los mismos campos. */
@Composable
internal fun HojaCliente(
    inicial: ServiciosGestionRules.ClienteForm?,
    personas: List<ServicioPersonaDto>,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEnviar: (ServicioClienteBody) -> Unit,
) {
    var f by remember { mutableStateOf(inicial ?: ServiciosGestionRules.ClienteForm()) }
    HojaDeForma(
        titulo = if (inicial == null) "Nuevo cliente" else "Datos del cliente",
        accion = if (inicial == null) "Dar de alta" else "Guardar",
        falta = ServiciosGestionRules.falta(f),
        ocupado = ocupado,
        error = error,
        onCerrar = onCerrar,
        onEnviar = { onEnviar(ServiciosGestionRules.cuerpo(f)) },
    ) {
        NxFormTextField(f.nombre, { f = f.copy(nombre = it.take(160)) }, label = "Nombre del cliente")
        NxFormTextField(
            f.prefijoFinal,
            { f = f.copy(prefijo = ServiciosGestionRules.limpiarPrefijo(it), prefijoTocado = true) },
            label = "Prefijo de los folios",
        )
        Nota("Sus tickets se numeran con él: ${f.prefijoFinal.ifEmpty { "ABC" }}-0001.")
        CampoPersona("Encargado", "Sin encargado", personas, f.encargadoId) { f = f.copy(encargadoId = it) }
        NxFormTextField(f.contactoNombre, { f = f.copy(contactoNombre = it.take(160)) }, label = "Contacto (opcional)")
        NxFormTextField(f.contactoTelefono, { f = f.copy(contactoTelefono = it.take(40)) }, label = "Teléfono (opcional)", keyboardType = KeyboardType.Phone)
        NxFormTextField(f.contactoCorreo, { f = f.copy(contactoCorreo = it.take(160)) }, label = "Correo (opcional)", keyboardType = KeyboardType.Email)
        NxFormTextField(f.razonSocial, { f = f.copy(razonSocial = it.take(200)) }, label = "Razón social (opcional)")
        NxFormTextField(f.rfc, { f = f.copy(rfc = it.uppercase().take(13)) }, label = "RFC (opcional)")
    }
}

/** Sucursal nueva, o corregir una y marcarla sin servicio. */
@Composable
internal fun HojaSucursal(
    sucursal: ServicioSucursalFichaDto?,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    /** Abre el acceso al portal de esta sucursal; `null` si es nueva o quien la ve no administra accesos. */
    onAcceso: (() -> Unit)? = null,
    /** Levanta un ticket con esta sucursal ya elegida; `null` si es nueva o no se puede. */
    onTicket: (() -> Unit)? = null,
    onEnviar: (ServicioSucursalBody) -> Unit,
) {
    val inicial = remember { sucursal?.let(ServiciosGestionRules::sucursal) ?: ServicioSucursalBody("", "", "", "", "", "", "") }
    var f by remember { mutableStateOf(inicial) }
    HojaDeForma(
        titulo = if (sucursal == null) "Nueva sucursal" else "Sucursal",
        accion = if (sucursal == null) "Agregar sucursal" else "Guardar",
        falta = if (f.nombre.isBlank()) "Escribe el nombre de la sucursal." else null,
        ocupado = ocupado,
        error = error,
        onCerrar = onCerrar,
        onEnviar = { onEnviar(f.copy(nombre = f.nombre.trim())) },
    ) {
        if (sucursal != null) {
            NxContactoAcciones(telefono = sucursal.contactoTelefono, correo = null, direccion = ServiciosGestionRules.paraMapa(sucursal))
            if (onTicket != null && sucursal.activa) {
                // Con cambios sin guardar no abre: esta hoja se cierra y se perderían.
                val sinCambios = f == inicial
                NxGrupo {
                    NxFila(
                        principal = "Levantar ticket aquí",
                        secundario = if (sinCambios) null else "Guarda primero los cambios.",
                        negrita = false,
                        separador = false,
                        onClick = onTicket.takeIf { sinCambios && !ocupado },
                    )
                }
            }
        }
        NxFormTextField(f.nombre, { f = f.copy(nombre = it.take(160)) }, label = "Nombre")
        NxFormTextField(f.clave, { f = f.copy(clave = it.take(40)) }, label = "Número, como la llama el cliente (opcional)")
        NxFormTextField(f.direccion, { f = f.copy(direccion = it.take(260)) }, label = "Dirección (opcional)", singleLine = false)
        NxFormTextField(f.ciudad, { f = f.copy(ciudad = it.take(120)) }, label = "Ciudad (opcional)")
        NxFormTextField(f.estado, { f = f.copy(estado = it.take(80)) }, label = "Estado (opcional)")
        NxFormTextField(f.contactoNombre, { f = f.copy(contactoNombre = it.take(160)) }, label = "Contacto (opcional)")
        NxFormTextField(f.contactoTelefono, { f = f.copy(contactoTelefono = it.take(40)) }, label = "Teléfono (opcional)", keyboardType = KeyboardType.Phone)
        if (sucursal != null) {
            NxFilaInterruptor(
                "Con servicio", f.activa != false, { f = f.copy(activa = it) },
                detalle = "Apagada ya no se puede elegir al levantar un ticket y su acceso al portal se cierra. Lo anterior se conserva.",
            )
            if (onAcceso != null) {
                // Con cambios sin guardar no abre: esta hoja se cierra y se perderían.
                val sinCambios = f == inicial
                NxGrupo {
                    NxFila(
                        principal = ServiciosGestionRules.estadoDeAcceso(sucursal.acceso, remember { Instant.now() }),
                        secundario = if (sinCambios) "Toca para dar, cambiar o quitar el acceso." else "Guarda primero los cambios.",
                        negrita = false,
                        separador = false,
                        onClick = onAcceso.takeIf { sinCambios && !ocupado },
                    )
                }
            }
        }
    }
}

/** Correo y contraseña del portal, de todo el cliente o de una sucursal. */
@Composable
internal fun HojaAcceso(
    deQuien: String,
    correoActual: String?,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onQuitar: (() -> Unit)?,
    onEnviar: (correo: String, contrasena: String) -> Unit,
) {
    // La contraseña no se guarda al girar ni en «recientes»: vive solo mientras la hoja está abierta.
    var correo by remember { mutableStateOf(correoActual.orEmpty()) }
    var contrasena by remember { mutableStateOf("") }
    var confirmar by remember { mutableStateOf(false) }
    HojaDeForma(
        titulo = "Acceso al portal",
        accion = if (correoActual == null) "Dar acceso" else "Guardar acceso",
        falta = ServiciosGestionRules.faltaAcceso(correo, contrasena),
        ocupado = ocupado,
        error = error,
        onCerrar = onCerrar,
        onEnviar = { onEnviar(correo, contrasena) },
    ) {
        Nota("$deQuien entra al portal con este correo y esta contraseña. Pásaselos tú: la contraseña no se vuelve a mostrar.")
        NxFormTextField(correo, { correo = it.trim().take(160) }, label = "Correo", keyboardType = KeyboardType.Email)
        NxFormTextField(contrasena, { contrasena = it.take(120) }, label = "Contraseña nueva", keyboardType = KeyboardType.Password)
        if (onQuitar != null) {
            NxTextButton(
                text = if (confirmar) "Confirmar: ya no podrá entrar" else "Quitar acceso",
                enabled = !ocupado,
                contentColor = NxColors.DangerText,
                onClick = { if (confirmar) onQuitar() else confirmar = true },
            )
        }
    }
}

@Composable
internal fun HojaViatico(
    personas: List<ServicioPersonaDto>,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEnviar: (usuarioId: Long?, categoria: String, monto: Double, motivo: String, actividadId: Long) -> Unit,
) {
    var usuarioId by rememberSaveable { mutableStateOf<Long?>(null) }
    var categoria by rememberSaveable { mutableStateOf("COMBUSTIBLE") }
    var monto by rememberSaveable { mutableStateOf("") }
    var motivo by rememberSaveable { mutableStateOf("") }
    var actividad by remember { mutableStateOf<List<ActividadAsignableDto>>(emptyList()) }
    HojaDeForma(
        titulo = "Pedir viático",
        accion = "Pedir viático",
        falta = ServiciosGestionRules.faltaActividad(actividad.size) ?: ServiciosGestionRules.faltaViatico(monto),
        ocupado = ocupado,
        error = error,
        onCerrar = onCerrar,
        onEnviar = { ServiciosGestionRules.monto(monto)?.let { m -> actividad.firstOrNull()?.let { onEnviar(usuarioId, categoria, m, motivo, it.id) } } },
    ) {
        CampoActividadDelGasto(actividad, { actividad = it }, habilitado = !ocupado, terminadas = true)
        CamposDeViatico(personas, usuarioId, { usuarioId = it }, categoria, { categoria = it }, monto, { monto = it }, motivo, { motivo = it })
        Nota("Queda pendiente de aprobar, como cualquier viático.")
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaEstancia(
    personas: List<ServicioPersonaDto>,
    ocupado: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEnviar: (ServicioEstanciaBody) -> Unit,
) {
    var f by remember { mutableStateOf(ServiciosGestionRules.EstanciaForm()) }
    var actividad by remember { mutableStateOf<List<ActividadAsignableDto>>(emptyList()) }
    HojaDeForma(
        titulo = "Nueva estancia",
        accion = "Guardar estancia",
        falta = ServiciosGestionRules.faltaActividad(actividad.size) ?: ServiciosGestionRules.falta(f),
        ocupado = ocupado,
        error = error,
        onCerrar = onCerrar,
        onEnviar = {
            onEnviar(
                ServicioEstanciaBody(
                    nombre = f.nombre.trim(), ciudad = f.ciudad.trim(), desde = f.desde, hasta = f.hasta,
                    periodicidad = if (f.semanal) "SEMANAL" else "DIARIO",
                    montoPorPeriodo = ServiciosGestionRules.monto(f.monto) ?: 0.0, personas = f.personas.toList(),
                    actividadId = actividad.firstOrNull()?.id,
                ),
            )
        },
    ) {
        CampoActividadDelGasto(actividad, { actividad = it }, habilitado = !ocupado, terminadas = true)
        NxFormTextField(f.nombre, { f = f.copy(nombre = it.take(160)) }, label = "Nombre (opcional)")
        NxFormTextField(f.ciudad, { f = f.copy(ciudad = it.take(120)) }, label = "Ciudad (opcional)")
        DatePickerField("Desde", f.desde, { f = f.copy(desde = it) })
        DatePickerField("Hasta", f.hasta, { f = f.copy(hasta = it) })
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxFilterChip(selected = !f.semanal, onClick = { f = f.copy(semanal = false) }, label = { Text("Por día") })
            NxFilterChip(selected = f.semanal, onClick = { f = f.copy(semanal = true) }, label = { Text("Por semana") })
        }
        NxFormTextField(
            f.monto, { f = f.copy(monto = it.take(12)) },
            label = if (f.semanal) "Monto por semana y persona" else "Monto por día y persona", keyboardType = KeyboardType.Decimal,
        )
        Text("Quién va", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            personas.forEach { p ->
                val va = p.id in f.personas
                NxFilterChip(selected = va, onClick = { f = f.copy(personas = if (va) f.personas - p.id else f.personas + p.id) }, label = { Text(p.nombre.orEmpty()) })
            }
        }
        ServiciosGestionRules.cuenta(f)?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
        Nota("Se crea un viático por persona, pendiente de aprobar.")
    }
}
