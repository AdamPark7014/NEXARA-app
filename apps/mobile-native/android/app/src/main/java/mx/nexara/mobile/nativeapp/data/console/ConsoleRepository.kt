package mx.nexara.mobile.nativeapp.data.console

import android.content.Context
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.toRequestBody
import mx.nexara.mobile.nativeapp.access.PlatformAccounts
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ActivityAccionesDto
import mx.nexara.mobile.nativeapp.data.api.ActivityMaterialesDto
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.AttendanceCurrentDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceJustificacionDto
import mx.nexara.mobile.nativeapp.data.api.CancelActivityRequest
import mx.nexara.mobile.nativeapp.data.api.DecirTiempoRequest
import mx.nexara.mobile.nativeapp.data.api.ConsoleApi
import mx.nexara.mobile.nativeapp.data.api.CorreccionBitacoraDto
import mx.nexara.mobile.nativeapp.data.api.CorreccionPermisosDto
import mx.nexara.mobile.nativeapp.data.api.CorregirChecadaRequest
import mx.nexara.mobile.nativeapp.data.api.DeshacerSalidaDeRequest
import mx.nexara.mobile.nativeapp.data.api.JustificarFaltaRequest
import mx.nexara.mobile.nativeapp.data.api.NoCumplidaRequest
import mx.nexara.mobile.nativeapp.data.api.QuitarEntradaRequest
import mx.nexara.mobile.nativeapp.data.api.ReassignActivityRequest
import mx.nexara.mobile.nativeapp.data.api.RegistroAsistidoRequest
import mx.nexara.mobile.nativeapp.data.api.ReprogramarActividadRequest

class ConsoleRepository(context: Context) {
    private companion object {
        /** Con qué token contestó 403 `gps/team`, y con qué error. */
        @Volatile
        var gpsNegado: Pair<String?, retrofit2.HttpException>? = null
    }

    private val authRepo = AuthRepository(context)
    private val api: ConsoleApi = ApiClient.authed(
        tokenProvider = { authRepo.token() },
        companyIdProvider = { authRepo.companyId() },
    ).create(ConsoleApi::class.java)
    private val textMedia = "text/plain".toMediaType()

    suspend fun activitiesFetch(scope: String? = null) = api.getActivities(scope = scope)

    /** Candado: ¿pide barrera de entrada al abrir la app? */
    suspend fun estadoJornada() = api.getEstadoJornada()

    suspend fun activityFeed(limit: Int = 40): List<Map<String, Any?>> {
        val raw = api.getActivityFeedRaw(limit).string().trim()
        if (!raw.startsWith("{")) return emptyList()
        val obj = org.json.JSONObject(raw)
        val arr = obj.optJSONArray("items") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { idx ->
            val item = arr.opt(idx)
            if (item is org.json.JSONObject) jsonObjectToMap(item) else null
        }
    }

    suspend fun activityById(id: Long) = api.getActivity(id)

    suspend fun activityTimelineEvents(activityId: Long): List<Map<String, Any?>> {
        val raw = api.getActivityTimeline(activityId).string().trim()
        if (!raw.startsWith("{")) return emptyList()
        val obj = org.json.JSONObject(raw)
        val arr = obj.optJSONArray("events") ?: return emptyList()
        return (0 until arr.length()).mapNotNull { idx ->
            val item = arr.opt(idx)
            if (item is org.json.JSONObject) jsonObjectToMap(item) else null
        }
    }

    /**
     * Material del almacén que consumió la actividad y su costo. El API responde
     * `{ movimientos, costoTotal }`: leerlo como arreglo daba siempre vacío.
     */
    suspend fun activityMaterials(activityId: Long): ActivityMaterialesDto = api.getActivityMaterials(activityId)

    suspend fun activityTeam(activityId: Long): List<Map<String, Any?>> =
        parseJsonArray(api.getActivityTeam(activityId).string())

    suspend fun activityReassignments(activityId: Long): List<Map<String, Any?>> =
        parseJsonArray(api.getActivityReassignments(activityId).string())

