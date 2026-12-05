package mx.nexara.mobile.nativeapp.data.contrato

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.Buffer
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.converter.scalars.ScalarsConverterFactory

/**
 * Un «servidor» de mentiras para probar cada repositorio contra el JSON REAL del contrato (`direccion-v2/API-v2.md`) sin red ni Android:
 * un Retrofit armado como el de [mx.nexara.mobile.nativeapp.data.api.ApiClient] (mismo Moshi, mismos convertidores, prefijo `/api/`) cuyo cliente
 * contesta lo que se le encargó y apunta cada petición (método, ruta, consulta, cuerpo y tipo) para comprobar lo que la app mandó.
 */
internal class ContratoFalso {
    data class Peticion(val metodo: String, val ruta: String, val consulta: String?, val cuerpo: String, val tipo: String?)

    val peticiones = mutableListOf<Peticion>()
    private val respuestas = ArrayDeque<Pair<Int, String>>()

    /** La siguiente petición recibe [json] con el [codigo] HTTP (200 por omisión). */
    fun responde(json: String, codigo: Int = 200): ContratoFalso = apply { respuestas.addLast(codigo to json) }

    private val cliente = OkHttpClient.Builder()
        .addInterceptor { chain ->
            val req = chain.request()
            val buffer = Buffer()
            req.body?.writeTo(buffer)
            peticiones += Peticion(req.method, req.url.encodedPath, req.url.encodedQuery, buffer.readUtf8(), req.body?.contentType()?.toString())
            val (codigo, json) = respuestas.removeFirstOrNull() ?: error("Sin respuesta encargada para ${req.method} ${req.url}")
            Response.Builder()
                .request(req)
                .protocol(Protocol.HTTP_1_1)
                .code(codigo)
                .message("contrato")
                .body(json.toResponseBody("application/json".toMediaType()))
                .build()
        }
        .build()

    val moshi: Moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    fun <T> api(clase: Class<T>): T = Retrofit.Builder()
        .baseUrl("http://contrato.test/api/")
        .client(cliente)
        .addConverterFactory(ScalarsConverterFactory.create())
        .addConverterFactory(MoshiConverterFactory.create(moshi))
        .build()
        .create(clase)
}
