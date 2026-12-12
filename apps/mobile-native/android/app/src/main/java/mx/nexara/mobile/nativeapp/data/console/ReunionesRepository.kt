package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.EstadoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.MisAcuerdosDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.ReunionesApi

/** Reuniones y acuerdos: lo mismo que la web, el servidor decide quién ve qué (su 403 se enseña tal cual). */
class ReunionesRepository(private val context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ReunionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ReunionesApi::class.java)

    suspend fun reuniones(): List<ReunionDto> = withContext(Dispatchers.IO) { api.reuniones() }

    suspend fun reunion(id: Long): ReunionDetalleDto = withContext(Dispatchers.IO) { api.reunion(id) }

    suspend fun misAcuerdos(): MisAcuerdosDto = withContext(Dispatchers.IO) { api.misAcuerdos() }

    suspend fun cambiarMiAcuerdo(id: Long, estado: String): AcuerdoDto =
        withContext(Dispatchers.IO) { api.cambiarMiAcuerdo(id, EstadoAcuerdoRequest(estado)) }

    /** Baja el acta a la caché (se reemplaza en cada descarga) y regresa el archivo para el visor. */
    suspend fun acta(id: Long): File = withContext(Dispatchers.IO) {
        val destino = File(File(context.cacheDir, "actas").apply { mkdirs() }, "acta-reunion-$id.pdf")
        api.acta(id).use { cuerpo -> destino.outputStream().use { salida -> cuerpo.byteStream().copyTo(salida) } }
        destino
    }
}
