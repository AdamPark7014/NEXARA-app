package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBoton
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.PictureAsPdf
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import androidx.compose.material3.AlertDialog
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionGrupoDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionPartidaDto
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.PorRol
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/**
 * Una cotización por dentro.
 *
 * El editor de la web tiene cinco secciones (portada, objetivo, alcance, planos
 * y partidas) porque ahí se **arma** la propuesta. Aquí se consulta, así que el
 * orden es otro: primero de quién es y cuánto, luego en qué se va ese dinero
 * —las partidas agrupadas en Equipos, Materiales y Mano de obra, que es la
 * pregunta que hace un cliente delante—, después lo que se prometió (términos)
 * y quién respondió por ella. Y arriba del todo, el PDF: el documento que el
 * cliente ya tiene, para enseñarlo o reenviarlo desde donde estés. Debajo, lo único que se decide aquí
 * y solo cuando el estado lo permite ([CotizacionesRules.accion]): decir que ya salió y marcarla como ganada.
 */
@Composable
fun CotizacionDetalleScreen(
    cotizacionId: Long,
    /** El proyecto que nació de ella (fila «Proyecto» de la ficha); null = el rol no abre Proyectos. */
    onAbrirProyecto: ((Long) -> Unit)? = null,
    vm: CotizacionDetalleViewModel = viewModel(),
) {
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    val esDireccion = remember(context) { PorRol.esDireccion(AuthRepository(context).loadSession()) }
    val snackbar = rememberNxSnackbarHostState()
    var dialogo by remember { mutableStateOf<CotizacionesRules.Accion?>(null) }
    // «¿Para qué es?» (8.2): vive en la pantalla para que el diálogo de la acción la mande junto.
    var destino by remember(cotizacionId) { mutableStateOf<DestinoCotizacion?>(null) }
    var eleccion by remember(cotizacionId) { mutableStateOf<Pair<Long, String>?>(null) }
    val pideDestino = DestinoCotizacionRules.pide(state.cotizacion)
    LaunchedEffect(pideDestino) { if (pideDestino) vm.cargarOpcionesDestino() }
    val elegido = if (pideDestino) DestinoCotizacionRules.elegido(destino, eleccion?.first) else null
    val faltaDestino = if (pideDestino) DestinoCotizacionRules.falta(destino, eleccion?.first) else null

    LaunchedEffect(cotizacionId) { vm.cargar(cotizacionId) }

    // En el ámbito de la pantalla: `limpiarAccion` cambia la clave y cancelaría el aviso a media frase.
    val alcance = rememberCoroutineScope()
    LaunchedEffect(state.avisoAccion) {
        val aviso = state.avisoAccion ?: return@LaunchedEffect
        vm.limpiarAccion()
        alcance.launch { snackbar.showSnackbar(aviso) }
    }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            state.avisoRefresco?.let { aviso ->
                item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) }
            }

            if (state.cargando && !state.hayDatos) {
                item(key = "esqueleto") { NxSkeletonList(itemCount = 3, itemHeight = 150.dp) }
            }

            // Error y vacío nunca coinciden: el error solo se pinta cuando no
            // hay detalle cargado, y el vacío solo cuando sí lo hay.
            state.error?.takeIf { !state.hayDatos }?.let { error ->
                item(key = "error") { NxErrorBlock(error, onRetry = { vm.cargar(cotizacionId) }) }
            }

            val cotizacion = state.cotizacion
            if (cotizacion != null) {
                val accion = CotizacionesRules.accion(cotizacion, esDireccion)

                item(key = "cabeza") { CabezaDeCotizacion(cotizacion, onAbrirProyecto) }

                item(key = "pdf") {
                    BotonDePdf(
                        // Un solo botón principal: si hay algo que decidir, es eso.
                        principal = accion == null,
                        descargando = state.descargandoPdf,
                        error = state.errorPdf,
                        onAbrir = vm::abrirPdf,
                        onAbrirInterno = vm::abrirPdfInterno,
                        onDescartarError = vm::limpiarErrorPdf,
                    )
                }

                if (accion != null && pideDestino) {
                    item(key = "destino") {
                        SeccionMandarA(
                            destino = destino,
                            onDestino = {
                                if (destino != it) eleccion = null
                                destino = it
                            },
                            eleccion = eleccion,
                            onEleccion = { eleccion = it },
                            opciones = state.opcionesDestino,
                            error = state.errorOpcionesDestino,
                            onReintentar = vm::cargarOpcionesDestino,
                            habilitado = !state.enviandoAccion,
                        )
                    }
                }
                if (accion != null) {
                    item(key = "accion") {
                        AccionDeCotizacion(
                            accion,
                            onAbrir = { dialogo = accion },
                            falta = faltaDestino,
                        )
                    }
                }
                CotizacionesRules.avisoFaltas(cotizacion)?.let { faltan ->
                    item(key = "faltas") {
                        Text(faltan, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                }

                item(key = "importes") { ImportesDeCotizacion(cotizacion) }

                partidasDeCotizacion(cotizacion)

                terminosDeCotizacion(cotizacion)

                participantesDeCotizacion(cotizacion)
            }

        }

        NxSnackbarHost(
            snackbar,
            modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 16.dp),
        )
    }

    val abierta = state.cotizacion
    if (abierta != null) {
        val cerrar = {
            dialogo = null
            vm.limpiarAccion()
        }
        when (dialogo) {
            CotizacionesRules.Accion.MARCAR_ENVIADA -> DialogoMarcarEnviada(
                enviando = state.enviandoAccion,
                error = state.errorAccion,
                onCerrar = cerrar,
                onConfirmar = { medio -> vm.marcarEnviada(medio, elegido) { dialogo = null } },
            )
            CotizacionesRules.Accion.APROBAR -> DialogoAprobar(
                texto = CotizacionesRules.confirmacionAprobar(abierta),
                enviando = state.enviandoAccion,
                error = state.errorAccion,
                onCerrar = cerrar,
                onConfirmar = { vm.aprobar(elegido) { dialogo = null } },
            )
            null -> Unit
        }
    }

    // El PDF dentro de la app: se ve aunque el teléfono no tenga lector, y desde aquí se guarda
    // (selector de carpeta de Android) o se manda por WhatsApp con su nombre y su tipo.
    state.pdfAbierto?.let { pdf ->
        DocumentoDialog(
            archivo = pdf.archivo,
            titulo = pdf.titulo,
            mime = "application/pdf",
            onClose = vm::cerrarPdf,
        )
    }
}

