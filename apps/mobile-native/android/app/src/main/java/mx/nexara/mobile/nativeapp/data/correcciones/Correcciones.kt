package mx.nexara.mobile.nativeapp.data.correcciones

import android.content.Context
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path

/**
 * «Corregir»: deshacer un error, o pedir que lo deshagan, igual en cada módulo (Adam, 24-12-2026). Mismo contrato que la web
 * (`lib/correcciones-api.ts`): qué se puede, quién y hasta cuándo lo decide la API; la app solo lo pinta.
 */
data class CampoCorreccionDto(
    /** `hora`, `fecha` o `regreso` (la segunda hora): también es el nombre con el que viaja. */
    val clave: String? = null,
    val tipo: String? = null,
    val etiqueta: String? = null,
    val obligatorio: Boolean? = null,
    val valor: String? = null,
)

data class OpcionCorreccionDto(
    val clave: String? = null,
    val titulo: String? = null,
    val detalle: String? = null,
    val boton: String? = null,
    val destructiva: Boolean? = null,
    /** `directo` se aplica al momento; `pedir` se manda a quien puede hacerlo. */
    val modo: String? = null,
    val aQuien: String? = null,
    val pideMotivo: Boolean? = null,
    val campos: List<CampoCorreccionDto>? = null,
)

data class SolicitudCorreccionDto(
    val id: Long? = null,
    val titulo: String? = null,
    /** `pendiente`, `aplicada`, `rechazada`, `cancelada` o `vencida`. */
    val estado: String? = null,
    val motivo: String? = null,
    val respuesta: String? = null,
)

data class CorreccionesDto(
    val titulo: String? = null,
    val motivoMinimo: Int? = null,
    val opciones: List<OpcionCorreccionDto>? = null,
    val solicitudes: List<SolicitudCorreccionDto>? = null,
)

data class CorregirRequest(
    val clave: String,
    val motivo: String? = null,
    val hora: String? = null,
    val fecha: String? = null,
    val regreso: String? = null,
)

data class ResultadoCorreccionDto(val estado: String? = null, val mensaje: String? = null)

interface CorreccionesApi {
    @GET("correcciones/{modulo}/{registro}")
    suspend fun ver(@Path("modulo") modulo: String, @Path("registro") registro: String): CorreccionesDto

    /** 400 = falta motivo u hora; 409 = alguien ya lo cambió; 404 = no es suyo. */
    @POST("correcciones/{modulo}/{registro}")
    suspend fun corregir(
        @Path("modulo") modulo: String,
        @Path("registro") registro: String,
        @Body body: CorregirRequest,
    ): ResultadoCorreccionDto

    @POST("correcciones/solicitudes/{id}/cancelar")
    suspend fun cancelar(@Path("id") id: Long): okhttp3.ResponseBody
}

class CorreccionesRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: CorreccionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(CorreccionesApi::class.java)

    suspend fun ver(modulo: String, registro: String): CorreccionesDto = api.ver(modulo, registro)

    suspend fun corregir(modulo: String, registro: String, cuerpo: CorregirRequest): ResultadoCorreccionDto =
        api.corregir(modulo, registro, cuerpo)

    suspend fun cancelar(id: Long) {
        api.cancelar(id).close()
    }
}
