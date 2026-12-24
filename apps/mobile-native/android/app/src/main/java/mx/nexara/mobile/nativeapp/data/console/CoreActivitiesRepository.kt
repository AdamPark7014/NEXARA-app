package mx.nexara.mobile.nativeapp.data.console

import mx.nexara.mobile.nativeapp.ui.console.activities.ClienteActividadRules
import android.content.Context
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActivityEvidencePdfStepRequest
import mx.nexara.mobile.nativeapp.data.api.AddTeamMemberRequest
import mx.nexara.mobile.nativeapp.data.api.AprobarLoteRequest
import mx.nexara.mobile.nativeapp.data.api.ResultadoLoteDto
import mx.nexara.mobile.nativeapp.data.api.GeocercaAlertaDto
import mx.nexara.mobile.nativeapp.data.api.GeocercaDto
import mx.nexara.mobile.nativeapp.data.api.HerramientasChecklistDto
import mx.nexara.mobile.nativeapp.data.api.PalomearHerramientaRequest
import mx.nexara.mobile.nativeapp.data.api.JustificarZonaRequest
import mx.nexara.mobile.nativeapp.data.api.OperationalProjectDto
import mx.nexara.mobile.nativeapp.data.api.SalesClientDto
import mx.nexara.mobile.nativeapp.data.api.FestivosMioDto
import mx.nexara.mobile.nativeapp.data.api.IniciarTrayectoRequest
import mx.nexara.mobile.nativeapp.data.api.RevisionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.TerminarTrayectoRequest
import mx.nexara.mobile.nativeapp.data.api.TiempoCalculadoDto
import mx.nexara.mobile.nativeapp.data.api.TiempoCalculadoRequest
import mx.nexara.mobile.nativeapp.data.api.TrayectoDto
import mx.nexara.mobile.nativeapp.data.api.SugerenciaComplejidadDto
import mx.nexara.mobile.nativeapp.data.api.SugerirComplejidadRequest
import mx.nexara.mobile.nativeapp.data.api.TiemposTipicosDto
import mx.nexara.mobile.nativeapp.ui.console.activities.Complejidad
import mx.nexara.mobile.nativeapp.ui.console.activities.EnEsperaRevision
import mx.nexara.mobile.nativeapp.ui.console.activities.TiempoEstandar
import mx.nexara.mobile.nativeapp.data.api.ActivityEvidencePhotoStepRequest
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.BoardAsignadaPorMiDto
import mx.nexara.mobile.nativeapp.data.api.CelebracionesHoyDto
import mx.nexara.mobile.nativeapp.data.api.CoreActivitiesApi
import mx.nexara.mobile.nativeapp.data.api.CreateActivityRequest
import mx.nexara.mobile.nativeapp.data.api.DispatchMyActivityRequest
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoDto
import mx.nexara.mobile.nativeapp.data.api.EvidenceCampoFotoRequest
import mx.nexara.mobile.nativeapp.data.api.EvidenceCamposJson
import mx.nexara.mobile.nativeapp.data.api.EvidenceFlowDto
import mx.nexara.mobile.nativeapp.data.api.EvidencePhotoDraftRequest
import mx.nexara.mobile.nativeapp.data.api.EvidencePhotoGeoRequest
import mx.nexara.mobile.nativeapp.data.api.EvidencePhotosWithGeoRequest
import mx.nexara.mobile.nativeapp.data.api.EvidenceResubmitRequest
import mx.nexara.mobile.nativeapp.data.api.MyActivitiesResponseDto
import mx.nexara.mobile.nativeapp.data.api.ReorderMyActivitiesRequest
import mx.nexara.mobile.nativeapp.data.api.ReprogramarDespachoRequest
import mx.nexara.mobile.nativeapp.data.api.RevisarEvidenciaRequest
import mx.nexara.mobile.nativeapp.data.api.TeamBoardHistoryItemDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardResponseDto
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.TeamEvidenceResponseDto
import retrofit2.HttpException

/** Core (/erp): Mis actividades, pizarra, evidencias del equipo y captura. */
class CoreActivitiesRepository(context: Context) {
    private val authRepo = AuthRepository(context)
    private val api: CoreActivitiesApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(CoreActivitiesApi::class.java)
    private val perfilApi: mx.nexara.mobile.nativeapp.data.api.PerfilUnicoApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(mx.nexara.mobile.nativeapp.data.api.PerfilUnicoApi::class.java)

