package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import androidx.compose.foundation.layout.height
import androidx.compose.ui.draw.clip
import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.core.content.ContextCompat
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.EditNote
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.PartidaFrecuenteDto
import mx.nexara.mobile.nativeapp.data.api.RevisorDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

private enum class Hoja { NINGUNA, CLIENTE, PARTIDA, REVISOR, EDITAR, CONDICION, PLANTILLA, TEXTOS }

/**
 * «Nueva cotización» (dirección v2, punto 7: «Nueva» en la barra). Lo más rápido primero: dictar o escribir lo que pide el cliente y que la IA arme las
 * partidas con los precios que la empresa ya usó (`cotizaciones/interpretar`); después cliente, partidas (buscar, a mano o tocar una para cambiarla),
 * condiciones (margen, anticipo, vigencia, IVA) y guardar el borrador con la revisión opcional. Se puede empezar desde una plantilla y los textos los
 * redacta la IA o se escriben (`TextosCotizacion.kt`); los planos y los términos se cambian después en su ficha. Los totales, el folio y la vigencia los calcula el servidor; la app no suma nada.
 */
@Composable
fun NuevaCotizacionScreen(
    onCreada: (Long) -> Unit,
    onSalir: () -> Unit,
    /** Editar esta cotización con la misma pantalla; null = una nueva. */
    editarId: Long? = null,
    /** Se empezó desde una sala: nace en su sección. */
    area: CotizacionesRules.Area? = null,
    vm: NuevaCotizacionViewModel = viewModel(),
) {
    val s by vm.state.collectAsState()
    LaunchedEffect(editarId) { if (editarId != null) vm.editar(editarId) else vm.empezarNueva(area) }
    val b = s.borrador
    val haptics = rememberNxHaptics()
    var hoja by remember { mutableStateOf(Hoja.NINGUNA) }
    var confirmaSalir by remember { mutableStateOf(false) }
    /** «Dar de alta» desde la propuesta de la IA: abre «Nuevo cliente» con el nombre puesto. */
    var altaInicial by remember { mutableStateOf<String?>(null) }
    var editando by remember { mutableStateOf<Long?>(null) }
    var condicion by remember { mutableStateOf(Condicion.MARGEN) }
    val hayCambios = s.hayCambios

    // Micrófono: se pide al primer toque; negado, se dice y se puede seguir escribiendo.
    val context = LocalContext.current
    val permisoMicro = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { concedido ->
        if (concedido) vm.empezarAGrabar() else vm.microfonoNegado()
    }
    val onMicrofono: () -> Unit = {
        when {
            s.ia.fase == FaseIa.GRABANDO -> { haptics.tick(); vm.terminarDeGrabar() }
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED -> { haptics.tick(); vm.empezarAGrabar() }
            else -> permisoMicro.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    // Con algo capturado, salir pide confirmar («Cancelar» o el gesto de atrás); la cotización ya guardada no se descarta.
    val preguntar = hayCambios && s.creadaId == null
    val titulo = if (editarId != null) "Editar cotización" else "Nueva cotización"

    if (editarId != null && s.original == null) {
        NxSheet(onDismiss = onSalir, titulo = titulo, etiquetaCancelar = "Cancelar") {
            val error = s.errorEdicion
            if (error != null) NxErrorBlock(error, onRetry = { vm.editar(editarId, forzar = true) }) else NxSkeletonList(itemCount = 4, itemHeight = 96.dp)
        }
        return
    }

    // Para cotizar se inicia primero la actividad de la cotización (Adam, 18-12-2026).
    if (editarId == null && b.activityId == null) {
        NxSheet(onDismiss = onSalir, titulo = titulo, etiquetaCancelar = "Cancelar", protegida = s.iniciando != null, desplazable = false) {
            EmpezarDesdeActividad(
                s = s,
                onCotizar = { haptics.tick(); vm.cotizarCon(it) },
                onIniciar = { haptics.tick(); vm.iniciarYCotizar(it) },
                onCrear = vm::crearEIniciar,
                onReintentar = vm::cargarActividades,
            )
        }
        return
    }

    NxSheet(
        onDismiss = { if (!s.guardando) { if (preguntar) confirmaSalir = true else onSalir() } },
        titulo = titulo,
        etiquetaCancelar = "Cancelar",
        protegida = preguntar || s.guardando,
        desplazable = false,
    ) {
        NuevaCotizacionContenido(
            s = s,
            onElegirCliente = { hoja = Hoja.CLIENTE; vm.cargarClientes() },
            onProyecto = vm::cambiarProyecto,
            onAgregar = { vm.limpiarBusqueda(); hoja = Hoja.PARTIDA },
            onCantidad = vm::cambiarCantidad,
            onQuitar = { haptics.tick(); vm.quitar(it) },
            onModoMargen = { haptics.tick(); vm.elegirModoMargen(it) },
            onElegirRevisor = { hoja = Hoja.REVISOR; vm.cargarRevisores() },
            onAbrirSinRevision = { vm.abrirSinRevision(onCreada) },
            onGuardar = { haptics.exito(); vm.guardar(onCreada) },
            onIaTexto = vm::escribirIa,
            onMicrofono = onMicrofono,
            onCancelarGrabacion = vm::cancelarGrabacion,
            onCotizarIa = { haptics.tick(); vm.cotizarConIa() },
            onReintentarAudio = { haptics.tick(); vm.reintentarAudio() },
            onConfirmarClienteIa = { haptics.tick(); vm.confirmarClienteIa(it) },
            onDarDeAltaIa = { nombre -> altaInicial = nombre; hoja = Hoja.CLIENTE; vm.cargarClientes() },
            onComplemento = { haptics.tick(); vm.agregarComplemento(it) },
            onCerrarResultadoIa = vm::descartarAvisosIa,
            onEditarPartida = { editando = it; hoja = Hoja.EDITAR },
            onCondicion = { condicion = it; hoja = Hoja.CONDICION },
            onIva = { haptics.tick(); vm.cambiarIva(it) },
            onDolares = { haptics.tick(); vm.cambiarDolares(it) },
            onRestablecerCondiciones = vm::restablecerCondiciones,
            onRevisada = { haptics.tick(); vm.marcarRevisada(it) },
            onPlantillas = { hoja = Hoja.PLANTILLA },
            onTextos = { hoja = Hoja.TEXTOS },
        )
    }

    when (hoja) {
        Hoja.PLANTILLA -> HojaPlantillas(s.plantillas, b, vm::usarPlantilla, vm::quitarPlantilla, onCerrar = { hoja = Hoja.NINGUNA })
        Hoja.TEXTOS -> HojaTextos(b, vm::cambiarTextos, vm::redactar, vm::deshacerRedaccion, onCerrar = { hoja = Hoja.NINGUNA })
        Hoja.CLIENTE -> {
            var consulta by remember { mutableStateOf("") }
            var nuevo by remember { mutableStateOf(altaInicial != null) }
            var nombre by remember { mutableStateOf(altaInicial.orEmpty()) }
            var razon by remember { mutableStateOf("") }
            var correo by remember { mutableStateOf("") }
            var telefono by remember { mutableStateOf("") }
            var intentado by remember { mutableStateOf(false) }
            if (nuevo) {
                NxSheet(
                    onDismiss = {
                        vm.limpiarErrorCrearCliente()
                        // Abierta desde la propuesta de la IA, «Volver» cierra todo (no hay lista detrás que buscar).
                        if (altaInicial != null) { altaInicial = null; hoja = Hoja.NINGUNA } else nuevo = false
                    },
                    titulo = "Nuevo cliente",
                    subtitulo = "Se da de alta en tu padrón y queda elegido",
                    abrirCompleta = true,
                    etiquetaAccion = "Dar de alta y elegir",
                    onAccion = {
                        intentado = true
                        if (NuevaCotizacionRules.problemaDeAltaDeCliente(nombre, correo, telefono) == null) {
                            haptics.exito()
                            vm.crearCliente(nombre, razon, correo, telefono) { altaInicial = null; hoja = Hoja.NINGUNA }
                        }
                    },
                    accionHabilitada = NuevaCotizacionRules.problemaDeAltaDeCliente(nombre, correo, telefono) == null || !intentado,
                    accionCargando = s.creandoCliente,
                    etiquetaCancelar = "Volver",
                ) {
                    ClienteNuevoContenido(nombre, { nombre = it }, razon, { razon = it }, correo, { correo = it }, telefono, { telefono = it }, intentado, s.errorCrearCliente)
                }
            } else {
                NxSheet(onDismiss = { hoja = Hoja.NINGUNA }, titulo = "Elegir cliente", abrirCompleta = true, etiquetaCancelar = "Cancelar") {
                    ClienteHojaContenido(
                        s = s,
                        consulta = consulta,
                        onConsulta = { consulta = it },
                        onReintentar = { vm.cargarClientes(forzar = true) },
                        onElegir = { vm.elegirCliente(it); hoja = Hoja.NINGUNA },
                        onNuevo = if (s.puedeCrearCliente) ({ nombre = consulta.trim(); razon = ""; correo = ""; telefono = ""; intentado = false; nuevo = true }) else null,
                    )
                }
            }
        }
        Hoja.PARTIDA -> HojaPartida(
            s = s,
            onBuscar = vm::buscarPartidas,
            onAgregarFrecuente = { haptics.tick(); vm.agregarFrecuente(it) },
            onAgregarManual = { nombre, cant, precio -> vm.agregarManual(nombre, cant, precio).also { if (it) haptics.tick() } },
            onCerrar = { hoja = Hoja.NINGUNA },
        )
        Hoja.REVISOR -> NxSheet(onDismiss = { hoja = Hoja.NINGUNA }, titulo = "Pedir revisión a", abrirCompleta = true) {
            RevisorHojaContenido(
                revisores = s.revisores,
                error = s.errorRevisores,
                elegido = b.revisorId,
                onReintentar = { vm.cargarRevisores(forzar = true) },
                onElegir = { vm.elegirRevisor(it); hoja = Hoja.NINGUNA },
            )
        }
        Hoja.EDITAR -> {
            val p = b.partidas.firstOrNull { it.clave == editando }
            if (p == null) {
                hoja = Hoja.NINGUNA
            } else {
                var nombre by remember(p.clave) { mutableStateOf(p.nombre) }
                var cantidad by remember(p.clave) { mutableStateOf(p.cantidad.toString()) }
                var precio by remember(p.clave) { mutableStateOf(if (p.precioCentavos > 0) Dinero.aApi(p.precioCentavos).toBigDecimal().stripTrailingZeros().toPlainString() else "") }
                var intentado by remember(p.clave) { mutableStateOf(false) }
                NxSheet(
                    onDismiss = { hoja = Hoja.NINGUNA },
                    titulo = "Cambiar partida",
                    subtitulo = p.pedido?.let { "Pediste: «$it»" } ?: listOfNotNull(p.marca, p.modelo).joinToString(" · ").ifBlank { "Precio por pieza sin IVA" },
                    abrirCompleta = true,
                    etiquetaAccion = "Guardar cambios",
                    onAccion = {
                        intentado = true
                        if (vm.editarPartida(p.clave, nombre, cantidad, precio)) { haptics.tick(); hoja = Hoja.NINGUNA }
                    },
                    accionHabilitada = NuevaCotizacionRules.partidaManual(0L, nombre, cantidad, precio) != null || !intentado,
                    etiquetaCancelar = "Cancelar",
                ) {
                    PartidaManualContenido(nombre, { nombre = it }, cantidad, { cantidad = it }, precio, { precio = it }, intentado)
                    p.costoCentavos?.takeIf { it > 0 }?.let { costo ->
                        Text(
                            "Costo interno de la última vez: ${Dinero.pesos(costo)}",
                            style = MaterialTheme.typography.bodySmall,
                            color = NxTheme.colors.muted,
                            modifier = Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp),
                        )
                    }
                }
            }
        }
        Hoja.CONDICION -> {
            val cond = NuevaCotizacionRules.condiciones(b, s.valores)
            val actual = when (condicion) {
                Condicion.MARGEN -> NuevaCotizacionRules.porcentaje(cond.margenPct)
                Condicion.ANTICIPO -> cond.anticipoPct.toString()
                Condicion.VIGENCIA -> cond.vigenciaDias.toString()
                Condicion.TIPO_CAMBIO -> NuevaCotizacionRules.tipoCambio(b)
            }
            val empresa = when (condicion) {
                Condicion.MARGEN -> "${NuevaCotizacionRules.porcentaje(s.valores.margenPct)} %"
                Condicion.ANTICIPO -> "${s.valores.anticipoPct} %"
                Condicion.VIGENCIA -> NuevaCotizacionRules.textoDias(s.valores.vigenciaDias)
                Condicion.TIPO_CAMBIO -> ""
            }
            var texto by remember(condicion) { mutableStateOf(actual) }
            var intentado by remember(condicion) { mutableStateOf(false) }
            NxSheet(
                onDismiss = { hoja = Hoja.NINGUNA },
                titulo = condicion.titulo,
                subtitulo = "Solo para esta cotización",
                etiquetaAccion = "Listo",
                onAccion = {
                    intentado = true
                    val ok = when (condicion) {
                        Condicion.MARGEN -> NuevaCotizacionRules.margenDe(texto)?.let { v -> vm.cambiarMargen(v.takeIf { it != s.valores.margenPct }); true } ?: false
                        Condicion.ANTICIPO -> NuevaCotizacionRules.anticipoDe(texto)?.let { v -> vm.cambiarAnticipo(v.takeIf { it != s.valores.anticipoPct }); true } ?: false
                        Condicion.VIGENCIA -> NuevaCotizacionRules.vigenciaDe(texto)?.let { v -> vm.cambiarVigencia(v.takeIf { it != s.valores.vigenciaDias }); true } ?: false
                        Condicion.TIPO_CAMBIO -> { vm.cambiarTipoCambio(texto); true }
                    }
                    if (ok) { haptics.tick(); hoja = Hoja.NINGUNA }
                },
                etiquetaCancelar = "Cancelar",
            ) {
                CondicionContenido(condicion, texto, { texto = it }, intentado, empresa, editando = s.editando)
            }
        }
        Hoja.NINGUNA -> Unit
    }

    if (confirmaSalir) {
        AlertDialog(
            onDismissRequest = { confirmaSalir = false },
            title = { Text(if (s.editando) "¿Descartar los cambios?" else "¿Descartar la cotización?") },
            text = { Text("Lo que capturaste no se ha guardado.") },
            confirmButton = { TextButton(onClick = { confirmaSalir = false; onSalir() }) { Text("Descartar", color = NxColors.DangerText) } },
            dismissButton = { TextButton(onClick = { confirmaSalir = false }) { Text("Seguir editando") } },
        )
    }
}

/** La pantalla sin estado propio: se pinta igual en la app y en las capturas de la JVM. */
@Composable
internal fun NuevaCotizacionContenido(
    s: NuevaCotizacionUiState,
    onElegirCliente: () -> Unit,
    onProyecto: (String) -> Unit,
    onAgregar: () -> Unit,
    onCantidad: (Long, Int) -> Unit,
    onQuitar: (Long) -> Unit,
    onElegirRevisor: () -> Unit,
    onAbrirSinRevision: () -> Unit,
    onGuardar: () -> Unit,
    modifier: Modifier = Modifier,
    /** «Margen antes / después del IVA». */
    onModoMargen: (MargenModo) -> Unit = {},
    onIaTexto: (String) -> Unit = {},
    onMicrofono: () -> Unit = {},
    onCancelarGrabacion: () -> Unit = {},
    onCotizarIa: () -> Unit = {},
    onReintentarAudio: () -> Unit = {},
    onConfirmarClienteIa: (NuevaCotizacionRules.Cliente?) -> Unit = {},
    /** null = esta sesión no da de alta clientes (no se ofrece). */
    onDarDeAltaIa: ((String) -> Unit)? = null,
    onComplemento: (mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto) -> Unit = {},
    onCerrarResultadoIa: () -> Unit = {},
    onEditarPartida: (Long) -> Unit = {},
    onCondicion: (Condicion) -> Unit = {},
    onIva: (Boolean) -> Unit = {},
    onDolares: (Boolean) -> Unit = {},
    onRestablecerCondiciones: () -> Unit = {},
    onRevisada: (Long) -> Unit = {},
    onPlantillas: () -> Unit = {},
    onTextos: () -> Unit = {},
) {
    val b = s.borrador
    NxScreenScaffold(modifier = modifier) {
        Column(Modifier.fillMaxSize()) {
            LazyColumn(
                modifier = Modifier.weight(1f),
                contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones),
            ) {
                val abierta = s.creadaId == null && !s.guardando
                s.detalle?.let(EditarCotizacionRules::avisoDeVersion)?.let { aviso ->
                    item(key = "version") {
                        Text(aviso, style = MaterialTheme.typography.bodyMedium, color = NxColors.WarningText, modifier = Modifier.padding(horizontal = 4.dp))
                    }
                }
                if (!s.editando && s.plantillas.isNotEmpty()) {
                    item(key = "plantilla") { SeccionPlantilla(b, habilitada = abierta, onElegir = onPlantillas) }
                }
                item(key = "ia") {
                    SeccionCotizarIa(
                        ia = s.ia,
                        habilitada = abierta,
                        hayPartidas = b.partidas.isNotEmpty(),
                        onTexto = onIaTexto,
                        onMicrofono = onMicrofono,
                        onCancelarGrabacion = onCancelarGrabacion,
                        onCotizar = onCotizarIa,
                        onReintentarAudio = onReintentarAudio,
                    )
                }
                item(key = "ia-resultado") {
                    ResultadoIa(
                        ia = s.ia,
                        porRevisar = NuevaCotizacionRules.porRevisar(b.partidas),
                        onConfirmarCliente = onConfirmarClienteIa,
                        onDarDeAlta = onDarDeAltaIa?.takeIf { s.puedeCrearCliente || s.clientes == null },
                        onComplemento = onComplemento,
                        onCerrar = onCerrarResultadoIa,
                    )
                }
                item(key = "cliente") { SeccionCliente(b, onElegir = onElegirCliente) }
                item(key = "proyecto") {
                    NxFormTextField(value = b.proyecto, onValueChange = onProyecto, label = "Proyecto (opcional)", singleLine = false, minLines = 1, imeAction = ImeAction.Done)
                }
                item(key = "partidas") { SeccionPartidas(s = s, onAgregar = onAgregar, onCantidad = onCantidad, onQuitar = onQuitar, onEditar = onEditarPartida, onRevisada = onRevisada) }
                item(key = "textos") { SeccionTextos(b, habilitada = abierta, onAbrir = onTextos) }
                item(key = "condiciones") {
                    SeccionCondiciones(s = s, onEditar = onCondicion, onIva = onIva, onDolares = onDolares, onModo = onModoMargen, onRestablecer = onRestablecerCondiciones)
                }
                item(key = "revision") { SeccionRevision(s.revisores, b.revisorId, onElegir = onElegirRevisor) }
                if (s.creadaId != null && s.errorRevision != null) {
                    item(key = "revision-fallida") {
                        NxGrupo {
                            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text(
                                    "Se guardó ${s.creadaFolio ?: "la cotización"}, pero no se pudo pedir la revisión.",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = NxColors.Slate,
                                )
                                Text(s.errorRevision, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
                                NxSecondaryButton(
                                    text = "Abrir sin pedir revisión",
                                    onClick = onAbrirSinRevision,
                                    modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                                )
                            }
                        }
                    }
                }
            }
            DockGuardar(
                b = b,
                guardando = s.guardando,
                error = s.error,
                reintentoRevision = s.creadaId != null,
                total = NuevaCotizacionRules.filasDeTotales(s.totales, s.valores)?.firstOrNull { it.destacada }?.centavos,
                calculando = s.calculando,
                moneda = NuevaCotizacionRules.condiciones(b, s.valores).moneda,
                editando = s.editando,
                sinCambios = s.nadaQueGuardar,
                onGuardar = onGuardar,
            )
        }
    }
}

