package mx.nexara.mobile.nativeapp.ui.console.perfil

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import java.io.File

/** Lo que la pantalla puede lanzar para cambiar la foto: la cámara (con su permiso) o el selector de fotos del sistema. */
class PerfilFotoAcciones(val tomarFoto: () -> Unit, val elegirDeGaleria: () -> Unit)

/**
 * La foto del perfil se toma en el archivo temporal de la app (no en la galería de la persona) y se elige con el selector de
 * fotos del sistema, que no pide permiso de almacenamiento. Si niega la cámara, [onDenegado] lo dice con palabras; nunca
 * se queda callado. La preparación (girar, bajar de tamaño) y la subida las hace el ViewModel.
 */
@Composable
fun rememberPerfilFotoAcciones(onFoto: (Uri) -> Unit, onDenegado: () -> Unit): PerfilFotoAcciones {
    val context = LocalContext.current
    // Guardado: si Android recrea la actividad con la cámara abierta, la foto tomada no se pierde.
    var pendiente by rememberSaveable { mutableStateOf<Uri?>(null) }
    val camara = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { tomada ->
        val uri = pendiente
        pendiente = null
        if (tomada && uri != null) onFoto(uri)
    }
    fun lanzarCamara() {
        val uri = uriDeCamara(context) ?: return
        pendiente = uri
        camara.launch(uri)
    }
    val permiso = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { concedido ->
        if (concedido) lanzarCamara() else onDenegado()
    }
    val galeria = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) onFoto(uri)
    }
    return PerfilFotoAcciones(
        tomarFoto = {
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) lanzarCamara()
            else permiso.launch(Manifest.permission.CAMERA)
        },
        elegirDeGaleria = { galeria.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
    )
}

/** Un archivo nuevo en `cache/perfil` (se borran los anteriores) con su URI del FileProvider de la app. */
private fun uriDeCamara(context: Context): Uri? = runCatching {
    val carpeta = File(context.cacheDir, "perfil").apply { mkdirs() }
    carpeta.listFiles()?.forEach { it.delete() }
    val archivo = File.createTempFile("foto_", ".jpg", carpeta)
    FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", archivo)
}.getOrNull()
