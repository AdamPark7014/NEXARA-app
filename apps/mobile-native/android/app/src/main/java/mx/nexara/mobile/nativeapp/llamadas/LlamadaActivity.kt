package mx.nexara.mobile.nativeapp.llamadas

import android.Manifest
import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Call
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Cameraswitch
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MicOff
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material.icons.filled.VideocamOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.Brush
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
import mx.nexara.mobile.nativeapp.data.api.ColegaDto
import mx.nexara.mobile.nativeapp.data.api.LlamadaDto

/**
 * Pantalla de llamada (16-12-2026): la que entra (también con el teléfono bloqueado) y la que está en curso, con el
 * mismo lenguaje que la web: fondo casi negro, cuadros de cristal, botones redondos estilo iOS. Lo que pasa en la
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
            if (p != null) alcance.launch { ejecutar(p, { ocupado = it }, { aviso = it }) }
        }

        fun conPermisos(conVideo: Boolean, paso: suspend () -> LlamadaDto) {
            ocupado = true
            aviso = null
            val faltan = buildList {
                if (!tiene(Manifest.permission.RECORD_AUDIO)) add(Manifest.permission.RECORD_AUDIO)
                if (conVideo && !tiene(Manifest.permission.CAMERA)) add(Manifest.permission.CAMERA)
                // Audífonos Bluetooth: si lo niega, la llamada sigue por la bocina o el auricular.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !tiene(Manifest.permission.BLUETOOTH_CONNECT)) add(Manifest.permission.BLUETOOTH_CONNECT)
            }
            if (faltan.isEmpty()) {
                alcance.launch { ejecutar(paso, { ocupado = it }, { aviso = it }) }
            } else {
                pendiente = paso
                permisos.launch(faltan.toTypedArray())
            }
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

    private fun tiene(permiso: String) = ContextCompat.checkSelfPermission(this, permiso) == PackageManager.PERMISSION_GRANTED

    companion object {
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

private val Noche = Color(0xFF07090C)
private val Cristal = Color(0x14FFFFFF)
private val Filo = Color(0x22FFFFFF)
private val Tenue = Color(0x99FFFFFF)
private val Verde = Color(0xFF30D158)
private val Rojo = Color(0xFFFF453A)
private val Acento = Color(0xFF1F9E84)

@Composable
internal fun Fondo(contenido: @Composable () -> Unit) {
    Box(
        Modifier
            .fillMaxSize()
            .background(Brush.verticalGradient(listOf(Color(0xFF0B1418), Noche, Noche)))
            .systemBarsPadding(),
    ) { contenido() }
}

@Composable
private fun Avatar(nombre: String, tam: Int, hablando: Boolean = false) {
    Box(
        Modifier
            .size(tam.dp)
            .clip(CircleShape)
            .background(Brush.linearGradient(listOf(Color(0xFF1F9E84), Color(0xFF0E5D73))))
            .border(if (hablando) 3.dp else 1.dp, if (hablando) Verde else Filo, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Text(LlamadaTextos.iniciales(nombre), color = Color.White, fontSize = (tam / 2.6).sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun BotonRedondo(icono: ImageVector, etiqueta: String, fondo: Color, tam: Int = 64, habilitado: Boolean = true, onClick: () -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(
            Modifier
                .size(tam.dp)
                .clip(CircleShape)
                .background(if (habilitado) fondo else fondo.copy(alpha = 0.4f))
                .clickable(enabled = habilitado, onClick = onClick)
                .semantics { contentDescription = etiqueta },
            contentAlignment = Alignment.Center,
        ) { Icon(icono, contentDescription = null, tint = Color.White, modifier = Modifier.size((tam * 0.42).dp)) }
        Text(etiqueta, color = Tenue, fontSize = 12.sp)
    }
}

@Composable
internal fun Entrante(de: String, nota: String?, video: Boolean, ocupado: Boolean, aviso: String?, contestar: () -> Unit, rechazar: () -> Unit) {
    Column(Modifier.fillMaxSize().padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Spacer(Modifier.height(64.dp))
        Text(if (video) "VIDEOLLAMADA · NEXARA" else "LLAMADA · NEXARA", color = Tenue, fontSize = 12.sp, letterSpacing = 1.6.sp)
        Spacer(Modifier.height(28.dp))
        Avatar(de, 112)
        Spacer(Modifier.height(20.dp))
        Text(de, color = Color.White, fontSize = 30.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
        nota?.takeIf { it.isNotBlank() }?.let {
            Spacer(Modifier.height(10.dp))
            Text(it, color = Tenue, fontSize = 15.sp, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
        aviso?.let {
            Spacer(Modifier.height(16.dp))
            Text(it, color = Rojo, fontSize = 14.sp, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.weight(1f))
        Row(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 32.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            BotonRedondo(Icons.Filled.CallEnd, "Rechazar", Rojo, 76, !ocupado, rechazar)
            BotonRedondo(if (video) Icons.Filled.Videocam else Icons.Filled.Call, "Contestar", Verde, 76, !ocupado, contestar)
        }
    }
}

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
    var agregar by remember { mutableStateOf(false) }
    val yoId = remember { repo.yoId() }
    val titulo = l?.let { LlamadaTextos.titulo(it, yoId) } ?: "Llamada"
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

    Column(Modifier.fillMaxSize().padding(16.dp)) {
        Column(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(LlamadaTextos.tipo(l?.origen, l?.carril, l?.video == true).uppercase(), color = Tenue, fontSize = 11.sp, letterSpacing = 1.4.sp)
            Spacer(Modifier.height(4.dp))
            Text(titulo, color = Color.White, fontSize = 24.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(subtitulo, color = if (sesion.error != null || aviso != null) Rojo else Tenue, fontSize = 14.sp, textAlign = TextAlign.Center)
            l?.yo?.nota?.takeIf { it.isNotBlank() }?.let {
                Spacer(Modifier.height(8.dp))
                Text(
                    "Te la presentan: $it",
                    color = Color.White,
                    fontSize = 13.sp,
                    modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(Cristal).padding(horizontal = 12.dp, vertical = 8.dp),
                )
            }
        }
        Box(Modifier.weight(1f).fillMaxWidth()) {
            val sala = LlamadaEnCurso.salaActual()
            val cuadros = sesion.mosaico.ifEmpty {
                l?.participantes.orEmpty().filter { it.estado == "DENTRO" || it.estado == "SONANDO" }
                    .map { Cuadro((it.id ?: 0).toString(), if (it.userId == yoId) "Tú" else it.nombre ?: "", null, it.userId == yoId, false) }
            }
            LazyVerticalGrid(columns = GridCells.Fixed(if (cuadros.size <= 2) 1 else 2), verticalArrangement = Arrangement.spacedBy(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                items(cuadros, key = { it.clave }) { c -> CuadroVista(c, sala, if (cuadros.size <= 2) 1.2f else 0.8f) }
            }
        }
        Row(Modifier.fillMaxWidth().padding(vertical = 20.dp), horizontalArrangement = Arrangement.SpaceEvenly, verticalAlignment = Alignment.Top) {
            BotonRedondo(if (sesion.microfono) Icons.Filled.Mic else Icons.Filled.MicOff, if (sesion.microfono) "Silenciar" else "Activar", if (sesion.microfono) Cristal else Color(0xFF3A3A3C), 56, sesion.conectado) { LlamadaEnCurso.alternarMicrofono() }
            BotonRedondo(if (sesion.camara) Icons.Filled.Videocam else Icons.Filled.VideocamOff, "Cámara", if (sesion.camara) Acento else Cristal, 56, sesion.conectado) { LlamadaEnCurso.alternarCamara() }
            if (sesion.camara) BotonRedondo(Icons.Filled.Cameraswitch, "Voltear", Cristal, 56, sesion.conectado) { LlamadaEnCurso.voltearCamara() }
            if (l?.origen != "REUNION") BotonRedondo(Icons.Filled.PersonAdd, "Agregar", Cristal, 56, sesion.conectado) { agregar = true }
            BotonRedondo(Icons.Filled.CallEnd, "Colgar", Rojo, 56) {
                LlamadaEnCurso.colgar(ctx)
                onCerrar()
            }
        }
    }

    if (agregar && l?.id != null) {
        ModalBottomSheet(onDismissRequest = { agregar = false }, containerColor = Color(0xFF15181D)) {
            AgregarPersona(l.id, l.participantes.orEmpty().mapNotNull { it.userId }.toSet(), repo) { agregar = false }
        }
    }
}

@Composable
private fun CuadroVista(c: Cuadro, sala: Room?, proporcion: Float) {
    Box(
        Modifier
            .fillMaxWidth()
            .aspectRatio(proporcion)
            .clip(RoundedCornerShape(22.dp))
            .background(Cristal)
            .border(if (c.hablando) 2.dp else 1.dp, if (c.hablando) Verde else Filo, RoundedCornerShape(22.dp)),
        contentAlignment = Alignment.Center,
    ) {
        if (c.video != null && sala != null) {
            Video(c.video, sala, espejo = c.local, modifier = Modifier.fillMaxSize())
        } else {
            Avatar(c.nombre, 84, c.hablando)
        }
        Text(
            c.nombre,
            color = Color.White,
            fontSize = 13.sp,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.BottomStart).padding(10.dp).clip(RoundedCornerShape(10.dp)).background(Color(0x66000000)).padding(horizontal = 8.dp, vertical = 4.dp),
        )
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

@Composable
internal fun AgregarPersona(
    llamadaId: Long,
    yaEstan: Set<Long>,
    repo: LlamadasRepository,
    // Solo para capturas en la JVM: equipo ya cargado y la ventana de «Pasar» abierta. En la app van nulos.
    colegasIniciales: List<ColegaDto>? = null,
    pasarInicial: ColegaDto? = null,
    cerrar: () -> Unit,
) {
    val alcance = rememberCoroutineScope()
    var colegas by remember { mutableStateOf(colegasIniciales) }
    var buscar by remember { mutableStateOf("") }
    var pasarA by remember { mutableStateOf(pasarInicial) }
    var aviso by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { if (colegas == null) colegas = runCatching { repo.colegas() }.getOrElse { aviso = "No se pudo cargar al equipo."; emptyList() } }

    Column(Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
        Text("Agregar o pasar la llamada", color = Color.White, fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
        Spacer(Modifier.height(10.dp))
        OutlinedTextField(value = buscar, onValueChange = { buscar = it }, placeholder = { Text("Buscar persona") }, singleLine = true, modifier = Modifier.fillMaxWidth())
        aviso?.let { Text(it, color = Rojo, fontSize = 13.sp, modifier = Modifier.padding(top = 8.dp)) }
        val lista = colegas.orEmpty().filter { it.id != null && it.id !in yaEstan && (buscar.isBlank() || it.nombre.orEmpty().contains(buscar, ignoreCase = true)) }.take(40)
        LazyColumn(Modifier.fillMaxWidth().height(360.dp)) {
            items(lista, key = { it.id!! }) { c ->
                Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Avatar(c.nombre.orEmpty(), 40)
                    Spacer(Modifier.width(12.dp))
                    Text(c.nombre.orEmpty(), color = Color.White, fontSize = 15.sp, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                    TextButton(onClick = {
                        alcance.launch {
                            runCatching { repo.sumar(llamadaId, c.id!!) }
                                .onSuccess { cerrar() }
                                .onFailure { aviso = LlamadaTextos.error(it.message) }
                        }
                    }) { Text("Agregar") }
                    TextButton(onClick = { pasarA = c }) { Text("Pasar") }
                }
            }
        }
    }

    pasarA?.let { c ->
        var nota by remember(c.id) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { pasarA = null },
            title = { Text("Pasar a ${c.nombre.orEmpty().substringBefore(' ')}") },
            text = {
                Column {
                    Text("«Presentar primero»: sigues en la llamada hasta que te despidas. «Pasar directo»: sales en cuanto conteste.")
                    Spacer(Modifier.height(10.dp))
                    OutlinedTextField(value = nota, onValueChange = { nota = it.take(300) }, modifier = Modifier.fillMaxWidth(), placeholder = { Text("Nota para quien recibe (opcional)") })
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    pasarA = null
                    alcance.launch {
                        runCatching { repo.pasar(llamadaId, c.id!!, directo = false, nota = nota) }.onSuccess { cerrar() }.onFailure { aviso = LlamadaTextos.error(it.message) }
                    }
                }) { Text("Presentar primero") }
            },
            dismissButton = {
                TextButton(onClick = {
                    pasarA = null
                    alcance.launch {
                        runCatching { repo.pasar(llamadaId, c.id!!, directo = true, nota = nota) }.onSuccess { cerrar() }.onFailure { aviso = LlamadaTextos.error(it.message) }
                    }
                }) { Text("Pasar directo") }
            },
        )
    }
}
