package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.CapturaGuiadaInfoDto
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.data.api.TableroLeidoDto
import mx.nexara.mobile.nativeapp.data.vehicles.CapturaGuiadaRepository
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.LivePhotoEncoding
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

/** La vuelta ya grabada: su video, la duración medida y los 8 cuadros sacados de ella. */
class VueltaCapturada(
    val grabacion: GrabacionVuelta,
    val duracionMs: Long,
    val miniatura: Bitmap?,
    /** JPEG por slot (`vuelta-1` … `vuelta-8`). */
    val cuadros: Map<String, ByteArray>,
    /** Hora de cada cuadro (la hora en que empezó la grabación más su segundo dentro del video) y el GPS. */
    val tomas: Map<String, CapturaGuiadaRules.Toma>,
) {
    val duracionSeg: Double get() = duracionMs / 1000.0
}

/**
 * Los 8 cuadros de la vuelta, uno al centro de cada octavo del video (nunca el primer ni el último instante, que
 * salen movidos). Mismo cálculo que web e iOS (`CapturaGuiadaRules.tiemposCuadrosUs`). `null` si el video no se
 * pudo leer.
 */
internal fun extraerCuadrosDeLaVuelta(g: GrabacionVuelta): VueltaCapturada? {
    val lector = MediaMetadataRetriever()
    return try {
        lector.setDataSource(g.archivo.absolutePath)
        val duracionMs = lector.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: g.duracionMs
        val tiemposUs = CapturaGuiadaRules.tiemposCuadrosUs(duracionMs)
        val horas = CapturaGuiadaRules.horasCuadros(g.inicioEpochMs, duracionMs)
        val cuadros = LinkedHashMap<String, ByteArray>()
        val tomas = LinkedHashMap<String, CapturaGuiadaRules.Toma>()
        var miniatura: Bitmap? = null
        CapturaGuiadaRules.SLOTS_VUELTA.forEachIndexed { i, slot ->
            val crudo = lector.getFrameAtTime(tiemposUs[i], MediaMetadataRetriever.OPTION_CLOSEST) ?: return null
            // Mismo tamaño y calidad que las fotos en vivo: lado mayor 1280 px, JPEG 60.
            val cuadro = LivePhotoEncoding.normalize(crudo, 0)
            val salida = ByteArrayOutputStream()
            cuadro.compress(Bitmap.CompressFormat.JPEG, LivePhotoEncoding.JPEG_QUALITY, salida)
            cuadros[slot] = salida.toByteArray()
            tomas[slot] = CapturaGuiadaRules.Toma(horas[i], g.lat, g.lng)
            if (i == 0) miniatura = cuadro
        }
        VueltaCapturada(g, duracionMs, miniatura, cuadros, tomas)
    } catch (_: Exception) {
        null
    } finally {
        runCatching { lector.release() }
    }
}

/**
 * Captura guiada de 5 pasos (salida y regreso de una unidad), detrás del interruptor `vehiculos.captura_guiada`:
 * 1) la vuelta en video, 2) asientos traseros, 3) asientos delanteros, 4) el tablero, 5) kilometraje y gasolina de
 * cerca (la IA los lee y la persona confirma). Todo con cámara en vivo, nunca galería. Un solo paso a la vez, una
 * sola acción grande por paso. La regla vive en la API; aquí se arma lo que ella pide ([CapturaGuiadaRules]).
 *
 * @param actividades solo en la salida de inventario: la API pide a qué actividad va la unidad; `null` = no se pide.
 * @param kmAnterior el último registro de la unidad; solo cuando la API dice `exigida`.
 */