/** Lo que le toca decidir aquí a quien la mira. */
@Composable
internal fun AccionDeCotizacion(
    accion: CotizacionesRules.Accion,
    onAbrir: () -> Unit,
    /** Lo que falta antes (8.2: para qué es). El botón no se apaga callado: dice qué. */
    falta: String? = null,
) {
    // Capataz 13-12: sin tarjeta ni párrafo de relleno; el botón dice qué hacer.
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        MoreBoton(
            onClick = onAbrir,
            enabled = falta == null,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                when (accion) {
                    CotizacionesRules.Accion.MARCAR_ENVIADA -> "Marcar como enviada"
                    CotizacionesRules.Accion.APROBAR -> "La ganamos"
                },
                fontWeight = FontWeight.SemiBold,
            )
        }
        falta?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText) }
    }
}

@Composable
private fun DialogoMarcarEnviada(
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (CotizacionesRules.MedioEnvio) -> Unit,
) {
    var medio by remember { mutableStateOf(CotizacionesRules.MedioEnvio.WHATSAPP) }
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = {
            Text(
                "¿Cómo salió?",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                CotizacionesRules.MedioEnvio.entries.forEach { opcion ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !enviando) { medio = opcion },
                    ) {
                        RadioButton(selected = medio == opcion, onClick = { medio = opcion }, enabled = !enviando)
                        Text(opcion.etiqueta, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    }
                }
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = { onConfirmar(medio) },
                enabled = !enviando,
            ) { Text(if (enviando) "Enviando…" else "Marcar como enviada", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Mejor no") }
        },
    )
}

