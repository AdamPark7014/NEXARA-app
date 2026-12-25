package mx.nexara.mobile.nativeapp.ui.chat

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaPlayer
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.GrabadorVoz
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache

/**
 * Reglas de la nota de voz del chat (dirección v2, punto 5): mantener el micrófono para grabar, deslizar hacia
 * arriba para bloquear (manos libres) o hacia la izquierda para cancelar; al soltar se envía como un adjunto de
 * audio. Sin Android: se prueba en la JVM (`NotaDeVozRulesTest`).
 */
object NotaDeVozRules {
    /** Menos de un segundo es un toque, no una nota: se tira sin enviar. */
    const val MIN_MS = 1_000L

    /** El mismo tope que el dictado (el grabador se detiene solo). */
    val MAX_MS: Long = AsistenteIaRules.MAX_GRABACION_MS

    const val UMBRAL_BLOQUEO_DP = 64f
    const val UMBRAL_CANCELAR_DP = 96f

    /** Barras de la onda mientras se graba. */
    const val BARRAS = 26

    val VELOCIDADES: List<Float> = listOf(1f, 1.5f, 2f)

    enum class Gesto { SEGUIR, BLOQUEAR, CANCELAR }

    /** [dxDp] y [dyDp] = lo que el dedo se movió hacia la izquierda y hacia arriba desde que se pulsó. */
    fun gesto(dxDp: Float, dyDp: Float): Gesto = when {
        dxDp >= UMBRAL_CANCELAR_DP && dxDp > dyDp -> Gesto.CANCELAR
        dyDp >= UMBRAL_BLOQUEO_DP -> Gesto.BLOQUEAR
        else -> Gesto.SEGUIR
    }

    fun debeEnviar(ms: Long): Boolean = ms >= MIN_MS

    private val EXTENSIONES = listOf(".m4a", ".aac", ".mp3", ".ogg", ".opus", ".wav", ".amr", ".3gp")

    /** ¿Este adjunto es una nota de voz (o un audio)? Se reconoce por el nombre que le pone la app o por la extensión. */
    fun esNotaDeVoz(nombre: String?): Boolean {
        val n = nombre?.trim()?.lowercase().orEmpty()
        if (n.isEmpty()) return false
        return n.startsWith("nota-de-voz") || EXTENSIONES.any { n.endsWith(it) }
    }

    /**
     * «nota-de-voz-1733300000000.m4a»; con [duracionMs] lleva los segundos al final («…-23s.m4a»). El servidor guarda el nombre tal cual, y así
     * la burbuja dice «0:23» ANTES de bajar el audio (la API no manda la duración). Lo que ya existe sin ella se lee «Nota de voz» hasta oírla.
     */
    fun nombreArchivo(ahoraMs: Long, duracionMs: Long? = null): String {
        val seg = duracionMs?.takeIf { it > 0L }?.let { Math.round(it / 1000.0).coerceAtLeast(1L) }
        return "nota-de-voz-$ahoraMs${seg?.let { "-${it}s" }.orEmpty()}.m4a"
    }

    /** Lo más que acepta el servidor para `duracionMs` (una hora); la grabación en la app es mucho más corta. */
    const val MAX_SERVIDOR_MS = 3_600_000L

    /**
     * La duración de una nota que ya existe: la que guardó el servidor (`duracionMs`, API v2) y, si no hay (notas anteriores a la API v2), la que dice
     * el nombre del archivo («…-23s.m4a»). `null` = se sabrá al oírla; entonces la burbuja dice «Nota de voz» sin inventar un tiempo.
     */
    fun duracionDe(duracionMs: Long?, nombre: String?): Long? =
        duracionMs?.takeIf { it in 1L..MAX_SERVIDOR_MS } ?: duracionDeNombre(nombre)

    private val SEGUNDOS_EN_NOMBRE = Regex("-(\\d{1,5})s\\.[a-z0-9]{2,4}$")

    /** Los milisegundos que dice el nombre de una nota de la app; null en notas viejas, de la web o de otro origen. */
    fun duracionDeNombre(nombre: String?): Long? {
        val n = nombre?.trim()?.lowercase().orEmpty()
        if (!n.startsWith("nota-de-voz")) return null
        return SEGUNDOS_EN_NOMBRE.find(n)?.groupValues?.get(1)?.toLongOrNull()?.takeIf { it in 1..(MAX_MS / 1000) }?.times(1000L)
    }

