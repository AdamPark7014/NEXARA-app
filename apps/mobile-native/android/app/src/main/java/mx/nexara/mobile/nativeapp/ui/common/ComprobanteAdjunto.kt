package mx.nexara.mobile.nativeapp.ui.common

import android.content.Context
import android.graphics.Bitmap
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import mx.nexara.mobile.nativeapp.ui.console.viaticos.comprobanteDeGaleria
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Un comprobante de pago listo para mandarse: la foto de la cámara, una captura o imagen de la galería (recomprimida a
 * JPEG) o el PDF que manda el banco, con su mime real (20-12-2026). [preview] solo existe en las imágenes.
 */
class ComprobanteAdjunto(
    val bytes: ByteArray,
    val mime: String,
    val nombre: String,
    val preview: Bitmap? = null,
) {
    val esPdf: Boolean get() = mime == ComprobanteReglas.PDF

    /** La parte del multipart con el nombre de campo que pide cada ruta (`comprobante`, `files`). */
    fun parte(campo: String): MultipartBody.Part =
        MultipartBody.Part.createFormData(campo, nombre, bytes.toRequestBody(mime.toMediaType()))

    /** «banco.pdf · 240 KB». */
    val resumen: String get() = ComprobanteReglas.resumen(nombre, bytes.size)

    companion object {
        /** La foto de la cámara en vivo: ya es JPEG. */
        fun deFoto(foto: GeoPhoto, nombre: String = "comprobante-pago.jpg"): ComprobanteAdjunto {
            val coma = foto.dataUrl.indexOf(',')
            val bytes = if (coma < 0) {
                ByteArray(0)
            } else {
                runCatching { Base64.decode(foto.dataUrl.substring(coma + 1), Base64.NO_WRAP) }.getOrDefault(ByteArray(0))
            }
            return ComprobanteAdjunto(bytes, "image/jpeg", nombre, foto.preview)
        }

        /**
         * Lo elegido en el selector del sistema (`OpenDocument`): PDF tal cual, imagen recomprimida a JPEG. Lee el archivo, así
         * que va fuera del hilo principal. Lanza [IllegalArgumentException] con el mensaje que lee la persona.
         */
        fun leer(context: Context, uri: Uri): ComprobanteAdjunto {
            val resolver = context.contentResolver
            val nombre = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
            val tipo = ComprobanteReglas.clasificar(resolver.getType(uri), nombre ?: uri.lastPathSegment)
                ?: throw IllegalArgumentException(ComprobanteReglas.faltaDelArchivo(null, 0))
            return when (tipo) {
                ComprobanteReglas.Tipo.PDF -> {
                    // Se lee con tope: un PDF enorme no debe llenar la memoria antes de decir que pesa de más.
                    val bytes = resolver.openInputStream(uri)?.use { leerConTope(it, ComprobanteReglas.MAX_BYTES + 1) }
                        ?: throw IllegalStateException("No se pudo leer el archivo")
                    ComprobanteReglas.faltaDelArchivo(tipo, bytes.size)?.let { throw IllegalArgumentException(it) }
                    ComprobanteAdjunto(bytes, ComprobanteReglas.PDF, ComprobanteReglas.nombreSeguro(nombre, tipo))
                }
                ComprobanteReglas.Tipo.IMAGEN -> {
                    val foto = comprobanteDeGaleria(context, uri)
                    val adjunto = deFoto(foto, ComprobanteReglas.nombreSeguro(nombre, tipo))
                    if (!ComprobanteReglas.cabeAlMandar(adjunto.bytes.size)) {
                        throw IllegalArgumentException("La imagen sigue pesando más de 10 MB. Elige otra.")
                    }
                    adjunto
                }
            }
        }

        private fun leerConTope(entrada: java.io.InputStream, tope: Int): ByteArray {
            val salida = java.io.ByteArrayOutputStream()
            val buffer = ByteArray(16 * 1024)
            var total = 0
            while (true) {
                val n = entrada.read(buffer)
                if (n < 0) break
                total += n
                salida.write(buffer, 0, n)
                if (total >= tope) break
            }
            return salida.toByteArray()
        }
    }
}
