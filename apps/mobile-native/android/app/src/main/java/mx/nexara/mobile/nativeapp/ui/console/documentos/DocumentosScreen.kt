package mx.nexara.mobile.nativeapp.ui.console.documentos

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.io.File
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DocumentosRepository
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.activities.PersonAvatar
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacion
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.DestinoCotizacionRules
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.OpcionesMandarA
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Datos
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Destino
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Estado
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Tipo
import mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaDeEleccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Id de «Nuevo documento» en el editor (los reales son > 0). */
private const val NUEVO = -1L

private val ALTURA_TOQUE = 48.dp

/**
 * Documentos (`/erp/documentos`): cartas, oficios e informes con la portada de las cotizaciones. Lista con
 * pestañas por destino, estado y búsqueda; el editor guarda borradores, arma la vista previa en PDF y emite.
 * Emitido ya no se cambia: se ve y se comparte el PDF.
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
    var recarga by remember { mutableIntStateOf(0) }

    var filas by remember { mutableStateOf<List<DocumentoFilaDto>?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(buscar) {
        delay(250)
        buscarYa = buscar
    }
    val destino = DocumentosRules.PESTANAS[pestana]
    LaunchedEffect(pestana, estado, buscarYa, recarga) {
        cargando = true
        error = null
        try {
            filas = repo.listar(destino?.clave, estado.clave, buscarYa)
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar los documentos")
        } finally {
            cargando = false
        }
    }

    abierto?.let { id ->
        EditorDocumento(
            repo = repo,
            id = id.takeIf { it > 0 },
            onCerrar = { cambio ->
                abierto = null
                if (cambio) recarga++
            },
            onAbrir = { nuevo -> abierto = nuevo; recarga++ },
        )
        return
    }

    val hayFiltro = destino != null || estado != Estado.TODOS || buscarYa.isNotBlank()
    NxScreenScaffold(
        isRefreshing = cargando && filas != null,
        onRefresh = { recarga++ },
        cabeceraFija = {
            NxTabs(
                options = DocumentosRules.PESTANAS.map(DocumentosRules::etiquetaPestana),
                selectedIndex = pestana,
                onSelect = { pestana = it },
            )
            Column(Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                NxSearchField(value = buscar, onValueChange = { buscar = it }, placeholder = "Buscar folio, asunto o destinatario")
                NxSegmented(
                    options = Estado.entries.map { it.etiqueta },
                    selectedIndex = Estado.entries.indexOf(estado),
                    onSelect = { estado = Estado.entries[it] },
                )
            }
        },
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        ) {
            item(key = "nuevo") {
                NxPrimaryButton(text = "Nuevo documento", onClick = { abierto = NUEVO }, icon = Icons.Outlined.Add)
            }
            val lista = filas
            when {
                error != null && lista == null -> item(key = "error") { NxErrorBlock(error!!, onRetry = { recarga++ }) }
                lista == null -> item(key = "cargando") { NxSkeletonList(itemCount = 5) }
                lista.isEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = DocumentosRules.vacioTitulo(hayFiltro),
                        subtitle = DocumentosRules.vacioDetalle(hayFiltro),
                        icon = Icons.Outlined.Description,
                    )
                }
                else -> {
                    if (error != null) item(key = "error") { NxErrorBlock(error!!, onRetry = { recarga++ }) }
                    items(lista, key = { it.id }) { f -> FilaDocumento(f, onClick = { abierto = f.id }) }
                }
            }
        }
    }
}

@Composable
private fun FilaDocumento(f: DocumentoFilaDto, onClick: () -> Unit) {
    NxCard(onClick = onClick, contentPadding = PaddingValues(14.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).background(NxColors.BrandSoft, RoundedCornerShape(12.dp)),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    Tipo.de(f.tipo).nombre.take(1),
                    style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.BrandDark,
                )
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    f.titulo?.trim()?.ifEmpty { null } ?: "Sin asunto",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(DocumentosRules.secundario(f), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    "${Destino.de(f.destino).nombre} · ${DocumentosRules.ligaDe(f)}",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                NxStatusChip(DocumentosRules.estadoTexto(f), if (DocumentosRules.emitido(f)) NxTone.Success else NxTone.Neutral)
                Text(DocumentosRules.fechaDe(f), style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                f.autor?.nombre?.let { PersonAvatar(it, f.autor.avatarUrl, size = 24.dp) }
            }
        }
    }
}

/**
 * Ficha y editor de un documento. [id] null = nuevo. [onCerrar] dice si algo cambió para recargar la lista;
 * [onAbrir] pasa al documento recién creado.
 */