    /** Qué puede hacer un superior: cancelar y a quién puede reemplazar. */
    suspend fun activityActions(activityId: Long): ActivityAccionesDto = api.getActivityActions(activityId)

    suspend fun decirTiempo(activityId: Long, minutos: Int) {
        api.decirTiempo(activityId, DecirTiempoRequest(minutos)).close()
    }

    suspend fun cancelActivity(activityId: Long, motivo: String) {
        api.cancelActivity(activityId, CancelActivityRequest(motivo.trim())).close()
    }

    /** «Pasar a otro compañero»: [deUsuarioId] la deja y [aUsuarioId] continúa donde se quedó. */
    suspend fun reassignActivity(activityId: Long, deUsuarioId: Long, aUsuarioId: Long, motivo: String) {
        api.reassignActivity(
            activityId,
            ReassignActivityRequest(aUsuarioId = aUsuarioId, deUsuarioId = deUsuarioId, motivo = motivo.trim()),
        ).close()
    }

    /** «Registrar incumplimiento»: [causa] es la clave del catálogo (SIN_ENTREGA, MATERIAL…). */
    suspend fun registrarNoCumplida(activityId: Long, causa: String, observaciones: String) {
        api.registrarNoCumplida(activityId, NoCumplidaRequest(causa.trim(), observaciones.trim())).close()
    }

    /** Reabre una «No cumplida»: [fechaIso] es el nuevo inicio en ISO-8601. */
    suspend fun reprogramarNoCumplida(activityId: Long, fechaIso: String, motivo: String) {
        api.reprogramarActividad(activityId, ReprogramarActividadRequest(fechaIso, motivo.trim())).close()
    }

    private fun parseJsonArray(raw: String): List<Map<String, Any?>> {
        val trimmed = raw.trim()
        if (!trimmed.startsWith("[")) return emptyList()
        val arr = org.json.JSONArray(trimmed)
        return (0 until arr.length()).mapNotNull { idx ->
            val item = arr.opt(idx)
            if (item is org.json.JSONObject) jsonObjectToMap(item) else null
        }
    }

    private fun parseJsonObject(raw: String): Map<String, Any?> {
        val trimmed = raw.trim()
        if (!trimmed.startsWith("{")) return emptyMap()
        return jsonObjectToMap(org.json.JSONObject(trimmed))
    }

    private fun jsonObjectToMap(obj: org.json.JSONObject): Map<String, Any?> =
        obj.keys().asSequence().associateWith { key -> jsonValue(obj.get(key)) }

    private fun jsonValue(value: Any?): Any? = when (value) {
        null, org.json.JSONObject.NULL -> null
        is org.json.JSONObject -> value.keys().asSequence().associateWith { jsonValue(value.get(it)) }
        is org.json.JSONArray -> (0 until value.length()).map { jsonValue(value.get(it)) }
        else -> value
    }

    suspend fun updateActivity(
        id: Long,
        estatus: String? = null,
        prioridad: String? = null,
        descripcion: String? = null,
        indicaciones: String? = null,
        fechaInicio: String? = null,
        fechaEntregaEsperada: String? = null,
        fechaFinalizacion: String? = null,
    ) = api.patchActivity(
        id = id,
        body = mx.nexara.mobile.nativeapp.data.api.UpdateActivityRequest(
            estatus = estatus,
            prioridad = prioridad,
            descripcion = descripcion,
            indicaciones = indicaciones,
            fechaInicio = fechaInicio,
            fechaEntregaEsperada = fechaEntregaEsperada,
            fechaFinalizacion = fechaFinalizacion,
        ),
    )

    suspend fun executeActivity(
        id: Long,
        estatus: String? = null,
        fechaInicio: String? = null,
        fechaFinalizacion: String? = null,
    ) = api.patchActivityExecute(
        id = id,
        body = mx.nexara.mobile.nativeapp.data.api.ExecuteActivityRequest(
            estatus = estatus,
            fechaInicio = fechaInicio,
            fechaFinalizacion = fechaFinalizacion,
        ),
    )

