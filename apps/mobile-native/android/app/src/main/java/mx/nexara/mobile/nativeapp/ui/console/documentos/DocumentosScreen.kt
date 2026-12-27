package mx.nexara.mobile.nativeapp.ui.console.documentos

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.io.File
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.ResumenDocumentosDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DocumentosRepository
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacion
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacionRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.OpcionesMandarA
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Cuales
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Datos
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Destino
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Estado
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Tipo
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAbrirPrimero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnMuelle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSoloLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto

/** Id de «Nuevo documento» (los reales son > 0). */
private const val NUEVO = -1L

private val ALTURA_TOQUE = 48.dp

/**
 * Documentos (`/erp/documentos`): cartas, oficios e informes con la portada de las cotizaciones. Lista con
 * pestañas por destino, estado y búsqueda; al tocar uno se lee su hoja ([FichaDocumento]) y de ahí se edita, se emite
 * o se hace otro igual.
 */
@Composable
fun DocumentosScreen() {
    val context = LocalContext.current
    val repo = remember(context) { DocumentosRepository(context) }

    var pestana by rememberSaveable { mutableIntStateOf(0) }
    var estado by rememberSaveable { mutableStateOf(Estado.TODOS) }
    var buscar by rememberSaveable { mutableStateOf("") }
    var buscarYa by rememberSaveable { mutableStateOf("") }
    var abierto by rememberSaveable { mutableStateOf<Long?>(null) }
    var editando by rememberSaveable { mutableStateOf(false) }
    /** «Hacer otro igual»: de cuál se copia. */
    var copiaDe by rememberSaveable { mutableStateOf<Long?>(null) }
    var limite by rememberSaveable { mutableIntStateOf(DocumentosRules.DE_UN_JALON) }
    var resumen by remember { mutableStateOf<ResumenDocumentosDto?>(null) }
    var recarga by remember { mutableIntStateOf(0) }
    /** Sube al guardar desde el editor: la ficha de abajo se vuelve a leer. */
    var version by remember { mutableIntStateOf(0) }

    var filas by remember { mutableStateOf<List<DocumentoFilaDto>?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(buscar) {
        delay(250)
        buscarYa = buscar
    }
    val cuales = Cuales.entries[pestana]
    LaunchedEffect(estado, buscarYa, recarga) { resumen = repo.resumen(estado.clave, buscarYa) }
    LaunchedEffect(pestana, estado, buscarYa, limite, recarga) {
        cargando = true
        error = null
        try {
            filas = repo.listar(cuales.destino?.clave, estado.clave, buscarYa, mios = cuales == Cuales.MIOS, limite = limite)
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar los documentos")
        } finally {
            cargando = false
        }
    }

    // El editor es una hoja sobre lo que se estaba viendo: la ficha del documento (o de su copia) o la lista.
    val editor: @Composable () -> Unit = {
        abierto?.takeIf { it < 0 || editando }?.let { id ->
            EditorDocumento(
                repo = repo,
                id = id.takeIf { it > 0 },
                copiaDe = copiaDe,
                onCerrar = {
                    if (id < 0) abierto = copiaDe
                    copiaDe = null
                    editando = false
                },
                onGuardado = { guardado ->
                    copiaDe = null
                    editando = false
                    abierto = guardado
                    recarga++
                    version++
                },
            )
        }
    }
    val muelle = LocalNxMuelle.current
    (abierto?.takeIf { it > 0 } ?: copiaDe)?.let { id ->
        val ficha: @Composable () -> Unit = {
            key(id, version) {
                FichaDocumento(
                    repo = repo,
                    id = id,
                    onVolver = { abierto = null },
                    onEditar = { editando = true },
                    onOtroIgual = {
                        copiaDe = id
                        abierto = NUEVO
                    },
                    onCambio = { recarga++ },
                )
            }
        }
        // En tableta acostada la lista se queda a la izquierda y el documento se lee a su derecha.
        if (muelle != null) {
            NxEnMuelle(muelle, id, onCerrar = { abierto = null }, contenido = ficha)
            return@let
        }
        ficha()
        editor()
        return
    }
    NxAbrirPrimero(filas?.firstOrNull()?.id) { abierto = it }
    NxSoloLista(filas?.isEmpty() == true)

    val hayFiltro = cuales != Cuales.TODOS || estado != Estado.TODOS || buscarYa.isNotBlank()
    // «+» en la barra, igual que en iPhone: nada empuja la lista hacia abajo.
    NxCabeceraAcciones {
        IconButton(onClick = { abierto = NUEVO }) { Icon(Icons.Outlined.Add, contentDescription = "Nuevo documento", tint = NxTheme.colors.brandText) }
    }
    NxScreenScaffold(
        isRefreshing = cargando && filas != null,
        onRefresh = { recarga++ },
        cabeceraFija = {
            // Una sola fila, igual que en iPhone: de quién son y, tras una raya, su estado (tocar el elegido lo quita); la
            // búsqueda, detrás de la lupa del final.
            NxEncabezadoDeModulo(
                modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 6.dp),
                pastillas = Cuales.entries.mapIndexed { i, c ->
                    NxPastilla(etiqueta = c.etiqueta, seleccionada = i == pestana, onClick = {
                        pestana = i
                        limite = DocumentosRules.DE_UN_JALON
                    })
                } + Estado.entries.filter { it != Estado.TODOS }.mapIndexed { i, e ->
                    NxPastilla(etiqueta = e.etiqueta, seleccionada = e == estado, grupoNuevo = i == 0, onClick = { estado = if (e == estado) Estado.TODOS else e })
                },
                consulta = buscar,
                onConsulta = { buscar = it },
                placeholderBusqueda = "Buscar por folio, asunto o destinatario",
            )
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            val lista = filas
            when {
                error != null && lista == null -> item(key = "error") { NxErrorBlock(error!!, onRetry = { recarga++ }) }
                lista == null -> item(key = "cargando") { NxSkeletonList(itemCount = 5) }
                lista.isEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = DocumentosRules.vacioTitulo(hayFiltro),
                        subtitle = DocumentosRules.vacioDetalle(hayFiltro),
                        actionLabel = "Nuevo documento".takeIf { !hayFiltro },
                        onAction = { abierto = NUEVO }.takeIf { !hayFiltro },
                        icon = Icons.Outlined.Description,
                    )
                }
                else -> {
                    if (error != null) item(key = "error") { NxErrorBlock(error!!, onRetry = { recarga++ }) }
                    DocumentosRules.encabezado(cuales, resumen)?.let { titulo ->
                        item(key = "cuantos") { NxSectionTitle(titulo) }
                    }
                    item(key = "lista") {
                        NxGrupo {
                            lista.forEachIndexed { i, f ->
                                if (i > 0) HorizontalDivider(Modifier.padding(start = 64.dp), color = NxTheme.colors.borderSubtle)
                                FilaDocumento(f, onClick = { abierto = f.id })
                            }
                        }
                    }
                    if (lista.size >= limite) {
                        item(key = "mas") { NxSecondaryButton(text = "Ver más antiguos", loading = cargando, onClick = { limite += DocumentosRules.OTROS }) }
                    }
                }
            }
        }
    }
    editor()
}