    /** «Lo tuyo hoy» (6.6): `GET me/perfil`, una sola llamada para las seis partes. */
    suspend fun miPerfilUnico(): mx.nexara.mobile.nativeapp.data.api.PerfilUnicoDto = perfilApi.miPerfil()

    // ── Mis actividades ─────────────────────────────────────────────────────

    suspend fun myActivities(): MyActivitiesResponseDto = api.myActivities()

    /** «Anteriores»: una página de lo que terminó en el rango. Devuelve el bloque `anteriores` (vacío si el servidor no lo manda). */
    suspend fun myActivitiesAnteriores(from: String, to: String, page: Int, limit: Int): mx.nexara.mobile.nativeapp.data.api.MyActivitiesAnterioresDto =
        api.myActivitiesAnteriores(from, to, page, limit).anteriores
            ?: mx.nexara.mobile.nativeapp.data.api.MyActivitiesAnterioresDto(from = from, to = to, page = page, limit = limit, total = 0, totalPages = 0, data = emptyList())

    /** Cumpleaños y aniversarios de hoy en la empresa (aviso arriba de Actividades). */
    suspend fun celebracionesHoy(): CelebracionesHoyDto = api.celebracionesHoy()

    suspend fun reorder(
        activityIds: List<Long>,
        movedActivityId: Long,
        justificacion: String,
    ): MyActivitiesResponseDto = api.reorderMyActivities(
        ReorderMyActivitiesRequest(
            activityIds = activityIds,
            movedActivityId = movedActivityId,
            justificacion = justificacion,
        ),
    )

    /** Devuelve el id creado; null si quedó en la cola sin conexión. */
    suspend fun selfAssign(body: CreateActivityRequest): Long? = createdId(api.selfAssign(body).string())

    /** Asignar a otra persona (`POST activities`); null si quedó en la cola sin conexión. */
    suspend fun createActivity(body: CreateActivityRequest): Long? = createdId(api.createActivity(body).string())

    private fun createdId(raw: String): Long? {
        val trimmed = raw.trim()
        if (!trimmed.startsWith("{")) return null
        return runCatching { org.json.JSONObject(trimmed).optLong("id", 0L) }
            .getOrNull()
            ?.takeIf { it > 0L }
    }

    /** @param horasPlan «Tiempo estimado» de quien asigna (contrato B). */
    suspend fun addTeamMember(
        activityId: Long,
        userId: Long,
        rol: String,
        indicaciones: String?,
        horasPlan: Double? = null,
    ) {
        api.addTeamMember(
            activityId,
            AddTeamMemberRequest(
                userId = userId,
                rol = rol,
                indicaciones = indicaciones?.trim()?.takeIf { it.isNotEmpty() },
                horasPlan = horasPlan?.takeIf { it > 0 },
            ),
        ).close()
    }

    /** Quien no ve el padrón (403) elige los de Servicios de la lista corta, como en la web. */
    suspend fun salesClients(sector: String): List<SalesClientDto> =
        try {
            api.salesClients(sector)
        } catch (e: retrofit2.HttpException) {
            if (e.code() == 403 && sector == "CORPORATIVO") api.clientesDeServicio() else throw e
        }

    /** Los clientes de «Nueva actividad», también los que falta activar; quien no ve el padrón (403), los de la lista corta. */
    suspend fun clientesDeActividad(sector: String): List<ClienteActividadRules.Opcion> =
        try {
            salesClients(sector).map { c ->
                ClienteActividadRules.Opcion(
                    nombre = c.legalName?.takeIf { it.isNotBlank() } ?: c.name.orEmpty(),
                    servicioId = c.serviceClientId?.takeIf { it > 0 },
                    padronId = c.id,
                )
            }
        } catch (e: retrofit2.HttpException) {
            if (e.code() != 403 || sector != "COMERCIAL") throw e
            api.clientesComerciales().map { ClienteActividadRules.Opcion(nombre = it.name.orEmpty(), finalId = it.clienteFinalId) }
        }

    suspend fun operationalProjects(): List<OperationalProjectDto> = api.operationalProjects()

