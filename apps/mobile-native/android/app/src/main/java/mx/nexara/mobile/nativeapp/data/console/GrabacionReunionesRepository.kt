package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.ConfirmarAcuerdosRequest
import mx.nexara.mobile.nativeapp.data.api.AcuerdosGuardadosDto
import mx.nexara.mobile.nativeapp.data.api.EdicionMinutaRequest
import mx.nexara.mobile.nativeapp.data.api.EstadoGrabacionDto
import mx.nexara.mobile.nativeapp.data.api.GrabacionReunionesApi
import mx.nexara.mobile.nativeapp.data.api.TextoRequest
import mx.nexara.mobile.nativeapp.reuniones.ColaPartes
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Grabación de la junta y su minuta. Todo SIN cola sin conexión: la subida de audio la reintenta el motor
 * (`ColaPartes`) y lo demás necesita la respuesta de verdad. Con más espera que el resto de la app: concluir y
 * regenerar hacen que el servidor escriba la minuta con la IA, y las partes son archivos.
 */
class GrabacionReunionesRepository(private val context: Context) {
    private val authRepo = AuthRepository(context)

    private val api: GrabacionReunionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).let { base ->
        val cliente = (base.callFactory() as OkHttpClient).newBuilder()
            .readTimeout(ESPERA_SEGUNDOS, TimeUnit.SECONDS)
            .writeTimeout(ESPERA_SEGUNDOS, TimeUnit.SECONDS)
            .build()
        base.newBuilder().client(cliente).build()
    }.create(GrabacionReunionesApi::class.java)

    suspend fun estado(id: Long, notasDesde: Int? = null, textoDesde: Int? = null): EstadoGrabacionDto =
        withContext(Dispatchers.IO) { api.estado(id, notasDesde, textoDesde) }

    /** Sube una parte. Lanza `HttpException` o `IOException`: el motor decide si reintenta (`ColaPartes.veredicto`). */
    suspend fun subirParte(id: Long, parte: ColaPartes.Parte, archivo: File) = withContext(Dispatchers.IO) {
        val campos = listOf(
            MultipartBody.Part.createFormData("parte", parte.numero.toString()),
            MultipartBody.Part.createFormData("inicioMs", parte.inicioMs.toString()),
            MultipartBody.Part.createFormData("duracionMs", parte.duracionMs.toString()),
            MultipartBody.Part.createFormData("audio", parte.nombreSubida, archivo.asRequestBody(ColaPartes.MIME.toMediaType())),
        )
        api.subirParte(id, campos)
    }

    suspend fun concluir(id: Long): EstadoGrabacionDto = withContext(Dispatchers.IO) { api.concluir(id) }

    suspend fun regenerar(id: Long): EstadoGrabacionDto = withContext(Dispatchers.IO) { api.regenerar(id) }

    suspend fun editarMinuta(id: Long, cuerpo: EdicionMinutaRequest): EstadoGrabacionDto =
        withContext(Dispatchers.IO) { api.editarMinuta(id, cuerpo) }

    suspend fun desdeTexto(id: Long, texto: String): EstadoGrabacionDto =
        withContext(Dispatchers.IO) { api.desdeTexto(id, TextoRequest(texto.trim())) }

    suspend fun transcripcion(id: Long): String = withContext(Dispatchers.IO) { api.transcripcion(id).texto.orEmpty() }

    suspend fun confirmarAcuerdos(id: Long, cuerpo: ConfirmarAcuerdosRequest): AcuerdosGuardadosDto =
        withContext(Dispatchers.IO) { api.confirmarAcuerdos(id, cuerpo) }

    suspend fun enviar(id: Long): Int = withContext(Dispatchers.IO) { api.enviar(id).enviados ?: 0 }

    suspend fun borrar(id: Long) = withContext(Dispatchers.IO) { api.borrar(id) }

    /** Baja el PDF de la minuta a la caché (se reemplaza en cada descarga) para el visor. */
    suspend fun pdfMinuta(id: Long): File = withContext(Dispatchers.IO) {
        val destino = File(File(context.cacheDir, "actas").apply { mkdirs() }, "minuta-reunion-$id.pdf")
        api.pdfMinuta(id).use { cuerpo -> destino.outputStream().use { salida -> cuerpo.byteStream().copyTo(salida) } }
        destino
    }

    private companion object {
        const val ESPERA_SEGUNDOS = 120L
    }
}
