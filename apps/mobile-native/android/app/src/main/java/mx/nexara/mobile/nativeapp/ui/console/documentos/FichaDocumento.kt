package mx.nexara.mobile.nativeapp.ui.console.documentos

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material3.AlertDialog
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.io.File
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.DocumentosRepository
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Destino
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.Tipo
import mx.nexara.mobile.nativeapp.ui.console.documentos.DocumentosRules.TipoBloque
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxEnPanelDerecho
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoDePantalla

/** El papel es siempre blanco, también en tema oscuro: es como lo recibe el cliente. */
private val PAPEL = Color.White
private val TINTA = Color(0xFF14191F)
private val TINTA_SUAVE = Color(0xFF5B6672)

/** El documento para leer, y lo que cada quien puede hacer con él: los botones salen de `acceso`, no del puesto. */
@Composable
internal fun FichaDocumento(
    repo: DocumentosRepository,
    id: Long,
    onVolver: () -> Unit,
    onEditar: () -> Unit,
    onOtroIgual: () -> Unit,
    onCambio: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val sesion = remember(context) { runCatching { AuthRepository(context).loadSession() }.getOrNull() }
    var ficha by remember(id) { mutableStateOf<DocumentoFilaDto?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var ocupado by remember(id) { mutableStateOf<String?>(null) }
    var confirmar by remember(id) { mutableStateOf<String?>(null) }
    var pdf by remember(id) { mutableStateOf<File?>(null) }
    var recarga by remember(id) { mutableIntStateOf(0) }

    LaunchedEffect(id, recarga) {
        error = null
        try {
            ficha = repo.uno(id)
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudo abrir el documento")
        }
    }
    // Al lado de su lista, el gesto de atrás lo lleva el panel.
    BackHandler(enabled = !LocalNxEnPanelDerecho.current, onBack = onVolver)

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

    val f = ficha
    val editable = f != null && DocumentosRules.puedeEditar(f, sesion?.id, sesion?.isSuperAdmin == true)
    Column(Modifier.fillMaxSize().nxFondoDePantalla()) {
        Row(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = 4.dp, top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                f?.folio?.trim()?.ifEmpty { null } ?: "Documento",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Slate,
                modifier = Modifier.weight(1f),
            )
            f?.let { NxStatusChip(DocumentosRules.estadoTexto(it), if (DocumentosRules.emitido(it)) NxTone.Success else NxTone.Neutral) }
            Box(Modifier.size(12.dp))
        }

        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            error?.let { NxErrorBlock(it, onRetry = { recarga++ }) }
            if (f == null) {
                if (error == null) NxSkeletonList(itemCount = 4)
                return@Column
            }
            HojaDocumento(f)
            Text(DocumentosRules.pista(f, editable), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            Dato("Tipo", Tipo.de(f.tipo).nombre)
            val abrirProyecto = LocalAbrirFicha.current.proyecto.con(f.proyecto?.id)
            if (abrirProyecto != null) NxRenglonFicha("De qué es", "Proyecto · ${DocumentosRules.ligaDe(f)}", onClick = abrirProyecto)
            else Dato("De qué es", if (Destino.de(f.destino) == Destino.INTERNO) "Interno" else "${Destino.de(f.destino).nombre} · ${DocumentosRules.ligaDe(f)}")
            if (f.acceso?.corregir == true) {
                CorregirBoton(
                    modulo = ModuloCorreccion.DOCUMENTO,
                    registro = f.id.toString(),
                    version = f.estado,
                    onHecho = {
                        recarga++
                        onCambio()
                    },
                )
            }
            if (f.acceso?.eliminar ?: editable) {
                TextButton(onClick = { confirmar = "borrar" }, enabled = ocupado == null, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                    Text("Borrar el borrador", color = NxColors.DangerText)
                }
            }
        }

        if (f != null) {
            // Fijas abajo: a una mano.
            Column(
                Modifier.fillMaxWidth().background(NxColors.Card).padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val emite = f.acceso?.emitir ?: editable
                val verPdf = { accion("pdf", "No se pudo abrir el PDF") { pdf = repo.pdf(f.id, f.folio) } }
                if (emite) {
                    NxPrimaryButton(text = "Emitir", enabled = ocupado == null, loading = ocupado == "emitir", onClick = { confirmar = "emitir" })
                } else {
                    NxPrimaryButton(text = "Ver PDF", icon = Icons.Outlined.PictureAsPdf, enabled = ocupado == null, loading = ocupado == "pdf", onClick = verPdf)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (editable) NxSecondaryButton(text = "Editar", enabled = ocupado == null, onClick = onEditar, modifier = Modifier.weight(1f))
                    if (emite) NxSecondaryButton(text = "PDF", enabled = ocupado == null, loading = ocupado == "pdf", onClick = verPdf, modifier = Modifier.weight(1f))
                    NxSecondaryButton(text = "Otro igual", enabled = ocupado == null, onClick = onOtroIgual, modifier = Modifier.weight(1f))
                }
            }
        }
    }

    pdf?.let { archivo ->
        DocumentoDialog(archivo = archivo, titulo = f?.folio ?: "Documento", mime = "application/pdf", onClose = { pdf = null })
    }

    confirmar?.let { que ->
        val emitir = que == "emitir"
        AlertDialog(
            onDismissRequest = { confirmar = null },
            title = { Text(if (emitir) "¿Emitir el documento?" else "¿Borrar el borrador?") },
            text = { Text(if (emitir) DocumentosRules.AL_EMITIR else "Se quita de la lista de todos.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmar = null
                    if (emitir) {
                        accion("emitir", "No se pudo emitir") {
                            repo.emitir(id)
                            recarga++
                            onCambio()
                        }
                    } else {
                        accion("borrar", "No se pudo borrar") {
                            repo.eliminar(id)
                            onCambio()
                            onVolver()
                        }
                    }
                }) { Text(if (emitir) "Emitir" else "Borrar", color = if (emitir) NxColors.BrandDark else NxColors.DangerText) }
            },
            dismissButton = { TextButton(onClick = { confirmar = null }) { Text("Cancelar") } },
        )
    }
}

