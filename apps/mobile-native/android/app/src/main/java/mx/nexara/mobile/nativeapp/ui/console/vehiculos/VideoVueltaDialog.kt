package mx.nexara.mobile.nativeapp.ui.console.vehiculos

import mx.nexara.mobile.nativeapp.ui.common.permisoBloqueado
import mx.nexara.mobile.nativeapp.ui.common.abrirAjustesDeLaApp
import mx.nexara.mobile.nativeapp.ui.common.AlVolverALaPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta
import androidx.compose.foundation.layout.systemBarsPadding
import android.Manifest
import android.content.pm.PackageManager
import android.os.SystemClock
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
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.io.File
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.util.DeviceLocation

/** Lo que entrega la grabación de la vuelta: el archivo, cuándo empezó y dónde (si hubo GPS). */
class GrabacionVuelta(
    val archivo: File,
    val inicioEpochMs: Long,
    val duracionMs: Long,
    val lat: Double?,
    val lng: Double?,
)

/**
 * La vuelta completa en video (paso 1 de la captura guiada): cámara en vivo, 720p y SIN audio (no se graban
 * conversaciones), de [CapturaGuiadaRules.DURACION_MIN_SEG] a [CapturaGuiadaRules.DURACION_MAX_SEG] segundos. No
 * se puede detener antes del mínimo y se detiene sola en el máximo. Nunca de la galería: el servidor rechaza un
 * video sin la hora de la grabación. Cancelar descarta el archivo.
 */