@Composable
private fun DialogoAprobar(
    texto: String,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = { if (!enviando) onCerrar() },
        title = {
            Text(
                "¿La ganamos?",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            }
        },
        confirmButton = {
            MoreBoton(
                onClick = onConfirmar,
                enabled = !enviando,
            ) { Text(if (enviando) "Enviando…" else "Sí, la ganamos", fontWeight = FontWeight.SemiBold) }
        },
        dismissButton = {
            TextButton(onClick = onCerrar, enabled = !enviando) { Text("Mejor no") }
        },
    )
}

/**
 * La ficha (dirección v2): arriba, sin tarjeta, el folio con su estado, el cliente en grande y el proyecto; debajo, las etapas del flujo
 * (Borrador › Enviada › Ganada › Proyecto › Facturada) y los datos para decidir. Mismas etapas que la ficha de la web (`etapasDe`).
 */
@Composable
internal fun CabezaDeCotizacion(cotizacion: CotizacionDetalleDto, onAbrirProyecto: ((Long) -> Unit)? = null) {
    val c = NxTheme.colors
    val estado = CotizacionesRules.estado(cotizacion.estado)
    val etapas = remember(cotizacion) { CotizacionesRules.etapas(cotizacion) }
    val cliente = cotizacion.clientCompany?.trim()?.ifEmpty { null } ?: cotizacion.clientName?.trim()?.ifEmpty { null }

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    cotizacion.folio?.trim()?.ifEmpty { null } ?: "Sin folio",
                    style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                    color = c.muted,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                NxStatusChip(CotizacionesRules.etiquetaEstado(cotizacion), estado.tono())
            }
            Text(
                cliente ?: "Sin cliente",
                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                color = c.fg,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            cotizacion.projectName?.trim()?.ifEmpty { null }?.let { Text(it, style = MaterialTheme.typography.bodyLarge, color = c.fg2) }
        }

        EtapasDeCotizacion(etapas)

        MoreTarjeta {
            Linea("Contacto", cotizacion.clientName)
            Linea("Segmento", cotizacion.segmentoEtiqueta)
            Linea("Emisión", CotizacionesRules.fechaCorta(cotizacion.issueDate))
            Linea("Vigente hasta", CotizacionesRules.fechaCorta(cotizacion.validUntil))
            Linea("Enviada", CotizacionesRules.fechaCorta(cotizacion.sentAt))
            Linea("Al correo", cotizacion.sentToEmail)
            Linea("Elaboró", cotizacion.elaboro?.nombre)
            // Lo que salió de ella una vez ganada: el proyecto (a un toque si el rol lo abre), su factura y su cobro.
            cotizacion.hilo?.proyecto?.let { p ->
                val id = p.id
                val titulo = p.title?.trim()?.ifEmpty { null } ?: "Ver proyecto"
                if (id != null && onAbrirProyecto != null) LineaToque("Proyecto", titulo) { onAbrirProyecto(id) } else Linea("Proyecto", titulo)
            }
            Linea("Factura", CotizacionesRules.facturaTexto(cotizacion))
            Linea("Cobro", CotizacionesRules.cobroTexto(cotizacion))

            CotizacionesRules.asignacionTexto(cotizacion)?.let { asignacion ->
                Text(asignacion, style = MaterialTheme.typography.labelMedium, color = NxColors.BrandDark)
            }
            cotizacion.asignadoNota?.trim()?.ifEmpty { null }?.let { nota ->
                Text("«$nota»", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            CotizacionesRules.rechazoTexto(cotizacion)?.let { rechazo ->
                Text(
                    rechazo,
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.DangerText,
                )
            }
        }
    }
}