    suspend fun propuestaDeTraslado(titulo: String, indicaciones: String? = null): mx.nexara.mobile.nativeapp.data.api.PropuestaDeTrasladoDto =
        api.propuestaDeTraslado(titulo, indicaciones?.trim()?.take(1000)?.ifBlank { null })

    suspend fun tiempoCalculado(body: TiempoCalculadoRequest): TiempoCalculadoDto = api.tiempoCalculado(body)

    /** Mis tramos del trayecto de esta actividad (la API también manda los de otros a quien la lleva). */
    suspend fun trayectos(activityId: Long, miId: Long?): List<TrayectoDto> =
        api.trayectos(activityId).filter { miId == null || it.userId == null || it.userId == miId }

    suspend fun iniciarTrayecto(activityId: Long, tipo: String, lat: Double?, lng: Double?, modo: String? = null): TrayectoDto =
        api.iniciarTrayecto(activityId, IniciarTrayectoRequest(tipo = tipo, lat = lat, lng = lng, modo = modo))

    suspend fun rutaTrayecto(activityId: Long, tipo: String, modo: String?, lat: Double?, lng: Double?) =
        api.rutaTrayecto(activityId, tipo, modo, lat, lng)

    /** La ubicación durante el trayecto; null si la API no tiene ruta que medir. */
    suspend fun puntoTrayecto(activityId: Long, lat: Double, lng: Double) =
        api.puntoTrayecto(activityId, mx.nexara.mobile.nativeapp.data.api.PuntoTrayectoRequest(lat, lng)).desvio

    suspend fun terminarTrayecto(activityId: Long, lat: Double?, lng: Double?): TrayectoDto =
        api.terminarTrayecto(activityId, TerminarTrayectoRequest(lat = lat, lng = lng))

    /** La hora de entrada de quien va a ejecutar (null si no tiene horario o no se pudo leer). */
    suspend fun horaEntrada(userId: Long): String? = api.asignables().firstOrNull { it.id == userId }?.horaEntrada

    /** Mi festivo de hoy y los próximos; la API resuelve si me toca y con qué horario. */
    suspend fun festivosMio(): FestivosMioDto = api.festivosMio()

    /** Lo que espera mi revisión; la que más lleva esperando, primero. */
    suspend fun revisionesPendientes(): List<RevisionPendienteDto> =
        EnEsperaRevision.ordenar(api.revisiones().pendientes.orEmpty())

    suspend fun aprobarRevisionesLote(cuerpo: AprobarLoteRequest): ResultadoLoteDto =
        api.aprobarRevisionesLote(cuerpo)

    suspend fun buscarEquipos(q: String) = api.buscarEquipos(q.trim().ifEmpty { null })

    suspend fun agregarEquipo(body: mx.nexara.mobile.nativeapp.ui.console.activities.AgregarEquipoBody) = api.agregarEquipo(body)

    /** Equipos primero (para que la ficha los tenga) y luego un punto con fotos por unidad. */
    /** `conPuntos = false` al autoasignarse (6d3c11ee0): elige sus equipos; los puntos con fotos los define quien asigna. */
    suspend fun ponerEquiposYPuntos(activityId: Long, equipos: List<mx.nexara.mobile.nativeapp.ui.console.activities.EquipoElegido>, tipoClave: String?, conPuntos: Boolean = true) {
        val r = api.ponerEquipos(activityId, mx.nexara.mobile.nativeapp.ui.console.activities.EquiposActividadBody(equipos))
        if (!r.isSuccessful) throw retrofit2.HttpException(r)
        if (!conPuntos) return
        val puntos = mx.nexara.mobile.nativeapp.ui.console.activities.EquiposRules.puntos(equipos, tipoClave)
        if (puntos.isNotEmpty()) {
            val c = api.definirCamposEvidencia(activityId, mx.nexara.mobile.nativeapp.ui.console.activities.CamposEvidenciaBody(puntos))
            if (!c.isSuccessful) throw retrofit2.HttpException(c)
        }
    }

    suspend fun equiposDeActividad(activityId: Long) = api.equiposDeActividad(activityId)

    /** Checklist de herramientas de la OT; `kit` = responsable y equipo (sus kits valen para esta OT). */
    suspend fun definirHerramientas(activityId: Long, herramientas: List<Pair<String, Int>>, kit: List<Long>) {
        val body = buildMap<String, Any> {
            put("requisitos", herramientas.map { (d, n) -> mapOf("descripcion" to d.trim(), "cantidad" to n) })
            if (kit.isNotEmpty()) put("allowedKitUserIds", kit)
            put("usePersonalKit", false)
        }
        val r = api.definirHerramientas(activityId, body)
        if (!r.isSuccessful) throw retrofit2.HttpException(r)
    }

