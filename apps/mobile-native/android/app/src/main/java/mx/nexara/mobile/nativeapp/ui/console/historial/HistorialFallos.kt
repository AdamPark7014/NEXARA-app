package mx.nexara.mobile.nativeapp.ui.console.historial

import com.squareup.moshi.JsonDataException
import com.squareup.moshi.JsonEncodingException
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import retrofit2.HttpException
import java.io.IOException

enum class TipoFallo {
    /** Sin red, o tan poca señal que se agotó el tiempo. */
    SIN_CONEXION,

    /** 401 confirmado: el resto de la app ya muestra el aviso de sesión vencida. */
    SESION_VENCIDA,

    /** 403 o 404: no existe, es de otra empresa o la persona no lo puede ver (la API no distingue). */
    SIN_PERMISO,

    /** 429 al agregar notas: más de 20 por minuto. */
    DEMASIADAS_NOTAS,

    SERVIDOR,

    /** La respuesta no se pudo leer: app y API desfasadas. */
    FORMATO,

    OTRO,
}

data class FalloHistorial(val tipo: TipoFallo, val detalle: String? = null) {
    /** Con esto en la mano no tiene caso enseñar el historial viejo ni ofrecer «Reintentar». */
    val bloquea: Boolean get() = tipo == TipoFallo.SIN_PERMISO || tipo == TipoFallo.SESION_VENCIDA
}

/**
 * De una excepción a lo que la pantalla le dice a la persona. Textos cortos, con verbo, sin
 * «HTTP 404» ni nombres de clase.
 */
object HistorialFallos {

    /** Quien llama ya dejó pasar la cancelación de la corrutina: aquí solo llega un fallo de verdad. */
    fun clasificar(e: Throwable): FalloHistorial = when (e) {
        is HttpException -> when (e.code()) {
            401 -> FalloHistorial(TipoFallo.SESION_VENCIDA)
            403, 404 -> FalloHistorial(TipoFallo.SIN_PERMISO)
            429 -> FalloHistorial(TipoFallo.DEMASIADAS_NOTAS)
            in 500..599 -> FalloHistorial(TipoFallo.SERVIDOR)
            // 400, 409, 422…: la API ya escribe el motivo en español; `toUserMessage` lo lee del cuerpo.
            else -> FalloHistorial(TipoFallo.OTRO, e.toUserMessage(GENERICO))
        }
        // Antes que IOException: JsonEncodingException hereda de ella y no es un problema de red.
        is JsonDataException, is JsonEncodingException -> FalloHistorial(TipoFallo.FORMATO)
        is IOException -> FalloHistorial(TipoFallo.SIN_CONEXION)
        else -> FalloHistorial(TipoFallo.OTRO, e.toUserMessage(GENERICO))
    }

    /** Título de la pantalla de error (cuando no hay nada que enseñar). */
    fun titulo(f: FalloHistorial): String = when (f.tipo) {
        TipoFallo.SIN_CONEXION -> "Sin conexión"
        TipoFallo.SESION_VENCIDA -> "Tu sesión venció"
        TipoFallo.SIN_PERMISO -> "No puedes ver este historial"
        else -> "No se pudo cargar el historial"
    }

    /** Qué pasó y qué hacer, para la pantalla de error. */
    fun mensaje(f: FalloHistorial): String = when (f.tipo) {
        TipoFallo.SIN_CONEXION -> "No hay conexión o la señal es muy débil. Revisa tu red e intenta de nuevo."
        TipoFallo.SESION_VENCIDA -> "Inicia sesión de nuevo para ver el historial."
        TipoFallo.SIN_PERMISO -> "El registro ya no existe o no tienes permiso para verlo."
        TipoFallo.DEMASIADAS_NOTAS -> MUCHAS_NOTAS
        TipoFallo.SERVIDOR -> "El servidor tuvo un problema. Intenta en un momento."
        TipoFallo.FORMATO -> "No se pudo leer el historial. Actualiza la app e intenta de nuevo."
        TipoFallo.OTRO -> f.detalle ?: GENERICO
    }

    /**
     * Aviso que va arriba de lo que ya se había leído (la recarga falló, lo anterior sigue ahí).
     * El banner del sistema de diseño ya empieza con «No se pudo actualizar.»: aquí va el resto.
     */
    fun avisoConDatos(f: FalloHistorial, historialVisto: Boolean = true): String {
        val causa = when (f.tipo) {
            TipoFallo.SIN_CONEXION -> "Sin conexión. "
            TipoFallo.SERVIDOR -> "El servidor no respondió. "
            TipoFallo.FORMATO -> "No se pudo leer la respuesta. "
            else -> ""
        }
        // Sin lectura previa lo único que sigue ahí son las notas guardadas en el teléfono.
        return if (historialVisto) "${causa}Lo que ya habías visto sigue aquí." else "${causa}Tus notas guardadas siguen aquí."
    }

    /** Debajo del campo de nota. El texto escrito no se pierde, y se dice. */
    fun mensajeDeNota(f: FalloHistorial): String {
        val causa = when (f.tipo) {
            TipoFallo.SIN_CONEXION -> "No se pudo confirmar el envío: no hay conexión o la señal es débil."
            TipoFallo.SESION_VENCIDA -> "Tu sesión venció. Inicia sesión de nuevo."
            TipoFallo.SIN_PERMISO -> return "No puedes agregar notas en este registro."
            TipoFallo.DEMASIADAS_NOTAS -> MUCHAS_NOTAS
            TipoFallo.SERVIDOR -> "El servidor tuvo un problema."
            TipoFallo.FORMATO -> "No se pudo leer la respuesta. Actualiza la app."
            TipoFallo.OTRO -> f.detalle ?: "No se pudo agregar la nota."
        }
        return "$causa Tu nota sigue aquí."
    }

    private const val GENERICO = "No se pudo completar la operación. Intenta de nuevo."
    private const val MUCHAS_NOTAS = "Mandaste muchas notas seguidas. Espera un minuto."
}
