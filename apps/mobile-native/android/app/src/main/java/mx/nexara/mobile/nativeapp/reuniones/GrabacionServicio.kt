package mx.nexara.mobile.nativeapp.reuniones

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.MainActivity
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.data.console.GrabacionReunionesRepository
import mx.nexara.mobile.nativeapp.push.NexaraNotifications
import retrofit2.HttpException

/**
 * Graba la junta con la pantalla apagada o en otra app: servicio en primer plano de micrófono con la notificación
 * «Grabando la reunión» (cronómetro, Pausar y Terminar). Dentro vive el [MotorGrabacion] y el [SubidorPartes]:
 *
 *   micrófono → archivo crudo → partes de 20 s en el teléfono → subida en orden (con reintentos sin señal)
 *
 * Mientras graba, el estado sale por [GrabacionActiva]; la pantalla no habla con el motor directo.
 *
 * Android 14 no deja iniciar un servicio de micrófono desde segundo plano: solo se inicia con un toque del usuario
 * en la pantalla de la reunión, con el permiso del micrófono ya dado.
 */
class GrabacionServicio : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private var motor: MotorGrabacion? = null
    private var subidor: SubidorPartes? = null
    private var repo: GrabacionReunionesRepository? = null
    private var reunionId: Long = 0L
    private var titulo: String = ""
    private var ciclo: Job? = null
    private var subida: Job? = null
    private var cierre: Job? = null
    private var enPausa = false
    private var limiteAvisado = false
    private var wakeLock: PowerManager.WakeLock? = null
    private var callbackRed: ConnectivityManager.NetworkCallback? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACCION_INICIAR -> iniciar(intent)
            ACCION_PAUSAR -> pausar()
            ACCION_REANUDAR -> reanudar()
            ACCION_TERMINAR -> terminar(concluir = true)
            ACCION_DETENER -> terminar(concluir = false)
            ACCION_SALIR_SIN_ESPERAR -> salirSinEsperar()
            else -> if (motor == null) detenerTodo()
        }
        return START_NOT_STICKY
    }

    // ── Órdenes ──────────────────────────────────────────────────────────────────────────────────

    private fun iniciar(intent: Intent) {
        // Quien llama con `startForegroundService` espera el aviso fijo en 5 s: siempre se pone primero.
        val id = intent.getLongExtra(EXTRA_REUNION, 0L)
        val nombre = intent.getStringExtra(EXTRA_TITULO).orEmpty().ifBlank { "Reunión" }
        if (motor != null) {
            ponerPrimerPlano() // ya hay una grabación: un segundo toque no abre otro micrófono
            return
        }
        reunionId = id
        titulo = nombre
        val baseParte = intent.getIntExtra(EXTRA_BASE_PARTE, 0)
        val baseMs = intent.getLongExtra(EXTRA_BASE_MS, 0L)
        if (!ponerPrimerPlano()) {
            GrabacionActiva.reiniciar(
                GrabacionActiva.Estado(reunionId = id, titulo = nombre, fase = GrabacionActiva.Fase.ERROR, error = "No pude seguir grabando con la pantalla apagada. Abre la reunión y vuelve a empezar."),
            )
            detenerTodo()
            return
        }
        if (id <= 0) {
            detenerTodo()
            return
        }
        val carpeta = GrabacionActiva.carpetaDe(this, reunionId)
        val repositorio = GrabacionReunionesRepository(applicationContext).also { repo = it }
        val nuevoSubidor = SubidorPartes(
            carpeta = carpeta,
            subir = { parte, archivo -> repositorio.subirParte(reunionId, parte, archivo) },
            alCambiar = { c ->
                GrabacionActiva.actualizar {
                    it.copy(pendientes = c.pendientes, subidas = c.subidas, rechazadas = c.rechazadas, sinSenal = c.sinSenal, error = if (it.fase == GrabacionActiva.Fase.ERROR) it.error else c.ultimoError)
                }
            },
        ).also { subidor = it }
        val nuevoMotor = MotorGrabacion(
            contexto = applicationContext,
            carpeta = carpeta,
            baseParte = baseParte,
            baseMs = baseMs,
            alCerrarParte = { _ -> nuevoSubidor.avisarParte() },
        ).also { motor = it }
        if (!nuevoMotor.iniciarSegmento()) {
            GrabacionActiva.reiniciar(
                GrabacionActiva.Estado(reunionId = reunionId, titulo = titulo, fase = GrabacionActiva.Fase.ERROR, error = "No pude abrir el micrófono. ¿Hay una llamada en curso o otra app lo está usando?"),
            )
            detenerTodo()
            return
        }
        tomarWakeLock()
        escucharRed(nuevoSubidor)
        limiteAvisado = false
        enPausa = false
        GrabacionActiva.reiniciar(
            GrabacionActiva.Estado(reunionId = reunionId, titulo = titulo, fase = GrabacionActiva.Fase.GRABANDO, transcurridoMs = baseMs, pendientes = nuevoSubidor.pendientes()),
        )
        actualizarNotificacion()
        subida = scope.launch { nuevoSubidor.correr() } // sube también lo que haya quedado de antes
        ciclo = scope.launch { correrCiclo(nuevoMotor) }
    }

    private fun pausar() {
        val m = motor ?: return
        if (enPausa || GrabacionActiva.estado.value.fase != GrabacionActiva.Fase.GRABANDO) return
        enPausa = true
        scope.launch {
            ciclo?.cancelAndJoin()
            m.detenerSegmento()
            GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.PAUSADA, nivel = 0f, sinSonido = false, transcurridoMs = m.transcurridoMs()) }
            actualizarNotificacion()
        }
    }

    private fun reanudar() {
        val m = motor ?: return
        if (!enPausa) return
        if (!m.iniciarSegmento()) {
            GrabacionActiva.actualizar { it.copy(error = "No pude abrir el micrófono. ¿Hay una llamada en curso?") }
            return
        }
        enPausa = false
        GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.GRABANDO, error = null) }
        actualizarNotificacion()
        ciclo = scope.launch { correrCiclo(m) }
    }

    /**
     * Termina de grabar, sube lo que falte y, si [concluir], le pide al servidor la minuta. Sin señal se queda
     * esperando (la pantalla enseña cuántas partes faltan y deja salir sin esperar).
     */
    private fun terminar(concluir: Boolean) {
        val m = motor ?: return
        val s = subidor ?: return
        val r = repo ?: return
        if (cierre?.isActive == true) return
        cierre = scope.launch {
            ciclo?.cancelAndJoin()
            m.detenerSegmento()
            GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.SUBIENDO, nivel = 0f, sinSonido = false, transcurridoMs = m.transcurridoMs()) }
            actualizarNotificacion()
            s.avisarParte()
            s.esperarVacia()
            if (!isActive) return@launch
            if (concluir) {
                GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.CONCLUYENDO) }
                actualizarNotificacion()
                var fallos = 0
                while (isActive) {
                    try {
                        r.concluir(reunionId)
                        break
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        val status = (e as? HttpException)?.code()
                        if (ColaPartes.veredicto(status) == ColaPartes.Veredicto.DESCARTAR) {
                            GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.ERROR, error = mensajeDe(e)) }
                            terminarServicio()
                            return@launch
                        }
                        fallos++
                        GrabacionActiva.actualizar { it.copy(sinSenal = status == null) }
                        delay(ColaPartes.esperaTrasFallo(fallos))
                    }
                }
                GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.CONCLUIDA, sinSenal = false) }
                // Ya está todo en el servidor: la carpeta de partes (y las rechazadas) sobra.
                if (s.pendientes() == 0 && (GrabacionActiva.estado.value.rechazadas == 0)) {
                    runCatching { GrabacionActiva.carpetaDe(this@GrabacionServicio, reunionId).deleteRecursively() }
                }
            } else {
                GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.INACTIVA, sinSenal = false) }
            }
            terminarServicio()
        }
    }

    /** «Salir sin esperar»: lo que falte por subir se queda en el teléfono y se retoma desde la pantalla de la reunión. */
    private fun salirSinEsperar() {
        cierre?.cancel()
        subida?.cancel()
        scope.launch {
            motor?.detenerSegmento()
            GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.INACTIVA, sinSenal = false) }
            terminarServicio()
        }
    }

    // ── Ciclo del micrófono ──────────────────────────────────────────────────────────────────────

    private suspend fun correrCiclo(m: MotorGrabacion) {
        var msSinSonido = 0L
        var reintentosMic = 0
        while (currentActive()) {
            delay(TIC_MS)
            m.tic()
            val amp = m.amplitud()
            msSinSonido = if (amp == 0) msSinSonido + TIC_MS else 0L
            val ms = m.transcurridoMs()
            val cerca = ms >= GrabacionRules.MAX_MS - GrabacionRules.AVISO_ANTES_MS
            GrabacionActiva.actualizar {
                it.copy(
                    transcurridoMs = ms,
                    nivel = GrabacionRules.nivelDe(amp),
                    sinSonido = GrabacionRules.sinSonido(msSinSonido),
                    cercaDelTope = cerca,
                )
            }
            if (cerca && !limiteAvisado) {
                limiteAvisado = true
                actualizarNotificacion()
            }
            if (m.huboError) {
                // Una llamada o otra app se quedó con el micrófono: se cierra lo grabado y se intenta abrir otro segmento.
                m.detenerSegmento()
                if (reintentosMic < MAX_REINTENTOS_MIC && m.iniciarSegmento()) {
                    reintentosMic++
                } else {
                    GrabacionActiva.actualizar { it.copy(error = "Se cortó el micrófono. Lo grabado hasta aquí está a salvo; toca Reanudar para seguir.") }
                    enPausa = true
                    GrabacionActiva.actualizar { it.copy(fase = GrabacionActiva.Fase.PAUSADA, nivel = 0f) }
                    actualizarNotificacion()
                    return
                }
            }
            if (GrabacionRules.llegoAlTope(ms)) {
                terminar(concluir = true)
                return
            }
        }
    }

    private suspend fun currentActive(): Boolean = kotlinx.coroutines.currentCoroutineContext().isActive

    // ── Primer plano, notificación, pantalla apagada ─────────────────────────────────────────────

    private fun ponerPrimerPlano(): Boolean = try {
        asegurarCanal(this)
        val tipo = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
        ServiceCompat.startForeground(this, ID_NOTIF, notificacion(), tipo)
        true
    } catch (e: Exception) {
        Log.w(TAG, "Sin primer plano: ${e.message}")
        false
    }

    private fun actualizarNotificacion() {
        runCatching { getSystemService(NotificationManager::class.java)?.notify(ID_NOTIF, notificacion()) }
    }

    private fun notificacion(): Notification {
        val estado = GrabacionActiva.estado.value
        val abrir = PendingIntent.getActivity(
            this,
            ID_NOTIF,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val subiendo = estado.fase == GrabacionActiva.Fase.SUBIENDO || estado.fase == GrabacionActiva.Fase.CONCLUYENDO
        val pausada = estado.fase == GrabacionActiva.Fase.PAUSADA
        val texto = when {
            estado.fase == GrabacionActiva.Fase.CONCLUYENDO -> "Escribiendo la minuta…"
            subiendo && estado.sinSenal -> "Sin señal: ${ColaPartes.textoPendientes(estado.pendientes)}"
            subiendo -> "Subiendo el audio…"
            pausada -> "En pausa"
            estado.cercaDelTope -> "Faltan unos minutos para el tope de 3 horas"
            else -> "Grabando la reunión"
        }
        val b = NotificationCompat.Builder(this, CANAL)
            .setSmallIcon(R.drawable.ic_stat_nexara)
            .setColor(NexaraNotifications.ACCENT_COLOR)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(abrir)
        if (estado.fase == GrabacionActiva.Fase.GRABANDO) {
            b.setUsesChronometer(true).setWhen(System.currentTimeMillis() - estado.transcurridoMs)
            b.addAction(0, "Pausar", accion(ACCION_PAUSAR, 1))
            b.addAction(0, "Terminar", accion(ACCION_TERMINAR, 2))
        } else if (pausada) {
            b.addAction(0, "Reanudar", accion(ACCION_REANUDAR, 3))
            b.addAction(0, "Terminar", accion(ACCION_TERMINAR, 2))
        } else if (subiendo && estado.sinSenal) {
            b.addAction(0, "Salir sin esperar", accion(ACCION_SALIR_SIN_ESPERAR, 4))
        }
        return b.build()
    }

    private fun accion(accion: String, codigo: Int): PendingIntent = PendingIntent.getService(
        this,
        ID_NOTIF + codigo,
        Intent(this, GrabacionServicio::class.java).setAction(accion),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** Con la pantalla apagada el procesador se duerme y el micrófono se corta: se pide que siga despierto. */
    private fun tomarWakeLock() {
        runCatching {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "nexara:grabacion-reunion").apply {
                setReferenceCounted(false)
                acquire(GrabacionRules.MAX_MS + 10 * 60_000L)
            }
        }
    }

    private fun soltarWakeLock() {
        runCatching { wakeLock?.takeIf { it.isHeld }?.release() }
        wakeLock = null
    }

    private fun escucharRed(s: SubidorPartes) {
        runCatching {
            val cm = getSystemService(ConnectivityManager::class.java) ?: return
            val cb = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) {
                    s.despertarPorRed()
                }
            }
            cm.registerDefaultNetworkCallback(cb)
            callbackRed = cb
        }
    }

    private fun soltarRed() {
        runCatching { callbackRed?.let { getSystemService(ConnectivityManager::class.java)?.unregisterNetworkCallback(it) } }
        callbackRed = null
    }

    private fun mensajeDe(e: Throwable): String {
        val status = (e as? HttpException)?.code()
        return when (status) {
            403 -> "No tienes permiso para grabar esta reunión."
            404 -> "No encontré la reunión."
            409 -> "Esta reunión ya tiene su minuta."
            else -> e.message?.takeIf { it.isNotBlank() } ?: "No se pudo concluir la grabación."
        }
    }

    private fun terminarServicio() {
        detenerTodo()
    }

    private fun detenerTodo() {
        ciclo?.cancel()
        subida?.cancel()
        soltarWakeLock()
        soltarRed()
        motor = null
        subidor = null
        repo = null
        enPausa = false
        runCatching { ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE) }
        stopSelf()
    }

    override fun onDestroy() {
        // Si el sistema mata el servicio a media grabación, lo ya cortado queda en disco y lo crudo se rescata después.
        runCatching { motor?.detenerSegmento() }
        soltarWakeLock()
        soltarRed()
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "GrabacionServicio"
        private const val CANAL = "reunion_grabando"
        private const val ID_NOTIF = 0x4C100010
        private const val TIC_MS = 200L
        private const val MAX_REINTENTOS_MIC = 3

        const val ACCION_INICIAR = "mx.nexara.mobile.nativeapp.reuniones.INICIAR"
        const val ACCION_PAUSAR = "mx.nexara.mobile.nativeapp.reuniones.PAUSAR"
        const val ACCION_REANUDAR = "mx.nexara.mobile.nativeapp.reuniones.REANUDAR"
        const val ACCION_TERMINAR = "mx.nexara.mobile.nativeapp.reuniones.TERMINAR"
        const val ACCION_DETENER = "mx.nexara.mobile.nativeapp.reuniones.DETENER"
        const val ACCION_SALIR_SIN_ESPERAR = "mx.nexara.mobile.nativeapp.reuniones.SALIR_SIN_ESPERAR"
        private const val EXTRA_REUNION = "reunionId"
        private const val EXTRA_TITULO = "titulo"
        private const val EXTRA_BASE_PARTE = "baseParte"
        private const val EXTRA_BASE_MS = "baseMs"

        private fun asegurarCanal(contexto: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val nm = contexto.getSystemService(NotificationManager::class.java) ?: return
            if (nm.getNotificationChannel(CANAL) != null) return
            nm.createNotificationChannel(
                NotificationChannel(CANAL, "Grabando reunión", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "Aviso fijo mientras NEXARA graba una reunión"
                    setShowBadge(false)
                },
            )
        }

        /** [baseParte] y [baseMs] salen de lo que ya tiene el servidor (y el teléfono) de esta reunión: `ColaPartes.base`. */
        fun iniciar(contexto: Context, reunionId: Long, titulo: String, baseParte: Int, baseMs: Long): Boolean {
            val i = Intent(contexto, GrabacionServicio::class.java)
                .setAction(ACCION_INICIAR)
                .putExtra(EXTRA_REUNION, reunionId)
                .putExtra(EXTRA_TITULO, titulo)
                .putExtra(EXTRA_BASE_PARTE, baseParte)
                .putExtra(EXTRA_BASE_MS, baseMs)
            return runCatching { ContextCompat.startForegroundService(contexto, i) }
                .onFailure { Log.w(TAG, "No se pudo iniciar: ${it.message}") }
                .isSuccess
        }

        private fun orden(contexto: Context, accion: String) {
            runCatching { contexto.startService(Intent(contexto, GrabacionServicio::class.java).setAction(accion)) }
                .onFailure { Log.w(TAG, "No se pudo mandar $accion: ${it.message}") }
        }

        fun pausar(contexto: Context) = orden(contexto, ACCION_PAUSAR)
        fun reanudar(contexto: Context) = orden(contexto, ACCION_REANUDAR)
        fun terminar(contexto: Context) = orden(contexto, ACCION_TERMINAR)
        fun detenerSinConcluir(contexto: Context) = orden(contexto, ACCION_DETENER)
        fun salirSinEsperar(contexto: Context) = orden(contexto, ACCION_SALIR_SIN_ESPERAR)
    }
}
