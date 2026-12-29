package mx.nexara.mobile.nativeapp.ui.chat

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Matrix
import android.graphics.SurfaceTexture
import android.media.MediaMetadataRetriever
import android.media.MediaPlayer
import android.os.SystemClock
import android.util.LruCache
import android.view.Surface as SuperficieDeVideo
import android.view.TextureView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.ui.common.AlVolverALaPantalla
import mx.nexara.mobile.nativeapp.ui.common.abrirAjustesDeLaApp
import mx.nexara.mobile.nativeapp.ui.common.permisoBloqueado
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache

// ── Ver un mensaje de video ──────────────────────────────────────────────────

private val portadas = LruCache<String, Bitmap>(24)

/** El primer cuadro del video, pidiendo solo ese pedazo al servidor. `null` si no se pudo: queda el círculo con su ícono. */
private fun portadaDe(context: Context, url: String): Bitmap? = portadas.get(url) ?: runCatching {
    val lector = MediaMetadataRetriever()
    try {
        lector.setDataSource(toAbsoluteAssetUrl(url), mapOf("Authorization" to "Bearer ${AuthRepository(context).token()}"))
        lector.getFrameAtTime(0)?.also { portadas.put(url, it) }
    } finally {
        runCatching { lector.release() }
    }
}.getOrNull()

private enum class Verlo { QUIETO, CARGANDO, ANDANDO, PAUSA, ERROR }

/** Un mensaje de video en la burbuja: redondo; se toca para verlo con sonido y se vuelve a tocar para pararlo. */
@Composable
internal fun ChatVideoRedondo(url: String, nombre: String?, duracionMs: Long?, propia: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var estado by remember(url) { mutableStateOf(Verlo.QUIETO) }
    var portada by remember(url) { mutableStateOf(portadas.get(url)) }
    var archivo by remember(url) { mutableStateOf<File?>(null) }
    LaunchedEffect(url) { if (portada == null) portada = withContext(Dispatchers.IO) { portadaDe(context, url) } }

    fun tocar() {
        when (estado) {
            Verlo.CARGANDO -> Unit
            Verlo.ANDANDO -> estado = Verlo.PAUSA
            Verlo.PAUSA -> estado = Verlo.ANDANDO
            Verlo.QUIETO, Verlo.ERROR -> {
                if (archivo != null) { estado = Verlo.ANDANDO; return }
                estado = Verlo.CARGANDO
                scope.launch {
                    archivo = runCatching {
                        withContext(Dispatchers.IO) { downloadAuthedToCache(context, url, url.substringAfterLast('/')) }
                    }.getOrNull()
                    estado = if (archivo == null) Verlo.ERROR else Verlo.ANDANDO
                }
            }
        }
    }

    val dura = duracionMs?.takeIf { it > 0 }?.let { NotaDeVozRules.reloj(it) }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(
            Modifier
                .size(208.dp)
                .clip(CircleShape)
                .background(Color(0xFF1B2430))
                .clickable(role = Role.Button, onClickLabel = if (estado == Verlo.ANDANDO) "Pausar" else "Ver") { tocar() }
                .semantics { contentDescription = "Mensaje de video" + (dura?.let { ", dura $it" } ?: "") },
            contentAlignment = Alignment.Center,
        ) {
            val listo = archivo
            if (listo != null && (estado == Verlo.ANDANDO || estado == Verlo.PAUSA)) {
                VideoEnCirculo(listo, andando = estado == Verlo.ANDANDO, onFin = { estado = Verlo.QUIETO }, onError = { estado = Verlo.ERROR })
            } else {
                portada?.let { Image(it.asImageBitmap(), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize()) }
            }
            when (estado) {
                Verlo.CARGANDO -> CircularProgressIndicator(Modifier.size(36.dp), color = Color.White, strokeWidth = 3.dp)
                Verlo.ANDANDO -> Unit
                else -> Box(Modifier.size(52.dp).background(Color(0x8C000000), CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(32.dp))
                }
            }
        }
        val tono = if (propia) Color.White else NxColors.Muted
        if (estado == Verlo.ERROR) {
            Text("No se pudo ver; toca para reintentar", style = MaterialTheme.typography.bodySmall, color = tono)
        } else if (dura != null) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(Icons.Outlined.Videocam, contentDescription = null, tint = tono, modifier = Modifier.size(14.dp))
                Text(dura, style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"), color = tono)
            }
        }
    }
}