    /** 0:07 · 1:05. */
    fun reloj(ms: Long): String {
        val s = (ms.coerceAtLeast(0L) / 1000).toInt()
        return "${s / 60}:${(s % 60).toString().padStart(2, '0')}"
    }

    /** 1× → 1.5× → 2× → 1×. */
    fun siguienteVelocidad(actual: Float): Float {
        val i = VELOCIDADES.indexOfFirst { it == actual }
        return VELOCIDADES[(i + 1).mod(VELOCIDADES.size)]
    }

    fun velocidadTexto(v: Float): String = (if (v % 1f == 0f) v.toInt().toString() else v.toString()) + "×"

    /** Alturas de 0 a 1 para dibujar una onda estable por nota (no es el audio real: es un identificador visual). */
    fun ondaDeAdorno(semilla: String, barras: Int = 28): List<Float> {
        var h = 17
        for (ch in semilla) h = (h * 31 + ch.code) and 0x7fffffff
        return List(barras) { i ->
            h = (h * 1103515245 + 12345 + i) and 0x7fffffff
            0.25f + (h % 1000) / 1000f * 0.75f
        }
    }
}

/** Lo que pasa mientras se graba. */
enum class FaseNota { REPOSO, GRABANDO, BLOQUEADA }

/**
 * El estado de una nota de voz en curso. Graba con [GrabadorVoz] (AAC en MP4, mono, 16 kHz: voz), lleva el reloj y las
 * ondas, y al terminar entrega el archivo ya con su nombre («nota-de-voz-….m4a»). El archivo vive en la caché y se
 * borra al subirlo o al cancelar.
 */
@Stable
class NotaDeVozEstado internal constructor(
    private val context: Context,
    private val scope: CoroutineScope,
    /** Entrega el archivo y cuánto duró la grabación en milisegundos (se manda como `duracionMs` al subirla). */
    private val alTerminar: (File, Long) -> Unit,
) {
    private val grabador = GrabadorVoz(context)
    private var ticker: Job? = null

    var fase by mutableStateOf(FaseNota.REPOSO)
        private set
    var ms by mutableLongStateOf(0L)
        private set
    var ondas by mutableStateOf(List(NotaDeVozRules.BARRAS) { 0.08f })
        private set
    var aviso by mutableStateOf<String?>(null)

    val grabando: Boolean get() = fase != FaseNota.REPOSO

    fun tienePermiso(): Boolean =
        context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED

    /** Empieza a grabar; `false` si no hay permiso o el micrófono no abrió. */
    fun empezar(): Boolean {
        if (grabando || !tienePermiso()) return false
        aviso = null
        val ok = grabador.iniciar(alLlegarAlTope = { terminar(enviar = true) })
        if (!ok) {
            aviso = "No se pudo abrir el micrófono"
            return false
        }
        fase = FaseNota.GRABANDO
        ms = 0L
        ondas = List(NotaDeVozRules.BARRAS) { 0.08f }
        ticker = scope.launch {
            while (true) {
                ms = grabador.transcurridoMs()
                val a = (grabador.amplitud() / 32_767f).coerceIn(0.06f, 1f)
                ondas = ondas.drop(1) + a
                delay(80)
            }
        }
        return true
    }

    /** Manos libres: el dedo puede soltarse y se sigue grabando hasta «Enviar» o «Cancelar». */
    fun bloquear() {
        if (fase == FaseNota.GRABANDO) fase = FaseNota.BLOQUEADA
    }

    fun terminar(enviar: Boolean) {
        if (!grabando) return
        ticker?.cancel()
        val duracion = grabador.transcurridoMs()
        val archivo = grabador.detener()
        fase = FaseNota.REPOSO
        ms = 0L
        when {
            archivo == null -> if (enviar) aviso = "No se pudo guardar la nota de voz"
            !enviar -> archivo.delete()
            !NotaDeVozRules.debeEnviar(duracion) -> {
                archivo.delete()
                aviso = "Mantén pulsado para grabar y suelta para enviar"
            }
            else -> {
                val destino = File(archivo.parentFile, NotaDeVozRules.nombreArchivo(System.currentTimeMillis(), duracion))
                alTerminar(if (archivo.renameTo(destino)) destino else archivo, duracion)
            }
        }
    }

    fun cancelar() = terminar(enviar = false)

    internal fun liberar() {
        ticker?.cancel()
        if (grabando) {
            grabador.cancelar()
            fase = FaseNota.REPOSO
        }
    }
}