// ── Secciones ───────────────────────────────────────────────────────────────

/** Cada cosa con la tinta de su módulo: el cliente (Clientes), las partidas (Cotizaciones) y la revisión (Aprobaciones). */
@Composable
private fun tintaDe(clave: String) = ModulosRules.tintaDe(clave, NxTheme.colors.isDark)

@Composable
private fun SeccionCliente(b: Borrador, onElegir: () -> Unit) {
    val c = b.cliente
    NxGrupo(titulo = "Cliente") {
        if (c == null) {
            NxFila(
                principal = "Elegir cliente",
                secundario = "Búscalo por nombre en tu padrón",
                inicio = { NxMosaico(tintaDe(ModulosRules.CLAVE_CLIENTES), Icons.Outlined.PersonSearch, lado = 40.dp) },
                onClick = onElegir,
                separador = false,
            )
        } else {
            NxFila(
                principal = c.nombre,
                secundario = listOfNotNull(
                    // La razón social solo si dice algo más que el nombre: «Parque Industrial San José SAPI» bajo «Parque Industrial San José» se
                    // leía como el cliente repetido. Si empieza con el nombre, basta el régimen («SAPI»).
                    NuevaCotizacionRules.razonSocialVisible(c.nombre, c.razonSocial),
                    if (c.sinAlta) "Sin dar de alta: no podrá enviarse hasta ligarla a un cliente" else null,
                ).joinToString(" · ").ifBlank { null },
                inicio = { NxMosaico(tintaDe(ModulosRules.CLAVE_CLIENTES), Icons.Outlined.PersonSearch, lado = 40.dp) },
                fin = { Text("Cambiar", style = MaterialTheme.typography.labelLarge, color = NxTheme.colors.brandText) },
                flecha = false,
                onClick = onElegir,
                separador = false,
                maxLineasSecundario = 3,
            )
        }
    }
}

