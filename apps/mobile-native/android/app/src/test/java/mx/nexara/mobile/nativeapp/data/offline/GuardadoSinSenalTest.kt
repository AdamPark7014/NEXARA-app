package mx.nexara.mobile.nativeapp.data.offline

import com.squareup.moshi.JsonDataException
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Call
import retrofit2.Retrofit
import retrofit2.converter.moshi.MoshiConverterFactory
import retrofit2.http.POST

/** Sin señal, una pantalla que esperaba el dato del servidor dice que quedó guardado, no que «no se pudo». */
class GuardadoSinSenalTest {
    data class Exigente(val id: Long)
    data class Tolerante(val id: Long? = null, val queued: Boolean = false)

    interface Api {
        @POST("a") fun exigente(): Call<Exigente>
        @POST("a") fun tolerante(): Call<Tolerante>
    }

    private fun api(cuerpo: String) = Retrofit.Builder()
        .baseUrl("http://localhost/")
        .client(
            OkHttpClient.Builder().addInterceptor { c ->
                okhttp3.Response.Builder().request(c.request()).protocol(Protocol.HTTP_1_1).code(202).message("Accepted")
                    .body(cuerpo.toResponseBody("application/json".toMediaType())).build()
            }.build(),
        )
        .addConverterFactory(GuardadoSinSenalConverter)
        .addConverterFactory(MoshiConverterFactory.create(Moshi.Builder().addLast(KotlinJsonAdapterFactory()).build()))
        .build()
        .create(Api::class.java)

    @Test
    fun loQueQuedoEnLaColaSeDiceComoTal() {
        val e = assertThrows(GuardadoSinSenal::class.java) { api(GuardadoSinSenal.RESPUESTA).exigente().execute() }
        assertTrue(e.message!!.contains("quedó guardado en tu teléfono"))
        assertEquals(true, api(GuardadoSinSenal.RESPUESTA).tolerante().execute().body()?.queued)
    }

    @Test
    fun loDemasSigueIgual() {
        assertEquals(7L, api("""{"id":7}""").exigente().execute().body()?.id)
        assertThrows(JsonDataException::class.java) { api("""{"otra":1}""").exigente().execute() }
        assertEquals(7L, api("{\"id\":7}").tolerante().execute().body()?.id)
    }
}
