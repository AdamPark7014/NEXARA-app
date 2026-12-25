package mx.nexara.mobile.nativeapp.ui.console.herramientas

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.material.icons.outlined.WarningAmber
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.data.tools.HerramientasRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion
import mx.nexara.mobile.nativeapp.ui.console.vehiculos.intentar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.bg

/** Lado de la miniatura de una foto de evidencia. */
private val LadoMiniatura = 84.dp

/**
 * Fotos tomadas con la cámara en vivo, con su miniatura y «Quitar». La evidencia se toma en el
 * momento: no se elige de la galería, para que la foto sea de esta entrega y no de otra.
 *
 * También la usa la salida de material de Almacén.
 */
@Composable
internal fun FotosDeEvidencia(
    titulo: String,
    fotos: List<GeoPhoto>,
    maximo: Int,
    enabled: Boolean,
    onTomar: () -> Unit,
    onQuitar: (GeoPhoto) -> Unit,
    hint: String? = null,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        NxDenseSectionHeader(title = titulo, hint = hint)
        if (fotos.isNotEmpty()) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            ) {
                fotos.forEachIndexed { i, foto ->
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Image(
                            bitmap = foto.preview.asImageBitmap(),
                            contentDescription = "Foto ${i + 1}",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(LadoMiniatura).clip(RoundedCornerShape(NxUi.RadiusLg)),
                        )
                        TextButton(
                            onClick = { onQuitar(foto) },
                            enabled = enabled,
                            modifier = Modifier.heightIn(min = AlturaToque),
                        ) { Text("Quitar") }
                    }
                }
            }
        }
        if (fotos.size < maximo) {
            MoreBotonContorno(
                onClick = onTomar,
                enabled = enabled,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text(if (fotos.isEmpty()) "Tomar foto" else "Tomar otra (${fotos.size} de $maximo)")
            }
        } else {
            Text("Ya son $maximo fotos, el máximo.", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        }
    }
}