/** El video dentro del círculo. `TextureView`, porque un `VideoView` no se puede recortar en redondo. */
@Composable
private fun VideoEnCirculo(archivo: File, andando: Boolean, onFin: () -> Unit, onError: () -> Unit) {
    val caja = remember(archivo) { arrayOfNulls<MediaPlayer>(1) }
    var preparado by remember(archivo) { mutableStateOf(false) }
    LaunchedEffect(andando, preparado) {
        if (preparado) runCatching { if (andando) caja[0]?.start() else caja[0]?.pause() }
    }
    DisposableEffect(archivo) { onDispose { runCatching { caja[0]?.release() }; caja[0] = null } }
    AndroidView(
        modifier = Modifier.fillMaxSize(),
        factory = { ctx ->
            TextureView(ctx).apply {
                surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                    override fun onSurfaceTextureAvailable(st: SurfaceTexture, w: Int, h: Int) {
                        runCatching {
                            MediaPlayer().apply {
                                caja[0] = this
                                setDataSource(archivo.absolutePath)
                                setSurface(SuperficieDeVideo(st))
                                setOnVideoSizeChangedListener { _, vw, vh -> if (vw > 0 && vh > 0) setTransform(llenar(w, h, vw, vh)) }
                                setOnPreparedListener { preparado = true }
                                setOnCompletionListener { onFin() }
                                setOnErrorListener { _, _, _ -> onError(); true }
                                prepareAsync()
                            }
                        }.onFailure { onError() }
                    }

                    override fun onSurfaceTextureSizeChanged(st: SurfaceTexture, w: Int, h: Int) = Unit
                    override fun onSurfaceTextureUpdated(st: SurfaceTexture) = Unit
                    override fun onSurfaceTextureDestroyed(st: SurfaceTexture): Boolean {
                        runCatching { caja[0]?.release() }
                        caja[0] = null
                        return true
                    }
                }
            }
        },
    )
}

/** La superficie estira el video a su tamaño; esto lo regresa a su proporción y lo deja llenando el cuadro. */
private fun llenar(w: Int, h: Int, vw: Int, vh: Int): Matrix {
    val escala = maxOf(w.toFloat() / vw, h.toFloat() / vh)
    return Matrix().apply { setScale(vw * escala / w, vh * escala / h, w / 2f, h / 2f) }
}

// ── Grabar ───────────────────────────────────────────────────────────────────

/**
 * Mensaje de video: se abre al mantener apretada la cámara y empieza a grabar en cuanto la cámara está lista (hasta un
 * minuto). Al terminar se ve antes de mandarlo. Salirse borra lo grabado.
 */