@Composable
private fun SeccionPartidas(s: NuevaCotizacionUiState, onAgregar: () -> Unit, onCantidad: (Long, Int) -> Unit, onQuitar: (Long) -> Unit, onEditar: (Long) -> Unit, onRevisada: (Long) -> Unit = {}) {
    val b = s.borrador
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle(title = "Partidas", subtitle = if (b.partidas.isEmpty()) null else NuevaCotizacionRules.textoPartidas(b.partidas.size))
        NxGrupo {
            b.partidas.forEach { p ->
                FilaPartida(p, onCantidad = { onCantidad(p.clave, it) }, onQuitar = { onQuitar(p.clave) }, onEditar = { onEditar(p.clave) }, onRevisada = { onRevisada(p.clave) })
                HorizontalDivider(color = c.borderSubtle, thickness = 0.5.dp, modifier = Modifier.padding(start = 16.dp))
            }
            NxFila(
                principal = if (b.partidas.isEmpty()) "Agregar la primera partida" else "Agregar otra partida",
                secundario = if (b.partidas.isEmpty()) "Búscala en lo que ya cotizaste o escríbela" else "Toca una partida para cambiar concepto, cantidad o precio",
                inicio = { NxMosaico(tintaDe(CoreExtraModule.COTIZACIONES.key), Icons.Filled.Add, lado = 40.dp) },
                onClick = onAgregar,
                separador = false,
            )
        }
        if (b.partidas.isNotEmpty()) TotalesEnVivo(s)
    }
}