    /** Puntos de foto que propuso la IA (nombre × momentos). */
    suspend fun definirCamposEvidencia(activityId: Long, campos: List<Pair<String, List<String>>>) {
        val r = api.definirCamposEvidencia(activityId, mx.nexara.mobile.nativeapp.ui.console.activities.CamposEvidenciaBody(
            campos.map { (n, m) -> mx.nexara.mobile.nativeapp.ui.console.activities.CampoEvidenciaBody(n.take(120), m) }))
        if (!r.isSuccessful) throw retrofit2.HttpException(r)
    }

    suspend fun guardarDatosDeEquipo(activityId: Long, filaId: Long, valores: List<Map<String, String>>) {
        val r = api.guardarDatosDeEquipo(activityId, filaId, mx.nexara.mobile.nativeapp.ui.console.activities.ValoresEquipoBody(valores))
        if (!r.isSuccessful) throw retrofit2.HttpException(r)
    }

    suspend fun tiposActividad(): mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto = api.tiposActividad()

    suspend fun tiemposTipicos(coreKind: String, tipo: String?): TiemposTipicosDto =
        api.tiemposTipicos(coreKind, tipo?.takeIf { it.isNotBlank() })

    /** Evidencia a la medida (21-12-2026); la API responde siempre (por regla si la IA no está). */
    suspend fun sugerirEvidencia(body: mx.nexara.mobile.nativeapp.data.api.SugerirEvidenciaRequest): mx.nexara.mobile.nativeapp.data.api.EvidenciaSugeridaDto =
        api.sugerirEvidencia(body)

    /** Null si la IA no respondió (6 s sin reintento en la API) o el nivel no es uno de los cuatro. */
    suspend fun sugerirComplejidad(body: SugerirComplejidadRequest): SugerenciaComplejidadDto? =
        api.sugerirComplejidad(body).sugerencia?.takeIf { Complejidad.esComplejidad(it.complejidad) }

    /**
     * Tabla del tiempo estándar. Cambia solo cuando Adam mueve tarifas: se pide una vez por
     * arranque de la app; si falla, se vuelve a pedir la siguiente vez.
     */
    suspend fun tablaEstandar(): TiempoEstandar.Tabla? {
        tablaEstandarEnMemoria?.let { return it }
        return TiempoEstandar.desde(api.tablaEstandar())?.also { tablaEstandarEnMemoria = it }
    }

    /** Asignar a otra persona con el tiempo estándar que se calculó en el alta. */
    suspend fun createActivity(body: CreateActivityRequest, estandar: TiempoEstandar.Envio?): Long? =
        if (estandar == null) {
            createActivity(body)
        } else {
            createdId(api.createActivityConEstandar(TiempoEstandar.cuerpo(body, estandar)).string())
        }

    private companion object {
        @Volatile
        var tablaEstandarEnMemoria: TiempoEstandar.Tabla? = null
    }

    /** «AN sugerido» del formulario web; vacío si el API no lo da. */
    suspend fun nextAnNumber(): String {
        val raw = api.nextAnNumber().string().trim()
        if (!raw.startsWith("{")) return ""
        return runCatching { org.json.JSONObject(raw).optString("next", "") }.getOrDefault("")
    }

    /**
     * «Iniciar actividad»: guarda la hora real de inicio y avisa a quien la asignó.
     * No hay aceptar ni rechazar (regla del 18-09). Solo en línea: encolada, la hora
     * sería la de cuando regrese la señal.
     */
    suspend fun iniciarActividad(activityId: Long) {
        api.iniciarActividad(activityId).close()
    }

    /** Detiene mi reloj en la actividad (sigue «En Proceso»). Solo en línea. */
    suspend fun pausarActividad(activityId: Long, motivo: String?): mx.nexara.mobile.nativeapp.data.api.EstadoSesionDto =
        api.pausarActividad(
            activityId,
            mx.nexara.mobile.nativeapp.data.api.PausarActividadRequest(motivo?.trim()?.takeIf { it.isNotEmpty() }),
        )