    suspend fun activityIncidents(activityId: Long) = api.getActivityIncidents(activityId)

    suspend fun addActivityIncident(
        activityId: Long,
        tipo: String,
        descripcion: String,
        severidad: String? = null,
        accionTomada: String? = null,
        horasPerdidas: Double? = null,
    ) = api.addActivityIncident(
        activityId = activityId,
        body = mx.nexara.mobile.nativeapp.data.api.AddActivityIncidentRequest(
            tipo = tipo,
            severidad = severidad,
            descripcion = descripcion,
            accionTomada = accionTomada,
            horasPerdidas = horasPerdidas,
        ),
    )

    suspend fun resolveActivityIncident(
        activityId: Long,
        incidentId: Long,
        accionTomada: String? = null,
    ) = api.resolveActivityIncident(
        activityId = activityId,
        incidentId = incidentId,
        body = mx.nexara.mobile.nativeapp.data.api.ResolveActivityIncidentRequest(accionTomada = accionTomada),
    )

    suspend fun reopenActivityIncident(activityId: Long, incidentId: Long) =
        api.reopenActivityIncident(activityId = activityId, incidentId = incidentId)

    suspend fun activityRecommendations(activityId: Long) = api.getActivityRecommendations(activityId)

    suspend fun addActivityRecommendation(
        activityId: Long,
        tipo: String,
        descripcion: String,
        prioridad: String? = null,
        costoEstimado: Double? = null,
    ) = api.addActivityRecommendation(
        activityId = activityId,
        body = mx.nexara.mobile.nativeapp.data.api.AddActivityRecommendationRequest(
            tipo = tipo,
            prioridad = prioridad,
            descripcion = descripcion,
            costoEstimado = costoEstimado,
        ),
    )

    suspend fun updateActivityRecommendation(
        activityId: Long,
        recommendationId: Long,
        estado: String? = null,
        prioridad: String? = null,
        cotizacionId: Long? = null,
        costoEstimado: Double? = null,
    ) = api.updateActivityRecommendation(
        activityId = activityId,
        recommendationId = recommendationId,
        body = mx.nexara.mobile.nativeapp.data.api.UpdateActivityRecommendationRequest(
            estado = estado,
            prioridad = prioridad,
            cotizacionId = cotizacionId,
            costoEstimado = costoEstimado,
        ),
    )

    /** Safety net: Christian/Adam/Claudia/cuenta demo no deben aparecer como responsable asignable. */
    suspend fun usersFetch(preferAssignable: Boolean = true): List<mx.nexara.mobile.nativeapp.data.api.VisibleUserDto> {
        val users = if (!preferAssignable) {
            api.getUsers()
        } else {
            try {
                api.getAssignableUsers()
            } catch (_: Exception) {
                api.getUsers()
            }
        }
        return users.filter { !PlatformAccounts.isNonEmployeeEmail(it.email) }
    }

    /**
     * @param scope `subtree` para ver solo el organigrama propio. La web solo lo
     * omite para el dueño de la plataforma y el super admin; sin él cualquier
     * `attendance.manage` recibía la asistencia de toda la empresa.
     *
     * Safety net: filtra del resultado a Christian/Adam/Claudia/cuenta demo —
     * no son empleados y no deben verse como "sin checada".
     */
    suspend fun attendanceRange(
        from: String,
        to: String,
        tryHierarchyFirst: Boolean = true,
        scope: String? = null,
    ): mx.nexara.mobile.nativeapp.data.api.AttendanceRangeDto {
        val raw = if (tryHierarchyFirst) {
            try {
                api.getAttendanceHierarchyRange(from = from, to = to, scope = scope)
            } catch (_: Exception) {
                api.getAttendanceRange(from = from, to = to)
            }
        } else {
            api.getAttendanceRange(from = from, to = to)
        }
        return raw.copy(users = raw.users?.filter { !PlatformAccounts.isNonEmployeeEmail(it.email) })
    }