/**
 * Los totales de lo que va en la cotización, calculados por el servidor sin guardar (`cotizaciones/vista-previa`): Subtotal, IVA, Margen, Total y Anticipo.
 * Con el margen antes del IVA el desglose cambia de forma (sin renglón «Margen», con la nota «Incluye margen…»; ver `filasDeTotales`).
 * La app no suma nada. Mientras llega un cálculo nuevo, los de antes se ven atenuados («Calculando…»); si el servidor no contesta queda el subtotal de las
 * partidas y se dice que el total se calcula al guardar. La moneda se dice una vez («Montos en MXN»).
 */
@Composable
private fun TotalesEnVivo(s: NuevaCotizacionUiState) {
    val c = NxTheme.colors
    val b = s.borrador
    val filas = NuevaCotizacionRules.filasDeTotales(s.totales, s.valores)
    val moneda = NuevaCotizacionRules.condiciones(s.borrador, s.valores).moneda
    if (filas == null) {
        Text(
            when {
                s.errorTotales != null -> "${s.errorTotales}. Subtotal sin IVA ${Dinero.pesos(NuevaCotizacionRules.subtotalCentavos(b.partidas))}; el total se calcula al guardar."
                else -> "Calculando el total…"
            },
            style = MaterialTheme.typography.bodySmall,
            color = if (s.errorTotales != null) c.dangerText else c.muted,
            modifier = Modifier.padding(horizontal = 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
        )
        return
    }
    NxGrupo(titulo = "Totales", modifier = Modifier.alpha(if (s.calculando) 0.55f else 1f)) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            filas.forEach { f ->
                // «Incluye margen 20 %: $…» es una nota, no un renglón de la suma: más chica y tenue, en una sola línea.
                if (f.tenue) {
                    Text(
                        "${f.etiqueta}: ${Dinero.pesos(f.centavos)}",
                        style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                        color = c.muted,
                    )
                    return@forEach
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        f.etiqueta,
                        style = if (f.destacada) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium,
                        color = if (f.destacada) c.fg else c.fg2,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        Dinero.pesos(f.centavos),
                        style = (if (f.destacada) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium).copy(fontFeatureSettings = "tnum"),
                        color = c.fg,
                        maxLines = 1,
                    )
                }
            }
            Text(
                if (s.calculando) "Calculando… · Montos en $moneda" else "Montos en $moneda, calculados al momento",
                style = MaterialTheme.typography.bodySmall,
                color = c.muted,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            )
        }
    }
}

