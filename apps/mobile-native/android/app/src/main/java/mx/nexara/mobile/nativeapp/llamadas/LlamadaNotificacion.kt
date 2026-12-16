package mx.nexara.mobile.nativeapp.llamadas

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.push.NexaraNotifications

/**
 * La llamada que entra con la app cerrada o el teléfono bloqueado: notificación de llamada (CallStyle) que suena
 * como el timbre del teléfono y abre la pantalla completa. El servidor manda `llamada-entrante` (datos, prioridad
 * alta) y `llamada-cancelada` cuando deja de sonar (contestó otro, colgó, pasó a la siguiente tanda).
 */
object LlamadaNotificacion {
    const val CANAL = "nx2_llamadas"
    /** Silencioso: la llamada en curso no vuelve a sonar. */
    const val CANAL_EN_CURSO = "nx2_llamada_en_curso"
    private const val TAG = "LlamadaNotificacion"

    /** La pantalla abierta escucha aquí para cerrarse cuando la llamada deja de sonar. */
    private val _canceladas = MutableSharedFlow<Long>(extraBufferCapacity = 8)
    val canceladas: SharedFlow<Long> = _canceladas

    fun asegurarCanal(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val nm = context.getSystemService(NotificationManager::class.java) ?: return
        if (nm.getNotificationChannel(CANAL_EN_CURSO) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CANAL_EN_CURSO, "Llamada en curso", NotificationManager.IMPORTANCE_LOW).apply {
                    description = "La llamada o videollamada que tienes abierta"
                    group = NexaraNotifications.CHANNEL_GROUP
                    setShowBadge(false)
                },
            )
        }
        if (nm.getNotificationChannel(CANAL) != null) return
        nm.createNotificationChannel(
            NotificationChannel(CANAL, "Llamadas", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "Llamadas y videollamadas que entran"
                group = NexaraNotifications.CHANNEL_GROUP
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 900, 700, 900, 700, 900)
                lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
                setSound(
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
                    AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .build(),
                )
            },
        )
    }

    /** `data` es el push tal cual (title, body, relatedEntityId, url, sender_name). */
    fun mostrarEntrante(context: Context, data: Map<String, String>) {
        val id = data["relatedEntityId"]?.toLongOrNull() ?: return
        val titulo = data["title"].orEmpty().ifBlank { "Llamada" }
        val cuerpo = data["body"].orEmpty().ifBlank { "Toca para contestar" }
        val de = data["sender_name"] ?: data["senderName"] ?: titulo
        val video = titulo.startsWith("Videollamada", ignoreCase = true) || titulo.startsWith("Empieza", ignoreCase = true)
        val reunion = data["url"].orEmpty().contains("reuniones")
        mostrar(context, id, titulo, cuerpo, de, video, reunion)
    }

    fun mostrar(context: Context, id: Long, titulo: String, cuerpo: String, de: String, video: Boolean, reunion: Boolean) {
        NexaraNotifications.ensureChannels(context)
        asegurarCanal(context)
        val ctx = context.applicationContext
        val pantalla = PendingIntent.getActivity(
            ctx,
            LlamadaTextos.idNotificacion(id),
            LlamadaActivity.entrante(ctx, id, de, cuerpo, video),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val contestar = PendingIntent.getActivity(
            ctx,
            LlamadaTextos.idNotificacion(id) + 1,
            LlamadaActivity.contestar(ctx, id, de, video),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val rechazar = PendingIntent.getBroadcast(
            ctx,
            LlamadaTextos.idNotificacion(id) + 2,
            Intent(ctx, LlamadaAccionReceiver::class.java).setAction(LlamadaAccionReceiver.RECHAZAR).putExtra(LlamadaActivity.EXTRA_ID, id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val persona = Person.Builder().setName(de).setImportant(true).build()
        val estilo = if (reunion) null else NotificationCompat.CallStyle.forIncomingCall(persona, rechazar, contestar).setIsVideo(video)
        val n = NotificationCompat.Builder(ctx, CANAL)
            .setSmallIcon(R.drawable.ic_stat_nexara)
            .setColor(NexaraNotifications.ACCENT_COLOR)
            .setContentTitle(titulo)
            .setContentText(cuerpo)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setTimeoutAfter(60_000)
            .setContentIntent(pantalla)
            .setFullScreenIntent(pantalla, true)
            .apply {
                if (estilo != null) {
                    setStyle(estilo).addPerson(persona)
                } else {
                    addAction(0, "Entrar", contestar)
                    addAction(0, "Ahora no", rechazar)
                }
            }
            .build()
        n.flags = n.flags or android.app.Notification.FLAG_INSISTENT
        try {
            NotificationManagerCompat.from(ctx).notify(LlamadaTextos.idNotificacion(id), n)
        } catch (e: SecurityException) {
            Log.w(TAG, "Sin permiso de notificaciones: ${e.message}")
        }
    }

    /** Deja de sonar (y cierra la pantalla de llamada entrante si estaba abierta). */
    fun cancelar(context: Context, id: Long) {
        NotificationManagerCompat.from(context).cancel(LlamadaTextos.idNotificacion(id))
        _canceladas.tryEmit(id)
    }

    /** Solo quita la notificación (al contestar desde la pantalla). */
    fun quitar(context: Context, id: Long) {
        NotificationManagerCompat.from(context).cancel(LlamadaTextos.idNotificacion(id))
    }
}