/** La hoja de lectura; el PDF que recibe el cliente lleva además la portada de las cotizaciones. */
@Composable
internal fun HojaDocumento(f: DocumentoFilaDto) {
    val normal = MaterialTheme.typography.bodyMedium
    val fuerte = normal.copy(fontWeight = FontWeight.SemiBold)
    SelectionContainer {
        Column(
            Modifier.fillMaxWidth().background(PAPEL, RoundedCornerShape(12.dp)).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Image(painterResource(R.drawable.logo_nexara_emblema), contentDescription = null, modifier = Modifier.size(24.dp))
                Text("NEXARA", style = fuerte, color = TINTA, modifier = Modifier.weight(1f))
                Text(
                    listOfNotNull(f.folio?.trim()?.ifEmpty { null }, "BORRADOR".takeIf { !DocumentosRules.emitido(f) }).joinToString(" · "),
                    style = MaterialTheme.typography.labelSmall,
                    color = TINTA_SUAVE,
                )
            }
            Text(DocumentosRules.fechaDe(f), style = MaterialTheme.typography.bodySmall, color = TINTA_SUAVE)
            val para = f.destinatario?.trim()?.ifEmpty { null }
            val atencion = f.atencion?.trim()?.ifEmpty { null }
            if (para != null || atencion != null) {
                Column {
                    para?.let { Text(it, style = fuerte, color = TINTA) }
                    atencion?.let { Text("Atención: $it", style = normal, color = TINTA) }
                }
            }
            Text("Asunto: ${f.titulo?.trim()?.ifEmpty { null } ?: "sin escribir"}", style = fuerte, color = TINTA)
            DocumentosRules.bloques(f.cuerpo).forEach { b ->
                when (b.tipo) {
                    TipoBloque.TITULO -> Text(b.texto, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = TINTA)
                    TipoBloque.PARRAFO -> Text(b.texto, style = normal, color = TINTA)
                    TipoBloque.VINETA -> Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("•", style = normal, color = TINTA)
                        Text(b.texto, style = normal, color = TINTA)
                    }
                }
            }
            Column(Modifier.padding(top = 12.dp)) {
                Text(f.autor?.nombre?.trim()?.ifEmpty { null } ?: "Quien lo elabora", style = fuerte, color = TINTA)
                f.autor?.puesto?.trim()?.ifEmpty { null }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = TINTA_SUAVE) }
            }
        }
    }
}

@Composable
private fun Dato(etiqueta: String, valor: String) {
    Column {
        Text(etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        Text(valor, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
    }
}
