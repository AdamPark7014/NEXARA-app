package mx.nexara.mobile.nativeapp.data.offline

import com.squareup.moshi.JsonDataException
import okhttp3.ResponseBody
import retrofit2.Converter
import retrofit2.Retrofit
import java.io.IOException
import java.lang.reflect.Type

/**
 * El cambio quedó en el teléfono y sale solo, pero la pantalla esperaba el dato del servidor. Sin esto se leía «No se pudo completar
 * la operación» de algo que sí se iba a mandar, y la persona lo volvía a capturar.
 */
class GuardadoSinSenal : IOException(MENSAJE) {
    companion object {
        const val MENSAJE = "Sin señal: quedó guardado en tu teléfono y se envía solo al volver la conexión."

        /** Con lo que contesta la cola (`OfflineHttpInterceptor`). */
        const val RESPUESTA = """{"queued":true,"offline":true}"""
    }
}

/** Va antes que el de Moshi: si la respuesta es la de la cola y la pantalla no la entiende, lo dice. */
object GuardadoSinSenalConverter : Converter.Factory() {
    override fun responseBodyConverter(type: Type, annotations: Array<out Annotation>, retrofit: Retrofit): Converter<ResponseBody, *> {
        val siguiente = retrofit.nextResponseBodyConverter<Any>(this, type, annotations)
        return Converter<ResponseBody, Any> { cuerpo ->
            val n = GuardadoSinSenal.RESPUESTA.length.toLong()
            val mira = cuerpo.source().peek()
            val deLaCola = mira.request(n) && mira.readUtf8(n) == GuardadoSinSenal.RESPUESTA
            try {
                siguiente.convert(cuerpo)
            } catch (e: JsonDataException) {
                throw if (deLaCola) GuardadoSinSenal() else e
            }
        }
    }
}
