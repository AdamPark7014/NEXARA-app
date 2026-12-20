package mx.nexara.mobile.nativeapp.ui.common

import java.util.Locale

/**
 * Reglas del comprobante de pago que se adjunta (20-12-2026, `docs/RECIBOS-NOMINA.md`): foto de la cámara, captura o
 * imagen de la galería, o el PDF que manda el banco. Sin Android: se prueba solo. El servidor vuelve a validar
 * (`registrar-pago`, `expenses/:id/pagado` y Pagos a empleados aceptan PDF o imagen, ≤ 10 MB).
 */
object ComprobanteReglas {

    /** Lo que el API deja subir por archivo. */
    const val MAX_BYTES: Int = 10 * 1024 * 1024

    /** Una imagen se recomprime antes de mandarse: puede pesar más al elegirla y aun así cabrá. */
    const val MAX_IMAGEN_ORIGEN: Int = 15 * 1024 * 1024

    /** Los tipos que ofrece el selector del sistema (`OpenDocument`). */
    val TIPOS_SELECTOR: Array<String> = arrayOf("application/pdf", "image/*")

    const val PDF = "application/pdf"

    enum class Tipo { PDF, IMAGEN }

    private val EXTENSION_IMAGEN = setOf("png", "jpg", "jpeg", "webp", "heic", "heif")

    /**
     * Qué es el archivo elegido. El selector a veces contesta `application/octet-stream` o nada (Drive, descargas):
     * entonces manda la extensión del nombre. `null` = no es PDF ni imagen.
     */
    fun clasificar(mime: String?, nombre: String?): Tipo? {
        val m = mime?.trim()?.lowercase(Locale.ROOT).orEmpty()
        if (m == PDF) return Tipo.PDF
        if (m.startsWith("image/")) return Tipo.IMAGEN
        if (m.isNotEmpty() && m != "application/octet-stream" && m != "*/*") return null
        return when (extension(nombre)) {
            "pdf" -> Tipo.PDF
            in EXTENSION_IMAGEN -> Tipo.IMAGEN
            else -> null
        }
    }

    fun extension(nombre: String?): String =
        nombre?.trim()?.substringAfterLast('.', "")?.lowercase(Locale.ROOT).orEmpty()

    /** `null` = cabe. El mensaje es el que lee la persona, en una frase. */
    fun faltaDelArchivo(tipo: Tipo?, bytes: Int): String? = when {
        tipo == null -> "Solo se puede adjuntar un PDF o una imagen (JPG, PNG)."
        bytes <= 0 -> "El archivo está vacío."
        tipo == Tipo.PDF && bytes > MAX_BYTES -> "El PDF pesa más de 10 MB. Elige uno más ligero."
        tipo == Tipo.IMAGEN && bytes > MAX_IMAGEN_ORIGEN -> "La imagen pesa más de 15 MB. Elige otra o tómale una captura."
        else -> null
    }

    /** ¿Lo ya listo para mandar cabe en el límite del API? (Después de comprimir la imagen.) */
    fun cabeAlMandar(bytes: Int): Boolean = bytes in 1..MAX_BYTES

    /**
     * Un nombre sin rutas ni caracteres raros y con la extensión de lo que viaja (`banco (1).pdf` → `banco_1.pdf`).
     * Las imágenes se recomprimen siempre a JPEG, así que salen `.jpg` aunque el origen fuera PNG.
     */
    fun nombreSeguro(nombre: String?, tipo: Tipo): String {
        val base = (nombre?.trim().orEmpty().substringBeforeLast('.', nombre?.trim().orEmpty()))
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]+"), "_")
            .trim('_', '.', '-')
            .take(60)
            .ifBlank { "comprobante-pago" }
        return "$base." + if (tipo == Tipo.PDF) "pdf" else "jpg"
    }

    /** «banco.pdf · 240 KB». */
    fun resumen(nombre: String, bytes: Int): String = "$nombre · ${tamano(bytes)}"

    fun tamano(bytes: Int): String = when {
        bytes < 1024 -> "$bytes B"
        bytes < 1024 * 1024 -> "${Math.round(bytes / 1024.0)} KB"
        else -> String.format(Locale.US, "%.1f MB", bytes / 1024.0 / 1024.0)
    }

    /** Mime con el que viaja el archivo: el del tipo (las fotos recomprimidas siempre salen JPEG). */
    fun mimeDeEnvio(tipo: Tipo): String = if (tipo == Tipo.PDF) PDF else "image/jpeg"
}