@Composable
private fun EditorDocumento(
    repo: DocumentosRepository,
    id: Long?,
    onCerrar: (Boolean) -> Unit,
    onAbrir: (Long) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sesion = remember(context) { runCatching { AuthRepository(context).loadSession() }.getOrNull() }

    var ficha by remember(id) { mutableStateOf<DocumentoFilaDto?>(null) }
    var datos by remember(id) { mutableStateOf(Datos()) }
    var cargando by remember(id) { mutableStateOf(id != null) }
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
        if (id == null) return@LaunchedEffect
        cargando = true
        error = null
        try {
            val f = repo.uno(id)
            ficha = f
            datos = DocumentosRules.desde(f)
            cambios = false
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir el documento")
        } finally {
            cargando = false
        }
    }

    val emitido = DocumentosRules.emitido(ficha)
    val editable = DocumentosRules.puedeEditar(ficha, sesion?.id, sesion?.isSuperAdmin == true)
    val falta = DocumentosRules.falta(datos)
    val salir = { if (cambios && editable) confirmar = "salir" else onCerrar(huboCambio) }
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
                        "borrar" -> "No se pudo eliminar"
                        "pdf" -> "No se pudo armar el PDF"
                        else -> "No se pudo guardar"
                    },
                )
            } finally {
                ocupado = null
            }
        }
    }

    Column(Modifier.fillMaxSize().background(NxColors.Surface)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = salir) { Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Volver a Documentos") }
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
                FichaSoloLectura(ficha!!, emitido)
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
            Modifier.fillMaxWidth().background(NxColors.Card).padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (!editable) {
                if (emitido) {
                    NxPrimaryButton(
                        text = "Ver PDF",
                        icon = Icons.Outlined.PictureAsPdf,
                        loading = ocupado == "pdf",
                        onClick = { accion("pdf") { pdf = repo.pdf(ficha!!.id, ficha?.folio) } },
                    )
                }
            } else {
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
                            // Emite lo guardado: primero se guardan los cambios.
                            enabled = falta == null && !cambios && ocupado == null,
                            loading = ocupado == "emitir",
                            onClick = { confirmar = "emitir" },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                if (id != null) {
                    TextButton(onClick = { confirmar = "borrar" }, enabled = ocupado == null, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                        Text("Eliminar borrador", color = NxColors.DangerText)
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
                        "borrar" -> "¿Eliminar este borrador?"
                        else -> "¿Salir sin guardar?"
                    },
                )
            },
            text = {
                Text(
                    when (que) {
                        "emitir" -> "Al emitirlo ya no se puede editar."
                        "borrar" -> "Se borra y no se puede recuperar."
                        else -> "Los cambios que no guardaste se pierden."
                    },
                )
            },
            confirmButton = {
                TextButton(onClick = {
                    confirmar = null
                    when (que) {
                        "emitir" -> accion("emitir") {
                            repo.emitir(id!!)
                            huboCambio = true
                            aviso = "Documento emitido."
                            recarga++
                        }
                        "borrar" -> accion("borrar") {
                            repo.eliminar(id!!)
                            onCerrar(true)
                        }
                        else -> onCerrar(huboCambio)
                    }
                }) {
                    Text(
                        when (que) {
                            "emitir" -> "Emitir"
                            "borrar" -> "Eliminar"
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

@Composable
private fun FichaSoloLectura(f: DocumentoFilaDto, emitido: Boolean) {
    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Dato("Tipo", Tipo.de(f.tipo).nombre)
            Dato("Asunto", f.titulo.orEmpty())
            Dato("Va ligado a", "${Destino.de(f.destino).nombre} · ${DocumentosRules.ligaDe(f)}")
            f.destinatario?.takeIf { it.isNotBlank() }?.let { Dato("Para", it) }
            f.atencion?.takeIf { it.isNotBlank() }?.let { Dato("Atención", it) }
            f.autor?.nombre?.let { Dato("Lo hizo", it) }
            Dato(if (emitido) "Emitido" else "Última edición", DocumentosRules.fechaDe(f))
        }
    }
    if (!f.cuerpo.isNullOrBlank()) {
        NxCard { Text(f.cuerpo, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate) }
    }
    if (!emitido) {
        Text("Solo quien lo hizo puede cambiar este borrador.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
    }
}

@Composable
private fun Dato(etiqueta: String, valor: String) {
    Column {
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        Text(valor, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
    }
}

/** El selector de proyectos / clientes es el mismo de «Mandar a…» de Cotizaciones. */
private fun comoCotizacion(d: Destino): DestinoCotizacion? = when (d) {
    Destino.PROYECTO -> DestinoCotizacion.PROYECTO
    Destino.SERVICIO -> DestinoCotizacion.SERVICIO
    Destino.OPERATIVO -> DestinoCotizacion.OPERATIVO
    Destino.INTERNO -> null
}
