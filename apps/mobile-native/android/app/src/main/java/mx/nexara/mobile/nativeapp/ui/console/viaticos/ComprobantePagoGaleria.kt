package mx.nexara.mobile.nativeapp.ui.console.viaticos

import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import java.time.Instant
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LivePhotoEncoding

/**
 * La captura de la app del banco, elegida de la galería, como foto del comprobante del pago (18-12-2026: el
 * comprobante de una transferencia casi siempre es una captura de pantalla). Se comprime igual que la cámara.
 */
internal fun comprobanteDeGaleria(context: Context, uri: Uri): GeoPhoto {
    val resolver = context.contentResolver
    val mime = resolver.getType(uri).orEmpty().lowercase()
    if (mime.isNotBlank() && !mime.startsWith("image/")) {
        throw IllegalArgumentException("Elige una imagen (captura de pantalla, JPG o PNG).")
    }
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
        ?: throw IllegalStateException("No se pudo leer la imagen")
    if (bytes.isEmpty()) throw IllegalArgumentException("La imagen está vacía.")
    if (bytes.size > 15 * 1024 * 1024) throw IllegalArgumentException("La imagen pesa más de 15 MB.")
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
        throw IllegalArgumentException("No se pudo leer la imagen: usa JPG o PNG.")
    }
    var sample = 1
    val lado = maxOf(bounds.outWidth, bounds.outHeight)
    while (lado / sample > LivePhotoEncoding.maxEdgePx() * 2) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: throw IllegalArgumentException("No se pudo leer la imagen: usa JPG o PNG.")
    val normalizada = LivePhotoEncoding.normalize(decoded, 0)
    return GeoPhoto(
        dataUrl = LivePhotoEncoding.toJpegDataUrl(normalizada),
        preview = normalizada,
        latitude = null,
        longitude = null,
        capturedAt = Instant.now().toString(),
    )
}
