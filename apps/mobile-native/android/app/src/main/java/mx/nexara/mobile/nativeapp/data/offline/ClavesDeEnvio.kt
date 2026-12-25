package mx.nexara.mobile.nativeapp.data.offline

import okhttp3.Interceptor
import okhttp3.MultipartBody
import okhttp3.Request
import okhttp3.Response
import okio.ByteString.Companion.decodeBase64
import okio.HashingSink
import okio.blackholeSink
import okio.buffer
import java.security.MessageDigest
import java.util.UUID

/**
 * La clave con la que sale cada cambio DESDE EL PRIMER ENVÍO (gemelo de `ClavesDeEnvio.swift`).
 *
 * Con mala señal pasa que el servidor sí guardó y lo que se perdió fue la respuesta: la pantalla dice «no se pudo», la persona
 * toca «Enviar» otra vez y quedan dos viáticos. Aquí el mismo envío repetido (misma ruta y mismo contenido) lleva la misma
 * clave, y el servidor contesta lo que ya había guardado. En cuanto hay respuesta la clave se olvida: el siguiente envío, aunque
 * diga lo mismo, es otro.
 */
class ClavesDeEnvio(
    private val ahora: () -> Long = System::currentTimeMillis,
    private val nueva: () -> String = { PREFIJO + UUID.randomUUID() },
) {
    private class Guardada(val clave: String, var vence: Long)

    private val guardadas = HashMap<String, Guardada>()

    @Synchronized
    fun para(huella: String): String {
        val t = ahora()
        guardadas.entries.removeAll { it.value.vence <= t }
        val g = guardadas.getOrPut(huella) { Guardada(nueva(), 0L) }
        g.vence = t + VIDA_MS
        return g.clave
    }

    /** Llegó respuesta: si el servidor ya decidió, la clave se olvida. Un 5xx, 408, 425 o 429 deja la duda y se conserva. */
    @Synchronized
    fun contesto(huella: String, estado: Int) {
        if (estado >= 500 || estado == 408 || estado == 425 || estado == 429) return
        guardadas.remove(huella)
    }

    companion object {
        /** El servidor lo reconoce (`PREFIJO_PRIMER_ENVIO`). */
        const val PREFIJO = "envio-"

        /** Pasado este rato, repetir lo mismo ya es otra decisión. */
        const val VIDA_MS = 5 * 60_000L

        private const val CUERPO_MAX = 1_000_000L
        /** Con fotos se compara más; un video de la vuelta ya no. */
        private const val ARCHIVOS_MAX = 15_000_000L
        private val CAMBIAN = setOf("POST", "PUT", "PATCH", "DELETE")

        /** Ni la sesión ni lo que sale solo cada rato (ubicación, leídos): el servidor guarda cada clave un día. */
        private val SIN_CLAVE = listOf("/auth/", "/login", "/devices/", "/gps/", "/trayectos/punto", "/read", "/vista-previa", "/llamadas")

        /** Leer un audio o una foto no guarda nada, y las partes de una grabación ya llevan su número. */
        private val ARCHIVO_SIN_CLAVE = listOf("/voz/", "leer-foto", "/grabaciones-reuniones/")

        /** ¿A este envío se le pone clave? Los que llevan archivo también: así salen un viático, un gasto y un pago. */
        fun lleva(metodo: String, ruta: String, contentType: String?): Boolean =
            metodo.uppercase() in CAMBIAN &&
                SIN_CLAVE.none { ruta.contains(it) } &&
                (contentType?.startsWith("multipart/", ignoreCase = true) != true || ARCHIVO_SIN_CLAVE.none { ruta.contains(it) })

        fun huella(metodo: String, url: String, cuerpo: ByteArray): String {
            val d = MessageDigest.getInstance("SHA-256")
            d.update("${metodo.uppercase()} $url\n".toByteArray())
            return d.digest(cuerpo).joinToString("") { "%02x".format(it) }
        }

        internal fun huella(p: Request): String? {
            val cuerpo = p.body
            if (!lleva(p.method, p.url.encodedPath, cuerpo?.contentType()?.toString())) return null
            val conArchivos = cuerpo is MultipartBody
            if (!conArchivos && cuerpo?.contentType()?.type == "multipart") return null
            if (cuerpo != null && (cuerpo.isOneShot() || cuerpo.isDuplex())) return null
            if ((cuerpo?.contentLength() ?: 0L) > (if (conArchivos) ARCHIVOS_MAX else CUERPO_MAX)) return null
            val url = p.url.toString() + "\n" + quien(p.header("Authorization"))
            if (cuerpo is MultipartBody) return huellaDePartes(p.method, url, cuerpo)
            val bytes = cuerpo?.let { b -> okio.Buffer().also { b.writeTo(it) }.readByteArray() } ?: ByteArray(0)
            return huella(p.method, url, bytes)
        }

        /** Parte por parte: el separador del formulario cambia en cada intento y no dice nada del contenido. */
        private fun huellaDePartes(metodo: String, url: String, cuerpo: MultipartBody): String? {
            if (cuerpo.parts.any { it.body.isOneShot() || it.body.isDuplex() }) return null
            val suma = HashingSink.sha256(blackholeSink())
            suma.buffer().use { s ->
                s.writeUtf8("${metodo.uppercase()} $url\n")
                cuerpo.parts.forEach { parte ->
                    s.writeUtf8("\n${parte.headers?.get("Content-Disposition")}\n${parte.body.contentLength()}\n")
                    parte.body.writeTo(s)
                }
            }
            return suma.hash.hex()
        }

        /**
         * Quién lo manda también cuenta: dos personas en el mismo teléfono no comparten clave. Se toma de quién es la sesión y no
         * de la sesión misma, que se renueva sola entre un intento y el siguiente.
         */
        internal fun quien(autorizacion: String?): String {
            val pase = autorizacion.orEmpty().removePrefix("Bearer ")
            val datos = pase.split('.').getOrNull(1)?.decodeBase64()?.utf8().orEmpty()
            return DUENO.find(datos)?.groupValues?.get(1) ?: pase.hashCode().toString()
        }

        private val DUENO = Regex("\"sub\"\\s*:\\s*\"?([^\",}]+)")
    }
}

/** Pone la clave antes de la cola sin conexión, para que lo encolado conserve la del primer intento. */
class EnvioUnicoInterceptor(private val claves: ClavesDeEnvio) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val p = chain.request()
        if (p.header("Idempotency-Key") != null) return chain.proceed(p)
        val huella = ClavesDeEnvio.huella(p) ?: return chain.proceed(p)
        // Si truena la red, la clave se queda: el siguiente toque la vuelve a usar.
        val r = chain.proceed(p.newBuilder().header("Idempotency-Key", claves.para(huella)).build())
        // Lo que contestó la cola no es la respuesta del servidor: si se vuelve a tocar, es el mismo envío.
        if (r.header("X-Nexara-Offline") == null) claves.contesto(huella, r.code)
        return r
    }
}
