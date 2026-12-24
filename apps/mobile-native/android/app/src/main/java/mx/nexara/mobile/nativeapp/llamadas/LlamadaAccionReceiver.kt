package mx.nexara.mobile.nativeapp.llamadas

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** «Rechazar» desde la notificación y «Colgar» desde la llamada en curso, sin abrir la app. */
class LlamadaAccionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getLongExtra(LlamadaActivity.EXTRA_ID, 0L)
        if (id <= 0) return
        val app = context.applicationContext
        LlamadaNotificacion.cancelar(app, id)
        val pendiente = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try {
                val repo = LlamadasRepository(app)
                when (intent.action) {
                    RECHAZAR -> repo.rechazar(id)
                    COLGAR -> {
                        withContext(Dispatchers.Main) { LlamadaEnCurso.terminar(app) }
                        repo.colgar(id)
                    }
                    COLGAR_CLIENTE -> withContext(Dispatchers.Main) { LlamadaClienteEnCurso.colgar(app) }
                }
            } catch (e: Exception) {
                Log.w("LlamadaAccion", "${intent.action} $id: ${e.message}")
            } finally {
                pendiente.finish()
            }
        }
    }

    companion object {
        const val RECHAZAR = "mx.nexara.llamada.RECHAZAR"
        const val COLGAR = "mx.nexara.llamada.COLGAR"
        const val COLGAR_CLIENTE = "mx.nexara.llamada.COLGAR_CLIENTE"
    }
}