    /** Mi reloj vuelve a correr. Solo en línea. */
    suspend fun reanudarActividad(activityId: Long): mx.nexara.mobile.nativeapp.data.api.EstadoSesionDto =
        api.reanudarActividad(activityId)

    /** Un jefe o el CEO pausa la actividad en curso de alguien de su equipo (motivo ≥ 10). */
    suspend fun pausarActividadDeEquipo(
        userId: Long,
        activityId: Long,
        motivo: String,
    ): mx.nexara.mobile.nativeapp.data.api.EstadoSesionDto =
        api.pausarActividadDeEquipo(
            userId,
            activityId,
            mx.nexara.mobile.nativeapp.data.api.PausarActividadRequest(motivo.trim()),
        )

    /**
     * Checklist de herramientas de la OT: qué hay que llevar y qué ya se palomeó.
     * Solo de quien la tiene asignada (a los demás el API contesta 403).
     */
    suspend fun herramientasChecklist(activityId: Long): HerramientasChecklistDto =
        api.herramientasChecklist(activityId)

    /**
     * Palomear un renglón del checklist. Devuelve el checklist completo, así que
     * la pantalla no vuelve a pedirlo.
     *
     * @param ok true = «lo traigo y sirve»; false = «falta o está dañado» (sigue pendiente).
     */
    suspend fun palomearHerramienta(
        activityId: Long,
        requirementId: Long,
        ok: Boolean,
        nota: String? = null,
        fotoUrl: String? = null,
    ): HerramientasChecklistDto = api.palomearHerramienta(
        activityId,
        requirementId,
        PalomearHerramientaRequest(
            ok = ok,
            nota = nota?.trim()?.takeIf { it.isNotEmpty() },
            fotoUrl = fotoUrl?.trim()?.takeIf { it.isNotEmpty() },
        ),
    )

    /** @param horasPlan «Tiempo estimado» de quien reparte (contrato B). */
    suspend fun dispatch(activityId: Long, userIds: List<Long>, indicaciones: String?, horasPlan: Double? = null) {
        api.dispatch(
            activityId,
            DispatchMyActivityRequest(
                userIds = userIds,
                indicaciones = indicaciones?.trim()?.takeIf { it.isNotEmpty() },
                horasPlan = horasPlan?.takeIf { it > 0 },
            ),
        ).close()
    }

    suspend fun reprogramar(activityId: Long, fechaIso: String, motivo: String?) {
        api.reprogramar(
            activityId,
            ReprogramarDespachoRequest(
                fecha = fechaIso,
                motivo = motivo?.trim()?.takeIf { it.isNotEmpty() },
            ),
        ).close()
    }

    // ── Pizarra ─────────────────────────────────────────────────────────────

    /**
     * Safety net: Christian/Adam/Claudia/cuenta demo no deben verse como equipo/empleados.
     *
     * @param desde/@param hasta rango `AAAA-MM-DD` (contrato C); sin ellos, hoy.
     */
    suspend fun board(desde: String? = null, hasta: String? = null): TeamBoardResponseDto {
        val raw = api.board(desde = desde, hasta = hasta)
        return raw.copy(users = raw.users?.filter { !PlatformAccounts.isNonEmployeeEmail(it.email) })
    }

    /** Operativo › Traslados: los traslados de hoy de la gente a cargo. */
    suspend fun trasladosDeHoy(): mx.nexara.mobile.nativeapp.data.api.TrasladosDeHoyDto = api.trasladosDeHoy()

    /** «Qué hace cada quien»: la gente con una actividad corriendo ahora. */
    suspend fun actividadesEnCurso(): mx.nexara.mobile.nativeapp.data.api.PanelEnCursoDto = api.actividadesEnCurso()

    suspend fun opcionesParaLigar(activityId: Long): mx.nexara.mobile.nativeapp.data.api.LigarOpcionesDto =
        api.opcionesParaLigar(activityId)

    suspend fun ligar(activityId: Long, pedido: mx.nexara.mobile.nativeapp.data.api.LigarPedidoDto) {
        api.ligar(activityId, pedido).close()
    }

    suspend fun boardUser(userId: Long, desde: String? = null, hasta: String? = null): TeamBoardUserDto =
        api.boardUser(userId, desde = desde, hasta = hasta)

