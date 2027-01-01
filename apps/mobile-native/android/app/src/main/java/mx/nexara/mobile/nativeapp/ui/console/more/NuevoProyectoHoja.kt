package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ClienteParecidoDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.data.api.VisibleUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.NuevoProyectoRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberListaDeApoyo

/**
 * «Nuevo proyecto»: lo indispensable en una hoja (cliente, tipo, nombre, fechas y quién lo lleva). Al crearlo se abre su ficha y ahí
 * se suman etapas, equipo y alcance con «Editar el plan». Espejo: `NuevoProyectoView.swift`.
 */
@Composable
fun NuevoProyectoHoja(
    /** Cliente ya elegido en la lista, por su id de operación. */
    clienteServicioId: Long? = null,
    onCreado: (Long) -> Unit,
    onCerrar: () -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { NuevoProyectoRepository(context) }
    val scope = rememberCoroutineScope()
    var b by remember { mutableStateOf(NuevoProyectoRules.Borrador(responsable = repo.responsablePropuesto)) }
    var eligiendo by remember { mutableStateOf(false) }
    var clientes by remember { mutableStateOf<List<NuevoProyectoRules.Cliente>?>(null) }
    var errorClientes by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var cotizaciones by remember { mutableStateOf<List<CotizacionResumenDto>>(emptyList()) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    val dePersonas = rememberListaDeApoyo("las personas") { ConsoleRepository(context).usersFetch() }
    val yo = repo.yo
    val personas = dePersonas.lista.let { visibles ->
        if (yo == null || visibles.any { it.id == yo.first }) visibles else listOf(VisibleUserDto(id = yo.first, nombre = yo.second)) + visibles
    }
    // Quien no ve cotizaciones simplemente no la puede ligar aquí.
    LaunchedEffect(Unit) { cotizaciones = runCatching { repo.cotizaciones() }.getOrDefault(emptyList()) }
    LaunchedEffect(intento) {
        errorClientes = null
        runCatching { repo.clientes() }
            .onSuccess { lista ->
                clientes = lista
                if (b.cliente == null && clienteServicioId != null) {
                    b = b.copy(cliente = lista.firstOrNull { it.servicioId == clienteServicioId })
                }
            }
            .onFailure { errorClientes = it.toUserMessage("No se pudieron cargar los clientes") }
    }

    if (eligiendo) {
        ElegirClienteDeProyecto(
            repo = repo,
            clientes = clientes,
            error = errorClientes,
            onReintentar = { intento++ },
            onElegir = { c ->
                if (clientes.orEmpty().none { it.id == c.id }) clientes = clientes.orEmpty() + c
                b = b.copy(cliente = c, cotizacion = b.cotizacion.takeIf { b.cliente?.id == c.id })
                eligiendo = false
            },
            onVolver = { eligiendo = false },
        )
        return
    }

    val falta = NuevoProyectoRules.falta(b)
    val suyas = b.cliente?.let { c ->
        cotizaciones.filter { it.id != null && NuevoProyectoRules.esDelCliente(c, it.clienteNombre, it.clienteEmpresa) }
    }.orEmpty()
    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = "Nuevo proyecto",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Crear proyecto",
        accionHabilitada = falta == null && !guardando,
        motivoDeshabilitada = falta,
        accionCargando = guardando,
        onAccion = {
            if (!guardando) {
                guardando = true
                error = null
                scope.launch {
                    runCatching { repo.crear(b) }
                        .onSuccess(onCreado)
                        .onFailure { e -> error = (e as? IllegalStateException)?.message ?: e.toUserMessage("No se pudo crear el proyecto") }
                    guardando = false
                }
            }
        },
    ) {
        NxGrupo {
            NxFila(
                principal = b.cliente?.nombre ?: "Elige el cliente",
                secundario = if (b.cliente == null) "Del padrón de proyectos, o dalo de alta" else "Cliente",
                onClick = { eligiendo = true },
                separador = false,
            )
        }
        PickerField(
            label = "Tipo de proyecto",
            value = NuevoProyectoRules.TIPOS.firstOrNull { it.first == b.tipo }?.second,
            placeholder = "Elige el tipo",
            options = NuevoProyectoRules.TIPOS,
            optionText = { it.second },
            onPick = { b = b.copy(tipo = it?.first.orEmpty()) },
            allowClear = false,
        )
        NxFormTextField(value = b.titulo, onValueChange = { b = b.copy(titulo = it.take(220)) }, label = "Nombre del proyecto")
        NuevoProyectoRules.nombreSugerido(b.tipo, b.cliente?.nombre.orEmpty())?.takeIf { b.titulo.isBlank() }?.let { sugerido ->
            NxTextButton("Usar «$sugerido»", onClick = { b = b.copy(titulo = sugerido) })
        }
        DatePickerField(label = "Empieza", value = b.inicio, onValueChange = { b = b.copy(inicio = it) })
        DatePickerField(label = "Termina", value = b.fin, onValueChange = { b = b.copy(fin = it) })
        NxAvisoDeApoyo(dePersonas)
        PickerField(
            label = "Quién lo lleva",
            value = personas.firstOrNull { it.id == b.responsable }?.nombre,
            placeholder = "Elige a la persona",
            options = personas,
            optionText = { it.nombre },
            onPick = { b = b.copy(responsable = it?.id) },
            allowClear = false,
        )
        NxFormTextField(
            value = b.descripcion,
            onValueChange = { b = b.copy(descripcion = it.take(4000)) },
            label = if (b.tipo == "OTRO") "Descripción" else "Descripción (opcional)",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Default,
        )
        NxFormTextField(
            value = b.sitios,
            onValueChange = { t -> b = b.copy(sitios = t.filter(Char::isDigit).take(4)) },
            label = "Número de sitios (opcional)",
            keyboardType = KeyboardType.Number,
            imeAction = ImeAction.Done,
        )
        if (suyas.isNotEmpty()) {
            PickerField(
                label = "Cotización de origen (opcional)",
                value = suyas.firstOrNull { it.id == b.cotizacion }?.let(::textoDeCotizacion),
                placeholder = "Sin cotización",
                options = suyas,
                optionText = ::textoDeCotizacion,
                onPick = { b = b.copy(cotizacion = it?.id) },
            )
            if (b.cotizacion != null) Aviso("Su alcance se copia al proyecto.")
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
    }
}

private fun textoDeCotizacion(c: CotizacionResumenDto): String =
    listOfNotNull(c.folio, c.projectName, c.estadoEtiqueta).filter { it.isNotBlank() }.joinToString(" · ")

@Composable
private fun Aviso(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

/** Elegir al cliente o darlo de alta con solo el nombre; si se parece a otro, primero se enseña. */
@Composable
internal fun ElegirClienteDeProyecto(
    repo: NuevoProyectoRepository,
    clientes: List<NuevoProyectoRules.Cliente>?,
    error: String?,
    onReintentar: () -> Unit,
    onElegir: (NuevoProyectoRules.Cliente) -> Unit,
    onVolver: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var consulta by remember { mutableStateOf("") }
    var parecidos by remember { mutableStateOf<List<ClienteParecidoDto>>(emptyList()) }
    var ocupado by remember { mutableStateOf(false) }
    var errorDeAlta by remember { mutableStateOf<String?>(null) }
    // Se mandó y no se supo si quedó: al repetirla no se revisa, o saldría como «parecido» el que acaba de guardar.
    var sinRespuesta by remember { mutableStateOf<String?>(null) }

    fun alta(nombre: String, usar: Long? = null, esOtro: Boolean = false) {
        if (ocupado) return
        ocupado = true
        errorDeAlta = null
        scope.launch {
            // Si la revisión falla no se detiene a nadie: el servidor rechaza lo casi seguro repetido.
            val iguales = if (usar == null && !esOtro && nombre != sinRespuesta) runCatching { repo.parecidos(nombre) }.getOrDefault(emptyList()) else emptyList()
            if (iguales.isNotEmpty()) {
                parecidos = iguales
            } else {
                if (usar == null && !esOtro) sinRespuesta = nombre
                runCatching { repo.altaDeCliente(nombre, usar, esOtro) }
                    .onSuccess(onElegir)
                    .onFailure { errorDeAlta = it.toUserMessage("No se pudo dar de alta al cliente") }
            }
            ocupado = false
        }
    }

    NxSheet(onDismiss = { if (!ocupado) onVolver() }, titulo = "Elegir cliente", fraccionDeAlto = 0.92f, etiquetaCancelar = "Volver") {
        NxSearchField(
            value = consulta,
            onValueChange = {
                consulta = it
                parecidos = emptyList()
                errorDeAlta = null
            },
            modifier = Modifier.fillMaxWidth(),
            placeholder = "Nombre o razón social",
            enabled = !ocupado,
        )
        errorDeAlta?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        val nuevo = NuevoProyectoRules.nombreDeAlta(clientes.orEmpty(), consulta)
        if (nuevo != null && parecidos.isNotEmpty()) {
            NxGrupo(titulo = "¿Es alguno de estos?") {
                parecidos.forEach { p ->
                    val nombre = p.nombre.orEmpty().ifEmpty { "Cliente ${p.id}" }
                    NxFila(principal = nombre, onClick = { alta(nombre, usar = p.id) })
                }
                NxFila(principal = "No, dar de alta «$nuevo»", flecha = false, separador = false, onClick = { alta(nuevo, esOtro = true) })
            }
            return@NxSheet
        }
        if (nuevo != null) {
            NxGrupo {
                NxFila(
                    principal = "Dar de alta «$nuevo»",
                    secundario = if (ocupado) "Revisando que no exista…" else "Solo con el nombre; sus datos se completan después en Clientes.",
                    flecha = false,
                    separador = false,
                    onClick = { alta(nuevo) },
                )
            }
        }
        when {
            clientes == null && error != null -> NxErrorBlock(error, onRetry = onReintentar)
            clientes == null -> NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
            else -> {
                val visibles = NuevoProyectoRules.filtrar(clientes, consulta)
                if (visibles.isEmpty()) {
                    Aviso(if (consulta.isBlank()) "Todavía no hay clientes de proyecto. Escribe el nombre para dar de alta al primero." else "Nadie se llama así.")
                } else {
                    NxGrupo {
                        visibles.forEach { c ->
                            NxFila(
                                principal = c.nombre,
                                secundario = c.razonSocial?.trim()?.takeIf { it.isNotEmpty() && !it.equals(c.nombre, ignoreCase = true) },
                                onClick = { if (!ocupado) onElegir(c) },
                            )
                        }
                    }
                }
            }
        }
    }
}