    /** `null` sin jornada abierta: el servidor contesta un cuerpo vacío, y eso no es «sin conexión». */
    suspend fun attendanceCurrent(): AttendanceCurrentDto? = try {
        api.getAttendanceCurrent()
    } catch (_: java.io.EOFException) {
        null
    }

    /** Checadas propias del día (`yyyy-MM-dd`); null = hoy. */
    suspend fun attendanceHistory(date: String? = null) = api.getAttendanceHistory(date = date)

    /** Mi semana (`attendance/range`, sin jerarquía): los días y minutos de quien pregunta, para la gráfica de «Tu semana». */
    suspend fun attendanceRangeMia(from: String, to: String) = api.getAttendanceRange(from = from, to = to)

    /** Faltas justificadas propias en el rango (`attendance/range`, sin jerarquía). */
    suspend fun myAttendanceJustifications(from: String, to: String): List<AttendanceJustificacionDto> =
        api.getAttendanceRange(from = from, to = to).justificaciones.orEmpty()

    /** Solo Christian: el día queda «Falta justificada · motivo». */
    suspend fun justificarFalta(userId: Long, fecha: String, motivo: String) {
        api.justificarFalta(JustificarFaltaRequest(userId = userId, fecha = fecha, motivo = motivo.trim())).close()
    }

    suspend fun quitarJustificacion(id: Long) = api.quitarJustificacion(id).close()

    /** [ok] null = otra vez sin revisar. */
    suspend fun marcarUniforme(attendanceId: Long, ok: Boolean?) =
        api.marcarUniforme(attendanceId, "{\"ok\":$ok}".toRequestBody("application/json".toMediaType())).close()

    /**
     * Checada (contrato A): la hora que vale es la del servidor, así que ya no
     * se manda `timestamp`. `capturedAt` viaja como referencia y solo se usa
     * cuando la checada salió de la cola sin conexión — ahí es la cola quien
     * agrega `offline: true` (ver `OfflineQueueBody`), nunca esta llamada.
     *
     * @param ubicacionFalla por qué no hay coordenadas (`UbicacionFalla`); se descarta
     * si sí las hay, para que el servidor nunca reciba las dos cosas.
     */
    suspend fun attendanceCheckIn(
        type: String,
        lat: Double? = null,
        lng: Double? = null,
        accuracyM: Float? = null,
        mockLocation: Boolean = false,
        fixAgeMs: Long? = null,
        ubicacionFalla: String? = null,
        confirmada: Boolean = false,
        photoBase64: String,
        capturedAt: String = java.time.Instant.now().toString(),
    ) =
        api.postAttendance(
            mx.nexara.mobile.nativeapp.data.api.AttendanceRegisterRequest(
                type = type,
                capturedAt = capturedAt,
                latitude = lat,
                longitude = lng,
                accuracyM = accuracyM?.takeIf { it.isFinite() && it >= 0f }?.toDouble(),
                mockLocation = mockLocation,
                fixAgeMs = fixAgeMs?.takeIf { it >= 0L },
                ubicacionFalla = ubicacionFalla?.takeIf { lat == null || lng == null },
                confirmada = confirmada.takeIf { it },
                photoBase64 = photoBase64,
            )
        )

    // ── Correcciones de asistencia (jefes, dirección y RH; Adam, 20-12-2026) ─────────────────
    // Todo va solo en línea: `OfflineHttpInterceptor` no encola estas rutas.

    /** Qué correcciones puede hacer quien pregunta; la app enseña solo esos botones. */
    suspend fun correccionPermisos(): CorreccionPermisosDto = api.getCorreccionPermisos()

    /** «Cambios de este día» de una persona (`fecha` = `AAAA-MM-DD`). */
    suspend fun correccionBitacora(userId: Long, fecha: String): List<CorreccionBitacoraDto> =
        api.getCorreccionBitacora(userId = userId, fecha = fecha)

