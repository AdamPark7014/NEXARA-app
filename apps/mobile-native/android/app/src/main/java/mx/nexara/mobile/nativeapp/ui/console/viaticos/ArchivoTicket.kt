package mx.nexara.mobile.nativeapp.ui.console.viaticos

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto

/**
 * Lo que se sube como comprobante de un gasto del viático: la imagen de un ticket (escaneada o de la cámara) o el PDF
 * de una factura o de un comprobante del banco (Adam, 18-12-2026).
 */
class ArchivoTicket(val bytes: ByteArray, val mime: String, val nombre: String) {
    val esPdf: Boolean get() = mime == MIME_PDF

    companion object {
        const val MIME_PDF = "application/pdf"
        const val MIME_JPEG = "image/jpeg"

        /** La foto de la cámara de siempre (respaldo cuando no hay escáner). */
        fun deFoto(foto: GeoPhoto): ArchivoTicket? {
            val coma = foto.dataUrl.indexOf(',')
            if (coma < 0) return null
            val bytes = runCatching { Base64.decode(foto.dataUrl.substring(coma + 1), Base64.NO_WRAP) }.getOrNull()
            return bytes?.takeIf { it.isNotEmpty() }?.let { ArchivoTicket(it, MIME_JPEG, "ticket.jpg") }
        }
    }
}

/** Límite de la API para un ticket. */
private const val MAX_BYTES = 12 * 1024 * 1024

/**
 * Tamaño de la imagen escaneada. Un ticket es largo y angosto: si se achica por el lado largo (como una foto), el
 * ancho queda en 200 px y los números se pierden. Se cuida el lado corto (mínimo legible) y se topa el largo.
 */
object TamanoEscaneo {
    const val LADO_CORTO_MIN = 720
    const val LADO_LARGO_MAX = 2400
    const val LADO_LARGO_FOTO = 1600

    /** Factor de escala (≤ 1: nunca se agranda) para una imagen de `ancho` × `alto`. */
    fun escala(ancho: Int, alto: Int): Double {
        if (ancho <= 0 || alto <= 0) return 1.0
        val corto = min(ancho, alto).toDouble()
        val largo = max(ancho, alto).toDouble()
        // Lo normal: el largo a 1600 como cualquier foto. Si así el corto queda ilegible, se sube hasta 720 de corto
        // sin pasar de 2400 de largo.
        var f = LADO_LARGO_FOTO / largo
        if (corto * f < LADO_CORTO_MIN) f = min(LADO_CORTO_MIN / corto, LADO_LARGO_MAX / largo)
        return min(1.0, f)
    }
}

/** La página escaneada (ya recortada y enderezada por el escáner), en JPEG del tamaño justo para leerse. */
internal fun ticketEscaneado(context: Context, uri: Uri): ArchivoTicket {
    val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
        ?: throw IllegalStateException("No se pudo leer el escaneo")
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw IllegalArgumentException("No se pudo leer el escaneo.")
    val f = TamanoEscaneo.escala(bounds.outWidth, bounds.outHeight)
    var sample = 1
    while (f * sample * 2 <= 1.0) sample *= 2
    val decoded = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: throw IllegalArgumentException("No se pudo leer el escaneo.")
    val w = (bounds.outWidth * f).roundToInt().coerceAtLeast(1)
    val h = (bounds.outHeight * f).roundToInt().coerceAtLeast(1)
    val final = if (decoded.width != w || decoded.height != h) Bitmap.createScaledBitmap(decoded, w, h, true) else decoded
    val salida = ByteArrayOutputStream()
    final.compress(Bitmap.CompressFormat.JPEG, 85, salida)
    return ArchivoTicket(salida.toByteArray(), ArchivoTicket.MIME_JPEG, "ticket.jpg")
}

/** El PDF de una factura o de un comprobante del banco, tal cual (la API lee sus primeras páginas). */
internal fun pdfDeTicket(context: Context, uri: Uri): ArchivoTicket {
    val resolver = context.contentResolver
    val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
        ?: throw IllegalStateException("No se pudo leer el PDF")
    if (bytes.size > MAX_BYTES) throw IllegalArgumentException("El PDF pesa más de 12 MB.")
    if (bytes.size < 5 || String(bytes, 0, 5, Charsets.ISO_8859_1) != "%PDF-") {
        throw IllegalArgumentException("Ese archivo no es un PDF.")
    }
    return ArchivoTicket(bytes, ArchivoTicket.MIME_PDF, "comprobante.pdf")
}

/** Una imagen de la galería, con el mismo cuidado del lado corto que el escaneo. */
internal fun imagenDeTicket(context: Context, uri: Uri): ArchivoTicket {
    val mime = context.contentResolver.getType(uri).orEmpty().lowercase()
    if (mime == ArchivoTicket.MIME_PDF) return pdfDeTicket(context, uri)
    return ticketEscaneado(context, uri)
}