@Composable
fun rememberNotaDeVoz(alTerminar: (File, Long) -> Unit): NotaDeVozEstado {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val actual = androidx.compose.runtime.rememberUpdatedState(alTerminar)
    val estado = remember(context) { NotaDeVozEstado(context, scope) { archivo, ms -> actual.value(archivo, ms) } }
    DisposableEffect(estado) { onDispose { estado.liberar() } }
    return estado
}

/**
 * El micrófono del compositor: mantener = grabar; soltar = enviar; deslizar hacia arriba = bloquear; hacia la
 * izquierda = cancelar. Pide el permiso del micrófono en contexto, la primera vez que se pulsa.
 */
@Composable
internal fun BotonNotaDeVoz(estado: NotaDeVozEstado, enabled: Boolean, modifier: Modifier = Modifier) {
    val densidad = LocalDensity.current.density
    val haptics = rememberNxHaptics()
    val c = NxTheme.colors
    val lanzador = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { concedido ->
        estado.aviso = if (concedido) "Listo: mantén pulsado el micrófono para grabar" else "Sin permiso del micrófono no se pueden mandar notas de voz. Actívalo en Ajustes, en Permisos."
    }
    val grabando = estado.fase == FaseNota.GRABANDO
    Box(
        modifier
            .size(NxMedidas.Tactil)
            .clip(CircleShape)
            .semantics { contentDescription = "Nota de voz. Mantén pulsado para grabar, suelta para enviar" }
            .pointerInput(enabled) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    val abajo = awaitFirstDown(requireUnconsumed = false)
                    abajo.consume()
                    if (!estado.tienePermiso()) {
                        lanzador.launch(Manifest.permission.RECORD_AUDIO)
                        return@awaitEachGesture
                    }
                    if (!estado.empezar()) return@awaitEachGesture
                    haptics.tick()
                    var gesto = NotaDeVozRules.Gesto.SEGUIR
                    while (true) {
                        val evento = awaitPointerEvent()
                        val cambio = evento.changes.firstOrNull { it.id == abajo.id } ?: break
                        if (!cambio.pressed) break
                        gesto = NotaDeVozRules.gesto(
                            dxDp = (abajo.position.x - cambio.position.x) / densidad,
                            dyDp = (abajo.position.y - cambio.position.y) / densidad,
                        )
                        cambio.consume()
                        if (gesto != NotaDeVozRules.Gesto.SEGUIR) break
                    }
                    when (gesto) {
                        NotaDeVozRules.Gesto.CANCELAR -> estado.cancelar()
                        NotaDeVozRules.Gesto.BLOQUEAR -> { haptics.tick(); estado.bloquear() }
                        NotaDeVozRules.Gesto.SEGUIR -> estado.terminar(enviar = true)
                    }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Box(
            Modifier.size(if (grabando) 56.dp else 40.dp).clip(CircleShape).background(if (grabando) androidx.compose.ui.graphics.SolidColor(c.danger) else if (enabled) chatDegradadoMarca() else androidx.compose.ui.graphics.SolidColor(NxColors.Sunken), CircleShape),
            contentAlignment = Alignment.Center,
        ) {
            Icon(Icons.Filled.Mic, contentDescription = null, tint = if (enabled) Color.White else NxColors.Muted, modifier = Modifier.size(22.dp))
        }
    }
}

/** La barra que sustituye al campo de texto mientras se graba: punto rojo, reloj, onda y qué gesto hace qué. */
@Composable
internal fun BarraGrabandoNota(estado: NotaDeVozEstado, modifier: Modifier = Modifier) {
    BarraGrabandoContenido(
        bloqueada = estado.fase == FaseNota.BLOQUEADA,
        ms = estado.ms,
        ondas = estado.ondas,
        onCancelar = { estado.cancelar() },
        modifier = modifier,
    )
}