/** Una fila de la lista, igual que en iPhone: dibujo, asunto, «folio · tipo · de qué es» y su estado. */
@Composable
private fun FilaDocumento(f: DocumentoFilaDto, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().nxRenglonAbierto(f.id).clickable(role = Role.Button, onClick = onClick).padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.Top,
    ) {
        NxIconoTintado("documentos")
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(
                f.titulo?.trim()?.ifEmpty { null } ?: "Sin asunto",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                listOfNotNull(f.folio?.trim()?.ifEmpty { null }, Tipo.de(f.tipo).nombre, DocumentosRules.ligaDe(f)).filter { it.isNotBlank() }.joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Fg2,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        NxStatusChip(DocumentosRules.estadoTexto(f), if (DocumentosRules.emitido(f)) NxTone.Success else NxTone.Neutral)
    }
}

/**
 * Editor de un borrador, la misma hoja que en iPhone. [id] null = nuevo, en blanco o copiado de [copiaDe]. Al guardar
 * vuelve a la ficha, que es donde se emite.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EditorDocumento(repo: DocumentosRepository, id: Long?, copiaDe: Long?, onCerrar: () -> Unit, onGuardado: (Long) -> Unit) {
    val scope = rememberCoroutineScope()
    val leer = id ?: copiaDe

    var datos by remember { mutableStateOf(Datos()) }
    var cargando by remember { mutableStateOf(leer != null) }
    var leido by remember { mutableStateOf(leer == null) }
    var error by remember { mutableStateOf<String?>(null) }
    var cambios by remember { mutableStateOf(false) }
    var ocupado by remember { mutableStateOf<String?>(null) }
    var opciones by remember { mutableStateOf<OpcionesMandarA?>(null) }
    var pdf by remember { mutableStateOf<File?>(null) }
    var confirmarSalida by remember { mutableStateOf(false) }
    var recarga by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        opciones = DestinoCotizacionRules.opcionesMandarA(repo.opciones(), repo.opcionesServicio())
    }
    LaunchedEffect(recarga) {
        if (leer == null) return@LaunchedEffect
        cargando = true
        error = null
        try {
            datos = DocumentosRules.desde(repo.uno(leer))
            leido = true
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir el documento")
        } finally {
            cargando = false
        }
    }

    fun cambiar(nuevo: Datos) {
        datos = nuevo
        cambios = true
    }

    fun accion(nombre: String, falla: String, bloque: suspend () -> Unit) {
        if (ocupado != null) return
        ocupado = nombre
        error = null
        scope.launch {
            try {
                bloque()
            } catch (e: Exception) {
                error = e.toUserMessage(falla)
            } finally {
                ocupado = null
            }
        }
    }

    val falta = DocumentosRules.falta(datos)
    NxSheet(
        onDismiss = { if (ocupado == null) { if (cambios) confirmarSalida = true else onCerrar() } },
        titulo = if (id != null) "Editar borrador" else if (copiaDe != null) "Otro igual" else "Nuevo documento",
        etiquetaCancelar = "Cancelar",
        protegida = cambios || ocupado != null,
        etiquetaAccion = if (id == null) "Guardar borrador" else "Guardar cambios",
        accionHabilitada = leido && falta == null && ocupado == null && (id == null || cambios),
        accionCargando = ocupado == "guardar",
        motivoDeshabilitada = falta.takeIf { leido },
        onAccion = {
            accion("guardar", "No se pudo guardar el documento") {
                val guardado = if (id == null) repo.crear(datos.aBody()).id else id.also { repo.guardar(it, datos.aBody()) }
                onGuardado(guardado)
            }
        },
    ) {
        if (cargando) {
            NxSkeletonList(itemCount = 4)
            return@NxSheet
        }
        if (!leido) {
            NxErrorBlock(error ?: "No se pudo abrir el documento", onRetry = { recarga++ })
            return@NxSheet
        }
        NxSectionTitle(title = "Tipo")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Tipo.entries.forEach { t ->
                NxFilterChip(
                    selected = datos.tipo == t,
                    onClick = { cambiar(datos.copy(tipo = t)) },
                    label = { Text(t.nombre, maxLines = 1) },
                    modifier = Modifier.heightIn(min = ALTURA_TOQUE),
                )
            }
        }
        NxFormTextField(value = datos.titulo, onValueChange = { cambiar(datos.copy(titulo = it)) }, label = "Asunto")

        NxSectionTitle(title = "Va ligado a")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Destino.entries.forEach { d ->
                NxFilterChip(
                    selected = datos.destino == d,
                    onClick = { cambiar(datos.conDestino(d)) },
                    enabled = d != Destino.SERVICIO || opciones == null || opciones?.clientesServicio != null,
                    label = { Text(if (d == Destino.OPERATIVO) "Cliente" else d.nombre, maxLines = 1) },
                    modifier = Modifier.heightIn(min = ALTURA_TOQUE),
                )
            }
        }
        val dc = comoCotizacion(datos.destino)
        if (dc == null) {
            Text("No es de ningún cliente: queda como documento interno.", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
        } else {
            PickerField(
                label = dc.etiqueta,
                value = datos.eleccion()?.second.orEmpty(),
                placeholder = "Elegir",
                options = opciones?.de(dc).orEmpty(),
                optionText = { it.second },
                onPick = { elegido -> elegido?.let { cambiar(datos.conEleccion(it)) } },
                allowClear = false,
            )
        }

        NxFormTextField(value = datos.destinatario, onValueChange = { cambiar(datos.copy(destinatario = it)) }, label = "Para (empresa o persona, opcional)")
        NxFormTextField(value = datos.atencion, onValueChange = { cambiar(datos.copy(atencion = it)) }, label = "Atención (opcional)")
        NxFormTextField(
            value = datos.cuerpo,
            onValueChange = { cambiar(datos.copy(cuerpo = it)) },
            label = "Contenido",
            singleLine = false,
            minLines = 8,
            imeAction = androidx.compose.ui.text.input.ImeAction.Default,
        )
        Text(
            "La portada, el folio y la firma se ponen solos. Un renglón que empieza con guion sale como viñeta.",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        NxSecondaryButton(
            text = "Vista previa",
            icon = Icons.Outlined.PictureAsPdf,
            enabled = falta == null && ocupado == null,
            loading = ocupado == "pdf",
            onClick = { accion("pdf", "No se pudo armar la vista previa") { pdf = repo.vistaPrevia(datos.aBody()) } },
            modifier = Modifier.fillMaxWidth(),
        )
        error?.let { NxErrorBlock(it) }
    }

    pdf?.let { archivo ->
        DocumentoDialog(archivo = archivo, titulo = "Vista previa", mime = "application/pdf", onClose = { pdf = null })
    }

    if (confirmarSalida) {
        AlertDialog(
            onDismissRequest = { confirmarSalida = false },
            title = { Text("¿Salir sin guardar?") },
            text = { Text("Los cambios que no guardaste se pierden.") },
            confirmButton = { TextButton(onClick = { confirmarSalida = false; onCerrar() }) { Text("Salir", color = NxColors.DangerText) } },
            dismissButton = { TextButton(onClick = { confirmarSalida = false }) { Text("Seguir escribiendo") } },
        )
    }
}

/** El selector de proyectos / clientes es el mismo de «Mandar a…» de Cotizaciones. */
private fun comoCotizacion(d: Destino): DestinoCotizacion? = when (d) {
    Destino.PROYECTO -> DestinoCotizacion.PROYECTO
    Destino.SERVICIO -> DestinoCotizacion.SERVICIO
    Destino.OPERATIVO -> DestinoCotizacion.OPERATIVO
    Destino.INTERNO -> null
}
