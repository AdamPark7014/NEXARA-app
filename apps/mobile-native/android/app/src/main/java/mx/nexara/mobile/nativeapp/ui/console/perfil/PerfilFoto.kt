package mx.nexara.mobile.nativeapp.ui.console.perfil

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import java.io.ByteArrayOutputStream

/**
 * Deja una foto lista para `POST me/foto`: la gira según su orientación EXIF (al volver a codificarla el EXIF se pierde y
 * una foto de cámara saldría de lado), la baja a [PerfilPremiumRules.FOTO_LADO_MAX] de lado largo, la aplana sobre blanco
 * (un PNG con transparencia no queda negro) y la guarda como JPEG por debajo del tope de 8 MB del API.
 *
 * Bloquea (lee y decodifica): llamarla desde un hilo de fondo.
 */
object PerfilFoto {
    /** La foto no se pudo leer como imagen: el mensaje ya está en palabras de persona. */
    class FotoIlegible(mensaje: String) : Exception(mensaje)

    fun prepararJpeg(context: Context, uri: Uri): ByteArray {
        val resolver = context.contentResolver
        val limites = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, limites) }
            ?: throw FotoIlegible("No se pudo abrir esa foto.")
        if (limites.outWidth <= 0 || limites.outHeight <= 0) throw FotoIlegible("Ese archivo no es una imagen que se pueda usar.")

        val orientacion = runCatching {
            resolver.openInputStream(uri)?.use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
        }.getOrNull() ?: ExifInterface.ORIENTATION_NORMAL

        val opciones = BitmapFactory.Options().apply {
            inSampleSize = PerfilPremiumRules.muestreo(limites.outWidth, limites.outHeight)
        }
        val decodificada = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opciones) }
            ?: throw FotoIlegible("Ese archivo no es una imagen que se pueda usar.")

        val matriz = Matrix().apply {
            val grados = PerfilPremiumRules.gradosExif(orientacion)
            if (PerfilPremiumRules.espejoExif(orientacion)) postScale(-1f, 1f)
            if (grados != 0) postRotate(grados.toFloat())
            val lado = maxOf(decodificada.width, decodificada.height)
            if (lado > PerfilPremiumRules.FOTO_LADO_MAX) {
                val k = PerfilPremiumRules.FOTO_LADO_MAX.toFloat() / lado
                postScale(k, k)
            }
        }
        val girada = Bitmap.createBitmap(decodificada, 0, 0, decodificada.width, decodificada.height, matriz, true)
        if (girada !== decodificada) decodificada.recycle()

        // Sobre blanco: lo transparente de un PNG no puede volverse negro al pasar a JPEG.
        val plana = Bitmap.createBitmap(girada.width, girada.height, Bitmap.Config.ARGB_8888)
        Canvas(plana).apply {
            drawColor(Color.WHITE)
            drawBitmap(girada, 0f, 0f, null)
        }
        girada.recycle()

        var calidad = 88
        var bytes = comprimir(plana, calidad)
        // A 1600 px un JPEG casi nunca pasa de 1 MB; el bucle es solo un cinturón ante imágenes raras.
        while (bytes.size > PerfilPremiumRules.FOTO_MAX_BYTES && calidad > 40) {
            calidad -= 12
            bytes = comprimir(plana, calidad)
        }
        plana.recycle()
        if (bytes.size > PerfilPremiumRules.FOTO_MAX_BYTES) throw FotoIlegible("La foto pesa más de 8 MB. Elige otra o tómala de nuevo.")
        return bytes
    }

    private fun comprimir(bitmap: Bitmap, calidad: Int): ByteArray {
        val salida = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, calidad, salida)
        return salida.toByteArray()
    }
}
