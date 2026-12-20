package mx.nexara.mobile.nativeapp.ui.console.util

import java.io.IOException
import mx.nexara.mobile.nativeapp.data.api.parseServerErrorBody
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import retrofit2.HttpException

/**
 * Cancelar y corregir lo PROPIO mientras nadie lo ha revisado (tanda 2 de «funciones que faltan», 20-12-2026): viático, gasto y solicitud
 * de vehículo comparten las mismas palabras, el mismo motivo opcional y los mismos mensajes cuando el servidor dice que no.
 *
 * Son acciones SOLO EN LÍNEA a propósito: el servidor es quien sabe si alguien ya lo autorizó, y una cancelación encolada daría por
 * retirado algo que otra persona pudo aprobar mientras no había señal. Reglas puras, sin Android; prueba: `SolicitudPropiaRulesTest`.
 * Espejo iOS: `SolicitudPropiaRules.swift`.
 */
object SolicitudPropiaRules {
    enum class Accion(val verbo: String) {
        CANCELAR("cancelar"),
        CORREGIR("corregir"),
    }

    /** De qué se trata, con su género para que las frases concuerden («este viático», «esta solicitud de vehículo»). */
    enum class Tipo(val nombre: String, private val femenino: Boolean) {
        VIATICO("viático", false),
        GASTO("gasto", false),
        VEHICULO("solicitud de vehículo", true),
        ;

        val este: String get() = if (femenino) "esta" else "este"
        val el: String get() = if (femenino) "la" else "el"
        val retirado: String get() = if (femenino) "cancelada" else "cancelado"
        val corregido: String get() = if (femenino) "corregida" else "corregido"
    }

    /** Cuántos caracteres de motivo se mandan (el historial no es una bitácora de novelas). */
    const val MOTIVO_MAX = 300

    /** El motivo ya limpio: recortado, con tope, y `null` si quedó vacío (es opcional; no viaja un texto en blanco). */
    fun motivoLimpio(texto: String?): String? = texto?.trim()?.take(MOTIVO_MAX)?.trim()?.takeIf { it.isNotEmpty() }

    // ── Textos de la confirmación ───────────────────────────────────────────

    const val ETIQUETA_CANCELAR = "Cancelar solicitud"
    const val ETIQUETA_EDITAR = "Editar"
    const val CONSERVAR = "Mejor no"
    const val MOTIVO_ETIQUETA = "Motivo (opcional)"

    fun tituloConfirmar(tipo: Tipo): String = "¿Cancelar ${tipo.este} ${tipo.nombre}?"

    /** Lo que se explica antes de confirmar: qué pasa y que no se deshace. */
    fun textoConfirmar(tipo: Tipo): String =
        "Se retira y deja de esperar aprobación. Queda en el historial y no se puede deshacer."

    /** El aviso de éxito: «Viático cancelado», «Solicitud de vehículo cancelada». */
    fun avisoCancelado(tipo: Tipo): String = "${tipo.nombre.replaceFirstChar { it.uppercase() }} ${tipo.retirado}"

    fun avisoCorregido(tipo: Tipo): String = "${tipo.nombre.replaceFirstChar { it.uppercase() }} ${tipo.corregido}"

    // ── Errores ─────────────────────────────────────────────────────────────

    private const val GENERICO_400 = "Datos inválidos, revisa el formulario."

    /**
     * La frase que se le enseña a la persona. [codigo] es el HTTP (`null` = sin respuesta del servidor; [sinRed] dice si fue por la red).
     * El texto del servidor, que ya viene en español («Esta solicitud ya avanzó…»), manda; lo genérico se cambia por algo que diga qué
     * hacer: casi siempre es que alguien lo revisó justo antes.
     */
    fun mensajeDeEstado(codigo: Int?, textoServidor: String?, sinRed: Boolean, accion: Accion, tipo: Tipo): String {
        val servidor = textoServidor?.trim()?.takeIf { it.isNotEmpty() && it != GENERICO_400 }
        return when {
            sinRed -> "Sin señal: para ${accion.verbo} hace falta conexión. Inténtalo cuando vuelva."
            codigo == 400 -> servidor
                ?: "Ya no se puede ${accion.verbo}: alguien revisó ${tipo.este} ${tipo.nombre}. Actualiza la pantalla para ver cómo quedó."
            codigo == 403 -> servidor ?: "Solo quien lo pidió puede ${accion.verbo} ${tipo.este} ${tipo.nombre}."
            codigo == 404 -> "${tipo.este.replaceFirstChar { it.uppercase() }} ${tipo.nombre} ya no existe. Actualiza la pantalla."
            codigo == 409 -> servidor ?: "Cambió mientras lo editabas. Actualiza la pantalla e inténtalo de nuevo."
            else -> servidor ?: "No se pudo ${accion.verbo} ${tipo.el} ${tipo.nombre}."
        }
    }

    /** [mensajeDeEstado] a partir de la excepción: lee una sola vez el cuerpo del error. */
    fun mensajeDeError(e: Throwable, accion: Accion, tipo: Tipo): String = when (e) {
        is HttpException -> {
            val codigo = e.code()
            if (codigo == 401 || codigo in 500..599) {
                e.toUserMessage()
            } else {
                val cuerpo = runCatching { e.response()?.errorBody()?.string() }.getOrNull().orEmpty()
                mensajeDeEstado(codigo, parseServerErrorBody(cuerpo), sinRed = false, accion = accion, tipo = tipo)
            }
        }
        is IOException -> mensajeDeEstado(null, null, sinRed = true, accion = accion, tipo = tipo)
        else -> e.toUserMessage("No se pudo ${accion.verbo} ${tipo.el} ${tipo.nombre}.")
    }
}