/**
 * «Entregar»: el código de quien la recoge (si el préstamo lo tiene) y las fotos de cómo sale.
 * Sin foto no hay entrega: es lo que después permite decir si volvió igual.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaEntregarHerramienta(
    titulo: String,
    persona: String,
    pideCodigo: Boolean,
    enviando: Boolean,
    error: String?,
    onEntregar: (codigo: String?, fotos: List<GeoPhoto>) -> Unit,
    onCerrar: () -> Unit,
    codigoVencido: Boolean = false,
    /**
     * Si sin código no se puede mandar. El escáner enseña el campo siempre y solo lo exige cuando
     * sabe que el préstamo tiene código; si no lo sabe, decide el servidor.
     */
    codigoObligatorio: Boolean = pideCodigo,
) {
    var codigo by remember { mutableStateOf("") }
    var fotos by remember { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var camara by remember { mutableStateOf(false) }

    val falta = EvidenciaPrestamoRules.faltaParaEntregar(pideCodigo && codigoObligatorio, codigo, fotos.size)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Entregar herramienta",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Entregar",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = { if (falta == null) onEntregar(codigo.trim().takeIf { pideCodigo }, fotos) },
    ) {
        Text(titulo, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate)
        Text("Se la lleva $persona.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
        if (codigoVencido) {
            Text(
                "El código de recolección ya venció: genera otro en Préstamos.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.DangerText,
            )
        }
        if (pideCodigo) {
            NxFormTextField(
                value = codigo,
                onValueChange = { codigo = it.take(12) },
                label = "Código que enseña quien la recoge",
                imeAction = ImeAction.Done,
            )
        }
        FotosDeEvidencia(
            titulo = "Cómo sale",
            hint = "La herramienta completa y, si ya trae golpes o desgaste, un acercamiento.",
            fotos = fotos,
            maximo = EvidenciaPrestamoRules.MAX_FOTOS,
            enabled = !enviando,
            onTomar = { camara = true },
            onQuitar = { quitada -> fotos = fotos.filter { it !== quitada } },
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Cómo sale",
            requireLocation = false,
            captureLocation = false,
            subtitle = "Encuadra la herramienta completa.",
            onCaptured = { foto ->
                fotos = (fotos + foto).take(EvidenciaPrestamoRules.MAX_FOTOS)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

/**
 * «Recibir»: enseña cómo salió, pregunta cómo volvió y pide las fotos de después. Dañada o
 * incompleta piden explicación; extraviada no pide foto porque no hay qué fotografiar.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaRecibirHerramienta(
    titulo: String,
    persona: String,
    fotosDeSalida: List<String>,
    enviando: Boolean,
    error: String?,
    onRecibir: (condicion: EvidenciaPrestamoRules.Condicion, descripcion: String?, fotos: List<GeoPhoto>) -> Unit,
    onCerrar: () -> Unit,
) {
    var condicion by remember { mutableStateOf<EvidenciaPrestamoRules.Condicion?>(null) }
    var descripcion by remember { mutableStateOf("") }
    var fotos by remember { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var camara by remember { mutableStateOf(false) }

    val falta = EvidenciaPrestamoRules.faltaParaRecibir(condicion, descripcion, fotos.size)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Recibir herramienta",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Recibir",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            val elegida = condicion
            if (falta == null && elegida != null) {
                onRecibir(
                    elegida,
                    descripcion.trim().takeIf { it.isNotEmpty() },
                    if (elegida.pideFoto) fotos else emptyList(),
                )
            }
        },
    ) {
        Text(titulo, style = MaterialTheme.typography.bodyLarge.copy(fontWeight = FontWeight.SemiBold), color = NxColors.Slate)
        Text("La regresa $persona.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)

        NxDenseSectionHeader(
            title = "Cómo salió",
            hint = if (fotosDeSalida.isEmpty()) "Salió sin foto: no hay con qué comparar." else "Compárala con estas fotos.",
        )
        MiniaturasProtegidas(urls = fotosDeSalida, descripcion = "Cómo salió")

        NxDenseSectionHeader(title = "¿Cómo volvió?")
        EvidenciaPrestamoRules.Condicion.entries.forEach { opcion ->
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = AlturaToque)
                    .clickable(enabled = !enviando) { condicion = opcion },
            ) {
                RadioButton(selected = condicion == opcion, onClick = { condicion = opcion }, enabled = !enviando)
                Column {
                    Text(
                        opcion.etiqueta,
                        style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = NxColors.Slate,
                    )
                    Text(opcion.ayuda, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
                }
            }
        }

        if (condicion?.pideFoto != false) {
            FotosDeEvidencia(
                titulo = "Cómo volvió",
                hint = "Desde el mismo ángulo que al salir; si hay daño, un acercamiento.",
                fotos = fotos,
                maximo = EvidenciaPrestamoRules.MAX_FOTOS,
                enabled = !enviando,
                onTomar = { camara = true },
                onQuitar = { quitada -> fotos = fotos.filter { it !== quitada } },
            )
        }

        NxFormTextField(
            value = descripcion,
            onValueChange = { descripcion = it.take(500) },
            label = EvidenciaPrestamoRules.preguntaDescripcion(condicion),
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Done,
        )

        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Cómo volvió",
            requireLocation = false,
            captureLocation = false,
            subtitle = "Encuadra la herramienta como en la foto de salida.",
            onCaptured = { foto ->
                fotos = (fotos + foto).take(EvidenciaPrestamoRules.MAX_FOTOS)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

/** La persona comprueba que usa lo que trae: foto y, si quiere, una nota. Las fotos se suman a las que ya mandó. */
@Composable
internal fun HojaComprobarUso(prestamo: PrestamoHerramientaDto, onListo: (String) -> Unit, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { HerramientasRepository(contexto.applicationContext) }
    val alcance = rememberCoroutineScope()
    val quedan = EvidenciaPrestamoRules.MAX_FOTOS - HerramientasRules.fotosDeUso(prestamo).size
    var fotos by remember { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var nota by remember { mutableStateOf(prestamo.comprobacionNota.orEmpty()) }
    var camara by remember { mutableStateOf(false) }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val falta = "Falta una foto.".takeIf { fotos.isEmpty() }
    val nombre = HerramientasRules.tituloPrestamo(prestamo)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Comprobar uso",
        subtitulo = nombre,
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Comprobar",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            if (falta == null && !enviando) {
                alcance.intentar(
                    fallo = "No se pudo guardar",
                    alEmpezar = { enviando = true; error = null },
                    alFallar = { texto, _ -> enviando = false; error = texto },
                    alTerminar = { onListo("Listo, quedó comprobado el uso de $nombre.") },
                ) { repo.comprobarUso(prestamo.id, fotos, nota) }
            }
        },
    ) {
        error?.let { NxAvisoDeAccion(it) }
        FotosDeEvidencia(
            titulo = "Foto de la herramienta en uso",
            fotos = fotos,
            maximo = quedan,
            enabled = !enviando,
            onTomar = { camara = true },
            onQuitar = { quitada -> fotos = fotos.filter { it !== quitada } },
        )
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(500) },
            label = "Nota (opcional)",
            singleLine = false,
            minLines = 2,
            readOnly = enviando,
            imeAction = ImeAction.Done,
        )
    }
    if (camara) {
        LiveCameraCaptureDialog(
            title = "Herramienta en uso",
            requireLocation = false,
            captureLocation = false,
            subtitle = "Que se vea en qué trabajo la estás usando.",
            onCaptured = { foto ->
                fotos = (fotos + foto).take(quedan)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

/**
 * Antes y después de un préstamo, dentro de su tarjeta: cómo salió, cómo volvió, en qué
 * condición y quién firmó cada paso. Lo que falta se dice («Salió sin foto»). No pinta nada en
 * un préstamo que todavía no sale.
 */
@Composable
internal fun EvidenciaDelPrestamo(prestamo: PrestamoHerramientaDto) {
    val salida = EvidenciaPrestamoRules.urls(prestamo.deliveryPhotos)
    val entrada = EvidenciaPrestamoRules.urls(prestamo.returnPhotos)
    val falta = EvidenciaPrestamoRules.faltaEvidencia(prestamo)
    val condicion = EvidenciaPrestamoRules.etiquetaCondicion(prestamo)
    val firmas = EvidenciaPrestamoRules.quienesFirmaron(prestamo)
    val uso = HerramientasRules.fotosDeUso(prestamo)
    if (salida.isEmpty() && entrada.isEmpty() && uso.isEmpty() && falta == null && condicion == null && firmas.isEmpty()) return

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (salida.isNotEmpty()) {
            Text("Cómo salió", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
            MiniaturasProtegidas(urls = salida, descripcion = "Cómo salió")
        }
        if (uso.isNotEmpty()) {
            Text("En uso", style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
            MiniaturasProtegidas(urls = uso, descripcion = "En uso")
            prestamo.comprobacionNota?.trim()?.takeIf { it.isNotEmpty() }?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Slate)
            }
        }
        if (entrada.isNotEmpty() || condicion != null) {
            Text(
                listOfNotNull("Cómo volvió", condicion).joinToString(": "),
                style = MaterialTheme.typography.labelMedium,
                color = NxColors.Muted,
            )
            MiniaturasProtegidas(urls = entrada, descripcion = "Cómo volvió")
        }
        prestamo.returnNotes?.trim()?.takeIf { it.isNotEmpty() }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Slate)
        }
        if (firmas.isNotEmpty()) {
            Text(firmas, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
        }
        // Una sola señal por tarjeta: la falta de foto es un aviso en una línea, no otro chip (igual que iPhone).
        falta?.let {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = NxColors.WarningText, modifier = Modifier.size(16.dp))
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
            }
        }
    }
}

/** Miniaturas de fotos guardadas en el servidor. Un toque abre la foto completa. */
@Composable
internal fun MiniaturasProtegidas(urls: List<String>, descripcion: String) {
    if (urls.isEmpty()) return
    var abierta by remember { mutableStateOf<String?>(null) }
    Row(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
    ) {
        urls.forEachIndexed { i, url ->
            Box(
                modifier = Modifier
                    .size(LadoMiniatura)
                    .clip(RoundedCornerShape(NxUi.RadiusLg))
                    .background(NxTone.Neutral.bg())
                    .clickable { abierta = url },
            ) {
                ProtectedImage(
                    url = url,
                    contentDescription = "$descripcion, foto ${i + 1}",
                    modifier = Modifier.fillMaxSize(),
                )
            }
        }
    }
    abierta?.let { url ->
        Dialog(onDismissRequest = { abierta = null }) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier
                    .clip(RoundedCornerShape(NxUi.RadiusLg))
                    .background(Color.Black)
                    .padding(8.dp),
            ) {
                ProtectedImage(
                    url = url,
                    contentDescription = descripcion,
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 240.dp, max = 520.dp),
                )
                TextButton(onClick = { abierta = null }, modifier = Modifier.heightIn(min = AlturaToque)) {
                    Text("Cerrar", color = Color.White)
                }
            }
        }
    }
}