@Composable
private fun FilaPartida(p: Partida, onCantidad: (Int) -> Unit, onQuitar: () -> Unit, onEditar: () -> Unit, onRevisada: () -> Unit = {}) {
    val c = NxTheme.colors
    Column(
        Modifier.fillMaxWidth().clickable(onClickLabel = "Cambiar", onClick = onEditar).padding(start = 16.dp, end = 4.dp, top = 12.dp, bottom = 4.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f)) {
                // Tocar el nombre abre «Editar partida» (nombre, cantidad y precio).
                Text(
                    p.nombre,
                    style = MaterialTheme.typography.titleSmall,
                    color = c.fg,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.clickable(onClickLabel = "Editar ${p.nombre}", onClick = onEditar),
                )
                listOfNotNull(p.marca, p.modelo).joinToString(" · ").ifBlank { null }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (p.revisar) {
                    Text(
                        (p.pedido?.let { "Pediste: «$it». " } ?: "") + if (p.precioCentavos == 0L) "Ponle precio: tócala." else "Revisa que sea eso.",
                        style = MaterialTheme.typography.bodySmall,
                        color = c.warningText,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    if (p.precioCentavos > 0L) {
                        TextButton(onClick = onRevisada, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Sí es esto") }
                    }
                }
            }
            Text(
                Dinero.pesos(p.importeCentavos),
                style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                color = c.fg,
                maxLines = 1,
                modifier = Modifier.padding(end = 12.dp),
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Pasos(cantidad = p.cantidad, nombre = p.nombre, onCantidad = onCantidad)
            // Tocar el precio lo cambia (lo que la IA dejó sin precio se llena aquí).
            Text(
                (if (p.precioCentavos == 0L) (if (p.manoDeObraCentavos > 0L) "Mano de obra" else "Poner precio") else "× ${Dinero.pesos(p.precioCentavos)}") + (if (p.unidad.isNotBlank()) " / ${p.unidad.lowercase()}" else ""),
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = if (p.precioCentavos == 0L) c.brandText else c.muted,
                modifier = Modifier
                    .padding(start = 8.dp)
                    .weight(1f)
                    .heightIn(min = NxMedidas.Tactil)
                    .clickable(onClickLabel = "Cambiar el precio de ${p.nombre}", onClick = onEditar)
                    .wrapContentHeight(Alignment.CenterVertically),
                // Dos renglones: con letra grande la unidad no se corta («/ pie…»).
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            IconButton(onClick = onQuitar, modifier = Modifier.size(NxMedidas.Tactil)) {
                Icon(Icons.Outlined.DeleteOutline, contentDescription = "Quitar ${p.nombre}", tint = c.muted)
            }
        }
    }
}

/** − 6 +: pastilla de 40 (cada botón conserva el área táctil mínima de Material), la cantidad en tabulares y con su lectura para TalkBack. */
@Composable
private fun Pasos(cantidad: Int, nombre: String, onCantidad: (Int) -> Unit) {
    val c = NxTheme.colors
    // Un solo control (pastilla rellena de 40) y no tres piezas sueltas: «−» y «+» flotando junto al número no se leían como botones.
    Row(
        Modifier
            .height(40.dp)
            .clip(mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes.Pill)
            .background(mx.nexara.mobile.nativeapp.ui.enterprise.nxRelleno())
            .semantics(mergeDescendants = true) { contentDescription = "Cantidad de $nombre: $cantidad" },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(onClick = { onCantidad(cantidad - 1) }, enabled = cantidad > 1, modifier = Modifier.size(40.dp)) {
            Icon(Icons.Filled.Remove, contentDescription = "Una menos", tint = if (cantidad > 1) c.brandText else c.muted, modifier = Modifier.size(20.dp))
        }
        Text(
            cantidad.toString(),
            style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
            color = c.fg,
            textAlign = TextAlign.Center,
            modifier = Modifier.width(36.dp),
        )
        IconButton(onClick = { onCantidad(cantidad + 1) }, enabled = cantidad < NuevaCotizacionRules.MAX_CANTIDAD, modifier = Modifier.size(40.dp)) {
            Icon(Icons.Filled.Add, contentDescription = "Una más", tint = c.brandText, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
private fun SeccionRevision(revisores: List<RevisorDto>?, elegido: Long?, onElegir: () -> Unit) {
    val nombre = elegido?.let { id -> revisores?.firstOrNull { it.id == id }?.nombre }
    NxGrupo(titulo = "Revisión", pie = "Opcional: le llega el aviso para que la revise antes de enviarla.") {
        NxFila(
            principal = if (elegido == null) "Sin revisión" else "Pedir revisión a",
            secundario = if (elegido == null) "Toca para elegir a alguien" else (nombre ?: "Persona elegida"),
            inicio = { NxMosaico(tintaDe(CoreExtraModule.APROBACIONES.key), Icons.Outlined.EditNote, lado = 40.dp) },
            onClick = onElegir,
            separador = false,
        )
    }
}

/** El botón que guarda, pegado abajo: dice por qué no se puede (en una frase) y, con revisión pedida, lo dice en el botón. */
@Composable
private fun DockGuardar(
    b: Borrador,
    guardando: Boolean,
    error: String?,
    reintentoRevision: Boolean,
    total: Long? = null,
    calculando: Boolean = false,
    moneda: String = "MXN",
    editando: Boolean = false,
    sinCambios: Boolean = false,
    onGuardar: () -> Unit,
) {
    val c = NxTheme.colors
    val faltante = NuevaCotizacionRules.faltante(b) ?: "Todavía no cambias nada".takeIf { sinCambios }
    // Una línea fina separa el pie de lo que pasa por debajo al desplazar (antes se asomaban pedazos de texto sin borde).
    HorizontalDivider(color = c.border, thickness = 0.5.dp)
    Column(
        Modifier.fillMaxWidth().background(c.card).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        // El total del servidor siempre a la vista: al agregar partidas el bloque «Totales» queda abajo del pliegue y el dato que se busca es este.
        if (total != null) {
            Row(
                Modifier.fillMaxWidth().alpha(if (calculando) 0.55f else 1f).semantics(mergeDescendants = true) {},
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text("Total · $moneda", style = MaterialTheme.typography.titleSmall, color = c.fg2, modifier = Modifier.weight(1f))
                Text(
                    Dinero.pesos(total),
                    style = MaterialTheme.typography.titleLarge.copy(fontFeatureSettings = "tnum"),
                    color = c.fg,
                    maxLines = 1,
                )
            }
        }
        if (faltante != null && !reintentoRevision) {
            Text(faltante, style = MaterialTheme.typography.bodyMedium, color = c.muted, modifier = Modifier.fillMaxWidth(), textAlign = TextAlign.Center)
        }
        // Junto al botón: al final de la lista no se veía y parecía que no pasaba nada.
        error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText) }
        NxPrimaryButton(
            text = if (reintentoRevision) "Reintentar la revisión" else NuevaCotizacionRules.textoBoton(b, editando),
            onClick = onGuardar,
            enabled = reintentoRevision || faltante == null,
            loading = guardando,
            modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
        )
    }
}

// ── Contenido de las hojas (sin estado de hoja: también lo pintan las capturas) ──

@Composable
internal fun ClienteHojaContenido(
    s: NuevaCotizacionUiState,
    consulta: String,
    onConsulta: (String) -> Unit,
    onReintentar: () -> Unit,
    onElegir: (NuevaCotizacionRules.Cliente) -> Unit,
    /** «Nuevo cliente»: dar de alta uno en el padrón sin salir de la cotización; null = esta sesión no puede (no se ofrece). */
    onNuevo: (() -> Unit)? = null,
) {
    val todos = s.clientes.orEmpty()
    val lista = remember(todos, consulta) { NuevaCotizacionRules.filtrarClientes(todos, consulta) }
    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxSearchField(value = consulta, onValueChange = onConsulta, placeholder = "Nombre o razón social")
        // «Nuevo cliente» arriba y a la vista (no al fondo de una lista larga): con el padrón vacío o sin coincidencias es lo que se busca.
        if (onNuevo != null) {
            NxGrupo(color = NxTheme.colors.surface) {
                NxFila(
                    principal = "Nuevo cliente",
                    secundario = if (consulta.isBlank()) "Dalo de alta en tu padrón" else "Dar de alta «${consulta.trim()}»",
                    inicio = { NxMosaico(tintaDe(ModulosRules.CLAVE_CLIENTES), Icons.Outlined.PersonAdd, lado = 40.dp) },
                    onClick = onNuevo,
                    separador = false,
                    maxLineasSecundario = 1,
                )
            }
        }
        when {
            s.errorClientes != null && s.clientes == null -> NxErrorBlock(s.errorClientes, onRetry = onReintentar)
            s.cargandoClientes && s.clientes == null -> NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
            else -> Column(Modifier.heightIn(max = 420.dp).verticalScroll(rememberScrollState())) {
                if (lista.isEmpty()) {
                    Text(
                        if (consulta.isBlank()) "Tu padrón de clientes está vacío." else "Nadie se llama así en tu padrón.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Muted,
                        modifier = Modifier.padding(vertical = 8.dp),
                    )
                } else {
                    NxGrupo(color = NxTheme.colors.surface) {
                        lista.forEachIndexed { i, dto ->
                            NxFila(
                                principal = dto.name?.trim().orEmpty().ifEmpty { "Cliente ${dto.id}" },
                                secundario = dto.legalName?.trim()?.takeIf { it.isNotEmpty() && !it.equals(dto.name?.trim(), ignoreCase = true) },
                                onClick = { onElegir(NuevaCotizacionRules.clienteDe(dto)) },
                                separador = i < lista.lastIndex,
                                maxLineasSecundario = 2,
                            )
                        }
                    }
                }
                if (NuevaCotizacionRules.puedeUsarSoloNombre(consulta, todos)) {
                    NxSecondaryButton(
                        text = "Usar «${consulta.trim()}» sin dar de alta",
                        onClick = { onElegir(NuevaCotizacionRules.clienteSoloNombre(consulta)) },
                        modifier = Modifier.fillMaxWidth().padding(top = 12.dp).heightIn(min = 56.dp),
                    )
                }
            }
        }
    }
}

/** El formulario corto de «Nuevo cliente»: el nombre (obligatorio) y la razón social; lo fiscal se completa en la ficha del cliente. */
@Composable
internal fun ClienteNuevoContenido(
    nombre: String,
    onNombre: (String) -> Unit,
    razonSocial: String,
    onRazonSocial: (String) -> Unit,
    correo: String,
    onCorreo: (String) -> Unit,
    telefono: String,
    onTelefono: (String) -> Unit,
    intentado: Boolean,
    error: String?,
) {
    Column(Modifier.padding(bottom = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxFormTextField(
            value = nombre,
            onValueChange = { onNombre(it.take(120)) },
            label = "Nombre del cliente",
            error = if (intentado && NuevaCotizacionRules.nombreDeCliente(nombre) == null) "Escribe el nombre (mínimo 2 letras)" else null,
        )
        NxFormTextField(
            value = razonSocial,
            onValueChange = { onRazonSocial(it.take(160)) },
            label = "Razón social (opcional)",
        )
        NxFormTextField(
            value = correo,
            onValueChange = { onCorreo(it.take(120)) },
            label = "Correo para enviarle la cotización (opcional)",
            error = if (intentado && correo.isNotBlank() && NuevaCotizacionRules.correoDeCliente(correo) == null) "Revisa el correo: parece incompleto" else null,
            keyboardType = KeyboardType.Email,
        )
        NxFormTextField(
            value = telefono,
            onValueChange = { onTelefono(it.take(24)) },
            label = "Teléfono (opcional)",
            error = if (intentado && telefono.isNotBlank() && NuevaCotizacionRules.telefonoDeCliente(telefono) == null) "Revisa el teléfono: faltan dígitos" else null,
            keyboardType = KeyboardType.Phone,
            imeAction = ImeAction.Done,
        )
        Text(
            "El RFC y lo demás para facturar se completa en Clientes, con «Editar datos».",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        error?.let { NxErrorBlock(it) }
    }
}

/** Buscar en lo que la empresa ya cotizó: resultados con precio de la última vez; las ya agregadas llevan su palomita. */
@Composable
internal fun PartidaBuscarContenido(
    consulta: String,
    sugerencias: List<PartidaFrecuenteDto>,
    buscando: Boolean,
    error: String?,
    agregadas: List<String>,
    onBuscar: (String) -> Unit,
    onAgregarFrecuente: (PartidaFrecuenteDto) -> Unit,
    onEscribirAMano: () -> Unit,
) {
    val c = NxTheme.colors
    val listo = NuevaCotizacionRules.normalizar(consulta).length >= NuevaCotizacionRules.MIN_LETRAS_PARTIDA
    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxSearchField(value = consulta, onValueChange = onBuscar, placeholder = "Busca: cámara, NVR, cable…")
        Column(Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when {
                error != null -> NxErrorBlock(error, onRetry = { onBuscar(consulta) })
                buscando -> NxSkeletonList(itemCount = 3, itemHeight = 56.dp)
                !listo -> Text("Escribe al menos 2 letras para buscar.", style = MaterialTheme.typography.bodyMedium, color = c.muted)
                sugerencias.isEmpty() -> Text("Nada parecido en lo que ya cotizaste.", style = MaterialTheme.typography.bodyMedium, color = c.muted)
                else -> NxGrupo(color = c.surface) {
                    sugerencias.forEachIndexed { i, f ->
                        val nombreF = f.name?.trim().orEmpty()
                        val yaEsta = nombreF in agregadas
                        NxFila(
                            principal = nombreF,
                            secundario = listOfNotNull(
                                listOfNotNull(f.brand?.trim()?.takeIf { it.isNotEmpty() }, f.model?.trim()?.takeIf { it.isNotEmpty() }).joinToString(" "),
                                // Espacio duro: «9 veces» no se parte y «veces» no queda solo en otro renglón.
                                f.veces?.let { if (it == 1) "1\u00A0vez" else "$it\u00A0veces" },
                            ).filter { it.isNotBlank() }.joinToString(" · ").ifBlank { null },
                            fin = {
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(
                                        Dinero.pesos(NuevaCotizacionRules.centavosDe(f.unitPrice) ?: 0L),
                                        style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                                        color = c.fg,
                                        maxLines = 1,
                                    )
                                    if (yaEsta) Icon(Icons.Filled.Check, contentDescription = "Ya agregada", tint = c.successText, modifier = Modifier.size(18.dp))
                                }
                            },
                            flecha = false,
                            onClick = { onAgregarFrecuente(f) },
                            separador = i < sugerencias.lastIndex,
                            maxLineasSecundario = 2,
                        )
                    }
                }
            }
            NxSecondaryButton(
                text = if (listo) "Escribir «${consulta.trim()}» a mano" else "Escribir una a mano",
                onClick = onEscribirAMano,
                modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
            )
        }
    }
}

@Composable
internal fun PartidaManualContenido(
    nombre: String,
    onNombre: (String) -> Unit,
    cantidad: String,
    onCantidad: (String) -> Unit,
    precio: String,
    onPrecio: (String) -> Unit,
    intentado: Boolean,
) {
    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NxFormTextField(
            value = nombre,
            onValueChange = onNombre,
            label = "Concepto",
            error = if (intentado && nombre.isBlank()) "Escribe qué es" else null,
        )
        NxFormTextField(
            value = cantidad,
            onValueChange = { onCantidad(it.filter(Char::isDigit).take(5)) },
            label = "Cantidad",
            error = if (intentado && cantidad.toIntOrNull()?.let { it >= 1 } != true) "Mínimo 1" else null,
            keyboardType = KeyboardType.Number,
        )
        CampoImporte(
            valor = precio,
            onValorChange = onPrecio,
            label = "Precio por pieza",
            error = if (intentado && Dinero.parsearCentavos(precio) == null) "Escribe el precio" else null,
            imeAction = ImeAction.Done,
        )
    }
}

@Composable
internal fun RevisorHojaContenido(
    revisores: List<RevisorDto>?,
    error: String?,
    elegido: Long?,
    onReintentar: () -> Unit,
    onElegir: (Long?) -> Unit,
) {
    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp)) {
        when {
            error != null && revisores == null -> NxErrorBlock(error, onRetry = onReintentar)
            revisores == null -> NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
            else -> Column(Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState())) {
                NxGrupo(color = NxTheme.colors.surface) {
                    NxFila(
                        principal = "Sin revisión",
                        fin = { if (elegido == null) Icon(Icons.Filled.Check, contentDescription = "Elegido", tint = NxTheme.colors.brandText) },
                        flecha = false,
                        onClick = { onElegir(null) },
                        separador = revisores.isNotEmpty(),
                    )
                    revisores.forEachIndexed { i, r ->
                        NxFila(
                            principal = r.nombre?.trim().orEmpty().ifEmpty { "Persona ${r.id}" },
                            secundario = r.puesto?.trim()?.takeIf { it.isNotEmpty() },
                            fin = { if (elegido == r.id) Icon(Icons.Filled.Check, contentDescription = "Elegido", tint = NxTheme.colors.brandText) },
                            flecha = false,
                            onClick = { onElegir(r.id) },
                            separador = i < revisores.lastIndex,
                            maxLineasSecundario = 1,
                        )
                    }
                }
            }
        }
    }
}