@Composable
internal fun ChatGrabarVideoDialogo(onEnviar: (File, Long) -> Unit, onCerrar: () -> Unit) {
    val context = LocalContext.current
    val permisos = arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)
    fun conPermiso() = permisos.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }
    var permitido by remember { mutableStateOf(conPermiso()) }
    var bloqueado by remember { mutableStateOf(false) }
    val pedir = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        permitido = conPermiso()
        bloqueado = !permitido && permisos.any { p ->
            ContextCompat.checkSelfPermission(context, p) != PackageManager.PERMISSION_GRANTED && permisoBloqueado(context, p)
        }
    }
    AlVolverALaPantalla { permitido = conPermiso() }
    LaunchedEffect(Unit) { if (!permitido) pedir.launch(permisos) }
    // Si la app se cerró con un video a medias, su archivo se quedaba para siempre. De más de un día ya nadie lo va a mandar.
    LaunchedEffect(Unit) {
        withContext(Dispatchers.IO) {
            val ayer = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
            context.cacheDir.listFiles { f -> f.name.startsWith("mensaje-de-video-") && f.lastModified() < ayer }?.forEach { it.delete() }
        }
    }

    val captura = remember {
        VideoCapture.withOutput(
            Recorder.Builder()
                .setQualitySelector(QualitySelector.from(Quality.SD, FallbackStrategy.higherQualityOrLowerThan(Quality.SD)))
                .setTargetVideoEncodingBitRate(1_200_000)
                .build(),
        )
    }
    var frontal by remember { mutableStateOf(true) }
    var listo by remember { mutableStateOf(false) }
    var empezarSolo by remember { mutableStateOf(true) }
    var grabacion by remember { mutableStateOf<Recording?>(null) }
    var transcurrido by remember { mutableLongStateOf(0L) }
    var hecho by remember { mutableStateOf<Pair<File, Long>?>(null) }
    var viendo by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }
    // Fuera del estado de Compose: el aviso de la grabadora puede llegar cuando la pantalla ya se cerró.
    val cerrado = remember { booleanArrayOf(false) }
    val enviado = remember { booleanArrayOf(false) }

    DisposableEffect(Unit) {
        onDispose {
            cerrado[0] = true
            runCatching { grabacion?.stop() }
            if (!enviado[0]) hecho?.first?.delete()
        }
    }

    fun grabar() {
        if (!listo || grabacion != null || !conPermiso()) return
        error = null
        val destino = File(context.cacheDir, "mensaje-de-video-${System.currentTimeMillis()}.mp4")
        val opciones = FileOutputOptions.Builder(destino).setDurationLimitMillis(ChatMedios.VIDEO_MAX_MS).build()
        try {
            transcurrido = 0L
            grabacion = captura.output.prepareRecording(context, opciones).withAudioEnabled().start(ContextCompat.getMainExecutor(context)) { evento ->
                if (evento !is VideoRecordEvent.Finalize) return@start
                grabacion = null
                val ms = evento.recordingStats.recordedDurationNanos / 1_000_000L
                val completo = !evento.hasError() || evento.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED
                if (cerrado[0] || !completo || ms < 700L) {
                    destino.delete()
                    if (!cerrado[0]) error = if (completo) "Quedó muy corto. Graba de nuevo." else "No se pudo grabar. Intenta de nuevo."
                } else {
                    viendo = true
                    hecho = destino to ms.coerceAtMost(ChatMedios.VIDEO_MAX_MS)
                }
            }
        } catch (_: SecurityException) {
            destino.delete()
            permitido = false
        }
    }

    LaunchedEffect(listo) {
        if (listo && empezarSolo) {
            empezarSolo = false
            grabar()
        }
    }
    val grabando = grabacion != null
    LaunchedEffect(grabando) {
        val inicio = SystemClock.elapsedRealtime()
        while (grabando) {
            transcurrido = (SystemClock.elapsedRealtime() - inicio).coerceAtMost(ChatMedios.VIDEO_MAX_MS)
            delay(200)
        }
    }

    Dialog(
        onDismissRequest = onCerrar,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false, dismissOnClickOutside = false),
    ) {
        NxVentanaCompleta(oscuro = true)
        Surface(Modifier.fillMaxSize(), color = NxTokens.Dark.Bg) {
            Column(
                Modifier.fillMaxSize().systemBarsPadding().padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text("Mensaje de video", style = MaterialTheme.typography.titleLarge, color = NxTokens.Dark.Fg, fontWeight = FontWeight.Bold)
                Box(Modifier.fillMaxWidth().weight(1f), contentAlignment = Alignment.Center) {
                    val video = hecho
                    if (!permitido) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Text(
                                if (bloqueado) "El permiso de cámara o de micrófono está negado. Actívalo en Ajustes, en Permisos."
                                else "Para grabar hace falta el permiso de cámara y de micrófono.",
                                style = MaterialTheme.typography.bodyLarge,
                                color = NxTokens.Dark.Fg,
                                textAlign = TextAlign.Center,
                            )
                            Button(onClick = { if (bloqueado) abrirAjustesDeLaApp(context) else pedir.launch(permisos) }) { Text(if (bloqueado) "Abrir Ajustes" else "Dar permiso") }
                        }
                    } else {
                        Box(
                            Modifier.widthIn(max = 420.dp).fillMaxWidth().aspectRatio(1f, matchHeightConstraintsFirst = false).clip(CircleShape).background(Color.Black),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (video == null) {
                                VistaDeCamara(captura, frontal, onListo = { listo = it }, onError = { error = it })
                                if (!listo && error == null) Text("Abriendo la cámara…", color = NxTokens.Dark.Fg)
                            } else {
                                // Al terminar vuelve a empezar: se ve cuantas veces se quiera antes de mandarlo.
                                androidx.compose.runtime.key(viendo) {
                                    VideoEnCirculo(video.first, andando = true, onFin = { viendo = !viendo }, onError = { error = "No se pudo mostrar el video, pero sí se puede mandar." })
                                }
                            }
                        }
                    }
                }
                if (grabando || hecho != null) {
                    Text(
                        "${NotaDeVozRules.reloj(hecho?.second ?: transcurrido)} de ${NotaDeVozRules.reloj(ChatMedios.VIDEO_MAX_MS)}",
                        style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = "tnum"),
                        color = NxTokens.Dark.Fg,
                    )
                }
                if (grabando) {
                    LinearProgressIndicator(
                        progress = { transcurrido.toFloat() / ChatMedios.VIDEO_MAX_MS },
                        modifier = Modifier.fillMaxWidth(),
                        color = NxColors.Brand,
                        trackColor = Color(0x33FFFFFF),
                        drawStopIndicator = {},
                    )
                }
                error?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxTokens.Dark.DangerText, textAlign = TextAlign.Center) }

                val principal = Modifier.fillMaxWidth().heightIn(min = 56.dp)
                val marca = ButtonDefaults.buttonColors(containerColor = NxColors.Brand)
                val video = hecho
                if (video != null) {
                    Button(onClick = { enviado[0] = true; onEnviar(video.first, video.second); onCerrar() }, colors = marca, modifier = principal) { Text("Enviar", fontWeight = FontWeight.Bold) }
                } else if (grabando) {
                    Button(onClick = { grabacion?.stop() }, colors = marca, modifier = principal) { Text("Terminar", fontWeight = FontWeight.Bold) }
                } else {
                    Button(onClick = { grabar() }, enabled = permitido && listo, colors = marca, modifier = principal) { Text("Grabar", fontWeight = FontWeight.Bold) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    TextButton(onClick = onCerrar, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cancelar", color = NxTokens.Dark.Fg2) }
                    if (video != null) {
                        TextButton(onClick = { video.first.delete(); hecho = null; transcurrido = 0L; error = null }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Repetir", color = NxTokens.Dark.Fg) }
                    } else if (!grabando && permitido) {
                        TextButton(onClick = { frontal = !frontal }, modifier = Modifier.heightIn(min = 48.dp)) { Text("Cambiar de cámara", color = NxTokens.Dark.Fg) }
                    }
                }
            }
        }
    }
}