/** «Proyecto — Clínica Santa Elena ›»: una línea del resumen que abre su pantalla (48 de alto). */
@Composable
private fun LineaToque(etiqueta: String, valor: String, onClick: () -> Unit) {
    val c = NxTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Abrir $etiqueta", onClick = onClick),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = c.muted, modifier = Modifier.weight(0.42f))
        Row(Modifier.weight(0.58f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(valor, style = MaterialTheme.typography.bodySmall, color = c.brandText, modifier = Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            Icon(androidx.compose.material.icons.Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
        }
    }
}

/** «Etiqueta — valor» en una fila; no se pinta nada si el valor está vacío. */
@Composable
private fun Linea(etiqueta: String, valor: String?) {
    val texto = valor?.trim()?.ifEmpty { null } ?: return
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Text(
            etiqueta,
            style = MaterialTheme.typography.labelMedium,
            color = NxColors.Muted,
            modifier = Modifier.weight(0.42f),
        )
        Text(
            texto,
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Slate,
            modifier = Modifier.weight(0.58f),
        )
    }
}

/**
 * El PDF de la propuesta.
 *
 * Vive arriba: quien abre una cotización en el teléfono casi siempre está delante del cliente o a
 * punto de reenviársela. Mientras baja, el botón se bloquea y lo dice; si falla, el aviso va aparte y
 * no toca el detalle que se está leyendo.
 */
@Composable
internal fun BotonDePdf(
    principal: Boolean,
    descargando: Boolean,
    error: String?,
    onAbrir: () -> Unit,
    onAbrirInterno: () -> Unit,
    onDescartarError: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        // Los dos PDF son del mismo tamaño y llevan el mismo ícono, lado a lado: el final es el de enviar al cliente; el interno trae costo y margen.
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
            if (principal) {
                MoreBoton(onClick = onAbrir, enabled = !descargando, modifier = Modifier.weight(1f)) {
                    ContenidoBotonPdf(descargando, colorProgreso = NxColors.Card)
                }
            } else {
                MoreBotonContorno(onClick = onAbrir, enabled = !descargando, modifier = Modifier.weight(1f)) {
                    ContenidoBotonPdf(descargando, colorProgreso = NxColors.Brand)
                }
            }
            MoreBotonContorno(onClick = onAbrirInterno, enabled = !descargando, modifier = Modifier.weight(1f)) {
                Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text("PDF interno")
            }
        }
        if (error != null) {
            NxErrorBlock(error, onRetry = { onDescartarError(); onAbrir() })
        }
    }
}

@Composable
private fun ContenidoBotonPdf(descargando: Boolean, colorProgreso: androidx.compose.ui.graphics.Color) {
    if (descargando) {
        CircularProgressIndicator(
            modifier = Modifier.size(16.dp),
            strokeWidth = 2.dp,
            color = colorProgreso,
        )
        Spacer(Modifier.size(10.dp))
        Text("Bajando…")
    } else {
        Icon(Icons.Default.PictureAsPdf, contentDescription = null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.size(8.dp))
        Text("PDF final")
    }
}

/**
 * Subtotal, impuestos y total, con el total destacado. Los renglones de arriba dependen de dónde se aplicó el margen (`marginMode`): ver
 * `CotizacionesRules.renglonesDeImportes`. Una cotización sin el campo se ve como siempre.
 */
