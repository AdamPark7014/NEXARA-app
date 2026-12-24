package mx.nexara.mobile.nativeapp.llamadas

import android.Manifest
import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.push.NexaraNotifications

/**
 * Mantiene viva la llamada con la pantalla apagada o en otra app: servicio en primer plano de micrófono (y cámara
 * si es videollamada) con la notificación «En llamada» y el botón Colgar. No usa el tipo `phoneCall`: ese exige
 * ser la app de teléfono o MANAGE_OWN_CALLS.
 */
class LlamadaServicio : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val id = intent?.getLongExtra(LlamadaActivity.EXTRA_ID, 0L) ?: 0L
        val titulo = intent?.getStringExtra(EXTRA_TITULO).orEmpty().ifBlank { "Llamada" }
        val video = intent?.getBooleanExtra(EXTRA_VIDEO, false) == true
        val cliente = intent?.getBooleanExtra(EXTRA_CLIENTE, false) == true
        if (id <= 0) {
            stopSelf()
            return START_NOT_STICKY
        }
        val tipos = tipos(video)
        try {
            ServiceCompat.startForeground(this, ID_NOTIF, notificacion(id, titulo, video, cliente), tipos)
        } catch (e: Exception) {
            // Android 14 no deja iniciar un servicio de micrófono desde segundo plano: la llamada sigue con la
            // pantalla abierta, solo que sin la notificación fija.
            Log.w(TAG, "Sin primer plano: ${e.message}")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun tipos(video: Boolean): Int {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return 0
        var t = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        if (video && ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            t = t or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
        }
        return t
    }

    private fun notificacion(id: Long, titulo: String, video: Boolean, cliente: Boolean): Notification {
        NexaraNotifications.ensureChannels(this)
        LlamadaNotificacion.asegurarCanal(this)
        val abrir = PendingIntent.getActivity(
            this,
            ID_NOTIF,
            if (cliente) LlamadaClienteActivity.abrir(this) else LlamadaActivity.abrir(this, id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val colgar = PendingIntent.getBroadcast(
            this,
            ID_NOTIF + 1,
            Intent(this, LlamadaAccionReceiver::class.java).setAction(if (cliente) LlamadaAccionReceiver.COLGAR_CLIENTE else LlamadaAccionReceiver.COLGAR).putExtra(LlamadaActivity.EXTRA_ID, id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val persona = Person.Builder().setName(titulo).build()
        return NotificationCompat.Builder(this, CANAL_EN_CURSO)
            .setSmallIcon(R.drawable.ic_stat_nexara)
            .setColor(NexaraNotifications.ACCENT_COLOR)
            .setContentTitle(titulo)
            .setContentText(if (video) "Videollamada en curso" else "Llamada en curso")
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setUsesChronometer(true)
            .setContentIntent(abrir)
            .setStyle(NotificationCompat.CallStyle.forOngoingCall(persona, colgar).setIsVideo(video))
            .addPerson(persona)
            .setSilent(true)
            .build()
    }

    companion object {
        private const val TAG = "LlamadaServicio"
        private const val ID_NOTIF = 0x4C100001
        const val EXTRA_TITULO = "titulo"
        const val EXTRA_VIDEO = "video"
        /** Llamada del cliente en su portal: «Colgar» y tocar la notificación van a su pantalla, no a la del equipo. */
        private const val EXTRA_CLIENTE = "cliente"
        const val CANAL_EN_CURSO = LlamadaNotificacion.CANAL_EN_CURSO

        fun iniciar(context: Context, id: Long, titulo: String, video: Boolean, cliente: Boolean = false) {
            val i = Intent(context, LlamadaServicio::class.java)
                .putExtra(LlamadaActivity.EXTRA_ID, id)
                .putExtra(EXTRA_TITULO, titulo)
                .putExtra(EXTRA_VIDEO, video)
                .putExtra(EXTRA_CLIENTE, cliente)
            runCatching { ContextCompat.startForegroundService(context, i) }
                .onFailure { Log.w(TAG, "No se pudo iniciar: ${it.message}") }
        }

        fun detener(context: Context) {
            runCatching { context.stopService(Intent(context, LlamadaServicio::class.java)) }
        }
    }
}
