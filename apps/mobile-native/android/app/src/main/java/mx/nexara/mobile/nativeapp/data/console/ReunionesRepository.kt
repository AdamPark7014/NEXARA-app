package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.ActualizarReunionRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AsistenciaItemRequest
import mx.nexara.mobile.nativeapp.data.api.AsistenciaRequest
import mx.nexara.mobile.nativeapp.data.api.AsistenteDto
import mx.nexara.mobile.nativeapp.data.api.CerrarReunionRequest
import mx.nexara.mobile.nativeapp.data.api.CrearReunionRequest
import mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.EstadoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.EstadoLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoDto
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoRequest
import mx.nexara.mobile.nativeapp.data.api.InvitadosRequest
import mx.nexara.mobile.nativeapp.data.api.MisAcuerdosDto
import mx.nexara.mobile.nativeapp.data.api.NuevoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.OpcionesDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.PedidoDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.ReunionesApi
import mx.nexara.mobile.nativeapp.data.api.VideollamadaDto
import mx.nexara.mobile.nativeapp.data.api.VideollamadaRequest

/**
 * Reuniones y acuerdos: lo mismo que la web, el servidor decide quién ve qué (su 403 se enseña tal cual).
 *
 * Dos clientes a propósito:
 *  - Las LECTURAS usan el de siempre (con su caché sin conexión: la lista abre aunque no haya señal).
 *  - Las ESCRITURAS (convocar, pasar lista, cerrar…) van SIN cola sin conexión: la pantalla necesita el resultado
 *    de verdad (el id de la reunión recién creada, el 403 del servidor). Con la cola, un «guardar» sin señal
 *    contestaría un «ya quedó» falso. Sin señal se avisa y se reintenta con un toque.
 */
class ReunionesRepository(private val context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: ReunionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ReunionesApi::class.java)
    private val apiEscritura: ReunionesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
        withOffline = false,
    ).create(ReunionesApi::class.java)

    suspend fun reuniones(): List<ReunionDto> = withContext(Dispatchers.IO) { api.reuniones() }

    suspend fun reunion(id: Long): ReunionDetalleDto = withContext(Dispatchers.IO) { api.reunion(id) }

    /** Lo mismo que [reunion] pero sin la caché: después de escribir se quiere lo que quedó en el servidor. */
    suspend fun reunionActual(id: Long): ReunionDetalleDto = withContext(Dispatchers.IO) { apiEscritura.reunion(id) }

    suspend fun misAcuerdos(): MisAcuerdosDto = withContext(Dispatchers.IO) { api.misAcuerdos() }

    suspend fun cambiarMiAcuerdo(id: Long, estado: String): AcuerdoDto =
        withContext(Dispatchers.IO) { api.cambiarMiAcuerdo(id, EstadoAcuerdoRequest(estado)) }

    /** Baja el acta a la caché (se reemplaza en cada descarga) y regresa el archivo para el visor. */
    suspend fun acta(id: Long): File = withContext(Dispatchers.IO) {
        val destino = File(File(context.cacheDir, "actas").apply { mkdirs() }, "acta-reunion-$id.pdf")
        api.acta(id).use { cuerpo -> destino.outputStream().use { salida -> cuerpo.byteStream().copyTo(salida) } }
        destino
    }

    // ── Convocar ───────────────────────────────────────────────────────────────────────────────

    suspend fun opcionesDeQueEs(): OpcionesDeQueEsDto = withContext(Dispatchers.IO) { apiEscritura.opcionesDeQueEs() }

    /** Todo el equipo menos quien pregunta (así lo da el servidor). */
    suspend fun personas(): List<PersonaBreveDto> = withContext(Dispatchers.IO) { apiEscritura.personas() }

    suspend fun crear(cuerpo: CrearReunionRequest): ReunionDetalleDto = withContext(Dispatchers.IO) { apiEscritura.crear(cuerpo) }

    suspend fun guardarInvitados(id: Long, invitados: List<InvitadoExternoRequest>): List<InvitadoExternoDto> =
        withContext(Dispatchers.IO) { apiEscritura.invitados(id, InvitadosRequest(invitados)) }

    // ── Conducir ───────────────────────────────────────────────────────────────────────────────

    suspend fun actualizar(id: Long, cuerpo: ActualizarReunionRequest): ReunionDto =
        withContext(Dispatchers.IO) { apiEscritura.actualizar(id, cuerpo) }

    suspend fun cancelar(id: Long): ReunionDto =
        withContext(Dispatchers.IO) { apiEscritura.actualizar(id, ActualizarReunionRequest(estado = "CANCELADA")) }

    suspend fun cerrar(id: Long, notas: String?): ReunionDetalleDto =
        withContext(Dispatchers.IO) { apiEscritura.cerrar(id, CerrarReunionRequest(notas?.trim()?.ifEmpty { null })) }

    /** Reemplaza la lista de asistentes con la que quedó marcada. */
    suspend fun pasarLista(id: Long, asistencia: Map<Long, Boolean>): List<AsistenteDto> = withContext(Dispatchers.IO) {
        apiEscritura.asistencia(id, AsistenciaRequest(asistencia.map { (userId, asistio) -> AsistenciaItemRequest(userId, asistio) }))
    }

    suspend fun agregarAcuerdo(id: Long, cuerpo: NuevoAcuerdoRequest): AcuerdoDto =
        withContext(Dispatchers.IO) { apiEscritura.agregarAcuerdo(id, cuerpo) }

    suspend fun editarAcuerdo(id: Long, acuerdoId: Long, cuerpo: EditarAcuerdoRequest): AcuerdoDto =
        withContext(Dispatchers.IO) { apiEscritura.editarAcuerdo(id, acuerdoId, cuerpo) }

    // ── Videollamada ───────────────────────────────────────────────────────────────────────────

    /** ¿Las videollamadas están encendidas en la empresa? Un fallo se toma como «no»: el botón no se enseña. */
    suspend fun videollamadasDisponibles(): Boolean = withContext(Dispatchers.IO) {
        runCatching { apiEscritura.estadoLlamadas() }.getOrNull()?.let { it.activo == true && it.video != false } ?: false
    }

    suspend fun videollamada(id: Long, activa: Boolean): VideollamadaDto =
        withContext(Dispatchers.IO) { apiEscritura.videollamada(id, VideollamadaRequest(activa)) }

    companion object {
        /** Cómo lo pide el API: `{destino, id}`. */
        fun pedirDeQueEs(destino: String, id: Long?): PedidoDeQueEsDto = PedidoDeQueEsDto(destino = destino, id = id)
    }
}
