package mx.nexara.mobile.nativeapp.data.offline

import okhttp3.Interceptor
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import java.io.IOException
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
    private val lectura: LecturaGuardada = LecturaGuardada.app,
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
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

        val pedidaEn = System.nanoTime()
        return try {
            val response = chain.proceed(request)
            // Un 502 lo contesta el intermediario, no el servidor.
            if (response.code < 500) lectura.contesto(pedidaEn)
            if (method == "GET" && response.isSuccessful && guardableEnCache(url)) {
                val peek = response.peekBody(512 * 1024)
                cache.put(url, authTag, peek.string())
            }
            response
        } catch (io: IOException) {
            // Salir de la pantalla cancela la lectura: eso no es falta de señal.
            if (chain.call().isCanceled()) throw io
            if (method == "GET") {
                val hit = cache.get(url, authTag)
                if (hit != null) {
                    lectura.guardada(System.nanoTime())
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
            .body(GuardadoSinSenal.RESPUESTA.toResponseBody("application/json".toMediaType()))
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
            // Reglas de la empresa: movidas horas después, cambiarían cómo trabaja la gente sin que nadie lo note.
            "/control/ajuste", "/api/parametros/", "/reglas-aprobacion/", "/llamadas/config",
            // Pedir una compra: encolada, saldría horas después o dos veces.
            "/me/pedidos-compra",
            // Recibir una orden de compra: encolada entraría dos veces, o cuando otro ya la recibió.
            "/stock/por-recibir",
            // El mínimo de un artículo y ligarle un código: el servidor decide en el momento.
            "/stock/levels/", "/codigo-barras",
            // Apartar o liberar material: el servidor decide con lo disponible en el momento.
            "/stock/reservations",
            // Un conteo físico compara contra lo que hay al momento de contar: horas después ajustaría de más.
            "/stock/cycle-counts",
            // El plan de un proyecto lo cambian varios: encolado, caería encima de lo que otro ya corrigió.
            "/api/proyectos/",
            // Quitar la foto de un campo: encolado, borraría la que se tomó después en ese mismo hueco.
            "/foto/quitar",
            "/desactivar", "/reactivar", "/cancelar", "/reasignar", "/justificaciones",
            // Reprogramar en lote: la respuesta dice cuáles no se pudieron; encolado, la pantalla no sabría.
            "/no-cumplidas/reprogramar-lote",
            // Regresar una decisión de viático o gasto: la API puede negarlo (lo pagado, solo el dueño).
            "/revertir",
            // «Deshacer» vale segundos (y el de la salida, 10 minutos): encolado, caería cuando ya no
            // aplica. `/deshacer` cubre los dos.
            "/deshacer",
            // «Corregir» de cada módulo: la API decide en el momento si todavía se puede.
            "/correcciones/",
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
            // Igual la evidencia a la medida: solo sirve mientras se llena el alta.
            "/ai/evidencia/sugerir",
            // El trayecto toma la hora del servidor: encolado, la ida empezaría cuando vuelva la señal.
            "/trayectos",
            // Vista previa del tiempo de una autoasignación: solo sirve mientras se llena el alta.
            "/tiempo-calculado",
            // Chat: el asistente de #general y las tarjetas de las ligas son consultas del momento.
            // Encoladas, la respuesta llegaría a nadie (y la pregunta gastaría IA horas después).
            "/chat/asistente",
            "/chat/ligas",
            // Subir una foto, un audio o un video del chat, y crear o quitar un sticker: hace falta la respuesta (la dirección
            // del archivo). Encolada, el mensaje salía sin su video y la grabación se perdía; así queda con «Reintentar».
            "/chat/upload", "/chat/stickers",
            // Mesa de clientes: la nota del hilo de un prospecto y quién entra o sale del hilo las decide el API en el
            // momento (¿sigue en el hilo?, ¿lleva la mesa?). Sin señal se avisa y la nota se queda en la caja.
            "/chat/mesa-clientes/",
            // Sala del cliente: el guardia revisa el texto en el momento de mandarlo.
            "/chat/guardia-cliente",
            // Pasar un mensaje a otro carril: quien lo pasa revisa el texto y ve si salió; no se manda horas después.
            "/carril",
            // Caja fuerte: tu contraseña, el código y la ficha valen minutos; encolados, la contraseña quedaría
            // guardada en el teléfono.
            "/servicios/caja/",
            // Portal de servicio: el ticket, el mensaje y el visto bueno del cliente salen en el momento o se le dice
            // que no hay señal; encolados con un token de 12 h podrían caer ya sin sesión.
            "/servicios/portal/",
            // Lo mismo para lo que el cliente escribe en la sala de su proyecto.
            "/client-portal/projects/",
            // Ventas: tomar un prospecto o moverlo de etapa lo gana quien llega primero al servidor.
            "/crm/",
            "/operativo/prospectos/",
            // Clientes finales: el servidor dice si ya existe; encolado, saldría repetido o rechazado sin que nadie lo vea.
            "/operativo/clientes",
            // Horas extra: es dinero, y puede haberlo decidido alguien más o estar ya pagado.
            "/me/kpis/horas-extra",
            // El horario de siempre cambia retardos y nómina: encolado, pisaría lo que otro puso.
            "/me/kpis/horarios",
            // Pedirle una actividad a un compañero: encolada saldría dos veces, o cancelaría lo que ya aceptó.
            "/me/activity-requests",
            // El plan de mañana y el cierre del día: se mandan ya revisados o se dice que no hay señal.
            "/supervision",
        )

        /** Incidencias y recomendaciones: avisan por el chat al registrarse; encoladas saldrían repetidas o ya resueltas por otro. */
        private val INCIDENCIA_DE_ACTIVIDAD = Regex("""/activities/\d+/(incidencias|recomendaciones)(/|$)""")

        /** Guardar en los míos el sticker de un mensaje: la respuesta es el sticker. */
        private val STICKER_DE_UN_MENSAJE = Regex("""/chat/messages/\d+/sticker/?$""")

        /**
         * Marcar leída una conversación: el servidor pone la hora en que le llega. Encolada, daría por leído lo que entró mientras
         * no había señal, y además salía como «por enviar». `/reads` sí se encola: dice cuáles mensajes se vieron.
         */
        private val CONVERSACION_LEIDA = Regex("""/chat/channels/\d+/read/?$""")

        /**
         * Corregir, quitar, juntar o separar un ticket ya subido, y revisarlo (Adam, 21-12-2026): la API puede negarlo (alguien
         * lo revisó mientras tanto) y cambia cuánto se comprobó. Encolado, la pantalla diría «corregido» de algo que no lo está.
         * Subir un ticket sí se encola: la API reconoce la misma foto y no la suma dos veces.
         */
        private val CAMBIO_DE_TICKET =
            Regex("""/gestion-viaticos/tickets/\d+/(corregir|quitar|mismo-gasto|otro-gasto|revisar|facturar)/?$|/gestion-viaticos/viaticos/\d+/(registrar|leer)-foto/?$""")

        /**
         * Servicios para quien gestiona (24-12-2026): el acceso al portal lleva una contraseña, que no debe quedar guardada en el teléfono,
         * y asignar, dar el visto bueno, reabrir o cancelar los decide el servidor según cómo esté el ticket en ese momento. Altas y
         * cambios de clientes y sucursales también, para no crear dos veces lo mismo. La entrada, la salida, las fotos y el «resuelto» del
         * técnico en sitio sí se encolan.
         */
        private val GESTION_DE_SERVICIOS =
            Regex("""/servicios/(clientes|sucursales|viaticos)(/|$)|/servicios/tickets(/\d+/(asignar|cerrar|reabrir|cancelar))?/?$""")

        /** La caja fuerte del cliente no se guarda en el teléfono (ni etiquetas ni usuarios). */
        fun guardableEnCache(url: String): Boolean = !url.substringBefore('?').contains("/caja")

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
            return limpia.endsWith("/approve") || limpia.endsWith("/pagado") || limpia.endsWith("/pagar")
        }

        /**
         * Corregir a mano un viático, un gasto o los datos de contacto de un cliente (`PATCH …/viatics/7`, `…/expenses/7`,
         * `…/ventas/clientes/7`, tanda 2 de «funciones que faltan»): el servidor decide si todavía se puede (nadie lo revisó, es de
         * quien lo corrige, el cliente es de su cartera). Encolado, la pantalla diría «corregido» de algo que el servidor rechazará horas
         * después. Solo la ruta del registro: `/viatics/7/comprobar` (PATCH multipart) y `/expenses/7/pagado` siguen su propia regla.
         */
        private val EDICION_DE_REGISTRO = Regex("""/(viatics|expenses|ventas/clientes)/\d+/?$""")

        private fun esEdicionDeRegistro(ruta: String, method: String): Boolean =
            method.equals("PATCH", ignoreCase = true) && EDICION_DE_REGISTRO.containsMatchIn(ruta)

        // Borrar para siempre un artículo de almacén (solo nivel alto, 20-12-2026): no se deshace, y el API decide en el momento.
        private val BORRADO_SOLO_EN_LINEA = listOf("/ventas/clientes/", "/operational-projects/", "/stock/products/")

        /**
         * Correcciones de asistencia de un jefe (poner una checada, cambiar su hora, quitar una entrada; Adam, 20-12-2026):
         * el servidor decide si todavía se puede (el equipo, el día, que la jornada no tenga salida). Encoladas, la pantalla diría
         * «hecho» de algo que el servidor puede rechazar horas después, con la nómina de por medio. «Deshacer la salida» ya va
         * por `/deshacer`.
         */
        private val CORRECCION_DE_ASISTENCIA = Regex("""/attendance/(registro-asistido|\d+/(correccion|quitar-entrada|uniforme))/?$""")

        /** Aceptar u objetar una salida de zona: si otro ya la decidió, el rechazo se tiene que ver ahora. */
        private val REVISION_DE_ZONA = Regex("""/geocerca/alertas/\d+/revision/?$""")

        /**
         * Decidir lo de «Lo que me toca decidir» de la bandeja de Aprobaciones (Adam, 20-12-2026): autorizar o rechazar un gasto
         * (`PATCH expenses/7/approve`), aprobar o rechazar un préstamo de vehículo (`PATCH vehicles/7/approve`) o una herramienta
         * (`POST tool-requests/7/approve|reject`). El servidor todavía puede negarlo (otro ya lo decidió, el gasto pasó del tope,
         * la herramienta ya no está) y mueve dinero y material: encolado, la pantalla diría «autorizado» de algo que no lo está.
         * Sin señal falla a la vista, como las correcciones de asistencia. Desde el 21-12-2026 también lo nuevo de «Te toca decidir»:
         * multas, renovaciones, bajas, permisos y cambios de personal, peticiones, requisiciones y motivos de asistencia. Solo la ruta del registro: `/expenses/7/pagado` y las
         * demás siguen su propia regla.
         */
        private val DECISION_DE_BANDEJA = Regex(
            """/(expenses|vehicles|fines)/\d+/approve/?$|/tool-requests/(renewals/)?\d+/(approve|reject)/?$""" +
                """|/users/bajas/\d+/(aprobar|rechazar)/?$|/hr/expediente/solicitudes/\d+/decidir/?$""" +
                """|/me/activity-requests/\d+/(accept|reject)/?$|/procurement/requisitions/\d+/(approve|reject)/?$""" +
                """|/attendance/motivos-aviso/\d+/decidir/?$""" +
                // Aprobar o devolver la evidencia de alguien: pudo cambiarla o revisarla otro mientras tanto.
                """|/me/activities/\d+/evidencias/\d+/revision/?$|/me/revisiones/aprobar-lote/?$""",
        )

        fun esDecisionDeBandeja(ruta: String): Boolean = DECISION_DE_BANDEJA.containsMatchIn(ruta)

        fun isQueueable(url: String, method: String = "POST"): Boolean {
            val ruta = url.substringBefore('?')
            if (NOT_QUEUEABLE.any { ruta.contains(it) }) return false
            if (SOLO_EN_LINEA.any { ruta.contains(it) }) return false
            if (CAMBIO_DE_TICKET.containsMatchIn(ruta)) return false
            if (INCIDENCIA_DE_ACTIVIDAD.containsMatchIn(ruta)) return false
            if (STICKER_DE_UN_MENSAJE.containsMatchIn(ruta)) return false
            if (CONVERSACION_LEIDA.containsMatchIn(ruta)) return false
            if (GESTION_DE_SERVICIOS.containsMatchIn(ruta)) return false
            if (CORRECCION_DE_ASISTENCIA.containsMatchIn(ruta)) return false
            if (REVISION_DE_ZONA.containsMatchIn(ruta)) return false
            if (esDecisionDeBandeja(ruta)) return false
            if (esIniciarActividad(ruta)) return false
            if (esDecisionDeViatico(ruta)) return false
            if (esEntregaDeHerramienta(ruta)) return false
            if (esEdicionDeRegistro(ruta, method)) return false
            if (method.equals("DELETE", ignoreCase = true) && BORRADO_SOLO_EN_LINEA.any { ruta.contains(it) }) return false
            return true
        }

        /** El servidor rechaza una `Idempotency-Key` de más de 120 caracteres. */
        private const val CLAVE_MAX = 120

        /**
         * La clave con la que se reenvía lo encolado. Si quien llamó ya mandó la suya, se conserva
         * (una nota del Historial la lleva desde el primer intento y la cola la guarda con ella);
         * sin clave propia, una nueva, como siempre.
         *
         * Para una nota del Historial, el servidor no guarda otra con la misma clave (contesta la ya
         * guardada). Por eso un corte a media petición también se encola: si el servidor sí la recibió
         * y solo se perdió la respuesta, el reenvío no la duplica. Para el resto de las mutaciones
         * la clave la atiende (o no) cada ruta del servidor.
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