@Composable
internal fun ImportesDeCotizacion(cotizacion: CotizacionDetalleDto) {
    val moneda = cotizacion.currency?.trim()?.uppercase()?.takeIf { it.isNotEmpty() && it != "MXN" }

    MoreTarjeta {
        CotizacionesRules.renglonesDeImportes(cotizacion).forEach { FilaImporte(it.etiqueta, it.valor) }
        HorizontalDivider(color = NxColors.Surface)
        FilaImporte(
            etiqueta = "Total",
            valor = CotizacionesRules.pesos(cotizacion.total) + (moneda?.let { " $it" } ?: ""),
            destacado = true,
        )
        cotizacion.totalesPorGrupo?.let { porGrupo ->
            Text(
                "Por grupo: " + listOfNotNull(
                    porGrupo.equipos?.let { "equipos ${CotizacionesRules.pesos(it)}" },
                    porGrupo.materiales?.let { "materiales ${CotizacionesRules.pesos(it)}" },
                    porGrupo.manoDeObra?.let { "mano de obra ${CotizacionesRules.pesos(it)}" },
                ).joinToString(" · "),
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
            )
        }
        if (cotizacion.incluyeInstalacion == false) {
            Text(
                "Solo suministro: esta propuesta no cobra instalación.",
                style = MaterialTheme.typography.labelSmall,
                color = NxColors.Muted,
            )
        }
    }
}

@Composable
private fun FilaImporte(etiqueta: String, valor: String, destacado: Boolean = false) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            etiqueta,
            style = if (destacado) {
                MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold)
            } else {
                MaterialTheme.typography.bodySmall
            },
            color = if (destacado) NxColors.Slate else NxColors.Muted,
            modifier = Modifier.weight(1f),
        )
        Text(
            valor,
            style = if (destacado) {
                MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum")
            } else {
                MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum")
            },
            color = NxColors.Slate,
            textAlign = TextAlign.End,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/**
 * Las partidas, agrupadas como en la propuesta técnica.
 *
 * Los grupos llegan abiertos: quien entra quiere ver en qué se va el dinero, y
 * obligarle a tocar tres veces para saberlo sería esconderlo. Se pueden cerrar
 * para llegar antes al total cuando la propuesta tiene veinte conceptos.
 *
 * Es una extensión de `LazyListScope` (y no un composable suelto) para que cada
 * partida sea su propio elemento de la lista: con dos docenas de conceptos, una
 * columna dentro de un solo `item` se compone entera en cada recomposición.
 */
internal fun androidx.compose.foundation.lazy.LazyListScope.partidasDeCotizacion(
    cotizacion: CotizacionDetalleDto,
) {
    val grupos = CotizacionesRules.gruposConPartidas(cotizacion)

    item(key = "partidas-cabecera") {
        MoreCabecera(
            titulo = "Partidas",
            trailing = CotizacionesRules.totalPartidas(cotizacion).takeIf { it > 0 }?.toString(),
        )
    }

    if (grupos.isEmpty()) {
        item(key = "partidas-vacio") {
            NxEmptyState(
                title = "Sin partidas",
                subtitle = "Esta cotización todavía no tiene conceptos capturados; se agregan desde la computadora.",
                icon = IconosModulo.Cotizaciones,
            )
        }
        return
    }

    // La clave lleva el índice además del grupo: dos grupos con la misma clave
    // (o sin ninguna) reventarían la lista con claves repetidas.
    grupos.forEachIndexed { indice, grupo ->
        item(key = "grupo-$indice-${grupo.grupo.orEmpty()}") {
            GrupoDePartidas(grupo)
        }
    }
}

@Composable
private fun GrupoDePartidas(grupo: CotizacionGrupoDto) {
    var abierto by remember(grupo.grupo) { mutableStateOf(true) }
    val partidas = grupo.partidas.orEmpty()

    // Solo la cabecera abre y cierra: si toda la tarjeta fuera el interruptor,
    // intentar leer una partida larga la cerraría de un dedazo.
    MoreTarjeta {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clickable { abierto = !abierto },
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    CotizacionesRules.etiquetaGrupo(grupo),
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                )
                Text(
                    if (partidas.size == 1) "1 concepto" else "${partidas.size} conceptos",
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                )
            }
            Text(
                CotizacionesRules.pesos(grupo.subtotal),
                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            Icon(
                if (abierto) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                contentDescription = if (abierto) "Cerrar el grupo" else "Abrir el grupo",
                tint = NxColors.Muted,
                modifier = Modifier.size(20.dp),
            )
        }

        if (abierto) {
            partidas.forEachIndexed { indice, partida ->
                if (indice > 0) HorizontalDivider(color = NxColors.Surface)
                FilaDePartida(partida)
            }
        }
    }
}