/** La barra de grabación sin estado propio: se pinta igual en la app y en las capturas de la JVM. */
@Composable
internal fun BarraGrabandoContenido(
    bloqueada: Boolean,
    ms: Long,
    ondas: List<Float>,
    onCancelar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    Row(modifier.heightIn(min = 48.dp).padding(start = 12.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(c.danger))
        Text(
            NotaDeVozRules.reloj(ms),
            style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
            color = c.fg,
            modifier = Modifier.semantics { contentDescription = "Grabando, ${NotaDeVozRules.reloj(ms)}" },
        )
        Row(Modifier.weight(1f).height(28.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
            ondas.forEach { a ->
                Box(Modifier.weight(1f).fillMaxHeight(a.coerceIn(0.08f, 1f)).clip(RoundedCornerShape(2.dp)).background(c.brand.copy(alpha = 0.85f)))
            }
        }
        if (bloqueada) {
            TextButton(onClick = { onCancelar() }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Icon(Icons.Outlined.DeleteOutline, contentDescription = null, tint = c.dangerText, modifier = Modifier.size(20.dp))
                Text("Cancelar", color = c.dangerText, style = MaterialTheme.typography.labelLarge, modifier = Modifier.padding(start = 4.dp))
            }
        } else {
            Column(horizontalAlignment = Alignment.End) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Icon(Icons.Outlined.Lock, contentDescription = null, tint = c.muted, modifier = Modifier.size(14.dp))
                    Text("Sube para bloquear", style = MaterialTheme.typography.bodySmall, color = c.muted)
                }
                Text("‹ Izquierda para cancelar", style = MaterialTheme.typography.bodySmall, color = c.muted)
            }
        }
    }
}

/** El botón de enviar de la grabación bloqueada (manos libres). */
@Composable
internal fun BotonEnviarNota(estado: NotaDeVozEstado, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Box(
        modifier.size(NxMedidas.Tactil).clip(CircleShape).clickable(onClickLabel = "Enviar la nota de voz") { estado.terminar(enviar = true) },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(40.dp).clip(CircleShape).background(chatDegradadoMarca(), CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Enviar", tint = Color.White, modifier = Modifier.size(20.dp))
        }
    }
}

// ── Reproductor dentro del mensaje ──────────────────────────────────────────

private enum class Repro { LISTA, CARGANDO, REPRODUCIENDO, PAUSA, ERROR }

/**
 * La nota de voz de un mensaje: botón de reproducir, onda con el avance, duración y velocidad (1×, 1.5×, 2×). El audio se
 * baja una sola vez (con la sesión) a la caché y se reproduce desde ahí.
 */
