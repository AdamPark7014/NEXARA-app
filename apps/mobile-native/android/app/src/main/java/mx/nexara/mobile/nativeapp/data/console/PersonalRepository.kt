package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.BajaPersonalDto
import mx.nexara.mobile.nativeapp.data.api.PasarCotizacionesBody
import mx.nexara.mobile.nativeapp.data.api.PersonaActivaBody
import mx.nexara.mobile.nativeapp.data.api.PersonaCreadaDto
import mx.nexara.mobile.nativeapp.data.api.EmpleadoRefDto
import mx.nexara.mobile.nativeapp.data.api.PersonalApi
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Personal: todo va en línea. Una contraseña, una baja o un cargo nunca se quedan guardados en el teléfono esperando
 * señal, ni en el caché de lectura.
 */
class PersonalRepository(context: Context) {
    private val authRepo = AuthRepository(context.applicationContext)
    val api: PersonalApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(PersonalApi::class.java)

    private fun texto(v: String): RequestBody = v.toRequestBody("text/plain".toMediaType())

    private fun campos(datos: Map<String, String?>): Map<String, RequestBody> =
        datos.mapNotNull { (k, v) -> v?.trim()?.ifEmpty { null }?.let { k to texto(it) } }.toMap()

    private fun avatar(jpeg: ByteArray?): MultipartBody.Part? =
        jpeg?.let { MultipartBody.Part.createFormData("avatar", "avatar.jpg", it.toRequestBody("image/jpeg".toMediaType())) }

    suspend fun alta(datos: Map<String, String?>, contrasena: String, foto: ByteArray?): PersonaCreadaDto =
        api.alta(campos(datos) + ("password" to texto(contrasena)), avatar(foto))

    suspend fun editar(id: Long, datos: Map<String, String?>, foto: ByteArray?) = api.editar(id, campos(datos), avatar(foto)).close()

    suspend fun activo(id: Long, activo: Boolean) = api.activo(id, PersonaActivaBody(activo)).close()

    /** Cuántas cotizaciones suyas quedarían sin dueño. Quien no administra cuentas no puede verlo: cuenta como ninguna. */
    suspend fun cotizacionesAbiertas(id: Long): Int = runCatching { api.cotizacionesAbiertas(id).cotizaciones.orEmpty().size }.getOrDefault(0)

    suspend fun pasarCotizaciones(de: Long, a: Long) = api.pasarCotizaciones(de, PasarCotizacionesBody(a)).close()

    suspend fun bajasPendientes(): List<BajaPersonalDto> = runCatching { api.bajas("PENDIENTE") }.getOrDefault(emptyList())

    suspend fun personal(): List<EmpleadoRefDto> = api.personal().filter { it.isActive != false }.sortedBy { it.nombre.orEmpty().lowercase() }

    suspend fun actividades(): List<Pair<Long, String>> = api.actividades().mapNotNull { a ->
        a.id?.let { id -> id to listOfNotNull(a.anNumber?.ifBlank { null }, a.titulo?.ifBlank { null }).joinToString(" · ").ifEmpty { "Actividad $id" } }
    }

    /** Guarda la foto o el PDF y devuelve su dirección. */
    suspend fun subir(bytes: ByteArray, nombre: String, mime: String, firmado: Boolean): String {
        val parte = MultipartBody.Part.createFormData("archivo", nombre, bytes.toRequestBody(mime.toMediaType()))
        return api.subirArchivo(parte, texto(if (firmado) "1" else "0")).url
    }
}
