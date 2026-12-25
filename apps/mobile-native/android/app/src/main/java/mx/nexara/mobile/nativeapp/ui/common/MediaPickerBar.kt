package mx.nexara.mobile.nativeapp.ui.common

import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class CapturedMedia(val uri: Uri, val mimeType: String)

private fun freshCameraOutputUri(context: Context): Uri {
    val timestamp = SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(Date())
    val values = ContentValues().apply {
        put(MediaStore.Images.Media.DISPLAY_NAME, "NEXARA_$timestamp.jpg")
        put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.Q) {
            put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/NEXARA")
        }
    }
    return context.contentResolver.insert(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        values,
    ) ?: Uri.EMPTY
}

/**
 * Abre la cámara del sistema (pide el permiso si falta) y entrega la foto tomada.
 * Devuelve la función que la lanza: un solo toque, sin botonera intermedia.
 */
@Composable
fun rememberCameraCapture(onCaptured: (CapturedMedia) -> Unit): () -> Unit {
    val context = LocalContext.current
    // Guardado: si Android recrea la actividad con la cámara abierta, la foto no se pierde.
    var pendingCameraUri by rememberSaveable { mutableStateOf<Uri?>(null) }
    var sinPermiso by rememberSaveable { mutableStateOf(false) }

    val cameraLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.TakePicture()
    ) { success: Boolean ->
        val uri = pendingCameraUri
        if (success && uri != null) onCaptured(CapturedMedia(uri, "image/jpeg"))
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { granted ->
        sinPermiso = !granted
        if (granted) {
            val uri = freshCameraOutputUri(context)
            if (uri != Uri.EMPTY) {
                pendingCameraUri = uri
                cameraLauncher.launch(uri)
            }
        }
    }

    if (sinPermiso) AvisoSinCamara(onCerrar = { sinPermiso = false })

    return {
        // Se pregunta en cada toque: el permiso pudo darse en Ajustes mientras tanto.
        val hasCam = ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED
        if (!hasCam) {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        } else {
            val uri = freshCameraOutputUri(context)
            if (uri != Uri.EMPTY) {
                pendingCameraUri = uri
                cameraLauncher.launch(uri)
            }
        }
    }
}

/**
 * Botonera para capturar/adjuntar evidencias: cámara, fotos, o documentos (PDF/Excel).
 * Devuelve una lista de URIs seleccionadas.
 */
@Composable
fun MediaPickerBar(
    onPicked: (List<CapturedMedia>) -> Unit,
    modifier: Modifier = Modifier,
    allowCamera: Boolean = true,
    allowGallery: Boolean = true,
    allowDocuments: Boolean = true,
) {
    val context = LocalContext.current
    val launchCamera = rememberCameraCapture { media -> onPicked(listOf(media)) }

    val photoPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickMultipleVisualMedia()
    ) { uris: List<Uri> ->
        val resolver = context.contentResolver
        val results = uris.map { CapturedMedia(it, resolver.getType(it) ?: "image/*") }
        if (results.isNotEmpty()) onPicked(results)
    }

    val docPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenMultipleDocuments()
    ) { uris: List<Uri> ->
        val resolver = context.contentResolver
        val results = uris.map {
            CapturedMedia(it, resolver.getType(it) ?: "application/octet-stream")
        }
        if (results.isNotEmpty()) onPicked(results)
    }

    Row(
        modifier = modifier.fillMaxWidth().padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (allowCamera) {
            OutlinedButton(onClick = { launchCamera() }) { Text("Cámara") }
        }

        if (allowGallery) {
            OutlinedButton(
                onClick = {
                    photoPicker.launch(
                        androidx.activity.result.PickVisualMediaRequest(
                            ActivityResultContracts.PickVisualMedia.ImageAndVideo
                        )
                    )
                },
            ) { Text("Galería") }
        }

        if (allowDocuments) {
            OutlinedButton(
                onClick = {
                    docPicker.launch(
                        arrayOf(
                            "application/pdf",
                            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                            "application/vnd.ms-excel",
                            "application/msword",
                            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                            "image/*",
                        )
                    )
                },
            ) { Text("Archivo") }
        }
    }
}