    suspend fun boardUserHistory(
        userId: Long,
        desde: String? = null,
        hasta: String? = null,
    ): List<TeamBoardHistoryItemDto> = api.boardUserHistory(userId, desde = desde, hasta = hasta)

    /**
     * «Asignadas por mí» en el rango.
     *
     * Se lee crudo y se aceptan las dos formas que puede tomar el API mientras
     * se construye: un arreglo suelto o `{ items: [...] }`. Si todavía no
     * existe el endpoint, la lista sale vacía y la pantalla lo dice.
     */
    suspend fun boardAsignadasPorMi(desde: String? = null, hasta: String? = null): List<BoardAsignadaPorMiDto> {
        val raw = api.boardAsignadasPorMi(desde = desde, hasta = hasta).string().trim()
        if (raw.isEmpty()) return emptyList()
        val moshi = com.squareup.moshi.Moshi.Builder()
            .add(com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory())
            .build()
        val listType = com.squareup.moshi.Types.newParameterizedType(
            List::class.java,
            BoardAsignadaPorMiDto::class.java,
        )
        if (raw.startsWith("[")) {
            return runCatching { moshi.adapter<List<BoardAsignadaPorMiDto>>(listType).fromJson(raw) }
                .getOrNull()
                .orEmpty()
        }
        val wrapperType = com.squareup.moshi.Types.newParameterizedType(
            Map::class.java,
            String::class.java,
            listType,
        )
        val wrapper = runCatching {
            moshi.adapter<Map<String, List<BoardAsignadaPorMiDto>>>(wrapperType).fromJson(raw)
        }.getOrNull()
        return wrapper?.get("items") ?: wrapper?.get("actividades") ?: emptyList()
    }

    // ── Evidencias del equipo ───────────────────────────────────────────────

    suspend fun teamEvidence(activityId: Long): TeamEvidenceResponseDto = api.teamEvidence(activityId)

    suspend fun reviewTeamEvidence(
        activityId: Long,
        userId: Long,
        request: RevisarEvidenciaRequest,
    ): TeamEvidenceResponseDto = api.reviewTeamEvidence(activityId, userId, request)

    // ── Captura de quien ejecuta ────────────────────────────────────────────

    /**
     * El flujo no existe hasta la foto de entrada: la API contesta 404
     * «Evidencias no encontradas». Eso no es un error, es el paso 1.
     */
    suspend fun evidenceFlowOrNull(activityId: Long): EvidenceFlowDto? = try {
        api.evidenceFlow(activityId)
    } catch (e: HttpException) {
        if (e.code() == 404) null else throw e
    }

    /** @param justificacionOrden por qué empezó esta y no la de más prioridad (contrato B). */
    suspend fun entryPhoto(
        activityId: Long,
        photoUrl: String,
        lat: Double?,
        lng: Double?,
        justificacionOrden: String? = null,
        mockLocation: Boolean? = null,
    ): EvidenceFlowDto = api.entryPhoto(
        activityId,
        ActivityEvidencePhotoStepRequest(
            photoUrl = photoUrl,
            latitude = lat,
            longitude = lng,
            justificacionOrden = justificacionOrden?.trim()?.takeIf { it.isNotEmpty() },
            mockLocation = mockLocation,
        ),
    )

    suspend fun evidencePhotos(
        activityId: Long,
        photoUrls: List<String>,
        photoGeo: List<EvidencePhotoGeoRequest?>,
    ): EvidenceFlowDto = api.evidencePhotos(activityId, EvidencePhotosWithGeoRequest(photoUrls, photoGeo))

    /**
     * Una foto de evidencia libre, en cuanto se toma (no cierra el paso). Mismo espíritu que
     * [campoFoto]: se manda de inmediato, así nada se pierde si sale de la pantalla antes de
     * tocar «enviar». `evidencePhotos` sigue siendo el envío final.
     */
    suspend fun addEvidencePhotoDraft(
        activityId: Long,
        photoUrl: String,
        lat: Double? = null,
        lng: Double? = null,
        capturedAt: String? = null,
    ): EvidenceFlowDto = api.addEvidencePhotoDraft(
        activityId,
        EvidencePhotoDraftRequest(
            photoUrl = photoUrl,
            photoGeo = if (lat != null && lng != null) EvidencePhotoGeoRequest(lat, lng, capturedAt.orEmpty()) else null,
        ),
    )

