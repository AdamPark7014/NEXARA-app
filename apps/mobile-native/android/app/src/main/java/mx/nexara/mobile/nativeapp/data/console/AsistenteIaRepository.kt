package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AsistenteIaApi
import mx.nexara.mobile.nativeapp.data.api.EstadoAsistenteDto
import mx.nexara.mobile.nativeapp.data.api.InterpretarRequest
import mx.nexara.mobile.nativeapp.data.api.MensajeChatIaDto
import mx.nexara.mobile.nativeapp.data.api.PerfilActualBody
import mx.nexara.mobile.nativeapp.data.api.PerfilPropuestoDto
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.ProponerPerfilBody
import mx.nexara.mobile.nativeapp.data.api.RespuestaAsistenteIaDto
import mx.nexara.mobile.nativeapp.data.api.SolicitarAltaBody
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.asRequestBody
import retrofit2.HttpException

/**
 * «Asignar con IA y por voz». Repositorio propio:
 *  - Interpretar y transcribir van SIN cola sin conexión (no tiene sentido interpretar «cuando vuelva la
 *    señal») y con más espera que el resto de la app (la IA tarda; el dictado largo, más).
 *  - Crear la actividad sí usa el cliente normal: sin señal queda en la cola y se manda al volver.
 */
class AsistenteIaRepository(context: Context) {
    private val authRepo = AuthRepository(context)

    private val retrofitIa = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).let { base ->
        val cliente = (base.callFactory() as OkHttpClient).newBuilder()
            .readTimeout(ESPERA_IA_SEGUNDOS, TimeUnit.SECONDS)
            .writeTimeout(ESPERA_IA_SEGUNDOS, TimeUnit.SECONDS)
            .build()
        base.newBuilder().client(cliente).build()
    }
    private val apiIa: AsistenteIaApi = retrofitIa.create(AsistenteIaApi::class.java)

    private val apiCrear: AsistenteIaApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(AsistenteIaApi::class.java)

    /** El API decide quién lo usa. Un 403 o cualquier fallo de red = no se muestra el botón. */
    suspend fun estado(): EstadoAsistenteDto = withContext(Dispatchers.IO) {
        try {
            apiIa.estado()
        } catch (e: HttpException) {
            if (e.code() == 403 || e.code() == 404) EstadoAsistenteDto(disponible = false) else throw e
        }
    }

    /** [conversacion]: lo que ya se dijo en este pedido, sin contar [texto]. Una API anterior no la conoce: se le manda solo el texto. */
    suspend fun interpretar(texto: String, conversacion: List<MensajeChatIaDto> = emptyList()): RespuestaAsistenteIaDto =
        withContext(Dispatchers.IO) {
            val limpio = texto.trim()
            try {
                apiIa.interpretar(InterpretarRequest(limpio, conversacion.takeIf { it.isNotEmpty() }, VERSION_CHAT))
            } catch (e: HttpException) {
                // `peek`: el cuerpo del error se lee una sola vez y el mensaje se arma después.
                val cuerpo = runCatching { e.response()?.errorBody()?.source()?.peek()?.readUtf8() }.getOrNull()
                if (!esApiSinChat(e.code(), cuerpo)) throw e
                apiIa.interpretar(InterpretarRequest(limpio))
            }
        }

    /**
     * Sube el audio grabado y devuelve el texto. El archivo se borra al llegar la respuesta: el audio no se guarda en ningún lado. Si lo que
     * falló fue la señal o el servidor, se queda para mandarlo otra vez sin volver a hablar; quien llama lo borra si ya no se usa.
     */
    suspend fun transcribir(audio: File, mime: String = "audio/mp4"): String = withContext(Dispatchers.IO) {
        var sirve = false
        try {
            val parte = MultipartBody.Part.createFormData("audio", audio.name, audio.asRequestBody(mime.toMediaType()))
            apiIa.transcribir(parte).texto.orEmpty().trim()
        } catch (e: IOException) {
            sirve = true
            throw e
        } catch (e: HttpException) {
            sirve = AsistenteIaRules.sirveOtroIntento(e.code())
            throw e
        } finally {
            if (!sirve) runCatching { audio.delete() }
        }
    }

    suspend fun proponerPerfil(texto: String, actual: PerfilActualBody?): PerfilPropuestoDto = withContext(Dispatchers.IO) {
        apiIa.proponerPerfil(ProponerPerfilBody(texto, actual))
    }

    suspend fun personas(): List<PersonaAsignableDto> = withContext(Dispatchers.IO) { apiIa.personas() }

    /** Devuelve el id creado; `null` si quedó en la cola sin conexión. */
    suspend fun crear(payload: Map<String, Any?>): Long? = withContext(Dispatchers.IO) {
        idCreado(apiCrear.crearActividad(payload).string())
    }

    /** Autoasignación con IA (3.17): la misma propuesta, pero entra por el alta propia. */
    suspend fun crearMia(payload: Map<String, Any?>): Long? = withContext(Dispatchers.IO) {
        idCreado(apiCrear.crearMiActividad(payload).string())
    }

    /** «Solicitar a David»: no crea nada. Devuelve el mensaje de la API. Sin señal falla: no se encola. */
    suspend fun solicitarAlta(actividad: Map<String, Any?>, extras: Map<String, Any?>): String = withContext(Dispatchers.IO) {
        apiCrear.solicitarAlta(SolicitarAltaBody(listOf(actividad), listOf(extras))).mensaje?.takeIf { it.isNotBlank() } ?: "Se mandó la solicitud."
    }

    companion object {
        /** El API corta la interpretación a los ~10 s con un reintento; el dictado largo puede tardar más. */
        const val ESPERA_IA_SEGUNDOS = 60L

        /** 3 = contesta las preguntas una por una ([ModulosIaRules]). 4 = el área va fija, abre proyectos y sabe «Solicitar». */
        const val VERSION_CHAT = 4

        /** La API anterior contesta 400 porque no admite los campos del chat («El campo «version» no se admite aquí»). */
        fun esApiSinChat(codigo: Int, cuerpo: String?): Boolean =
            codigo == 400 && cuerpo != null && Regex("""(version|conversacion)\W{1,4}(no se admite|should not exist)""").containsMatchIn(cuerpo)

        /** `{"id":123,…}` → 123; `{"queued":true}` o cualquier otra cosa → `null`. */
        fun idCreado(crudo: String): Long? {
            val t = crudo.trim()
            if (!t.startsWith("{")) return null
            return ID.find(t)?.groupValues?.get(1)?.toLongOrNull()?.takeIf { it > 0L }
        }

        /** El `id` del primer nivel: `"id": 123` (no `"userId": 5`). */
        private val ID = Regex("""(?:^\{|,)\s*"id"\s*:\s*(\d+)""")
    }
}