@Composable
fun NotaDeVozReproductor(url: String, nombre: String?, propia: Boolean, modifier: Modifier = Modifier, duracionMs: Long? = null) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val c = NxTheme.colors
    var estado by remember { mutableStateOf(Repro.LISTA) }
    // La duración sale del servidor (`duracionMs`) o, en las notas viejas, del nombre («...-23s.m4a»): se dice antes de bajar el audio; al reproducir manda la del archivo.
    var duracion by remember(nombre, duracionMs) { mutableLongStateOf(NotaDeVozRules.duracionDe(duracionMs, nombre) ?: 0L) }
    var posicion by remember { mutableLongStateOf(0L) }
    var velocidad by remember { mutableFloatStateOf(1f) }
    val reproductor = remember { arrayOfNulls<MediaPlayer>(1) }
    val onda = remember(url) { NotaDeVozRules.ondaDeAdorno(url) }
    val principal = if (propia) Color.White else c.brandText
    val secundario = if (propia) Color.White else c.muted
    // En mi burbuja el botón se invierte: disco blanco con el ícono verde. Igual que en iPhone.
    val enBoton = if (propia) c.brand else Color.White

    DisposableEffect(Unit) { onDispose { runCatching { reproductor[0]?.release() }; reproductor[0] = null } }
    LaunchedEffect(estado) {
        while (estado == Repro.REPRODUCIENDO) {
            posicion = runCatching { reproductor[0]?.currentPosition?.toLong() }.getOrNull() ?: posicion
            delay(100)
        }
    }

    fun aplicarVelocidad() {
        val mp = reproductor[0] ?: return
        if (estado != Repro.REPRODUCIENDO) return
        runCatching { mp.playbackParams = mp.playbackParams.setSpeed(velocidad) }
    }

    fun reproducir() {
        val mp = reproductor[0] ?: return
        runCatching {
            mp.start()
            estado = Repro.REPRODUCIENDO
            mp.playbackParams = mp.playbackParams.setSpeed(velocidad)
        }.onFailure { estado = Repro.ERROR }
    }

    fun alternar() {
        when (estado) {
            Repro.REPRODUCIENDO -> { runCatching { reproductor[0]?.pause() }; estado = Repro.PAUSA }
            Repro.PAUSA, Repro.ERROR -> if (reproductor[0] != null) reproducir() else estado = Repro.LISTA
            Repro.CARGANDO -> Unit
            Repro.LISTA -> {
                if (reproductor[0] != null) { reproducir(); return }
                estado = Repro.CARGANDO
                scope.launch {
                    val mp = runCatching {
                        withContext(Dispatchers.IO) {
                            val archivo = downloadAuthedToCache(context, url, nombre)
                            MediaPlayer().apply {
                                setDataSource(archivo.absolutePath)
                                prepare()
                            }
                        }
                    }.getOrNull()
                    if (mp == null) {
                        estado = Repro.ERROR
                    } else {
                        mp.setOnCompletionListener { posicion = 0L; estado = Repro.LISTA; runCatching { it.seekTo(0) } }
                        reproductor[0] = mp
                        duracion = mp.duration.toLong()
                        reproducir()
                    }
                }
            }
        }
    }

    val avance = if (duracion > 0L) (posicion.toFloat() / duracion).coerceIn(0f, 1f) else 0f
    val etiquetaEstado = when (estado) {
        Repro.REPRODUCIENDO -> "Pausar nota de voz"
        Repro.CARGANDO -> "Cargando nota de voz"
        else -> "Reproducir nota de voz"
    }
    Row(
        modifier.fillMaxWidth().heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier
                .size(NxMedidas.Tactil)
                .clip(CircleShape)
                .clickable(onClickLabel = etiquetaEstado) { alternar() },
            contentAlignment = Alignment.Center,
        ) {
            Box(Modifier.size(40.dp).clip(CircleShape).background(if (propia) Color.White else c.brand), contentAlignment = Alignment.Center) {
                if (estado == Repro.CARGANDO) {
                    androidx.compose.material3.CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = enBoton)
                } else {
                    Icon(if (estado == Repro.REPRODUCIENDO) Icons.Filled.Pause else Icons.Filled.PlayArrow, contentDescription = null, tint = enBoton, modifier = Modifier.size(24.dp))
                }
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(Modifier.fillMaxWidth().height(24.dp), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
                onda.forEachIndexed { i, h ->
                    val hecho = (i + 1f) / onda.size <= avance
                    Box(Modifier.weight(1f).fillMaxHeight(h).clip(RoundedCornerShape(2.dp))// Barras por oír a ≥ 3:1 contra la burbuja (WCAG 1.4.11): las oídas, en el color pleno.
                    .background(if (hecho) principal else if (propia) Color.White.copy(alpha = 0.78f) else c.fg2.copy(alpha = 0.62f)))
                }
            }
            Text(
                when {
                    estado == Repro.ERROR -> "No se pudo reproducir; toca para reintentar"
                    // En reposo solo la duración («0:23»); mientras suena o está en pausa, «0:07 / 0:23».
                    duracion > 0L && (estado == Repro.REPRODUCIENDO || estado == Repro.PAUSA) -> "${NotaDeVozRules.reloj(posicion)} / ${NotaDeVozRules.reloj(duracion)}"
                    duracion > 0L -> NotaDeVozRules.reloj(duracion)
                    else -> "Nota de voz"
                },
                style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                color = secundario,
            )
        }
        Box(
            Modifier
                .heightIn(min = NxMedidas.Tactil)
                .width(52.dp)
                .clip(RoundedCornerShape(12.dp))
                .clickable(onClickLabel = "Cambiar la velocidad") { velocidad = NotaDeVozRules.siguienteVelocidad(velocidad); aplicarVelocidad() }
                .semantics { contentDescription = "Velocidad ${NotaDeVozRules.velocidadTexto(velocidad)}" },
            contentAlignment = Alignment.Center,
        ) {
            Text(
                NotaDeVozRules.velocidadTexto(velocidad),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = principal,
                modifier = Modifier
                    .background(if (propia) Color.White.copy(alpha = 0.18f) else c.surface.copy(alpha = 0.7f), CircleShape)
                    .padding(horizontal = 10.dp, vertical = 5.dp),
            )
        }
    }
}