@Composable
fun CapturaGuiadaFlow(
    titulo: String,
    vehiculo: String,
    info: CapturaGuiadaInfoDto?,
    enviando: Boolean,
    error: String?,
    onCancelar: () -> Unit,
    onEnviar: (CapturaGuiadaRepository.Envio) -> Unit,
    kmAnterior: Int? = null,
    actividades: List<MyActivityItemDto>? = null,
    leerTablero: (suspend (GeoPhoto) -> TableroLeidoDto?)? = null,
) {
    val pasos = remember(info) { pasosDeLaApi(info) }
    val scope = rememberCoroutineScope()
    val permiso = rememberPermisoLecturaIa()
    var paso by remember { mutableStateOf(1) }
    var vuelta by remember { mutableStateOf<VueltaCapturada?>(null) }
    var procesando by remember { mutableStateOf(false) }
    var grabando by remember { mutableStateOf(false) }
    var fotoAbierta by remember { mutableStateOf<String?>(null) }
    val fotos = remember { mutableStateMapOf<String, GeoPhoto>() }
    // Lo que se escribe y se elige (km, gasolina, actividad) sobrevive a que Android mate la app (rememberSaveable). El video y las
    // fotos no caben en un Bundle y el paso no se guarda: sin ellos el flujo volvería a un paso que ya no tiene con qué seguir.
    var km by rememberSaveable { mutableStateOf("") }
    var kmEscrito by rememberSaveable { mutableStateOf(false) }
    var nivel by rememberSaveable { mutableStateOf<String?>(null) }
    var nivelEscrito by rememberSaveable { mutableStateOf(false) }
    var lectura by remember { mutableStateOf(LecturaTablero.SIN_FOTO) }
    var lecturaIa by remember { mutableStateOf<CapturaGuiadaRules.LecturaIa?>(null) }
    var actividadId by rememberSaveable { mutableStateOf<Long?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    var confirmaSalir by remember { mutableStateOf(false) }
    val tieneAvance = vuelta != null || fotos.isNotEmpty()

    fun pedirSalir() {
        if (tieneAvance && !enviando) confirmaSalir = true else onCancelar()
    }

    BackHandler(enabled = !enviando) {
        aviso = null
        if (paso == 1) pedirSalir() else paso -= 1
    }

    fun leerFotoDelTablero(foto: GeoPhoto) {
        val leer = leerTablero ?: return
        if (!permiso.puedeLeer) return
        lectura = LecturaTablero.LEYENDO
        scope.launch {
            val r = leer(foto)
            km = GasolinaRules.tras(r?.odometroKm?.toString(), km, kmEscrito)
            r?.combustible?.takeIf { ChecklistVehiculoRules.combustiblePct(it) != null }?.let { leido ->
                if (!nivelEscrito || nivel == null) nivel = leido
            }
            lecturaIa = CapturaGuiadaRules.LecturaIa(
                odometroKm = r?.odometroKm,
                combustiblePct = ChecklistVehiculoRules.combustiblePct(r?.combustible),
            ).takeUnless { it.vacia }
            lectura = if (r?.odometroKm != null || r?.combustible != null) LecturaTablero.LEIDA else LecturaTablero.NO_SE_PUDO
        }
    }

    fun tomarFoto(slot: String) {
        if (slot == CapturaGuiadaRules.SLOT_KM_GASOLINA && leerTablero != null) {
            permiso.antesDeLaFoto { fotoAbierta = slot }
        } else {
            fotoAbierta = slot
        }
    }

    val slotDelPaso = pasos.getOrNull(paso - 1)?.id?.takeIf { it != "vuelta" }
    val completo = when {
        paso == 1 -> vuelta != null
        paso < 5 -> slotDelPaso != null && fotos[slotDelPaso] != null
        else -> fotos[CapturaGuiadaRules.SLOT_KM_GASOLINA] != null &&
            km.trim().toIntOrNull() != null &&
            ChecklistVehiculoRules.combustiblePct(nivel) != null &&
            (actividades == null || actividadId != null)
    }

    fun armarEnvio(): CapturaGuiadaRepository.Envio? {
        val v = vuelta ?: return null
        val imagenes = LinkedHashMap<String, ByteArray>(v.cuadros)
        val tomas = LinkedHashMap<String, CapturaGuiadaRules.Toma>(v.tomas)
        for (vista in CapturaGuiadaRules.FOTOS_GUIADAS) {
            val foto = fotos[vista.slot] ?: continue
            val (bytes, toma) = CapturaGuiadaRepository.desdeFoto(foto) ?: continue
            imagenes[vista.slot] = bytes
            tomas[vista.slot] = toma
        }
        return CapturaGuiadaRepository.Envio(
            imagenes = imagenes,
            tomas = tomas,
            video = v.grabacion.archivo,
            videoMeta = CapturaGuiadaRules.Video(
                capturedAt = CapturaGuiadaRules.horaIso(v.grabacion.inicioEpochMs),
                duracionSeg = v.duracionSeg,
            ),
            odometroKm = km.trim().toInt(),
            combustible = nivel.orEmpty(),
            lecturaIa = lecturaIa,
            actividadId = actividadId,
        )
    }

    fun siguiente() {
        aviso = null
        if (!completo) {
            aviso = when {
                paso == 1 -> "Graba la vuelta completa para seguir"
                paso < 5 -> "Toma la foto para seguir"
                fotos[CapturaGuiadaRules.SLOT_KM_GASOLINA] == null -> "Toma la foto del kilometraje y la gasolina"
                km.trim().toIntOrNull() == null -> "Confirma el kilometraje del tablero"
                ChecklistVehiculoRules.combustiblePct(nivel) == null -> "Confirma el nivel de gasolina"
                else -> "Elige la actividad a la que va la unidad"
            }
            return
        }
        if (paso < PASOS_TOTAL) {
            paso += 1
            return
        }
        // El km menor al último registro lo rechaza la API: se avisa aquí antes de mandar todo el video.
        val menor = km.trim().toIntOrNull()?.let { kmAnterior != null && it < kmAnterior } == true
        if (menor) {
            aviso = "El kilometraje (${km.trim()}) es menor al último registro de la unidad ($kmAnterior)"
            return
        }
        armarEnvio()?.let(onEnviar)
    }

    AvisoLecturaIa(permiso)

    CapturaGuiadaPantalla(
        titulo = titulo,
        vehiculo = vehiculo,
        pasos = pasos,
        paso = paso,
        vueltaMiniatura = vuelta?.miniatura?.asImageBitmap(),
        vueltaDuracionSeg = vuelta?.duracionSeg,
        procesandoVuelta = procesando,
        fotos = fotos.mapValues { it.value.preview.asImageBitmap() },
        km = km,
        onKm = { v -> km = v.filter { it.isDigit() }.take(7); kmEscrito = true; aviso = null },
        nivel = nivel,
        onNivel = { nivel = it; nivelEscrito = true; aviso = null },
        lectura = lectura,
        kmAnterior = kmAnterior,
        actividades = actividades,
        actividadId = actividadId,
        onActividad = { actividadId = it; aviso = null },
        completo = completo,
        aviso = aviso,
        error = error,
        enviando = enviando,
        onGrabar = { grabando = true },
        onTomarFoto = ::tomarFoto,
        onAtras = { aviso = null; if (paso == 1) pedirSalir() else paso -= 1 },
        onSiguiente = ::siguiente,
    )

    if (grabando) {
        VideoVueltaDialog(
            onGrabada = { g ->
                grabando = false
                procesando = true
                aviso = null
                scope.launch {
                    val duracionOk = CapturaGuiadaRules.duracionValida(g.duracionMs / 1000.0)
                    val resultado = if (duracionOk) withContext(Dispatchers.Default) { extraerCuadrosDeLaVuelta(g) } else null
                    procesando = false
                    when {
                        !duracionOk -> {
                            g.archivo.delete()
                            aviso = "La vuelta debe durar entre ${CapturaGuiadaRules.DURACION_MIN_SEG} y ${CapturaGuiadaRules.DURACION_MAX_SEG} segundos; grábala otra vez"
                        }
                        resultado == null -> {
                            g.archivo.delete()
                            aviso = "No se pudo leer el video; grábalo otra vez"
                        }
                        else -> {
                            vuelta?.grabacion?.archivo?.delete()
                            vuelta = resultado
                        }
                    }
                }
            },
            onDismiss = { grabando = false },
        )
    }

    fotoAbierta?.let { slot ->
        val etiqueta = CapturaGuiadaRules.etiqueta(slot)
        LiveCameraCaptureDialog(
            title = etiqueta,
            requireLocation = false,
            subtitle = "Encuadra ${etiqueta.lowercase()} y toca «Tomar foto».",
            onCaptured = { foto ->
                fotos[slot] = foto
                aviso = null
                fotoAbierta = null
                if (slot == CapturaGuiadaRules.SLOT_KM_GASOLINA) leerFotoDelTablero(foto)
            },
            onDismiss = { fotoAbierta = null },
        )
    }

    if (confirmaSalir) {
        AlertDialog(
            onDismissRequest = { confirmaSalir = false },
            title = { Text("¿Salir sin enviar?") },
            text = { Text("La vuelta y las fotos solo viven en esta pantalla hasta que las envías: si sales ahora hay que volver a tomarlas.") },
            confirmButton = {
                TextButton(onClick = { confirmaSalir = false; vuelta?.grabacion?.archivo?.delete(); onCancelar() }) { Text("Salir y perder la captura") }
            },
            dismissButton = { TextButton(onClick = { confirmaSalir = false }) { Text("Seguir aquí") } },
        )
    }
}

private const val PASOS_TOTAL = 5

/** Los pasos que manda la API (con su instrucción) o, si no contestó, los de siempre. */
internal fun pasosDeLaApi(info: CapturaGuiadaInfoDto?): List<CapturaGuiadaRules.Paso> {
    val api = info?.pasos.orEmpty().mapNotNull { p ->
        val n = p.paso ?: return@mapNotNull null
        val id = p.id?.takeIf { it.isNotBlank() } ?: return@mapNotNull null
        CapturaGuiadaRules.Paso(n, id, p.etiqueta?.takeIf { it.isNotBlank() } ?: id, p.instruccion.orEmpty())
    }.sortedBy { it.paso }
    // Con menos de 5 pasos legibles se usan los de siempre: la secuencia nunca queda a medias.
    return if (api.size == PASOS_TOTAL) api else CapturaGuiadaRules.PASOS
}

/** La pantalla sin estado propio: se pinta igual en la app y en las capturas de la JVM. */
@Composable
internal fun CapturaGuiadaPantalla(
    titulo: String,
    vehiculo: String,
    pasos: List<CapturaGuiadaRules.Paso>,
    paso: Int,
    vueltaMiniatura: ImageBitmap?,
    vueltaDuracionSeg: Double?,
    procesandoVuelta: Boolean,
    fotos: Map<String, ImageBitmap>,
    km: String,
    onKm: (String) -> Unit,
    nivel: String?,
    onNivel: (String) -> Unit,
    lectura: LecturaTablero,
    kmAnterior: Int?,
    actividades: List<MyActivityItemDto>?,
    actividadId: Long?,
    onActividad: (Long) -> Unit,
    completo: Boolean,
    aviso: String?,
    error: String?,
    enviando: Boolean,
    onGrabar: () -> Unit,
    onTomarFoto: (String) -> Unit,
    onAtras: () -> Unit,
    onSiguiente: () -> Unit,
) {
    val c = NxTheme.colors
    val actual = pasos.getOrNull(paso - 1) ?: return
    val esVuelta = paso == 1
    val slot = if (esVuelta) null else actual.id
    Column(Modifier.fillMaxSize().background(c.surface)) {
        // Progreso: cinco tramos; el de este paso y los anteriores, en la marca.
        Column(Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(top = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                Modifier.fillMaxWidth().semantics { contentDescription = "Paso $paso de ${pasos.size}" },
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                pasos.forEachIndexed { i, _ ->
                    Box(Modifier.weight(1f).height(4.dp).clip(RoundedCornerShape(2.dp)).background(if (i < paso) c.brand else c.border))
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("$titulo · $vehiculo · Paso $paso de ${pasos.size}", style = MaterialTheme.typography.bodySmall, color = c.muted)
                Text(actual.etiqueta, style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold), color = c.fg)
            }
        }
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(actual.instruccion, style = MaterialTheme.typography.bodyLarge, color = c.fg2)

            // El lienzo del paso: el video de la vuelta o la foto tomada, en 4:3.
            val imagen = if (esVuelta) vueltaMiniatura else fotos[slot]
            Box(
                Modifier.fillMaxWidth().aspectRatio(4f / 3f).clip(RoundedCornerShape(20.dp)).background(if (imagen == null) c.card else androidx.compose.ui.graphics.Color.Black),
                contentAlignment = Alignment.Center,
            ) {
                if (imagen != null) {
                    Image(bitmap = imagen, contentDescription = actual.etiqueta, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                    // Sobre una foto clara el blanco desaparece: el ícono va en un disco oscuro (≥ 3:1 con cualquier foto).
                    Box(
                        Modifier.align(Alignment.TopEnd).padding(10.dp).size(32.dp).clip(androidx.compose.foundation.shape.CircleShape)
                            .background(androidx.compose.ui.graphics.Color.Black.copy(alpha = 0.55f)),
                        contentAlignment = Alignment.Center,
                    ) {
                        Icon(
                            Icons.Outlined.CheckCircle,
                            contentDescription = "Lista",
                            tint = androidx.compose.ui.graphics.Color.White,
                            modifier = Modifier.size(24.dp),
                        )
                    }
                } else {
                    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(if (esVuelta) Icons.Outlined.Videocam else NxGlyph.PHOTO.icon, contentDescription = null, tint = c.brandText, modifier = Modifier.size(40.dp))
                        Text(
                            if (procesandoVuelta) "Preparando los cuadros de la vuelta…" else if (esVuelta) "Todavía sin vuelta" else "Todavía sin foto",
                            style = MaterialTheme.typography.bodyMedium,
                            color = c.muted,
                        )
                    }
                }
            }
            if (esVuelta && vueltaDuracionSeg != null) {
                Text(
                    "Vuelta de ${CapturaGuiadaRules.reloj(vueltaDuracionSeg)} · se sacan 8 cuadros del video",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.successText,
                )
            }

            // Una sola acción grande por paso: tomar/grabar; cuando ya hay captura pasa a secundaria.
            val hecho = imagen != null
            val textoCaptura = when {
                esVuelta && hecho -> "Grabar otra vez"
                esVuelta -> "Grabar la vuelta"
                hecho -> "Volver a tomar"
                else -> "Tomar foto"
            }
            val accionCaptura = { if (esVuelta) onGrabar() else onTomarFoto(slot!!) }
            if (hecho) {
                NxSecondaryButton(text = textoCaptura, onClick = accionCaptura, enabled = !enviando && !procesandoVuelta, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
            } else {
                NxPrimaryButton(text = textoCaptura, onClick = accionCaptura, enabled = !enviando && !procesandoVuelta, modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp))
            }

            if (paso == PASOS_TOTAL) PasoKmYGasolina(km, onKm, nivel, onNivel, lectura, kmAnterior, actividades, actividadId, onActividad)

            // Lo que falta para seguir («Toma la foto…») se dice en ámbar: el rojo es para lo que salió mal (km menor, video inválido).
            aviso?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = if (CapturaGuiadaRules.avisoEsError(it)) c.dangerText else c.warningText) }
            error?.let { NxErrorBlock(it) }
        }
        Row(
            Modifier.fillMaxWidth().background(c.card).padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            NxSecondaryButton(text = if (paso == 1) "Cancelar" else "Atrás", onClick = onAtras, enabled = !enviando, modifier = Modifier.weight(1f).heightIn(min = 52.dp))
            NxPrimaryButton(
                text = when {
                    enviando -> "Enviando…"
                    paso == PASOS_TOTAL -> "Enviar"
                    else -> "Siguiente"
                },
                onClick = onSiguiente,
                enabled = !enviando && completo,
                loading = enviando,
                modifier = Modifier.weight(1f).heightIn(min = 52.dp),
            )
        }
    }
}

