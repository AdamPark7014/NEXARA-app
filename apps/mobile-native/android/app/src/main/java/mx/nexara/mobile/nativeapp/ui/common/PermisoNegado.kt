package mx.nexara.mobile.nativeapp.ui.common

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/*
 * Un permiso negado dos veces Android ya no lo vuelve a preguntar: pedirlo otra vez contesta «no» sin enseñar nada, y el botón
 * parecía muerto. Entonces lo único que sirve es mandar a Ajustes.
 */

/** Tras un «no»: `true` si volver a pedirlo ya no enseña la pregunta. Solo vale justo después de la respuesta. */
fun permisoBloqueado(context: Context, permiso: String): Boolean {
    val actividad = context.actividad() ?: return false
    return !actividad.shouldShowRequestPermissionRationale(permiso)
}

fun abrirAjustesDeLaApp(context: Context) {
    val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
        .setData(Uri.fromParts("package", context.packageName, null))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { context.startActivity(intent) }
}

/** Corre [accion] cada vez que la pantalla vuelve al frente: al regresar de Ajustes el permiso ya puede estar dado. */
@Composable
fun AlVolverALaPantalla(accion: () -> Unit) {
    val actual by rememberUpdatedState(accion)
    val dueno = LocalLifecycleOwner.current
    DisposableEffect(dueno) {
        val observador = LifecycleEventObserver { _, evento -> if (evento == Lifecycle.Event.ON_RESUME) actual() }
        dueno.lifecycle.addObserver(observador)
        onDispose { dueno.lifecycle.removeObserver(observador) }
    }
}

/** Lo que se dice cuando se tocó la cámara y no hay permiso. */
@Composable
fun AvisoSinCamara(texto: String = "Sin él no se puede tomar la foto. Actívalo en Ajustes, en Permisos, Cámara.", onCerrar: () -> Unit) {
    val context = LocalContext.current
    AlertDialog(
        onDismissRequest = onCerrar,
        title = { Text("Falta el permiso de cámara") },
        text = { Text(texto) },
        confirmButton = {
            TextButton(onClick = {
                onCerrar()
                abrirAjustesDeLaApp(context)
            }) { Text("Abrir Ajustes") }
        },
        dismissButton = { TextButton(onClick = onCerrar) { Text("Ahora no") } },
    )
}

private tailrec fun Context.actividad(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.actividad()
    else -> null
}
