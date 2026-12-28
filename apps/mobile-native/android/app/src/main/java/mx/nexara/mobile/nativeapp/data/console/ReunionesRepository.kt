package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import java.io.File
import java.io.IOException
import java.time.ZoneId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionUser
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
import mx.nexara.mobile.nativeapp.data.api.MinutaParaLeerDto
import mx.nexara.mobile.nativeapp.data.api.MisAcuerdosDto
import mx.nexara.mobile.nativeapp.data.api.NuevoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.OpcionesDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.PedidoDeQueEsDto
import mx.nexara.mobile.nativeapp.data.api.PersonaBreveDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.ReunionDto
import mx.nexara.mobile.nativeapp.data.api.ReunionesApi
import mx.nexara.mobile.nativeapp.data.api.TableroReunionesDto
import mx.nexara.mobile.nativeapp.data.api.VideollamadaDto
import mx.nexara.mobile.nativeapp.data.api.VideollamadaRequest
import mx.nexara.mobile.nativeapp.ui.console.reuniones.AcuerdosRules
import mx.nexara.mobile.nativeapp.ui.console.reuniones.ReunionesTablero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import retrofit2.HttpException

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

    /**
     * Lo de hoy: el tablero y si se está viendo lo guardado en el teléfono. Sin señal no se enseña lo que «está pasando
     * ahora» (ya no se sabe); con un servidor anterior al tablero, la agenda sale de la lista de siempre.
     */
    suspend fun tablero(convoca: Boolean): Tablero = withContext(Dispatchers.IO) {
        val r = try {
            api.tablero()
        } catch (e: IOException) {
            // Sin señal y sin tablero guardado: si quedó la lista de siempre, la agenda sale de ahí.
            val lista = runCatching { api.reuniones() }.getOrNull() ?: throw e
            return@withContext Tablero(respaldo(lista, convoca), sinSenal = true)
        }
        val cuerpo = r.body()
        when {
            r.isSuccessful && cuerpo != null -> {
                val guardado = r.headers()[CABECERA_OFFLINE] == "cache"
                Tablero(if (guardado) cuerpo.copy(ahora = emptyList()) else cuerpo, sinSenal = guardado)
            }
            r.code() == 400 || r.code() == 404 -> Tablero(respaldo(api.reuniones(), convoca), sinSenal = false)
            else -> throw HttpException(r)
        }
    }

    private suspend fun respaldo(lista: List<ReunionDto>, convoca: Boolean): TableroReunionesDto {
        val acuerdos = runCatching { api.misAcuerdos() }.getOrNull()?.let(AcuerdosRules::deRespaldo)?.total ?: 0
        return ReunionesTablero.deRespaldo(lista, acuerdos, NxReloj.hoyEn(ZoneId.of("America/Mexico_City")).toString(), convoca)
    }

    /** Las que ya pasaron, de la más nueva a la más vieja; [hasta] un día (AAAA-MM-DD), ese incluido. */
    suspend fun reuniones(hasta: String? = null): List<ReunionDto> = withContext(Dispatchers.IO) { api.reuniones(hasta) }

    /** Los que siguen abiertos. Un servidor anterior solo sabe decir cuáles son míos. */
    suspend fun acuerdosAbiertos(): MisAcuerdosDto = withContext(Dispatchers.IO) {
        try {
            api.acuerdosAbiertos()
        } catch (e: HttpException) {
            if (e.code() == 400 || e.code() == 404) AcuerdosRules.deRespaldo(api.misAcuerdos()) else throw e
        }
    }

    suspend fun lecciones(texto: String): List<AcuerdoDto> =
        withContext(Dispatchers.IO) { api.lecciones(texto.trim().ifEmpty { null }) }

    /** La minuta para quien ve la reunión y no la conduce; `null` si el servidor es anterior y no la da. */
    suspend fun minutaParaLeer(id: Long): MinutaParaLeerDto? = withContext(Dispatchers.IO) {
        try {
            api.minutaParaLeer(id)
        } catch (e: HttpException) {
            if (e.code() == 404) null else throw e
        }
    }

    suspend fun reunion(id: Long): ReunionDetalleDto = withContext(Dispatchers.IO) { api.reunion(id) }

    /** Lo mismo que [reunion] pero sin la caché: después de escribir se quiere lo que quedó en el servidor. */
    suspend fun reunionActual(id: Long): ReunionDetalleDto = withContext(Dispatchers.IO) { apiEscritura.reunion(id) }

    suspend fun misAcuerdos(): MisAcuerdosDto = withContext(Dispatchers.IO) { api.misAcuerdos() }

    suspend fun cambiarMiAcuerdo(id: Long, estado: String): AcuerdoDto =
        withContext(Dispatchers.IO) { apiEscritura.cambiarMiAcuerdo(id, EstadoAcuerdoRequest(estado)) }

    /**
     * Baja la hoja de la reunión (con [asunto], solo la parte de esa empresa o proyecto) a la caché, donde se reemplaza en cada
     * descarga, y regresa el archivo para el visor.
     */
    suspend fun acta(id: Long, asunto: String? = null): File = withContext(Dispatchers.IO) {
        val destino = File(File(context.cacheDir, "actas").apply { mkdirs() }, "acta-reunion-$id.pdf")
        (if (asunto == null) api.acta(id) else api.actaDeAsunto(id, asunto)).use { cuerpo -> destino.outputStream().use { salida -> cuerpo.byteStream().copyTo(salida) } }
        destino
    }

    // ── Convocar ───────────────────────────────────────────────────────────────────────────────

    suspend fun opcionesDeQueEs(): OpcionesDeQueEsDto = withContext(Dispatchers.IO) { apiEscritura.opcionesDeQueEs() }

    /** Todo el equipo menos quien pregunta (así lo da el servidor). */
    suspend fun personas(): List<PersonaBreveDto> = withContext(Dispatchers.IO) { apiEscritura.personas() }

    /** Todo el equipo, también quien usa el teléfono: quien convoca suele ser de la junta. */
    suspend fun equipo(yo: SessionUser?): List<PersonaBreveDto> {
        val mio = yo?.let { PersonaBreveDto(id = it.id, nombre = "${it.nombre} (tú)", email = it.email, avatarUrl = it.avatarUrl) }
        return (listOfNotNull(mio) + personas().filter { p -> p.id != null && p.id != mio?.id }).sortedBy { it.nombre.orEmpty().lowercase() }
    }

    suspend fun crear(cuerpo: CrearReunionRequest): ReunionDetalleDto = withContext(Dispatchers.IO) { apiEscritura.crear(cuerpo) }

    suspend fun guardarInvitados(id: Long, invitados: List<InvitadoExternoRequest>): List<InvitadoExternoDto> =
        withContext(Dispatchers.IO) { apiEscritura.invitados(id, InvitadosRequest(invitados)) }

    // ── Conducir ───────────────────────────────────────────────────────────────────────────────

    suspend fun actualizar(id: Long, cuerpo: ActualizarReunionRequest): ReunionDto =
        withContext(Dispatchers.IO) { apiEscritura.actualizar(id, cuerpo) }

    suspend fun cancelar(id: Long): ReunionDto =
        withContext(Dispatchers.IO) { apiEscritura.actualizar(id, ActualizarReunionRequest(estado = "CANCELADA", avisar = true)) }

    suspend fun cerrar(id: Long, notas: String?): ReunionDetalleDto =
        withContext(Dispatchers.IO) { apiEscritura.cerrar(id, CerrarReunionRequest(notas?.trim()?.ifEmpty { null })) }

    /** Reemplaza la lista de asistentes con la que quedó marcada. [avisar]: a quien se suma le llega que lo convocaron. */
    suspend fun pasarLista(id: Long, asistencia: Map<Long, Boolean>, avisar: Boolean? = null): List<AsistenteDto> = withContext(Dispatchers.IO) {
        apiEscritura.asistencia(id, AsistenciaRequest(asistencia.map { (userId, asistio) -> AsistenciaItemRequest(userId, asistio) }, avisar))
    }

    suspend fun agregarAcuerdo(id: Long, cuerpo: NuevoAcuerdoRequest): AcuerdoDto =
        withContext(Dispatchers.IO) { apiEscritura.agregarAcuerdo(id, cuerpo) }

    suspend fun editarAcuerdo(id: Long, acuerdoId: Long, cuerpo: EditarAcuerdoRequest): AcuerdoDto =
        withContext(Dispatchers.IO) { apiEscritura.editarAcuerdo(id, acuerdoId, cuerpo) }

    suspend fun actividadParaAcuerdo(id: Long, acuerdoId: Long): AcuerdoDto =
        withContext(Dispatchers.IO) { apiEscritura.actividadParaAcuerdo(id, acuerdoId) }

    // ── Videollamada ───────────────────────────────────────────────────────────────────────────

    /** ¿Las videollamadas están encendidas en la empresa? Un fallo se toma como «no»: el botón no se enseña. */
    suspend fun videollamadasDisponibles(): Boolean = withContext(Dispatchers.IO) {
        runCatching { apiEscritura.estadoLlamadas() }.getOrNull()?.let { it.activo == true && it.video != false } ?: false
    }

    suspend fun videollamada(id: Long, activa: Boolean): VideollamadaDto =
        withContext(Dispatchers.IO) { apiEscritura.videollamada(id, VideollamadaRequest(activa)) }

    /** Lo de hoy y si salió de lo guardado en el teléfono (no hay señal). */
    data class Tablero(val datos: TableroReunionesDto, val sinSenal: Boolean)

    companion object {
        private const val CABECERA_OFFLINE = "X-Nexara-Offline"

        /** Cómo lo pide el API: `{destino, id}`. */
        fun pedirDeQueEs(destino: String, id: Long?): PedidoDeQueEsDto = PedidoDeQueEsDto(destino = destino, id = id)
    }
}
