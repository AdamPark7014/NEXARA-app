package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AnularReciboBody
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.EmitirReciboBody
import mx.nexara.mobile.nativeapp.data.api.MisRecibosDto
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.data.api.RecibosNominaApi
import mx.nexara.mobile.nativeapp.data.api.RecibosSemanaDto
import mx.nexara.mobile.nativeapp.data.api.textoMultipart
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody

/**
 * Recibos de nómina: lo suyo de cada persona y, para dirección, los de la semana. Nada se encola ni se guarda sin señal: un
 * recibo viejo o una firma a medias engañarían (firmar es un acto con fecha, hora, IP y equipo).
 */
class RecibosNominaRepository(private val context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: RecibosNominaApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(RecibosNominaApi::class.java)

    suspend fun mios(): MisRecibosDto = withContext(Dispatchers.IO) { api.mios() }

    /** El detalle; el API aprovecha para preguntar a Brevo por los correos que aún no se sabe si llegaron. */
    suspend fun ver(id: Long): ReciboNominaDto = withContext(Dispatchers.IO) { api.ver(id) }

    /**
     * El PDF del recibo, bajado a la caché (`cache/recibos`) para pintarlo y compartirlo por FileProvider. El nombre lleva el
     * estado: al firmar el API vuelve a generar el PDF con las dos firmas y es otro archivo.
     */
    suspend fun pdf(id: Long, estado: String?): File = withContext(Dispatchers.IO) {
        val respuesta = api.pdf(id)
        val cuerpo = respuesta.body()
        if (!respuesta.isSuccessful || cuerpo == null) throw retrofit2.HttpException(respuesta)
        val carpeta = File(context.cacheDir, CARPETA_PDF).apply { mkdirs() }
        limpiarViejos(carpeta)
        val archivo = File(carpeta, "recibo-$id-${(estado ?: "x").lowercase()}.pdf")
        cuerpo.use { c -> c.byteStream().use { entrada -> archivo.outputStream().use { salida -> entrada.copyTo(salida) } } }
        archivo
    }

    /** El HTML del correo tal como salió, para el WebView. */
    suspend fun correoHtml(id: Long, correoId: Long): String =
        withContext(Dispatchers.IO) { api.correoHtml(id, correoId).use { it.string() } }

    /** Manda la firma (PNG) con `acepto=true`. 409 = ya firmado o anulado: el mensaje del servidor llega tal cual. */
    suspend fun firmar(id: Long, png: ByteArray): ReciboNominaDto = withContext(Dispatchers.IO) {
        val parte = MultipartBody.Part.createFormData("firma", "firma.png", png.toRequestBody("image/png".toMediaType()))
        api.firmar(id, parte, textoMultipart("true"))
    }

    // ── Dirección ──

    suspend fun deLaSemana(lunes: String): RecibosSemanaDto = withContext(Dispatchers.IO) { api.deLaSemana(lunes) }

    suspend fun emitir(lunes: String, userId: Long): ReciboNominaDto =
        withContext(Dispatchers.IO) { api.emitir(EmitirReciboBody(lunes, userId)) }

    suspend fun reenviar(id: Long): ReciboNominaDto = withContext(Dispatchers.IO) { api.reenviar(id) }

    suspend fun anular(id: Long, motivo: String): ReciboNominaDto =
        withContext(Dispatchers.IO) { api.anular(id, AnularReciboBody(motivo.trim())) }

    /** Un recibo trae sueldo y firma: lo bajado no se queda en la caché más de una hora. */
    private fun limpiarViejos(carpeta: File) {
        val limite = System.currentTimeMillis() - UNA_HORA_MS
        carpeta.listFiles()?.forEach { if (it.lastModified() < limite) runCatching { it.delete() } }
    }

    private companion object {
        const val CARPETA_PDF = "recibos"
        const val UNA_HORA_MS = 60L * 60L * 1000L
    }
}