/** Paso 5: lo que leyó la IA (editable), el kilometraje, el nivel de gasolina y, en la salida de inventario, la actividad. */
@Composable
private fun PasoKmYGasolina(
    km: String,
    onKm: (String) -> Unit,
    nivel: String?,
    onNivel: (String) -> Unit,
    lectura: LecturaTablero,
    kmAnterior: Int?,
    actividades: List<MyActivityItemDto>?,
    actividadId: Long?,
    onActividad: (Long) -> Unit,
) {
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        when (lectura) {
            LecturaTablero.LEYENDO -> Text("Leyendo la foto…", style = MaterialTheme.typography.bodyMedium, color = c.muted)
            LecturaTablero.LEIDA -> Text("Esto leímos en la foto. Si no cuadra, corrígelo: la foto queda de respaldo.", style = MaterialTheme.typography.bodyMedium, color = c.muted)
            LecturaTablero.NO_SE_PUDO -> Text("No pudimos leer la foto: escribe el kilometraje y elige la gasolina.", style = MaterialTheme.typography.bodyMedium, color = c.warningText)
            LecturaTablero.SIN_FOTO -> Unit
        }
        NxFormTextField(
            value = km,
            onValueChange = onKm,
            label = "Kilometraje (km)",
            keyboardType = KeyboardType.Number,
            error = km.trim().toIntOrNull()?.takeIf { kmAnterior != null && it < kmAnterior }
                ?.let { "Es menor al último registro de la unidad ($kmAnterior km)" },
        )
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Gasolina", style = MaterialTheme.typography.titleSmall, color = c.fg)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ChecklistVehiculoRules.NIVELES.forEach { valor ->
                    NxFilterChip(
                        selected = nivel == valor,
                        onClick = { onNivel(valor) },
                        label = { Text(ChecklistVehiculoRules.nivelCorto(valor), fontWeight = FontWeight.SemiBold) },
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
        if (actividades != null) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("¿A qué actividad va la unidad?", style = MaterialTheme.typography.titleSmall, color = c.fg)
                if (actividades.isEmpty()) {
                    Text("No tienes actividades abiertas. La API pide una actividad para sacar la unidad.", style = MaterialTheme.typography.bodyMedium, color = c.warningText)
                }
                actividades.take(8).forEach { a ->
                    val marcada = a.id == actividadId
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .clip(RoundedCornerShape(12.dp))
                            .background(if (marcada) c.brandSoft else androidx.compose.ui.graphics.Color.Transparent)
                            .clickable(role = Role.RadioButton) { onActividad(a.id) }
                            .padding(horizontal = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(selected = marcada, onClick = null, modifier = Modifier.padding(12.dp))
                        Text(
                            listOfNotNull(a.anNumber, a.titulo).joinToString(" · ").ifBlank { "Actividad ${a.id}" },
                            style = MaterialTheme.typography.bodyLarge,
                            color = if (marcada) c.brandText else c.fg,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}