/** La hoja de partidas: primero se busca; «a mano» cambia a un formulario corto con Cancelar/Agregar. */
@Composable
private fun HojaPartida(
    s: NuevaCotizacionUiState,
    onBuscar: (String) -> Unit,
    onAgregarFrecuente: (PartidaFrecuenteDto) -> Unit,
    onAgregarManual: (String, String, String) -> Boolean,
    onCerrar: () -> Unit,
) {
    var manual by remember { mutableStateOf(false) }
    var nombre by remember { mutableStateOf("") }
    var cantidad by remember { mutableStateOf("1") }
    var precio by remember { mutableStateOf("") }
    var intentado by remember { mutableStateOf(false) }

    if (manual) {
        val ok = NuevaCotizacionRules.partidaManual(0L, nombre, cantidad, precio) != null
        NxSheet(
            onDismiss = onCerrar,
            titulo = "Partida a mano",
            subtitulo = "Nombre, cantidad y precio por pieza (sin IVA)",
            abrirCompleta = true,
            etiquetaAccion = "Agregar",
            onAccion = {
                intentado = true
                if (onAgregarManual(nombre, cantidad, precio)) onCerrar()
            },
            accionHabilitada = ok || !intentado,
            etiquetaCancelar = "Volver",
        ) {
            PartidaManualContenido(nombre, { nombre = it }, cantidad, { cantidad = it }, precio, { precio = it }, intentado)
        }
        return
    }

    NxSheet(
        onDismiss = onCerrar,
        titulo = "Agregar partida",
        subtitulo = "Lo que ya cotizó tu empresa",
        abrirCompleta = true,
        etiquetaAccion = "Listo",
        onAccion = onCerrar,
        etiquetaCancelar = "Cerrar",
    ) {
        PartidaBuscarContenido(
            consulta = s.consultaPartida,
            sugerencias = s.sugerencias,
            buscando = s.buscandoPartidas,
            error = s.errorPartidas,
            agregadas = s.borrador.partidas.map { it.nombre },
            onBuscar = onBuscar,
            onAgregarFrecuente = onAgregarFrecuente,
            onEscribirAMano = {
                nombre = s.consultaPartida.trim()
                precio = ""
                cantidad = "1"
                intentado = false
                manual = true
            },
        )
    }
}
