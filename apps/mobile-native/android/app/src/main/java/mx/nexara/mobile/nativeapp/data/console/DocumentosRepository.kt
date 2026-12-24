package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.DocumentoDatosBody
import mx.nexara.mobile.nativeapp.data.api.DocumentoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DocumentoGuardadoDto
import mx.nexara.mobile.nativeapp.data.api.DocumentosApi
import mx.nexara.mobile.nativeapp.data.api.OpcionesDocumentoDto
import mx.nexara.mobile.nativeapp.data.api.OpcionesServicioCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.ResumenDocumentosDto

/** Documentos: la API filtra y valida; aquí solo se llama. Sin cola: guardar y emitir piden señal. */
class DocumentosRepository(context: Context) {
    private val appContext = context.applicationContext
    private val authRepo = AuthRepository(context)
    private val api: DocumentosApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(DocumentosApi::class.java)

    suspend fun listar(destino: String?, estado: String?, buscar: String?, mios: Boolean, limite: Int): List<DocumentoFilaDto> =
        withContext(Dispatchers.IO) { api.listar(destino, estado, buscar?.trim()?.ifEmpty { null }, if (mios) "1" else null, limite) }

    /** Los contadores son un extra: si fallan, la lista se ve igual. */
    suspend fun resumen(estado: String?, buscar: String?): ResumenDocumentosDto? =
        withContext(Dispatchers.IO) { runCatching { api.resumen(estado, buscar?.trim()?.ifEmpty { null }) }.getOrNull() }

    suspend fun uno(id: Long): DocumentoFilaDto = withContext(Dispatchers.IO) { api.uno(id) }

    suspend fun opciones(): OpcionesDocumentoDto =
        withContext(Dispatchers.IO) { runCatching { api.opciones() }.getOrDefault(OpcionesDocumentoDto(emptyList(), emptyList())) }

    /** null = Servicios no contestó: la opción se apaga, como en la web. */
    suspend fun opcionesServicio(): OpcionesServicioCotizacionDto? =
        withContext(Dispatchers.IO) { runCatching { api.opcionesServicio() }.getOrNull() }

    suspend fun crear(datos: DocumentoDatosBody): DocumentoGuardadoDto = withContext(Dispatchers.IO) { api.crear(datos) }

    suspend fun guardar(id: Long, datos: DocumentoDatosBody): DocumentoGuardadoDto =
        withContext(Dispatchers.IO) { api.guardar(id, datos) }

    suspend fun emitir(id: Long) = withContext(Dispatchers.IO) { api.emitir(id).close() }

    suspend fun eliminar(id: Long) = withContext(Dispatchers.IO) { api.eliminar(id).close() }

    /** El PDF como lo recibe el cliente, en caché (se reemplaza en cada apertura). */
    suspend fun pdf(id: Long, folio: String?): File = withContext(Dispatchers.IO) {
        val destino = File(carpeta(), "${folio?.replace(Regex("[^A-Za-z0-9_-]"), "-") ?: "documento-$id"}.pdf")
        api.pdf(id).use { cuerpo -> destino.outputStream().use { salida -> cuerpo.byteStream().copyTo(salida) } }
        destino
    }

    /** La vista previa sin guardar. */
    suspend fun vistaPrevia(datos: DocumentoDatosBody): File = withContext(Dispatchers.IO) {
        val destino = File(carpeta(), "vista-previa.pdf")
        api.vistaPrevia(datos).use { cuerpo -> destino.outputStream().use { salida -> cuerpo.byteStream().copyTo(salida) } }
        destino
    }

    private fun carpeta(): File = File(appContext.cacheDir, "documentos").apply { mkdirs() }
}