    /** Quita una foto de evidencia libre por índice (borrador antes de enviar, o edición posterior). */
    suspend fun removeEvidencePhoto(activityId: Long, index: Int): EvidenceFlowDto =
        api.removeEvidencePhoto(activityId, index)

    /**
     * Evidencia por campos: una foto de un campo en un momento
     * (`ANTES | EN_PROGRESO | DESPUES`). La imagen viaja como data URL en
     * `photoUrl`, igual que la foto de entrada.
     *
     * @return la lista COMPLETA de campos que devuelve el API, o `null` si sin
     *   conexión la petición quedó en la cola (el interceptor responde 202
     *   `{"queued":true}`).
     */
    suspend fun campoFoto(
        activityId: Long,
        campoId: Long,
        momento: String,
        photoUrl: String,
        lat: Double? = null,
        lng: Double? = null,
        capturedAt: String? = null,
    ): List<EvidenceCampoDto>? {
        val body = api.evidenceCampoFoto(
            activityId,
            campoId,
            EvidenceCampoFotoRequest(
                momento = momento,
                photoUrl = photoUrl,
                latitude = lat,
                longitude = lng,
                capturedAt = capturedAt?.trim()?.takeIf { it.isNotEmpty() },
            ),
        )
        return EvidenceCamposJson.lista(body.use { it.string() })
    }

    suspend fun quitarCampoFoto(activityId: Long, campoId: Long, momento: String) =
        api.quitarCampoFoto(activityId, campoId, mx.nexara.mobile.nativeapp.data.api.QuitarCampoFotoRequest(momento))

    suspend fun serviceSheetPdf(activityId: Long, pdfDataUrl: String): EvidenceFlowDto =
        api.serviceSheetPdf(activityId, ActivityEvidencePdfStepRequest(pdfDataUrl))

    suspend fun formatosActividad() = api.formatosActividad()

    suspend fun aplicarFormato(id: Long, datos: mx.nexara.mobile.nativeapp.data.api.AplicarFormatoRequest) =
        api.aplicarFormato(id, datos)

    /** Medir nunca estorba: si falla, no pasa nada. */
    suspend fun registrarTiempo(datos: mx.nexara.mobile.nativeapp.data.api.ProcesoTiempoRequest) {
        runCatching { api.registrarTiempo(datos) }
    }

    suspend fun salesClientsTodos() = api.salesClientsTodos()

    suspend fun provisionServiceClient(id: Long): Long? = api.provisionServiceClient(id).serviceClient?.id

    suspend fun volverPaso(activityId: Long, paso: String) = api.volverPaso(activityId, mapOf("paso" to paso))

    suspend fun serviceSheetData(activityId: Long, form: Map<String, Any>): EvidenceFlowDto =
        api.serviceSheetData(activityId, form)

    suspend fun exitPhoto(
        activityId: Long,
        photoUrl: String,
        lat: Double?,
        lng: Double?,
        mockLocation: Boolean? = null,
    ): EvidenceFlowDto =
        api.exitPhoto(
            activityId,
            ActivityEvidencePhotoStepRequest(
                photoUrl = photoUrl,
                latitude = lat,
                longitude = lng,
                mockLocation = mockLocation,
            ),
        )

    suspend fun resubmit(activityId: Long, step: String, data: Any): EvidenceFlowDto =
        api.resubmit(activityId, EvidenceResubmitRequest(step = step, data = data))

    /** Punto de inicio, recorrido y salidas de zona de quien ejecuta la actividad. */
    suspend fun geocerca(activityId: Long): GeocercaDto = api.geocerca(activityId)

    suspend fun justificarZona(activityId: Long, alertId: Long, motivo: String, fotoBase64: String?): GeocercaAlertaDto =
        api.justificarZona(activityId, alertId, JustificarZonaRequest(motivo = motivo, fotoBase64 = fotoBase64))

    /** [notaObjecion] null = aceptar; con texto = objetar con esa nota. */
    suspend fun revisarZona(activityId: Long, alertId: Long, notaObjecion: String?): GeocercaAlertaDto =
        api.revisarZona(
            activityId,
            alertId,
            mx.nexara.mobile.nativeapp.data.api.RevisarZonaRequest(
                decision = if (notaObjecion == null) "aceptar" else "objetar",
                nota = notaObjecion?.trim(),
            ),
        )
}