@Composable
private fun FilaDePartida(partida: CotizacionPartidaDto) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                CotizacionesRules.partidaTitulo(partida),
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            partida.description?.trim()?.ifEmpty { null }?.let { descripcion ->
                Text(
                    descripcion,
                    style = MaterialTheme.typography.labelSmall,
                    color = NxColors.Muted,
                    maxLines = 4,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            CotizacionesRules.partidaCantidadTexto(partida)?.let { cantidad ->
                Text(cantidad, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
            }
        }
        Text(
            CotizacionesRules.partidaImporteTexto(partida),
            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
            color = NxColors.Slate,
            textAlign = TextAlign.End,
        )
    }
}

/** Términos y condiciones: cerrados, porque es texto largo que no se lee de pie. */
private fun androidx.compose.foundation.lazy.LazyListScope.terminosDeCotizacion(
    cotizacion: CotizacionDetalleDto,
) {
    val partes = cotizacion.terminos?.partes.orEmpty().filter { !it.texto.isNullOrBlank() }
    if (partes.isEmpty()) return

    item(key = "terminos") {
        var abierto by remember { mutableStateOf(false) }
        MoreTarjeta {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { abierto = !abierto },
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        cotizacion.terminos?.titulo?.trim()?.ifEmpty { null } ?: "Términos y condiciones",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        color = NxColors.Slate,
                    )
                    Text(
                        if (partes.size == 1) "1 condición" else "${partes.size} condiciones",
                        style = MaterialTheme.typography.labelSmall,
                        color = NxColors.Muted,
                    )
                }
                Icon(
                    if (abierto) Icons.Default.ExpandLess else Icons.Default.ExpandMore,
                    contentDescription = if (abierto) "Cerrar los términos" else "Abrir los términos",
                    tint = NxColors.Muted,
                    modifier = Modifier.size(20.dp),
                )
            }
            if (abierto) {
                partes.forEach { parte ->
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            parte.titulo?.trim()?.ifEmpty { null } ?: "Condición",
                            style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                            color = NxColors.Slate,
                        )
                        Text(
                            parte.texto.orEmpty(),
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                        )
                    }
                    Spacer(Modifier.height(2.dp))
                }
            }
        }
    }
}

/**
 * Quién respondió por esta cotización.
 *
 * No es un adorno: el folio lleva las siglas de quienes intervinieron, y esta
 * lista es la que lo explica — quién la revisó, quién la aprobó y quién la
 * mandó.
 */
private fun androidx.compose.foundation.lazy.LazyListScope.participantesDeCotizacion(
    cotizacion: CotizacionDetalleDto,
) {
    val participantes = cotizacion.participantes.orEmpty().filter { !it.nombre.isNullOrBlank() }
    if (participantes.isEmpty()) return

    item(key = "participantes") {
        MoreTarjeta {
            Text(
                "Quién intervino",
                style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
            )
            cotizacion.cadenaParticipantes?.trim()?.ifEmpty { null }?.let { cadena ->
                Text(
                    cadena,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            participantes.forEach { persona ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            persona.nombre.orEmpty(),
                            style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                            color = NxColors.Slate,
                        )
                        listOfNotNull(
                            persona.puesto?.trim()?.ifEmpty { null },
                            CotizacionesRules.fechaCorta(persona.at),
                        ).joinToString(" · ").ifEmpty { null }?.let { pie ->
                            Text(pie, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                        }
                    }
                    NxStatusChip(
                        persona.rolEtiqueta?.trim()?.ifEmpty { null } ?: persona.rol.orEmpty(),
                        NxTone.Neutral,
                    )
                }
            }
        }
    }
}
