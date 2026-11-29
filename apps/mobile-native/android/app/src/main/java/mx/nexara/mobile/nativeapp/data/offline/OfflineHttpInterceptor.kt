package mx.nexara.mobile.nativeapp.data.offline

import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.UnknownHostException
import java.security.MessageDigest
import java.util.UUID

/**
 * Cache GET + encola mutaciones cuando no hay red (paridad web offline-fetch).
 * Externaliza data URLs a disco vía [OfflineMediaStore].
 *
 * @param enLinea lo que dice la app sobre la conexión; en pruebas se reemplaza.
 */
class OfflineHttpInterceptor(
    private val queue: OfflineMutationQueue,
    private val cache: OfflineApiCache,
    private val media: OfflineMediaStore,
    private val enLinea: () -> Boolean = { NetworkMonitor.isOnline.value },
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        // La marca es solo para esta capa: no viaja al servidor.
        val soloSinSenal = original.header(CABECERA_COLA).equals(SOLO_SIN_SENAL, ignoreCase = true)
        val request = if (original.header(CABECERA_COLA) == null) {
            original
        } else {
            original.newBuilder().removeHeader(CABECERA_COLA).build()
        }
        val method = request.method.uppercase()
        val url = request.url.toString()
        val authTag = stableAuthTag(request.header("Authorization"))

        if (!enLinea()) {
            if (method == "GET") {
                val hit = cache.get(url, authTag)
                if (hit != null) {
                    return Response.Builder()
                        .request(request)
                        .protocol(Protocol.HTTP_1_1)
                        .code(200)
                        .message("OK")
                        .header("X-Nexara-Offline", "cache")
                        .body(hit.toResponseBody("application/json".toMediaType()))
                        .build()
                }
            } else if (method in MUTATING && isQueueable(url, method)) {
                enqueue(request)
                return queuedResponse(request)
            }
        }

        return try {
            val response = chain.proceed(request)
            if (method == "GET" && response.isSuccessful) {
                val peek = response.peekBody(512 * 1024)
                cache.put(url, authTag, peek.string())
            }
            response
        } catch (io: IOException) {
            if (method == "GET") {
                val hit = cache.get(url, authTag)
                if (hit != null) {
                    return Response.Builder()
                        .request(request)
                        .protocol(Protocol.HTTP_1_1)
                        .code(200)
                        .message("OK")
                        .header("X-Nexara-Offline", "cache")
                        .body(hit.toResponseBody("application/json".toMediaType()))
                        .build()
                }
            } else if (method in MUTATING && isQueueable(url, method) && puedeEncolarTrasCorte(soloSinSenal, io)) {
                enqueue(request)
                return queuedResponse(request)
            }
            throw io
        }
    }

    private fun enqueue(request: okhttp3.Request) {
        val contentType = request.body?.contentType()?.toString() ?: "application/json"
        val isMultipart = contentType.startsWith("multipart/", ignoreCase = true)
        val bodyStr = request.body?.let { b ->
            val buffer = okio.Buffer()
            b.writeTo(buffer)
            if (isMultipart) {
                val id = media.saveBytes(buffer.readByteArray(), contentType)
                    ?: return@let null
                "nexara-media-bin://$id"
            } else {
                media.externalizeDataUrls(buffer.readUtf8())
            }
        }
        // Contrato A: la checada que sale de la cola lleva `offline: true`; la que
        // sale en vivo, no. Quien lo sabe es la cola, no la pantalla.
        val queuedBody = OfflineQueueBody.markOffline(
            url = request.url.toString(),
            method = request.method,
            contentType = contentType,
            body = bodyStr,
        )
        queue.enqueue(
            QueuedMutation(
                id = UUID.randomUUID().toString(),
                method = request.method.uppercase(),
                url = request.url.toString(),
                body = queuedBody,
                contentType = contentType,
                idempotencyKey = claveDeIdempotencia(request.header("Idempotency-Key")),
            ),
        )
    }

    private fun queuedResponse(request: okhttp3.Request): Response =
        Response.Builder()
            .request(request)
            .protocol(Protocol.HTTP_1_1)
            .code(202)
            .message("Accepted")
            .header("X-Nexara-Offline", "queued")
            .body("""{"queued":true,"offline":true}""".toResponseBody("application/json".toMediaType()))
            .build()

    companion object {
        private val MUTATING = setOf("POST", "PUT", "PATCH", "DELETE")

        /**
         * Sesión y registro del equipo no se encolan: se repiten solos al abrir la app y,
         * encolados, dejan «Pendientes de sync» colgado cuando cambia el servidor.
         */
        private val NOT_QUEUEABLE = listOf("/auth/", "/devices/push-token")

        /**
         * Decisiones de un superior (desactivar/eliminar clientes y proyectos, cancelar o pasar
         * actividades, justificar faltas): sin conexión deben fallar a la vista, no quedar en cola
         * dando por hecho algo que la API todavía puede rechazar.
         *
         * Iniciar una actividad (y `/aceptar`, su nombre en apps viejas) va en la misma lista: guarda
         * la hora real de inicio, y encolada quedaría la hora de cuando regrese la señal. Sin red, la
         * foto de entrada es la que marca el inicio al subirse.
         */
        private val SOLO_EN_LINEA = listOf(
            "/desactivar", "/reactivar", "/cancelar", "/reasignar", "/justificaciones",
            // «Deshacer» vale segundos (y el de la salida, 10 minutos): encolado, caería cuando ya no
            // aplica. `/deshacer` cubre los dos.
            "/deshacer",
            // Es opcional: sin señal se dice y ya; no vale la pena una cola.
            "/tiempo-dicho",
            // Mover el paso atrás con fotos encoladas las dejaría en el paso equivocado.
            "/volver-paso",
            // El paquete necesita la respuesta: dice cuáles actividades quedaron.
            "/aplicar",
            "/aceptar", "/rechazar",
            // El reloj de una actividad: encolado, la pausa caería cuando vuelva la señal.
            "/pausar", "/reanudar",
            // Alta y movimientos por código de barras: el API decide si el código existe.
            "/por-codigo",
            // La sugerencia de complejidad solo sirve mientras se llena el formulario: reenviada
            // después nadie la lee y gasta una llamada a la IA.
            "/ai/complejidad/sugerir",
            // El trayecto toma la hora del servidor: encolado, la ida empezaría cuando vuelva la señal.
            "/trayectos",
            // Vista previa del tiempo de una autoasignación: solo sirve mientras se llena el alta.
            "/tiempo-calculado",
            // Chat: el asistente de #general y las tarjetas de las ligas son consultas del momento.
            // Encoladas, la respuesta llegaría a nadie (y la pregunta gastaría IA horas después).
            "/chat/asistente",
            "/chat/ligas",
        )

        /**
         * Entregar o recibir una herramienta exige el código de recogida o el estado del
         * préstamo de ese momento; encolado daría por entregado algo que sigue en el almacén.
         */
        private fun esEntregaDeHerramienta(ruta: String): Boolean {
            if (!ruta.contains("/tool-requests/")) return false
            val limpia = ruta.trimEnd('/')
            return limpia.endsWith("/deliver") || limpia.endsWith("/return")
        }

        /** `/iniciar` solo de actividades propias: otras rutas con ese nombre sí se pueden encolar. */
        private fun esIniciarActividad(ruta: String): Boolean =
            ruta.contains("/me/activities/") && ruta.trimEnd('/').endsWith("/iniciar")

        /**
         * Decidir un viático (autorizar, rechazar, marcar pagado) es de la misma
         * familia que cancelar una actividad: el API todavía puede rechazarlo
         * —porque otro ya lo cerró, porque la cifra se pasa de lo solicitado, o
         * porque la póliza falla— y encolado daría por hecho un dinero que nadie
         * autorizó. «Marcar pagado», además, levanta un asiento contable.
         *
         * Pedir, repartir y comprobar sí se encolan: son del propio interesado,
         * el cuadre ya se comprobó en la app y no mueven dinero por sí solos.
         */
        private fun esDecisionDeViatico(ruta: String): Boolean {
            if (!ruta.contains("/viatics/")) return false
            val limpia = ruta.trimEnd('/')
            return limpia.endsWith("/approve") || limpia.endsWith("/pagado")
        }
        private val BORRADO_SOLO_EN_LINEA = listOf("/ventas/clientes/", "/operational-projects/")

        fun isQueueable(url: String, method: String = "POST"): Boolean {
            val ruta = url.substringBefore('?')
            if (NOT_QUEUEABLE.any { ruta.contains(it) }) return false
            if (SOLO_EN_LINEA.any { ruta.contains(it) }) return false
            if (esIniciarActividad(ruta)) return false
            if (esDecisionDeViatico(ruta)) return false
            if (esEntregaDeHerramienta(ruta)) return false
            if (method.equals("DELETE", ignoreCase = true) && BORRADO_SOLO_EN_LINEA.any { ruta.contains(it) }) return false
            return true
        }

        /**
         * Marca que una llamada puede poner en la petición para pedir «solo si se sabe que no salió»:
         * se encola cuando la app no tiene conexión o cuando la petición no pudo salir del teléfono
         * (ver [noLlegoAlServidor]); un corte a media petición NO se encola, sube como error.
         *
         * Para lo que no se puede repetir a ciegas, como una nota del Historial: si el servidor la
         * guardó y solo se perdió la respuesta, encolarla la duplicaría al reenviarla. La pantalla
         * decide qué hacer (revisar el historial antes de repetir). Sin la marca, todo se encola
         * como siempre.
         */
        const val CABECERA_COLA = "X-Nexara-Cola"
        const val SOLO_SIN_SENAL = "solo-sin-senal"

        /**
         * ¿Este fallo prueba que la petición nunca llegó al servidor? Sin resolver el nombre o sin
         * poder abrir la conexión no se mandó ni un byte. Un tiempo agotado, una conexión que se
         * cae o un cierre a medias, en cambio, pueden haber pasado **después** de que el servidor
         * guardó lo enviado: ahí no se sabe.
         */
        fun noLlegoAlServidor(io: IOException): Boolean =
            io is UnknownHostException || io is ConnectException || io is NoRouteToHostException

        /** Con la marca [SOLO_SIN_SENAL] solo se encola lo que se sabe que no salió. */
        fun puedeEncolarTrasCorte(soloSinSenal: Boolean, io: IOException): Boolean =
            !soloSinSenal || noLlegoAlServidor(io)

        /** El servidor rechaza una `Idempotency-Key` de más de 120 caracteres. */
        private const val CLAVE_MAX = 120

        /**
         * La clave con la que se reenvía lo encolado. Si quien llamó ya mandó la suya, se conserva
         * (una nota del Historial la lleva desde el primer intento); sin clave propia, una nueva,
         * como siempre.
         *
         * Ojo: hoy el servidor **no** usa la clave para devolver lo ya guardado (su
         * `IdempotencyInterceptor` corre antes de saber la empresa y no guarda nada; la tabla
         * `idempotency_keys` está vacía en producción). Por eso nada aquí se apoya en ella para no
         * duplicar: se conserva para cuando el servidor la atienda.
         */
        fun claveDeIdempotencia(enCabecera: String?): String =
            enCabecera?.trim()?.takeIf { it.isNotEmpty() && it.length <= CLAVE_MAX }
                ?: UUID.randomUUID().toString()

        /** Full-token hash — take(48) collided across users on the same device. */
        fun stableAuthTag(authorization: String?): String {
            if (authorization.isNullOrBlank()) return "anon"
            val digest = MessageDigest.getInstance("SHA-256").digest(authorization.toByteArray())
            return digest.joinToString("") { "%02x".format(it) }
        }
    }
}
