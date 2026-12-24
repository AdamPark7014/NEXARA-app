package mx.nexara.mobile.nativeapp.ui.console.documentos

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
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
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.ResumenDocumentosDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DocumentosRepository
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacion
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacionRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.OpcionesMandarA
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Cuales
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Datos
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Destino
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Estado
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Tipo
import mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaDeEleccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCabeceraAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla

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

    abierto?.let { id ->
        if (id > 0 && !editando) {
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
        } else {
            EditorDocumento(
                repo = repo,
                id = id.takeIf { it > 0 },
                copiaDe = copiaDe,
                onCerrar = { cambio ->
                    // De uno que ya existe se vuelve a su hoja; de una copia, a la de donde salió.
                    if (id < 0) abierto = copiaDe
                    copiaDe = null
                    editando = false
                    if (cambio) recarga++
                },
                onAbrir = { nuevo ->
                    copiaDe = null
                    editando = false
                    abierto = nuevo
                    recarga++
                },
            )
        }
        return
    }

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
}

/** Una fila de la lista, igual que en iPhone: dibujo, asunto, «folio · tipo · de qué es» y su estado. */
@Composable
private fun FilaDocumento(f: DocumentoFilaDto, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).padding(14.dp),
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
 * Editor de un borrador. [id] null = nuevo, en blanco o copiado de [copiaDe]. [onCerrar] dice si algo cambió para
 * recargar; [onAbrir] pasa a la hoja del recién creado o emitido.
 */