@Composable
fun VideoVueltaDialog(
    onGrabada: (GrabacionVuelta) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val scope = rememberCoroutineScope()

    fun granted(permission: String) = ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    var hasCamera by remember { mutableStateOf(granted(Manifest.permission.CAMERA)) }
    var camaraBloqueada by remember { mutableStateOf(false) }
    val permissionLauncher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        hasCamera = granted(Manifest.permission.CAMERA)
        camaraBloqueada = !hasCamera && permisoBloqueado(context, Manifest.permission.CAMERA)
    }
    AlVolverALaPantalla { hasCamera = granted(Manifest.permission.CAMERA) }
    fun pedirPermisos() {
        val faltan = buildList {
            if (!granted(Manifest.permission.CAMERA)) add(Manifest.permission.CAMERA)
            if (!DeviceLocation.hasPermission(context)) {
                add(Manifest.permission.ACCESS_FINE_LOCATION)
                add(Manifest.permission.ACCESS_COARSE_LOCATION)
            }
        }
        if (faltan.isNotEmpty()) permissionLauncher.launch(faltan.toTypedArray())
    }
    LaunchedEffect(Unit) { pedirPermisos() }

    var listo by remember { mutableStateOf(false) }
    var grabando by remember { mutableStateOf(false) }
    var terminando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var transcurridoMs by remember { mutableLongStateOf(0L) }

    val recorder = remember {
        Recorder.Builder()
            .setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityOrHigherThan(Quality.HD)))
            .build()
    }
    val videoCapture = remember(recorder) { VideoCapture.withOutput(recorder) }
    var grabacion by remember { mutableStateOf<Recording?>(null) }
    var inicioEpochMs by remember { mutableLongStateOf(0L) }
    var archivo by remember { mutableStateOf<File?>(null) }
    var descartar by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        onDispose {
            descartar = true
            runCatching { grabacion?.stop() }
        }
    }

    // El reloj de la vuelta y el tope: a los 20 s se detiene sola.
    LaunchedEffect(grabando) {
        if (!grabando) return@LaunchedEffect
        val t0 = SystemClock.elapsedRealtime()
        while (grabando) {
            transcurridoMs = SystemClock.elapsedRealtime() - t0
            if (transcurridoMs >= CapturaGuiadaRules.DURACION_MAX_SEG * 1000L) {
                terminando = true
                grabacion?.stop()
                break
            }
            kotlinx.coroutines.delay(200)
        }
    }

    fun empezar() {
        if (!listo || grabando) return
        error = null
        val destino = File(context.cacheDir, "vuelta-${System.currentTimeMillis()}.mp4")
        archivo = destino
        inicioEpochMs = System.currentTimeMillis()
        val opciones = FileOutputOptions.Builder(destino).build()
        // Sin `withAudioEnabled()`: la vuelta va muda a propósito.
        grabacion = videoCapture.output.prepareRecording(context, opciones).start(ContextCompat.getMainExecutor(context)) { evento ->
            if (evento is VideoRecordEvent.Finalize) {
                grabando = false
                val duracionMs = evento.recordingStats.recordedDurationNanos / 1_000_000L
                if (descartar) {
                    destino.delete()
                } else if (evento.hasError() && duracionMs < 1_000L) {
                    destino.delete()
                    terminando = false
                    error = "No se pudo grabar la vuelta; intenta de nuevo"
                } else {
                    scope.launch {
                        val fix = if (DeviceLocation.hasPermission(context)) {
                            withTimeoutOrNull(3_000) { DeviceLocation.current(context, highAccuracy = false) }
                        } else {
                            null
                        }
                        onGrabada(GrabacionVuelta(destino, inicioEpochMs, duracionMs, fix?.lat, fix?.lng))
                    }
                }
            }
        }
        grabando = true
    }

    val segundos = (transcurridoMs / 1000).toInt()
    val puedeDetener = grabando && !terminando && segundos >= CapturaGuiadaRules.DURACION_MIN_SEG

    Dialog(
        onDismissRequest = { if (!grabando) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false, dismissOnClickOutside = false, dismissOnBackPress = !grabando),
    ) {
        NxVentanaCompleta(oscuro = true)
        Surface(modifier = Modifier.fillMaxSize(), color = NxTokens.Dark.Bg) {
            Column(Modifier.fillMaxSize().systemBarsPadding().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Vuelta completa", color = NxTokens.Dark.Fg, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                Text(
                    if (grabando) "Sigue caminando alrededor de la unidad, sin detenerte." else
                        "Empieza por el frente y camina hacia tu derecha. Entre ${CapturaGuiadaRules.DURACION_MIN_SEG} y ${CapturaGuiadaRules.DURACION_MAX_SEG} segundos, sin audio.",
                    color = NxTokens.Dark.Fg2,
                    fontSize = 15.sp,
                )
                Box(
                    Modifier.fillMaxWidth().weight(1f).clip(RoundedCornerShape(16.dp)).background(Color.Black),
                    contentAlignment = Alignment.Center,
                ) {
                    if (hasCamera) {
                        VistaPreviaVideo(videoCapture = videoCapture, lifecycleOwner = lifecycleOwner, onListo = { listo = it }, onError = { error = it })
                        if (!listo && error == null) Text("Abriendo cámara…", color = NxTokens.Dark.Fg, fontSize = 15.sp)
                    } else {
                        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(20.dp)) {
                            Text(
                                if (camaraBloqueada) "El permiso de cámara está negado. Actívalo en Ajustes, en Permisos, Cámara."
                                else "Necesitamos permiso de cámara para grabar la vuelta.",
                                color = NxTokens.Dark.Fg,
                                fontSize = 15.sp,
                            )
                            Button(onClick = { if (camaraBloqueada) abrirAjustesDeLaApp(context) else pedirPermisos() }) {
                                Text(if (camaraBloqueada) "Abrir Ajustes" else "Dar permiso")
                            }
                        }
                    }
                    if (grabando) {
                        Text(
                            "● ${CapturaGuiadaRules.reloj(transcurridoMs / 1000.0)} / ${CapturaGuiadaRules.reloj(CapturaGuiadaRules.DURACION_MAX_SEG.toDouble())}",
                            color = Color.White,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.align(Alignment.TopCenter).padding(top = 12.dp).background(Color(0x99000000), RoundedCornerShape(12.dp)).padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }
                if (grabando) {
                    LinearProgressIndicator(
                        progress = { (transcurridoMs / (CapturaGuiadaRules.DURACION_MAX_SEG * 1000f)).coerceIn(0f, 1f) },
                        color = NxColors.Brand,
                        trackColor = Color(0x33FFFFFF),
                        modifier = Modifier.fillMaxWidth(),
                        drawStopIndicator = {},
                    )
                }
                error?.let { Text(it, modifier = Modifier.nxSeVe(it), color = NxTokens.Dark.DangerText, fontSize = 14.sp) }
                if (!grabando) {
                    Button(
                        onClick = { empezar() },
                        enabled = hasCamera && listo && !terminando,
                        colors = ButtonDefaults.buttonColors(containerColor = NxColors.Brand),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    ) { Text("Empezar a grabar", fontWeight = FontWeight.Bold, fontSize = 17.sp) }
                    TextButton(onClick = onDismiss, modifier = Modifier.align(Alignment.CenterHorizontally).heightIn(min = 48.dp)) {
                        Text("Cancelar", color = NxTokens.Dark.Fg2)
                    }
                } else {
                    Button(
                        onClick = { terminando = true; grabacion?.stop() },
                        enabled = puedeDetener,
                        colors = ButtonDefaults.buttonColors(containerColor = NxColors.Brand),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp),
                    ) {
                        Text(
                            if (puedeDetener) "Terminar la vuelta" else "Sigue caminando… faltan ${(CapturaGuiadaRules.DURACION_MIN_SEG - segundos).coerceAtLeast(1)} s",
                            fontWeight = FontWeight.Bold,
                            fontSize = 17.sp,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun VistaPreviaVideo(
    videoCapture: VideoCapture<Recorder>,
    lifecycleOwner: androidx.lifecycle.LifecycleOwner,
    onListo: (Boolean) -> Unit,
    onError: (String) -> Unit,
) {
    val context = LocalContext.current
    val previewView = remember {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FIT_CENTER
            // TextureView: dentro de un Dialog el SurfaceView puede quedar detrás de la ventana.
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }
    DisposableEffect(videoCapture, lifecycleOwner) {
        onListo(false)
        val futuro = ProcessCameraProvider.getInstance(context)
        var proveedor: ProcessCameraProvider? = null
        futuro.addListener(
            {
                val camara = runCatching { futuro.get() }.getOrNull()
                if (camara == null) {
                    onError("No se pudo abrir la cámara")
                    return@addListener
                }
                proveedor = camara
                val vista = Preview.Builder().build().also { it.setSurfaceProvider(previewView.surfaceProvider) }
                try {
                    camara.unbindAll()
                    camara.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, vista, videoCapture)
                    onListo(true)
                } catch (_: Exception) {
                    onError("No se pudo abrir la cámara: revisa el permiso de cámara")
                }
            },
            ContextCompat.getMainExecutor(context),
        )
        onDispose { runCatching { proveedor?.unbindAll() } }
    }
    AndroidView(factory = { previewView }, modifier = Modifier.fillMaxSize())
}
