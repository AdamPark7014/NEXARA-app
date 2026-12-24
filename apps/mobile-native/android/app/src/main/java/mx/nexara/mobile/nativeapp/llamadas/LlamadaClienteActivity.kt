package mx.nexara.mobile.nativeapp.llamadas

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat

/** Pantalla de llamada del cliente: «Llamar a NEXARA» desde su portal y las videollamadas a las que lo invitan. */
class LlamadaClienteActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // Al girar o volver a la pantalla la llamada ya existe: no se marca otra vez.
        setContent { Pantalla(intent, nueva = savedInstanceState == null) }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        setContent { Pantalla(intent, nueva = true) }
    }

    override fun onDestroy() {
        // Cerró la pantalla mientras hablaba con el asistente: ahí no hay notificación para volver, así que se cuelga.
        if (isFinishing && LlamadaClienteEnCurso.salaActual() == null) LlamadaClienteEnCurso.colgar(this)
        super.onDestroy()
    }

    @Composable
    private fun Pantalla(intent: Intent, nueva: Boolean) {
        val sesion by LlamadaClienteEnCurso.estado.collectAsState()
        val codigo = intent.getStringExtra(EXTRA_CODIGO)
        val empezar = {
            when (intent.getStringExtra(EXTRA_ACCION)) {
                LLAMAR -> LlamadaClienteEnCurso.llamar(this)
                ENTRAR -> if (codigo != null) LlamadaClienteEnCurso.entrar(this, codigo, intent.getStringExtra(EXTRA_TITULO).orEmpty())
            }
        }
        // Con o sin permiso la llamada empieza: sin micrófono puede escribir lo que necesita.
        val permisos = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { empezar() }
        LaunchedEffect(intent) {
            if (!nueva || intent.getStringExtra(EXTRA_ACCION) == ABRIR) {
                if (!LlamadaClienteEnCurso.estado.value.abierta) finish()
                return@LaunchedEffect
            }
            val faltan = buildList {
                add(Manifest.permission.RECORD_AUDIO)
                if (codigo != null) add(Manifest.permission.CAMERA)
            }.filter { ContextCompat.checkSelfPermission(this@LlamadaClienteActivity, it) != PackageManager.PERMISSION_GRANTED }
            if (faltan.isEmpty()) empezar() else permisos.launch(faltan.toTypedArray())
        }
        // Colgó desde la notificación: la pantalla se va con la llamada.
        var hubo by remember(intent) { mutableStateOf(false) }
        LaunchedEffect(sesion.abierta) { if (sesion.abierta) hubo = true else if (hubo) finish() }
        // En la sala, «atrás» deja la llamada viva en su notificación; con el asistente o al terminar, cierra.
        BackHandler(enabled = sesion.fase == FaseCliente.ASISTENTE || sesion.fase == FaseCliente.FIN) { cerrar() }
        Fondo {
            LlamadaClientePantalla(
                sesion,
                sala = LlamadaClienteEnCurso.salaActual(),
                acciones = AccionesCliente(
                    hablar = { LlamadaClienteEnCurso.alternarHabla(this) },
                    escribir = { LlamadaClienteEnCurso.decir(this, it) },
                    elegir = { LlamadaClienteEnCurso.elegir(this, it) },
                    microfono = LlamadaClienteEnCurso::alternarMicrofono,
                    camara = LlamadaClienteEnCurso::alternarCamara,
                    voltear = LlamadaClienteEnCurso::voltearCamara,
                    colgar = ::cerrar,
                ),
            )
        }
    }

    private fun cerrar() {
        LlamadaClienteEnCurso.colgar(this)
        finish()
    }

    companion object {
        private const val EXTRA_ACCION = "accion"
        private const val EXTRA_CODIGO = "codigo"
        private const val EXTRA_TITULO = "titulo"
        private const val LLAMAR = "llamar"
        private const val ENTRAR = "entrar"
        private const val ABRIR = "abrir"

        private fun base(ctx: Context, accion: String) = Intent(ctx, LlamadaClienteActivity::class.java)
            .putExtra(EXTRA_ACCION, accion)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)

        fun llamar(ctx: Context) = base(ctx, LLAMAR)

        fun entrar(ctx: Context, codigo: String, titulo: String) = base(ctx, ENTRAR).putExtra(EXTRA_CODIGO, codigo).putExtra(EXTRA_TITULO, titulo)

        fun abrir(ctx: Context) = base(ctx, ABRIR)
    }
}