    /** Poner la entrada o salida que faltó; [timestampIso] en ISO-8601. */
    suspend fun registrarChecadaAsistida(userId: Long, type: String, timestampIso: String, motivo: String) {
        api.registroAsistido(RegistroAsistidoRequest(userId = userId, type = type, timestamp = timestampIso, motivo = motivo.trim())).close()
    }

    /** Cambiar la hora de una checada. */
    suspend fun corregirChecada(attendanceId: Long, timestampIso: String, motivo: String) {
        api.corregirChecada(attendanceId, CorregirChecadaRequest(timestamp = timestampIso, motivo = motivo.trim())).close()
    }

    /** Deshacer la salida de hoy de alguien de su equipo. */
    suspend fun deshacerSalidaDe(attendanceId: Long, motivo: String) {
        api.deshacerSalidaDe(attendanceId, DeshacerSalidaDeRequest(motivo.trim())).close()
    }

    /** Quitar una entrada mal puesta; [conSalida] solo tras confirmar que también se quita su salida. */
    suspend fun quitarEntrada(attendanceId: Long, motivo: String, conSalida: Boolean) {
        api.quitarEntrada(attendanceId, QuitarEntradaRequest(motivo = motivo.trim(), conSalida = conSalida.takeIf { it })).close()
    }

    suspend fun riesgoSalida() = api.getRiesgoSalida()

    suspend fun deshacerSalida() = api.postDeshacerSalida()

    suspend fun gpsMe() = api.getGpsMe()

    /**
     * Un 403 no cambia durante la sesión: se recuerda y no se vuelve a pedir en cada refresco del Inicio (en el
     * recorrido por perfil salían decenas de negativas por persona). Otra sesión trae otro token y sí pregunta.
     */
    suspend fun gpsTeam(): List<mx.nexara.mobile.nativeapp.data.api.GpsLocationDto> {
        val token = authRepo.token()
        gpsNegado?.let { (de, error) -> if (de == token) throw error }
        return try {
            api.getGpsTeam()
        } catch (e: retrofit2.HttpException) {
            if (e.code() == 403) gpsNegado = token to e
            throw e
        }
    }

    suspend fun gpsTrajectory(date: String? = null, userId: Long? = null) =
        api.getGpsTrajectory(date = date, userId = userId)

    /**
     * @param mockLocation el punto viene de una app de GPS falso. Se manda igual: el
     * servidor lo guarda marcado en vez de tirarlo, para que el recorrido no tenga huecos
     * que nadie sepa leer.
     */
    suspend fun gpsPost(
        lat: Double,
        lng: Double,
        speedKmh: Double?,
        activityId: Long? = null,
        mockLocation: Boolean? = null,
        /** Hora en que se midió (un punto que se reenvía tras volver la sesión); null = ahora. */
        enMs: Long? = null,
    ) =
        api.postGpsLocation(
            mx.nexara.mobile.nativeapp.data.api.PostGpsLocationRequest(
                latitud = lat,
                longitud = lng,
                velocidadKmh = speedKmh,
                ultimaActualizacion = (enMs?.let { java.time.Instant.ofEpochMilli(it) } ?: java.time.Instant.now()).toString(),
                actividadId = activityId,
                mockLocation = mockLocation,
            )
        )

    suspend fun gpsUpdateConsent(enabled: Boolean) =
        api.patchGpsConsent(mx.nexara.mobile.nativeapp.data.api.GpsConsentRequest(enabled = enabled))

    /**
     * Estado de la ubicación del teléfono en la jornada (`EstadoUbicacion`). Va por el
     * cliente normal: lleva la identidad del equipo y, sin red, se queda en la cola.
     */
    suspend fun gpsEstado(estado: String) =
        api.postEstadoUbicacion(mx.nexara.mobile.nativeapp.data.api.EstadoUbicacionRequest(estado = estado))

    suspend fun myProfile() = api.getMyProfile()

    suspend fun updateMyProfile(body: mx.nexara.mobile.nativeapp.data.api.UpdateUserProfileBody) =
        api.updateMyProfile(body)

}