@Composable
private fun EditorDocumento(
    repo: DocumentosRepository,
    id: Long?,
    copiaDe: Long?,
    onCerrar: (Boolean) -> Unit,
    onAbrir: (Long) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sesion = remember(context) { runCatching { AuthRepository(context).loadSession() }.getOrNull() }

    var ficha by remember(id) { mutableStateOf<DocumentoFilaDto?>(null) }
    var datos by remember(id) { mutableStateOf(Datos()) }
    var cargando by remember(id) { mutableStateOf(id != null || copiaDe != null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var aviso by remember(id) { mutableStateOf<String?>(null) }
    var cambios by remember(id) { mutableStateOf(false) }
    var huboCambio by remember(id) { mutableStateOf(false) }
    var ocupado by remember(id) { mutableStateOf<String?>(null) }
    var opciones by remember { mutableStateOf<OpcionesMandarA?>(null) }
    var pdf by remember { mutableStateOf<File?>(null) }
    var eligiendo by remember { mutableStateOf(false) }
    var confirmar by remember { mutableStateOf<String?>(null) }
    var recarga by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        opciones = DestinoCotizacionRules.opcionesMandarA(repo.opciones(), repo.opcionesServicio())
    }
    LaunchedEffect(id, recarga) {
        val leer = id ?: copiaDe ?: return@LaunchedEffect
        cargando = true
        error = null
        try {
            val f = repo.uno(leer)
            if (id != null) ficha = f
            datos = DocumentosRules.desde(f)
            cambios = id == null
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir el documento")
        } finally {
            cargando = false
        }
    }

    val emitido = DocumentosRules.emitido(ficha)
    val editable = DocumentosRules.puedeEditar(ficha, sesion?.id, sesion?.isSuperAdmin == true)
    val falta = DocumentosRules.falta(datos)
    val salir: () -> Unit = { if (cambios && editable) confirmar = "salir" else onCerrar(huboCambio) }
    BackHandler(onBack = salir)

    fun accion(nombre: String, bloque: suspend () -> Unit) {
        if (ocupado != null) return
        ocupado = nombre
        error = null
        scope.launch {
            try {
                bloque()
            } catch (e: Exception) {
                error = e.toUserMessage(
                    when (nombre) {
                        "emitir" -> "No se pudo emitir"
                        "pdf" -> "No se pudo armar el PDF"
                        else -> "No se pudo guardar"
                    },
                )
            } finally {
                ocupado = null
            }
        }
    }

    Column(Modifier.fillMaxSize().nxFondoDePantalla()) {
        // Sin flecha propia: la de la barra (y el gesto) pasa por `salir`, con su aviso de cambios sin guardar.
        Row(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = 4.dp, top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(
                    when {
                        id == null -> "Nuevo documento"
                        else -> ficha?.folio ?: "Documento"
                    },
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                )
                if (ficha != null) Text(ficha?.titulo.orEmpty(), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            ficha?.let { NxStatusChip(DocumentosRules.estadoTexto(it), if (emitido) NxTone.Success else NxTone.Neutral) }
            Box(Modifier.size(12.dp))
        }

        if (cargando) {
            NxSkeletonList(itemCount = 4, modifier = Modifier.padding(NxMedidas.MargenLateral))
            return@Column
        }
        if (id != null && ficha == null) {
            Box(Modifier.padding(NxMedidas.MargenLateral)) { NxErrorBlock(error ?: "No se pudo abrir el documento", onRetry = { recarga++ }) }
            return@Column
        }

        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            aviso?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Success) }
            error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }

            if (!editable) {
                HojaDocumento(ficha!!)
                Text(DocumentosRules.pista(ficha!!, false), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            } else {
                NxSectionTitle(title = "Tipo")
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Tipo.entries.forEach { t ->
                        NxFilterChip(
                            selected = datos.tipo == t,
                            onClick = { datos = datos.copy(tipo = t); cambios = true },
                            label = { Text(t.nombre, maxLines = 1) },
                            modifier = Modifier.heightIn(min = ALTURA_TOQUE),
                        )
                    }
                }
                NxFormTextField(value = datos.titulo, onValueChange = { datos = datos.copy(titulo = it); cambios = true }, label = "Asunto")

                NxSectionTitle(title = "Va ligado a")
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Destino.entries.forEach { d ->
                        val disponible = d != Destino.SERVICIO || opciones == null || opciones?.clientesServicio != null
                        NxFilterChip(
                            selected = datos.destino == d,
                            onClick = { datos = datos.conDestino(d); cambios = true },
                            enabled = disponible,
                            label = { Text(if (d == Destino.OPERATIVO) "Cliente" else d.nombre, maxLines = 1) },
                            modifier = Modifier.weight(1f).heightIn(min = ALTURA_TOQUE),
                        )
                    }
                }
                comoCotizacion(datos.destino)?.let { dc ->
                    NxPanelShell(onClick = { eligiendo = true }) {
                        Column(Modifier.fillMaxWidth().heightIn(min = ALTURA_TOQUE)) {
                            Text(dc.etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                            Text(
                                datos.eleccion()?.second ?: "Elegir",
                                style = MaterialTheme.typography.bodyLarge,
                                color = if (datos.eleccion() == null) NxColors.BrandDark else NxColors.Slate,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                NxFormTextField(value = datos.destinatario, onValueChange = { datos = datos.copy(destinatario = it); cambios = true }, label = "Para (empresa o persona, opcional)")
                NxFormTextField(value = datos.atencion, onValueChange = { datos = datos.copy(atencion = it); cambios = true }, label = "Atención (opcional)")
                NxFormTextField(
                    value = datos.cuerpo,
                    onValueChange = { datos = datos.copy(cuerpo = it); cambios = true },
                    label = "Contenido",
                    singleLine = false,
                    minLines = 8,
                    imeAction = androidx.compose.ui.text.input.ImeAction.Default,
                )
                Text(
                    falta?.let { "Para guardar, $it." } ?: "La portada, el folio y la firma los pone NEXARA al armar el PDF.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
        }

        // Acciones fijas abajo: a una mano, sin que el teclado las tape.
        Column(
            Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (editable) {
                NxPrimaryButton(
                    text = if (id == null) "Guardar borrador" else "Guardar cambios",
                    enabled = falta == null && (cambios || id == null) && ocupado == null,
                    loading = ocupado == "guardar",
                    onClick = {
                        accion("guardar") {
                            if (id == null) {
                                val r = repo.crear(datos.aBody())
                                onAbrir(r.id)
                            } else {
                                repo.guardar(id, datos.aBody())
                                cambios = false
                                huboCambio = true
                                aviso = "Documento guardado."
                            }
                        }
                    },
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSecondaryButton(
                        text = "Vista previa",
                        icon = Icons.Outlined.PictureAsPdf,
                        enabled = falta == null && ocupado == null,
                        loading = ocupado == "pdf",
                        onClick = { accion("pdf") { pdf = repo.vistaPrevia(datos.aBody()) } },
                        modifier = Modifier.weight(1f),
                    )
                    if (id != null) {
                        NxSecondaryButton(
                            text = "Emitir",
                            enabled = falta == null && ocupado == null,
                            loading = ocupado == "emitir",
                            onClick = { confirmar = "emitir" },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }

    if (eligiendo) {
        comoCotizacion(datos.destino)?.let { dc ->
            HojaDeEleccion(
                titulo = "¿A qué ${dc.etiqueta.lowercase()}?",
                opciones = opciones?.de(dc).orEmpty().takeIf { opciones != null },
                vacio = DestinoCotizacionRules.vacio(dc),
                onElegir = {
                    datos = datos.conEleccion(it)
                    cambios = true
                    eligiendo = false
                },
                onCerrar = { eligiendo = false },
            )
        }
    }

    pdf?.let { archivo ->
        DocumentoDialog(archivo = archivo, titulo = ficha?.folio ?: "Vista previa", mime = "application/pdf", onClose = { pdf = null })
    }

    confirmar?.let { que ->
        AlertDialog(
            onDismissRequest = { confirmar = null },
            title = {
                Text(
                    when (que) {
                        "emitir" -> "¿Emitir el documento?"
                        else -> "¿Salir sin guardar?"
                    },
                )
            },
            text = {
                Text(
                    when (que) {
                        "emitir" -> DocumentosRules.AL_EMITIR
                        else -> "Los cambios que no guardaste se pierden."
                    },
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmar = null
                    when (que) {
                        "emitir" -> accion("emitir") {
                            // Emite lo escrito: primero se guarda lo que falte.
                            if (cambios) {
                                repo.guardar(id!!, datos.aBody())
                                cambios = false
                                huboCambio = true
                            }
                            repo.emitir(id!!)
                            onAbrir(id)
                        }
                        else -> onCerrar(huboCambio)
                    }
                }) {
                    Text(
                        when (que) {
                            "emitir" -> "Emitir"
                            else -> "Salir"
                        },
                        color = if (que == "emitir") NxColors.BrandDark else NxColors.DangerText,
                    )
                }
            },
            dismissButton = { TextButton(onClick = { confirmar = null }) { Text("Cancelar") } },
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