@Composable
private fun VistaDeCamara(captura: VideoCapture<Recorder>, frontal: Boolean, onListo: (Boolean) -> Unit, onError: (String) -> Unit) {
    val context = LocalContext.current
    val dueno = LocalLifecycleOwner.current
    val vista = remember {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FILL_CENTER
            // TextureView: dentro de un diálogo, y para recortarla en círculo.
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }
    DisposableEffect(captura, dueno, frontal) {
        var vivo = true
        var camara: ProcessCameraProvider? = null
        onListo(false)
        val futuro = ProcessCameraProvider.getInstance(context)
        futuro.addListener({
            if (!vivo) return@addListener
            try {
                val c = futuro.get()
                camara = c
                val pedida = if (frontal) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                val otra = if (frontal) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
                c.unbindAll()
                c.bindToLifecycle(dueno, if (c.hasCamera(pedida)) pedida else otra, Preview.Builder().build().also { it.setSurfaceProvider(vista.surfaceProvider) }, captura)
                onListo(true)
            } catch (_: Exception) {
                onError("No se pudo abrir la cámara. Revisa que otra app no la esté usando.")
            }
        }, ContextCompat.getMainExecutor(context))
        onDispose {
            vivo = false
            runCatching { camara?.unbindAll() }
        }
    }
    AndroidView(factory = { vista }, modifier = Modifier.fillMaxSize())
}
