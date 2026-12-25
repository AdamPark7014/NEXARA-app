package mx.nexara.mobile.nativeapp.llamadas

import mx.nexara.mobile.nativeapp.ui.common.AvisoSinCamara
import android.Manifest
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.TextStyle
import mx.nexara.mobile.nativeapp.ui.common.AvatarFoto
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberReducirMovimiento
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.runtime.key
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.selectable
import androidx.compose.material.icons.automirrored.filled.PhoneForwarded
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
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
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import io.livekit.android.renderer.TextureViewRenderer
import io.livekit.android.room.Room
import io.livekit.android.room.track.VideoTrack
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import livekit.org.webrtc.RendererCommon
import mx.nexara.mobile.nativeapp.data.api.ClienteInvitableDto
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto

/**
 * Pantalla de llamada (16-12-2026): la que entra (también con el teléfono bloqueado) y la que está en curso, con el
 * mismo lenguaje que la web: tinta plana, cuadros neutros y botones redondos. Lo que pasa en la
 * llamada lo decide el servidor; aquí solo se pide y se muestra.
 */
class LlamadaActivity : ComponentActivity() {
    private val repo by lazy { LlamadasRepository(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        mostrarSobreBloqueo()
        setContent { Pantalla(intent) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        setContent { Pantalla(intent) }
    }

    private fun mostrarSobreBloqueo() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            getSystemService(KeyguardManager::class.java)?.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    @Composable
    private fun Pantalla(intent: Intent) {
        val accion = intent.getStringExtra(EXTRA_ACCION) ?: ABRIR
        val id = intent.getLongExtra(EXTRA_ID, 0L)
        val video = intent.getBooleanExtra(EXTRA_VIDEO, false)
        val de = intent.getStringExtra(EXTRA_DE).orEmpty()
        val nota = intent.getStringExtra(EXTRA_NOTA)
        val sesion by LlamadaEnCurso.estado.collectAsState()
        var sonando by remember(intent) { mutableStateOf(accion == VER && !(sesion.llamadaId == id && LlamadaEnCurso.activa())) }
        var ocupado by remember { mutableStateOf(false) }
        var aviso by remember { mutableStateOf<String?>(null) }
        val alcance = rememberCoroutineScope()

        /** Lo que hay que hacer en el servidor después de tener permiso de micrófono (y cámara). */
        var pendiente by remember { mutableStateOf<(suspend () -> LlamadaDto)?>(null) }
        val permisos = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { r ->
            val p = pendiente
            pendiente = null
            if (r[Manifest.permission.RECORD_AUDIO] == false) {
                aviso = "Sin permiso de micrófono no se puede hablar. Actívalo en Ajustes › Apps › NEXARA."
                ocupado = false
                return@rememberLauncherForActivityResult
            }
            if (r[Manifest.permission.BLUETOOTH_CONNECT] == false) aviso = LlamadaTextos.CERCANOS_NEGADO
            if (p != null) alcance.launch { ejecutar(p, { ocupado = it }, { aviso = it }) }
        }

        /** Mientras se muestra la explicación de «Dispositivos cercanos»: lo que falta pedir y el paso a seguir. */
        var explicarCercanos by remember { mutableStateOf<Pair<List<String>, suspend () -> LlamadaDto>?>(null) }

        fun pedir(faltan: List<String>, paso: suspend () -> LlamadaDto) {
            if (faltan.isEmpty()) {
                alcance.launch { ejecutar(paso, { ocupado = it }, { aviso = it }) }
            } else {
                pendiente = paso
                permisos.launch(faltan.toTypedArray())
            }
        }

        fun conPermisos(conVideo: Boolean, paso: suspend () -> LlamadaDto) {
            ocupado = true
            aviso = null
            val faltan = buildList {
                if (!tiene(Manifest.permission.RECORD_AUDIO)) add(Manifest.permission.RECORD_AUDIO)
                if (conVideo && !tiene(Manifest.permission.CAMERA)) add(Manifest.permission.CAMERA)
            }
            // «Dispositivos cercanos» solo si hay audífonos Bluetooth conectados ahora: sin ellos el permiso no sirve.
            // Android lo pide con un texto que asusta, así que antes se explica para qué es. Si dice que no, la
            // llamada sigue por la bocina o el auricular y no se le vuelve a preguntar.
            val cercanos = LlamadaTextos.pedirCercanos(
                sdk = Build.VERSION.SDK_INT,
                hayAudifonos = hayAudifonosBluetooth(),
                concedido = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || tiene(Manifest.permission.BLUETOOTH_CONNECT),
                yaDijoQueNo = cercanosRechazados(),
            )
            if (cercanos) explicarCercanos = faltan to paso else pedir(faltan, paso)
        }

        LaunchedEffect(intent) {
            when (accion) {
                CONTESTAR -> {
                    LlamadaNotificacion.quitar(this@LlamadaActivity, id)
                    conPermisos(video) { repo.contestar(id) }
                }
                LLAMAR -> {
                    val ids = intent.getLongArrayExtra(EXTRA_USUARIOS)?.toList().orEmpty()
                    if (ids.isNotEmpty()) conPermisos(video) { repo.llamar(ids, video) }
                }
                REUNION -> {
                    val meetingId = intent.getLongExtra(EXTRA_REUNION, 0L)
                    if (meetingId > 0) conPermisos(true) { repo.entrarReunion(meetingId) }
                }
            }
        }

        // Dejó de sonar en otro lado (contestó alguien más, colgó, pasó a la siguiente tanda).
        LaunchedEffect(id, sonando) {
            if (!sonando) return@LaunchedEffect
            LlamadaNotificacion.canceladas.collect { if (it == id) finish() }
        }
        LaunchedEffect(sesion.terminada) {
            if (sesion.terminada && !sonando) {
                delay(600)
                finish()
            }
        }

        Fondo {
            when {
                sonando -> Entrante(
                    de = de.ifBlank { "Llamada" },
                    nota = nota,
                    video = video,
                    ocupado = ocupado,
                    aviso = aviso,
                    contestar = {
                        LlamadaNotificacion.quitar(this@LlamadaActivity, id)
                        sonando = false
                        conPermisos(video) { repo.contestar(id) }
                    },
                    rechazar = {
                        LlamadaNotificacion.quitar(this@LlamadaActivity, id)
                        alcance.launch { runCatching { repo.rechazar(id) } }
                        finish()
                    },
                )
                else -> EnCurso(sesion, ocupado, aviso, repo, onCerrar = { finish() })
            }
            explicarCercanos?.let { (faltan, paso) ->
                AlertDialog(
                    onDismissRequest = {
                        explicarCercanos = null
                        pedir(faltan, paso)
                    },
                    title = { Text(LlamadaTextos.CERCANOS_TITULO) },
                    text = { Text(LlamadaTextos.CERCANOS_TEXTO) },
                    confirmButton = {
                        TextButton(onClick = {
                            explicarCercanos = null
                            pedir(faltan + Manifest.permission.BLUETOOTH_CONNECT, paso)
                        }) { Text(LlamadaTextos.CERCANOS_SI) }
                    },
                    dismissButton = {
                        TextButton(onClick = {
                            explicarCercanos = null
                            marcarCercanosRechazados()
                            pedir(faltan, paso)
                        }) { Text(LlamadaTextos.CERCANOS_NO) }
                    },
                )
            }
        }
    }

    private suspend fun ejecutar(paso: suspend () -> LlamadaDto, ocupado: (Boolean) -> Unit, aviso: (String?) -> Unit) {
        try {
            val l = paso()
            LlamadaEnCurso.entrar(this, l)
        } catch (e: Exception) {
            aviso(LlamadaTextos.error(e.message))
        } finally {
            ocupado(false)
        }
    }

    private fun cercanosRechazados(): Boolean =
        getSharedPreferences(PREFS_LLAMADAS, Context.MODE_PRIVATE).getBoolean(CLAVE_CERCANOS_NO, false)

    private fun marcarCercanosRechazados() {
        getSharedPreferences(PREFS_LLAMADAS, Context.MODE_PRIVATE).edit().putBoolean(CLAVE_CERCANOS_NO, true).apply()
    }

    private fun tiene(permiso: String) = ContextCompat.checkSelfPermission(this, permiso) == PackageManager.PERMISSION_GRANTED

    /** Audífonos Bluetooth conectados como salida de audio. `AudioManager.getDevices` no pide permiso de Bluetooth. */
    private fun hayAudifonosBluetooth(): Boolean {
        val audio = getSystemService(AudioManager::class.java) ?: return false
        return audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { d ->
            d.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                d.type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && d.type == AudioDeviceInfo.TYPE_BLE_HEADSET)
        }
    }

    companion object {
        private const val PREFS_LLAMADAS = "nexara_llamadas"
        private const val CLAVE_CERCANOS_NO = "cercanos_usar_bocina"
        const val EXTRA_ID = "llamadaId"
        const val EXTRA_ACCION = "accion"
        const val EXTRA_VIDEO = "video"
        const val EXTRA_DE = "de"
        const val EXTRA_NOTA = "nota"
        const val EXTRA_USUARIOS = "userIds"
        const val EXTRA_REUNION = "meetingId"
        private const val VER = "ver"
        private const val CONTESTAR = "contestar"
        private const val ABRIR = "abrir"
        private const val LLAMAR = "llamar"
        private const val REUNION = "reunion"

        private fun base(ctx: Context, accion: String) = Intent(ctx, LlamadaActivity::class.java)
            .putExtra(EXTRA_ACCION, accion)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

        fun entrante(ctx: Context, id: Long, de: String, nota: String?, video: Boolean) =
            base(ctx, VER).putExtra(EXTRA_ID, id).putExtra(EXTRA_DE, de).putExtra(EXTRA_NOTA, nota).putExtra(EXTRA_VIDEO, video)

        fun contestar(ctx: Context, id: Long, de: String, video: Boolean) =
            base(ctx, CONTESTAR).putExtra(EXTRA_ID, id).putExtra(EXTRA_DE, de).putExtra(EXTRA_VIDEO, video)

        fun abrir(ctx: Context, id: Long) = base(ctx, ABRIR).putExtra(EXTRA_ID, id)

        /** Desde el chat: llamar o videollamar a una o varias personas. */
        fun llamar(ctx: Context, userIds: List<Long>, video: Boolean) =
            base(ctx, LLAMAR).putExtra(EXTRA_USUARIOS, userIds.toLongArray()).putExtra(EXTRA_VIDEO, video)

        /** Desde Reuniones: entrar a la videollamada de la reunión. */
        fun reunion(ctx: Context, meetingId: Long) = base(ctx, REUNION).putExtra(EXTRA_REUNION, meetingId).putExtra(EXTRA_VIDEO, true)
    }
}

// ── Piezas ────────────────────────────────────────────────────────────────
// Visual (Adam, 16-12-2026, maqueta «Videollamada en curso» aprobada, igual que la web en
// apps/web/components/llamadas/llamadas.module.css): tinta plana con retícula tenue, tarjetas y cuadros neutros con
// borde blanco al 10 %, iniciales sobre gris, un aro verde solo en quien habla, contestar en verde de acción,
// rechazar y colgar en coral, botón encendido claro con ícono oscuro. Nada de degradados ni luz de marca.

internal val Tinta = Color(0xFF07090C)
internal val Superficie = Color(0xFF10141A)
internal val CuadroFondo = Color(0xFF121923)
private val AvatarFondo = Color(0xFF1D2734)
private val AvatarTexto = Color(0xFFE8EDF3)
internal val Vidrio = Color(0x1AFFFFFF)
internal val Linea = Color(0x1AFFFFFF)
internal val Linea2 = Color(0x26FFFFFF)
internal val Texto = Color(0xFFEEF2F7)
internal val Tenue = Color(0xFFA3ACBA)
internal val Tenue2 = Color(0xFF8D97A8)
internal val Habla = Color(0xFF2FAE92)
/** Punto de «en otra llamada» en Agregar/Pasar (el verde es «libre»). */
internal val Ocupado = Color(0xFFF2C14E)
internal val Accion = Color(0xFF17806A)
internal val Coral = Color(0xFFE0694A)
internal val CoralTexto = Color(0xFFF29478)
internal val Claro = Color(0xFFEEF2F7)
private val ChipNombre = Color(0xB804070B)
internal val Cifras = TextStyle(fontFeatureSettings = "tnum")
private val Mono = FontFamily.Monospace

@Composable
internal fun Fondo(contenido: @Composable () -> Unit) {
    Box(
        Modifier
            .fillMaxSize()
            .background(Tinta)
            .drawBehind {
                // Retícula de 64 dp al 2 %, como la web: se nota apenas, no compite con los cuadros.
                val paso = 64.dp.toPx()
                val linea = Color(0x06FFFFFF)
                var x = 0f
                while (x < size.width) {
                    drawLine(linea, Offset(x, 0f), Offset(x, size.height), 1f)
                    x += paso
                }
                var y = 0f
                while (y < size.height) {
                    drawLine(linea, Offset(0f, y), Offset(size.width, y), 1f)
                    y += paso
                }
            }
            .systemBarsPadding(),
    ) { contenido() }
}

@Composable
internal fun Avatar(nombre: String, tam: Int, hablando: Boolean = false, foto: String? = null) {
    Box(
        Modifier
            .size(tam.dp)
            .clip(CircleShape)
            .background(AvatarFondo)
            .then(if (hablando) Modifier.border(2.dp, Habla, CircleShape) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Text(LlamadaTextos.iniciales(nombre), color = AvatarTexto, fontSize = (tam / 3.0).sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.5.sp)
        // Encima de las iniciales: si la foto tarda o no llega, se sigue viendo quién es.
        if (!foto.isNullOrBlank()) AvatarFoto(foto, Modifier.fillMaxSize().clip(CircleShape))
    }
}

/** Dos anillos finos y neutros alrededor de quien llama; mientras suena se abren despacio (quietos con movimiento reducido). */
@Composable
internal fun Halo(tam: Int, contenido: @Composable () -> Unit) {
    val reducir = rememberReducirMovimiento()
    val fase = if (reducir) {
        0.35f
    } else {
        val t = rememberInfiniteTransition(label = "halo")
        val v by t.animateFloat(0f, 1f, infiniteRepeatable(tween(2600, easing = LinearEasing), RepeatMode.Restart), label = "fase")
        v
    }
    Box(
        Modifier
            .size((tam * 1.6f).dp)
            .drawBehind {
                val base = tam.dp.toPx() / 2
                val extra = size.minDimension / 2 - base
                for (i in 0..1) {
                    val p = (fase + i * 0.5f) % 1f
                    drawCircle(Color.White.copy(alpha = 0.12f * (1f - p)), radius = base + extra * p, style = Stroke(1.dp.toPx()))
                }
            },
        contentAlignment = Alignment.Center,
    ) { contenido() }
}

/** Etiqueta de arriba: mayúsculas monoespaciadas con tracking, como las etiquetas de la plataforma. */
@Composable
internal fun Etiqueta(texto: String) {
    Text(texto.uppercase(), color = Tenue2, fontSize = 11.sp, letterSpacing = 1.6.sp, fontFamily = Mono, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
}

@Composable
internal fun BotonRedondo(
    icono: ImageVector,
    etiqueta: String,
    fondo: Color,
    tam: Int = 64,
    habilitado: Boolean = true,
    tinta: Color = Texto,
    /** Sin etiqueta (barra lateral en pantalla baja): el nombre sigue en la descripción para lectores de pantalla. */
    conEtiqueta: Boolean = true,
    onClick: () -> Unit,
) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(7.dp)) {
        Box(
            Modifier
                .size(tam.dp)
                .clip(CircleShape)
                .background(if (habilitado) fondo else fondo.copy(alpha = fondo.alpha * 0.4f))
                .clickable(enabled = habilitado, onClick = onClick)
                .semantics { contentDescription = etiqueta },
            contentAlignment = Alignment.Center,
        ) { Icon(icono, contentDescription = null, tint = if (habilitado) tinta else tinta.copy(alpha = 0.5f), modifier = Modifier.size((tam * 0.42).dp)) }
        if (conEtiqueta) Text(etiqueta, color = Tenue, fontSize = 12.sp, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

/** Acostada (teléfono horizontal, tableta o pantalla de sala): la llamada se reparte a lo ancho en vez de apilarse. */
@Composable
internal fun acostada(): Boolean {
    val c = LocalConfiguration.current
    return c.screenWidthDp > c.screenHeightDp
}

@Composable
internal fun Entrante(de: String, nota: String?, video: Boolean, ocupado: Boolean, aviso: String?, contestar: () -> Unit, rechazar: () -> Unit) {
    val acostada = acostada()
    val baja = LocalConfiguration.current.screenHeightDp < 600
    val rechazarBoton = @Composable { BotonRedondo(Icons.Filled.CallEnd, "Rechazar", Coral, 76, !ocupado, tinta = Color.White, onClick = rechazar) }
    val contestarBoton = @Composable { BotonRedondo(if (video) Icons.Filled.Videocam else Icons.Filled.Call, "Contestar", Accion, 76, !ocupado, tinta = Color.White, onClick = contestar) }
    if (acostada) {
        // Quién llama a la izquierda y los dos botones a la derecha, a mano del pulgar; nada se corta con 390 dp de alto.
        Row(Modifier.fillMaxSize().padding(horizontal = 40.dp, vertical = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), horizontalAlignment = Alignment.CenterHorizontally) {
                IdentidadEntrante(de, nota, video, aviso, if (baja) 84 else 112)
            }
            Spacer(Modifier.width(32.dp))
            Column(verticalArrangement = Arrangement.spacedBy(if (baja) 20.dp else 36.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                contestarBoton()
                rechazarBoton()
            }
        }
        return
    }
    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(48.dp))
        IdentidadEntrante(de, nota, video, aviso, 112)
        Spacer(Modifier.weight(1f))
        Row(Modifier.widthIn(max = 420.dp).fillMaxWidth().padding(horizontal = 28.dp, vertical = 28.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            rechazarBoton()
            contestarBoton()
        }
    }
}

@Composable
private fun IdentidadEntrante(de: String, nota: String?, video: Boolean, aviso: String?, tam: Int) {
    Etiqueta(if (video) "Videollamada · Nexara" else "Llamada · Nexara")
    Spacer(Modifier.height(if (tam < 100) 8.dp else 20.dp))
    Halo(tam) { Avatar(de, tam) }
    // «Cliente · Sucursal»: el nombre grande y la sucursal debajo, para que el punto no quede colgando al partir.
    val principal = de.substringBefore(" · ")
    val segunda = de.substringAfter(" · ", "").takeIf { it.isNotBlank() }
    Text(
        principal,
        color = Texto,
        fontSize = 30.sp,
        lineHeight = 36.sp,
        letterSpacing = (-0.6).sp,
        fontWeight = FontWeight.SemiBold,
        textAlign = TextAlign.Center,
        maxLines = 2,
        overflow = TextOverflow.Ellipsis,
    )
    segunda?.let {
        Spacer(Modifier.height(4.dp))
        Text(it, color = Tenue, fontSize = 18.sp, fontWeight = FontWeight.Medium, textAlign = TextAlign.Center, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
    nota?.takeIf { it.isNotBlank() }?.let {
        Spacer(Modifier.height(16.dp))
        Text(
            it,
            color = Tenue,
            fontSize = 15.sp,
            lineHeight = 21.sp,
            textAlign = TextAlign.Center,
            maxLines = 3,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.widthIn(max = 520.dp).clip(RoundedCornerShape(16.dp)).background(Superficie).border(1.dp, Linea2, RoundedCornerShape(16.dp)).padding(horizontal = 16.dp, vertical = 12.dp),
        )
    }
    aviso?.let {
        Spacer(Modifier.height(16.dp))
        Text(it, color = CoralTexto, fontSize = 14.sp, textAlign = TextAlign.Center)
    }
}

/**
 * Columnas del mosaico. De pie: 1 columna hasta 2 personas y 2 de ahí en adelante. Acostada: todos en una fila
 * hasta 3; con más, 2 filas (o 1 sola fila de 4 si la pantalla es baja, para que quepan sin desplazar).
 */
internal fun columnasMosaico(cuantos: Int, acostada: Boolean, baja: Boolean): Int = when {
    !acostada -> if (cuantos <= 2) 1 else 2
    cuantos <= 3 -> cuantos.coerceAtLeast(1)
    baja && cuantos == 4 -> 4
    else -> (cuantos + 1) / 2
}.coerceAtMost(4)

/** Cuántos cuadros van en cada fila. La última fila incompleta se centra con el mismo ancho (tres: dos arriba, uno abajo). */
internal fun filasMosaico(cuantos: Int, columnas: Int): List<Int> =
    if (cuantos <= 0) emptyList() else (0 until cuantos).chunked(columnas.coerceAtLeast(1)).map { it.size }

/** «Solo tú por ahora» o «3 en la llamada», igual que la web. */
internal fun enLaLlamada(cuantos: Int): String = if (cuantos <= 1) "Solo tú por ahora" else "$cuantos en la llamada"

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun EnCurso(sesion: SesionLlamada, ocupado: Boolean, aviso: String?, repo: LlamadasRepository, onCerrar: () -> Unit) {
    val ctx = LocalContext.current
    val l = sesion.llamada
    var ahora by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(1_000)
            ahora = System.currentTimeMillis()
        }
    }
    // "sumar" o "pasar": abre la hoja para elegir a quién (null = cerrada).
    var elegir by remember { mutableStateOf<String?>(null) }
    var detalles by remember { mutableStateOf(false) }
    val alcance = rememberCoroutineScope()
    // Un invitado del enlace espera afuera: quien esté dentro lo deja pasar o no, desde aquí o desde los detalles.
    var admitiendo by remember { mutableStateOf<Long?>(null) }
    var avisoEspera by remember { mutableStateOf<String?>(null) }
    val esperando = LlamadaMinuta.esperando(l)
    fun admitir(p: ParticipanteDto, pasa: Boolean) {
        val llamadaId = l?.id ?: return
        val pid = p.id ?: return
        if (admitiendo != null) return
        admitiendo = pid
        avisoEspera = null
        alcance.launch {
            runCatching { repo.admitir(llamadaId, pid, pasa) }
                .onSuccess { LlamadaEnCurso.actualizar(it) }
                .onFailure { avisoEspera = LlamadaTextos.error(it.message) }
            admitiendo = null
        }
    }
    val yoId = remember { repo.yoId() }
    val titulo = l?.let { LlamadaTextos.titulo(it, yoId) } ?: "Llamada"
    val cuadros = sesion.mosaico.ifEmpty {
        l?.participantes.orEmpty().filter { it.estado == "DENTRO" || it.estado == "SONANDO" }
            .map { Cuadro((it.id ?: 0).toString(), if (it.userId == yoId) "Tú" else it.nombre ?: "", null, it.userId == yoId, false, it.foto) }
    }
    val enCurso = sesion.error == null && aviso == null && !ocupado && !sesion.conectando && !sesion.reconectando && !sesion.terminada && l?.estado != "SONANDO"
    val subtitulo = when {
        sesion.error != null -> sesion.error
        aviso != null -> aviso
        ocupado || sesion.conectando -> "Conectando…"
        sesion.reconectando -> "Reconectando…"
        sesion.terminada -> "Llamada terminada"
        l?.estado == "SONANDO" -> "Sonando…"
        sesion.contestadaMs != null -> LlamadaTextos.cronometro((ahora - sesion.contestadaMs) / 1000)
        else -> "En llamada"
    }
    // Junto al reloj: cuántos están, como en la web.
    val linea = if (enCurso) "$subtitulo · ${enLaLlamada(cuadros.size)}" else subtitulo
    val acostada = acostada()
    val baja = LocalConfiguration.current.screenHeightDp < 600

    val conMinuta = sesion.minuta && l?.estado == "EN_CURSO" && !sesion.terminada
    val cabecera = @Composable {
        Box(Modifier.fillMaxWidth()) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 48.dp).padding(top = if (baja && acostada) 0.dp else 8.dp, bottom = if (baja && acostada) 8.dp else 14.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                if (!(baja && acostada)) {
                    Etiqueta(LlamadaTextos.tipo(l?.origen, l?.carril, l?.video == true))
                    Spacer(Modifier.height(10.dp))
                }
                Text(titulo, color = Texto, fontSize = if (baja && acostada) 20.sp else 24.sp, letterSpacing = (-0.6).sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = if (acostada) 1 else 2, overflow = TextOverflow.Ellipsis)
                Spacer(Modifier.height(4.dp))
                Text(
                    linea,
                    color = if (sesion.error != null || aviso != null) CoralTexto else Tenue,
                    fontSize = 13.sp,
                    fontFamily = Mono,
                    style = Cifras,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                l?.let { LlamadaTextos.asunto(it) }?.takeIf { !(baja && acostada) }?.let {
                    Spacer(Modifier.height(6.dp))
                    Text(it, color = Tenue, fontSize = 14.sp, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
                if (conMinuta && !acostada) {
                    Spacer(Modifier.height(10.dp))
                    ChipMinuta(sesion.grabando)
                }
                l?.yo?.nota?.takeIf { it.isNotBlank() }?.let {
                    Spacer(Modifier.height(10.dp))
                    Text(
                        "Te la presentan: $it",
                        color = Texto,
                        fontSize = 13.sp,
                        modifier = Modifier.clip(RoundedCornerShape(14.dp)).background(Superficie).border(1.dp, Linea2, RoundedCornerShape(14.dp)).padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            }
            // Acostada sobra ancho y falta alto: el aviso de la minuta va a la izquierda, no en otro renglón.
            if (conMinuta && acostada) ChipMinuta(sesion.grabando, Modifier.align(Alignment.CenterStart))
            if (l != null) {
                IconButton(onClick = { detalles = true }, modifier = Modifier.align(Alignment.TopEnd).size(44.dp).clip(CircleShape).background(Vidrio)) {
                    Icon(Icons.Outlined.Info, contentDescription = "Detalles de la llamada", tint = Texto, modifier = Modifier.size(20.dp))
                }
            }
        }
    }

    val espera = @Composable {
        esperando.firstOrNull()?.let { p ->
            TarjetaEspera(p, ocupado = admitiendo != null, modifier = Modifier.padding(bottom = 12.dp).widthIn(max = 720.dp)) { admitir(p, it) }
        }
        avisoEspera?.let { Text(it, color = CoralTexto, fontSize = 13.sp, textAlign = TextAlign.Center, modifier = Modifier.padding(bottom = 10.dp)) }
    }

    // Con cámara son seis botones: en un teléfono de 360 dp bajan un poco para no apretarse.
    val muchos = sesion.camara && l?.origen != "REUNION"
    val alternarCamara = camaraConPermiso(sesion.camara, LlamadaEnCurso::alternarCamara)
    val controles = @Composable { vertical: Boolean ->
        TarjetaControles(vertical) {
            val tam = if (vertical && baja) 46 else if (muchos && !vertical) 48 else 54
            val conEtiqueta = !(vertical && baja)
            BotonesMicrofonoYCamara(
                sesion.microfono,
                sesion.camara,
                sesion.conectado,
                tam,
                conEtiqueta,
                alMicrofono = LlamadaEnCurso::alternarMicrofono,
                alCamara = alternarCamara,
                alVoltear = LlamadaEnCurso::voltearCamara,
            )
            // «Agregar» también en una reunión, como en la web; «Pasar» no: una reunión no se pasa.
            BotonRedondo(Icons.Filled.PersonAdd, "Agregar", Vidrio, tam, sesion.conectado, conEtiqueta = conEtiqueta) { elegir = "sumar" }
            if (l?.origen != "REUNION") {
                BotonRedondo(Icons.AutoMirrored.Filled.PhoneForwarded, "Pasar", Vidrio, tam, sesion.conectado, conEtiqueta = conEtiqueta) { elegir = "pasar" }
            }
            BotonRedondo(Icons.Filled.CallEnd, "Colgar", Coral, tam, tinta = Color.White, conEtiqueta = conEtiqueta) {
                LlamadaEnCurso.colgar(ctx)
                onCerrar()
            }
        }
    }

    if (acostada) {
        Row(Modifier.fillMaxSize().padding(horizontal = 20.dp, vertical = 12.dp)) {
            Column(Modifier.weight(1f).fillMaxHeight()) {
                cabecera()
                espera()
                Mosaico(cuadros, LlamadaEnCurso.salaActual(), Modifier.weight(1f).fillMaxWidth())
            }
            Spacer(Modifier.width(16.dp))
            controles(true)
        }
    } else {
        Column(Modifier.fillMaxSize().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            cabecera()
            espera()
            // En una tableta de pie el mosaico no se estira más allá de lo que se lee bien.
            Mosaico(cuadros, LlamadaEnCurso.salaActual(), Modifier.weight(1f).widthIn(max = 720.dp).fillMaxWidth())
            controles(false)
        }
    }

    if (detalles && l != null) {
        ModalBottomSheet(onDismissRequest = { detalles = false }, containerColor = Superficie, scrimColor = Color(0x99000000), sheetMaxWidth = 640.dp) {
            DetallesLlamada(sesion, yoId, admitiendo, alAdmitir = { p, pasa -> admitir(p, pasa) }) { detalles = false }
        }
    }

    val modo = elegir
    if (modo != null && l?.id != null) {
        ModalBottomSheet(onDismissRequest = { elegir = null }, containerColor = Superficie, scrimColor = Color(0x99000000), sheetMaxWidth = 640.dp) {
            // Quien ya está dentro o sonando no sale en la lista (igual que la web).
            val dentro = l.participantes.orEmpty().filter { it.estado == "DENTRO" || it.estado == "SONANDO" }.mapNotNull { it.userId }.toSet() + yoId
            // Al cliente se le invita con la llamada ya contestada (tiene su reunión y su enlace).
            AgregarPersona(l.id, modo, dentro, repo, conClientes = modo == "sumar" && l.estado == "EN_CURSO") { elegir = null }
        }
    }
}

/** El mosaico llena todo el alto libre: cada fila toma su parte y la última incompleta se centra con el mismo ancho. */
@Composable
internal fun Mosaico(cuadros: List<Cuadro>, sala: Room?, modifier: Modifier) {
    val acostada = acostada()
    val baja = LocalConfiguration.current.screenHeightDp < 600
    BoxWithConstraints(modifier) {
        val columnas = columnasMosaico(cuadros.size, acostada, baja)
        val filas = filasMosaico(cuadros.size, columnas)
        val hueco = 10.dp
        val ancho = (maxWidth - hueco * (columnas - 1)) / columnas
        val alto = (maxHeight - hueco * (filas.size - 1).coerceAtLeast(0)) / filas.size.coerceAtLeast(1)
        Column(Modifier.fillMaxSize(), verticalArrangement = Arrangement.spacedBy(hueco)) {
            var inicio = 0
            filas.forEach { n ->
                val fila = cuadros.subList(inicio, inicio + n)
                inicio += n
                Row(Modifier.fillMaxWidth().height(alto), horizontalArrangement = Arrangement.spacedBy(hueco, Alignment.CenterHorizontally)) {
                    fila.forEach { c -> key(c.clave) { CuadroVista(c, sala, Modifier.width(ancho).fillMaxHeight()) } }
                }
            }
        }
    }
}

/** Prender la cámara a media llamada pide su permiso la primera vez; si dice que no, la llamada sigue solo con voz. */
@Composable
internal fun camaraConPermiso(prendida: Boolean, alternar: () -> Unit): () -> Unit {
    val ctx = LocalContext.current
    var sinPermiso by remember { mutableStateOf(false) }
    val pedir = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { if (it) alternar() else sinPermiso = true }
    if (sinPermiso) {
        AvisoSinCamara("La llamada sigue solo con voz. Para que te vean, actívalo en Ajustes, en Permisos, Cámara.") { sinPermiso = false }
    }
    return {
        val puede = ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        if (prendida || puede) alternar() else pedir.launch(Manifest.permission.CAMERA)
    }
}

/** Los controles en una tarjeta. Acostada la barra va de pie a la derecha. */
@Composable
internal fun TarjetaControles(vertical: Boolean, botones: @Composable () -> Unit) {
    val forma = RoundedCornerShape(28.dp)
    if (vertical) {
        Column(
            Modifier.fillMaxHeight().clip(forma).background(Superficie).border(1.dp, Linea, forma).padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.SpaceEvenly,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) { botones() }
    } else {
        Row(
            Modifier.widthIn(max = 560.dp).fillMaxWidth().padding(top = 14.dp, bottom = 6.dp).clip(forma).background(Superficie).border(1.dp, Linea, forma).padding(vertical = 14.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
            verticalAlignment = Alignment.Top,
        ) { botones() }
    }
}

/** Micrófono, cámara y voltear: encendido = relleno claro con ícono oscuro. */
@Composable
internal fun BotonesMicrofonoYCamara(
    microfono: Boolean,
    camara: Boolean,
    conectado: Boolean,
    tam: Int,
    conEtiqueta: Boolean,
    alMicrofono: () -> Unit,
    alCamara: () -> Unit,
    alVoltear: () -> Unit,
) {
    BotonRedondo(
        if (microfono) Icons.Filled.Mic else Icons.Filled.MicOff,
        if (microfono) "Silenciar" else "Activar",
        if (microfono) Vidrio else Claro,
        tam,
        conectado,
        tinta = if (microfono) Texto else Tinta,
        conEtiqueta = conEtiqueta,
        onClick = alMicrofono,
    )
    BotonRedondo(
        if (camara) Icons.Filled.Videocam else Icons.Filled.VideocamOff,
        "Cámara",
        if (camara) Claro else Vidrio,
        tam,
        conectado,
        tinta = if (camara) Tinta else Texto,
        conEtiqueta = conEtiqueta,
        onClick = alCamara,
    )
    if (camara) BotonRedondo(Icons.Filled.Cameraswitch, "Voltear", Vidrio, tam, conectado, conEtiqueta = conEtiqueta, onClick = alVoltear)
}

@Composable
internal fun CuadroVista(c: Cuadro, sala: Room?, modifier: Modifier) {
    val forma = RoundedCornerShape(16.dp)
    BoxWithConstraints(
        modifier
            .clip(forma)
            .background(CuadroFondo)
            .border(if (c.hablando) 2.dp else 1.dp, if (c.hablando) Habla else Linea, forma),
        contentAlignment = Alignment.Center,
    ) {
        if (c.video != null && sala != null) {
            Video(c.video, sala, espejo = c.local, modifier = Modifier.fillMaxSize())
        } else {
            // Como la web: el avatar mide un tercio del lado corto del cuadro, entre 44 y 112.
            val lado = if (maxWidth < maxHeight) maxWidth else maxHeight
            Avatar(c.nombre, (lado.value * 0.34f).toInt().coerceIn(44, 112), foto = c.foto)
        }
        Row(
            Modifier
                .align(Alignment.BottomStart)
                .padding(8.dp)
                .clip(RoundedCornerShape(10.dp))
                .background(ChipNombre)
                .padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (c.hablando) {
                Box(Modifier.size(6.dp).clip(CircleShape).background(Habla))
                Spacer(Modifier.width(6.dp))
            }
            Text(c.nombre, color = Texto, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun Video(track: VideoTrack, sala: Room, espejo: Boolean, modifier: Modifier) {
    val ctx = LocalContext.current
    val vista = remember(sala) {
        TextureViewRenderer(ctx).also {
            sala.initVideoRenderer(it)
            it.setScalingType(RendererCommon.ScalingType.SCALE_ASPECT_FILL)
        }
    }
    DisposableEffect(espejo) {
        vista.setMirror(espejo)
        onDispose { }
    }
    DisposableEffect(track) {
        track.addRenderer(vista)
        onDispose { track.removeRenderer(vista) }
    }
    DisposableEffect(vista) { onDispose { runCatching { vista.release() } } }
    AndroidView(factory = { vista }, modifier = modifier)
}

/** Botón en pastilla de la llamada: claro (principal), vidrio o solo borde. Sin verde de marca. */
@Composable
internal fun Pastilla(
    texto: String,
    relleno: Color,
    tinta: Color,
    borde: Color? = null,
    habilitado: Boolean = true,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Box(
        modifier
            .heightIn(min = 44.dp)
            .alpha(if (habilitado) 1f else 0.45f)
            .clip(CircleShape)
            .background(relleno)
            .then(if (borde != null) Modifier.border(1.dp, borde, CircleShape) else Modifier)
            .clickable(enabled = habilitado, role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) { Text(texto, color = tinta, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis) }
}

@Composable
internal fun coloresCampo() = OutlinedTextFieldDefaults.colors(
    focusedTextColor = Texto,
    unfocusedTextColor = Texto,
    focusedBorderColor = Tenue2,
    unfocusedBorderColor = Linea2,
    cursorColor = Texto,
    focusedPlaceholderColor = Tenue,
    unfocusedPlaceholderColor = Tenue,
    focusedContainerColor = Tinta,
    unfocusedContainerColor = Tinta,
)

@Composable
internal fun AgregarPersona(
    llamadaId: Long,
    /** "sumar" (Agregar a la llamada) o "pasar" (Pasar llamada a…), como `ElegirPersona` de la web. */
    modo: String,
    yaEstan: Set<Long>,
    repo: LlamadasRepository,
    /** «Clientes · cuenta principal» al final: solo los que quien llama puede invitar (Adam, 18-12-2026). */
    conClientes: Boolean = false,
    // Solo para capturas en la JVM: equipo ya cargado y alguien ya elegido. En la app van nulos.
    colegasIniciales: List<ColegaDto>? = null,
    elegidoInicial: ColegaDto? = null,
    clientesIniciales: List<ClienteInvitableDto>? = null,
    clienteInicial: ClienteInvitableDto? = null,
    cerrar: () -> Unit,
) {
    val alcance = rememberCoroutineScope()
    val pasar = modo == "pasar"
    var colegas by remember { mutableStateOf(colegasIniciales) }
    var clientes by remember { mutableStateOf(clientesIniciales.orEmpty()) }
    var buscar by remember { mutableStateOf("") }
    var elegido by remember { mutableStateOf(elegidoInicial) }
    var cliente by remember { mutableStateOf(clienteInicial) }
    var invitado by remember { mutableStateOf<String?>(null) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var aviso by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { if (colegas == null) colegas = runCatching { repo.colegas() }.getOrElse { aviso = "No se pudo cargar al equipo."; emptyList() } }
    LaunchedEffect(conClientes) { if (conClientes && clientesIniciales == null) clientes = repo.clientesInvitables() }
    val grupos = remember(colegas, buscar, yaEstan) { LlamadaTextos.gruposColegas(colegas.orEmpty(), yaEstan, buscar) }
    val clientesVisibles = remember(clientes, buscar, conClientes) { if (conClientes) LlamadaTextos.filtrarClientes(clientes, buscar) else emptyList() }
    val pila = LlamadaTextos.pila(elegido?.nombre)

    fun invitar() {
        val c = cliente ?: return
        enviando = true
        aviso = null
        alcance.launch {
            runCatching { repo.invitarCliente(llamadaId, c.clienteId) }
                .onSuccess { invitado = LlamadaTextos.avisoDeInvitacion(it) }
                .onFailure { aviso = LlamadaTextos.error(it.message) }
            enviando = false
        }
    }

    fun enviar(directo: Boolean) {
        val c = elegido ?: return
        val id = c.id ?: return
        enviando = true
        aviso = null
        alcance.launch {
            runCatching { if (pasar) repo.pasar(llamadaId, id, directo = directo, nota = nota) else repo.sumar(llamadaId, id) }
                .onSuccess { cerrar() }
                .onFailure { aviso = LlamadaTextos.error(it.message) }
            enviando = false
        }
    }

    // Teléfono acostado: la lista a la izquierda y la nota con los botones a la derecha, para que la lista no se aplaste.
    val lado = acostada()
    val listaGente = @Composable { mod: Modifier ->
        LazyColumn(mod) {
            when {
                colegas == null -> item { Text("Cargando…", color = Tenue, fontSize = 14.sp, modifier = Modifier.padding(vertical = 16.dp)) }
                grupos.isEmpty() && clientesVisibles.isEmpty() -> item {
                    Text(if (buscar.isNotBlank()) "Nadie con ese nombre." else "Todo el equipo ya está en la llamada.", color = Tenue, fontSize = 14.sp, modifier = Modifier.padding(vertical = 16.dp))
                }
            }
            grupos.forEach { g ->
                item(key = "g-${g.nombre}") {
                    Text(
                        g.nombre.uppercase(),
                        color = Tenue2,
                        fontSize = 11.sp,
                        fontFamily = Mono,
                        letterSpacing = 1.2.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(top = 16.dp, bottom = 4.dp).semantics { heading() },
                    )
                }
                items(g.gente, key = { "c-${it.id}" }) { c ->
                    val esEl = elegido?.id == c.id
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (esEl) Vidrio else Color.Transparent)
                            .selectable(selected = esEl, role = Role.RadioButton) {
                                elegido = c
                                cliente = null
                            }
                            .padding(horizontal = 8.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box {
                            Avatar(c.nombre.orEmpty(), 40, foto = c.avatarUrl)
                            Box(
                                Modifier
                                    .align(Alignment.BottomEnd)
                                    .size(12.dp)
                                    .clip(CircleShape)
                                    .background(if (c.enLlamada == true) Ocupado else Habla)
                                    .border(2.dp, Superficie, CircleShape),
                            )
                        }
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(c.nombre.orEmpty(), color = Texto, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(LlamadaTextos.detalleColega(c), color = Tenue, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        if (esEl) {
                            Spacer(Modifier.width(8.dp))
                            Text(
                                "Elegido",
                                color = Habla,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clip(CircleShape).background(Habla.copy(alpha = 0.14f)).padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
            if (clientesVisibles.isNotEmpty()) {
                item(key = "g-clientes") {
                    Text(
                        "CLIENTES · CUENTA PRINCIPAL",
                        color = Tenue2,
                        fontSize = 11.sp,
                        fontFamily = Mono,
                        letterSpacing = 1.2.sp,
                        fontWeight = FontWeight.Medium,
                        modifier = Modifier.padding(top = 16.dp, bottom = 4.dp).semantics { heading() },
                    )
                }
                items(clientesVisibles, key = { "k-${it.clienteId}" }) { c ->
                    val esEl = cliente?.clienteId == c.clienteId
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(if (esEl) Vidrio else Color.Transparent)
                            .selectable(selected = esEl, role = Role.RadioButton) {
                                cliente = c
                                elegido = null
                                invitado = null
                            }
                            .padding(horizontal = 8.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Avatar(c.nombre.orEmpty(), 40)
                        Spacer(Modifier.width(12.dp))
                        Column(Modifier.weight(1f)) {
                            Text(c.nombre.orEmpty(), color = Texto, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                listOfNotNull(c.contacto?.takeIf { it.isNotBlank() }, LlamadaTextos.comoLlegaInvitacion(c)).joinToString(" · "),
                                color = Tenue,
                                fontSize = 13.sp,
                                lineHeight = 17.sp,
                                // Dos renglones: con «Elegido» a un lado, «…y a su correo» no se corta.
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (esEl) {
                            Spacer(Modifier.width(8.dp))
                            Text(
                                "Elegido",
                                color = Habla,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.clip(CircleShape).background(Habla.copy(alpha = 0.14f)).padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
        }
    }
    val acciones = @Composable {
        val c = cliente
        if (c != null) {
            val listo = invitado
            if (listo != null) {
                Text("$listo Entra en cuanto lo abra, sin sala de espera desde su portal.", color = Tenue, fontSize = 13.sp, lineHeight = 18.sp)
                Spacer(Modifier.height(10.dp))
                Pastilla("Listo", Claro, Tinta, habilitado = true, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) { cerrar() }
            } else {
                Pastilla(
                    if (enviando) "Invitando…" else "Invitar a ${c.nombre.orEmpty()}",
                    Claro,
                    Tinta,
                    habilitado = !enviando,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                ) { invitar() }
            }
        } else if (pasar) {
            OutlinedTextField(
                value = nota,
                onValueChange = { nota = it.take(160) },
                modifier = Modifier.fillMaxWidth(),
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = coloresCampo(),
                placeholder = { Text("Nota para quien recibe (opcional)") },
            )
            Spacer(Modifier.height(10.dp))
            val listo = elegido != null && !enviando
            // Acostado la columna es angosta: un botón debajo del otro para que no se corte «Presentar primero».
            if (lado) {
                Pastilla("Presentar primero", Claro, Tinta, habilitado = listo, modifier = Modifier.fillMaxWidth()) { enviar(directo = false) }
                Spacer(Modifier.height(10.dp))
                Pastilla("Pasar directo", Color.Transparent, Texto, Linea2, habilitado = listo, modifier = Modifier.fillMaxWidth()) { enviar(directo = true) }
            } else {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Pastilla("Presentar primero", Claro, Tinta, habilitado = listo, modifier = Modifier.weight(1f)) { enviar(directo = false) }
                    Pastilla("Pasar directo", Color.Transparent, Texto, Linea2, habilitado = listo, modifier = Modifier.weight(1f)) { enviar(directo = true) }
                }
            }
            Text(
                if (elegido != null) {
                    "«Presentar primero»: a $pila le suena con el resumen y tú sigues en la llamada hasta que te despidas. «Pasar directo»: sales en cuanto conteste."
                } else {
                    "Elige a quién. «Presentar primero» te deja hablar con esa persona antes de soltar la llamada; «Pasar directo» la manda de una vez."
                },
                color = Tenue,
                fontSize = 13.sp,
                lineHeight = 18.sp,
                modifier = Modifier.padding(top = 10.dp),
            )
        } else {
            Pastilla(
                if (elegido != null) "Llamar a $pila ahora" else "Elige a quién agregar",
                Claro,
                Tinta,
                habilitado = elegido != null && !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
            ) { enviar(directo = false) }
        }
        aviso?.let { Text(it, color = CoralTexto, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp)) }
    }
    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
        Text(if (pasar) "Pasar llamada a…" else "Agregar a la llamada", color = Texto, fontSize = 20.sp, letterSpacing = (-0.2).sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(14.dp))
        OutlinedTextField(
            value = buscar,
            onValueChange = { buscar = it },
            placeholder = { Text(if (conClientes) "Buscar persona, área o cliente" else "Buscar persona o área") },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null, tint = Tenue) },
            singleLine = true,
            shape = RoundedCornerShape(14.dp),
            colors = coloresCampo(),
            modifier = Modifier.fillMaxWidth(),
        )
        if (lado) {
            Row(Modifier.fillMaxWidth().weight(1f, fill = false)) {
                listaGente(Modifier.weight(1f).heightIn(max = 400.dp))
                Spacer(Modifier.width(20.dp))
                Column(Modifier.width(300.dp).verticalScroll(rememberScrollState()).padding(top = 12.dp)) { acciones() }
            }
        } else {
            listaGente(Modifier.fillMaxWidth().weight(1f, fill = false).heightIn(max = 400.dp))
            Spacer(Modifier.height(12.dp))
            acciones()
        }
    }
}
