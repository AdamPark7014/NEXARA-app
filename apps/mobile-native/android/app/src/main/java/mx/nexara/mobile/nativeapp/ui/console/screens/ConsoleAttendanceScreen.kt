package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import android.app.Application
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirRules
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import androidx.compose.foundation.layout.Row
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.GpsFixed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.SessionUser
import mx.nexara.mobile.nativeapp.data.offline.ChecadaEnCola
import mx.nexara.mobile.nativeapp.data.offline.NexaraOffline
import mx.nexara.mobile.nativeapp.data.api.AttendanceCorreccionDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceCurrentDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceEventDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceJustificacionDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceRangeUserDto
import mx.nexara.mobile.nativeapp.data.api.ComidaMiDiaDto
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.RiesgoSalidaDto
import mx.nexara.mobile.nativeapp.data.api.attendanceCoord
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ComidasRepository
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.ui.common.ImageDataUrl
import mx.nexara.mobile.nativeapp.ui.common.LocationPermissionBanner
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.common.rememberAsegurarUbicacion
import mx.nexara.mobile.nativeapp.ui.common.rememberCameraCapture
import mx.nexara.mobile.nativeapp.ui.console.activities.ActividadesTiraDeCifras
import mx.nexara.mobile.nativeapp.ui.console.guardias.GuardiasRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioMapaRules
import mx.nexara.mobile.nativeapp.ui.console.inicio.TerminarJornadaHoja
import mx.nexara.mobile.nativeapp.ui.console.inicio.TerminarJornadaRules
import mx.nexara.mobile.nativeapp.ui.console.util.ContactoRules
import mx.nexara.mobile.nativeapp.ui.console.util.NxPersonaAcciones
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamilia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlyph
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPullToRefreshBox
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRefreshErrorBanner
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.icon
import mx.nexara.mobile.nativeapp.ui.enterprise.nxEstadoPantalla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.tinta
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl
import mx.nexara.mobile.nativeapp.util.DeviceLocation
import mx.nexara.mobile.nativeapp.util.JornadaGps
import mx.nexara.mobile.nativeapp.ui.enterprise.NxHojaCuando

/*
 * Asistencias — espejo de apps/web/app/(panels)/erp/asistencias/page.tsx.
 *
 * Tres pestañas sobre un mismo día: equipo, comidas y trayectoria.
 *
 * La pantalla sigue el contrato de `.ai/DISENO-FINANZAS.md`: una tira de cifras
 * en lugar de tarjetas KPI, el estado como punto y palabra, una sola barra de
 * filtros, un botón primario (checar) y ninguna caja dentro de otra. La lista
 * del equipo es densa —una fila por persona, separadas por una línea— y el
 * detalle de cada quien se abre al tocarla, para que quepan diez personas en
 * una pantalla en vez de dos.
 */

// ── Estado ───────────────────────────────────────────────────────────────────

enum class AttendanceEstado(val etiqueta: String, val familia: NxFamilia) {
    PRESENTE("En jornada", NxFamilia.VERDE),
    COMPLETO("Completó", NxFamilia.AZUL),
    /** Sin checada, pero quien dirige la justificó: ni ausente ni asistió. */
    JUSTIFICADA(FaltasJustificadas.ETIQUETA, NxFamilia.MORADO),
    AUSENTE("Sin entrada", NxFamilia.GRIS),
}

/** Color de texto del estado en el tema vigente. */
@Composable
fun AttendanceEstado.tono(): Color = NxTheme.colors.tinta(familia)

data class AttendancePersona(
    val userId: Long,
    val nombre: String,
    val subtitulo: String,
    val estado: AttendanceEstado,
    /** Foto de la persona; sin ella, sus iniciales sobre su color. */
    val avatarUrl: String? = null,
    val entradaIso: String?,
    val salidaIso: String?,
    val fotoEntrada: String?,
    val fotoSalida: String?,
    val mapaEntrada: String?,
    val mapaSalida: String?,
    /** Justificación de ese día («Falta justificada · motivo»). */
    val justificacion: AttendanceJustificacionDto? = null,
    /** Contrato A: «Sin conexión», «Revisar: motivo», «Fuera de sitio · N m», «Cierre automático», «Corregida». */
    val avisosEntrada: List<AttendanceBadge> = emptyList(),
    val avisosSalida: List<AttendanceBadge> = emptyList(),
    /** Correcciones de sus checadas del día (antes → después, con motivo). */
    val correcciones: List<AttendanceCorreccionDto> = emptyList(),
    /** Sin checada pero con actividad en curso (pizarra). */
    val trabajandoSinEntrada: Boolean = false,
    /** Minutos tarde de su entrada; `null` = a tiempo o no se le mide. */
    val minutosTarde: Int? = null,
    /** Para «Llamar» (tanda 2 de «funciones que faltan»); `null` si no tiene o no se puede ver. */
    val telefono: String? = null,
    /** Id de la última entrada y salida del día: con ellos «Corregir» cambia la hora, quita o deshace (20-12-2026). */
    val entradaId: Long? = null,
    val salidaId: Long? = null,
    /** Uniforme en la foto de entrada: sí, no o sin revisar (null). */
    val uniformeOk: Boolean? = null,
    /** Solo el departamento (la línea de la lista); [subtitulo] trae puesto y departamento. */
    val departamento: String = "",
)

data class AttendanceUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val error: String? = null,
    val checkInLoading: Boolean = false,
    val checkInMessage: String? = null,
    val checkInError: Boolean = false,
    /** 422 «ubicación simulada»: se muestra en un diálogo, no como una línea más. */
    val checkInBloqueo: String? = null,
    val fecha: String = hoyIso(),
    val current: AttendanceCurrentDto? = null,
    val misChecadas: List<AttendanceEventDto> = emptyList(),
    /** El día que sí se leyó en [misChecadas]; sin eso no se dice «aún no registras tu entrada». */
    val miDiaLeido: String? = null,
    val errorMio: String? = null,
    /** «entrada» o «salida» de hoy que espera señal en el teléfono ([ChecadaEnCola]): no se ofrece otra. */
    val checadaEnCola: String? = null,
    val personas: List<AttendancePersona> = emptyList(),
    val gpsActivo: Boolean = false,
    val equipoGps: List<GpsLocationDto> = emptyList(),
    val trayecto: List<GpsLocationDto> = emptyList(),
    val trayectoCargando: Boolean = false,
    /** Mi falta justificada del día que se ve (si no checé entrada). */
    val miJustificacion: AttendanceJustificacionDto? = null,
    /** «Tu semana» (A1 «Obra»): lunes a domingo con lo trabajado; vacío si el API no contestó. */
    val semana: List<AsistenciaPremiumRules.DiaSemana> = emptyList(),
    /** Mi comida de hoy («Te toca de 15:00 a 16:00» o la que ya registré); null si no se sabe. */
    val miComida: ComidaMiDiaDto? = null,
    /** Cuántos del equipo están comiendo ahora; null si no se sabe. */
    val enComida: Int? = null,
) {
    val entradaEnCola: Boolean get() = checadaEnCola == "entrada" && misChecadas.none { it.type.equals("entrada", true) }
    val salidaEnCola: Boolean get() = checadaEnCola == "salida" && current?.isOpen == true
    val presentes: Int get() = personas.count { it.estado == AttendanceEstado.PRESENTE }
    val completos: Int get() = personas.count { it.estado == AttendanceEstado.COMPLETO }
    val ausentes: Int get() = personas.count { it.estado == AttendanceEstado.AUSENTE }
}

// ── Fechas y formato ─────────────────────────────────────────────────────────

private val ISO_FECHA: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE

/** Hoy en México (no en la zona del teléfono): `AAAA-MM-DD`. */
fun hoyIso(): String = NxFormat.hoyMexico().format(ISO_FECHA)

/** Tolera `...Z`, con offset y sin él: el API mezcla las tres formas. */
internal fun parseInstante(iso: String?): Instant? {
    val value = iso?.trim().orEmpty()
    if (value.isEmpty()) return null
    return runCatching { Instant.parse(value) }
        .recoverCatching { java.time.OffsetDateTime.parse(value).toInstant() }
        .recoverCatching {
            java.time.LocalDateTime.parse(value).atZone(NxFormat.ZONA_MEXICO).toInstant()
        }
        .getOrNull()
}

/** `16:42` (24 h, hora de México): la que va en la fila y en el detalle; sin segundos. */
private fun fmtHora(iso: String?): String = AttendanceUx.hora(parseInstante(iso))

/** `16:42`: la misma de [fmtHora], para quien la pide desde fuera (Inicio). */
internal fun fmtHoraCorta(iso: String?): String = fmtHora(iso)

internal fun transcurridoMs(inicioIso: String?, finIso: String?, ahoraMs: Long): Long {
    val inicio = parseInstante(inicioIso)?.toEpochMilli() ?: return 0
    val fin = parseInstante(finIso)?.toEpochMilli() ?: ahoraMs
    return (fin - inicio).coerceAtLeast(0)
}

private fun mapaUrl(lat: Double?, lng: Double?): String? {
    if (lat == null || lng == null) return null
    return "https://www.google.com/maps?q=${"%.6f".format(lat)},${"%.6f".format(lng)}"
}

private fun ultimaPorTipo(
    eventos: List<AttendanceEventDto>?,
    tipo: String,
): AttendanceEventDto? =
    eventos?.filter { it.type.equals(tipo, ignoreCase = true) }?.maxByOrNull { it.timestamp }

// ── Mapeo (espejo de `mapped` en la web) ─────────────────────────────────────

internal fun mapPersonas(
    usuarios: List<AttendanceRangeUserDto>,
    fecha: String,
    yoId: Long?,
): List<AttendancePersona> = usuarios
    .map { raw ->
        val entrada = ultimaPorTipo(raw.attendances, "entrada")
        val salida = ultimaPorTipo(raw.attendances, "salida")
        val dia = raw.days?.firstOrNull { it.date == fecha || it.date.startsWith(fecha) }
        val justificacion = FaltasJustificadas.delDia(raw.justificaciones, fecha)
        val estado = when {
            dia?.isOpen == true -> AttendanceEstado.PRESENTE
            entrada != null && salida != null -> AttendanceEstado.COMPLETO
            entrada != null -> AttendanceEstado.PRESENTE
            justificacion != null -> AttendanceEstado.JUSTIFICADA
            else -> AttendanceEstado.AUSENTE
        }
        val fotoEntrada = raw.attendances
            ?.lastOrNull { it.type.equals("entrada", true) && !it.photoUrl.isNullOrBlank() }?.photoUrl
        val fotoSalida = raw.attendances
            ?.lastOrNull { it.type.equals("salida", true) && !it.photoUrl.isNullOrBlank() }?.photoUrl
        AttendancePersona(
            userId = raw.userId,
            nombre = raw.userName?.trim()?.takeIf { it.isNotEmpty() }
                ?: raw.email?.takeIf { it.isNotBlank() }
                ?: "Usuario #${raw.userId}",
            avatarUrl = raw.avatarUrl?.trim()?.takeIf { it.isNotEmpty() },
            telefono = raw.telefono?.trim()?.takeIf { it.isNotEmpty() },
            // Solo el puesto: el área ya va en la línea de la fila.
            subtitulo = raw.roleName?.trim().orEmpty(),
            departamento = raw.department?.trim().orEmpty(),
            estado = estado,
            minutosTarde = raw.minutosTarde,
            entradaIso = entrada?.timestamp,
            salidaIso = salida?.timestamp,
            entradaId = entrada?.id,
            salidaId = salida?.id,
            uniformeOk = entrada?.uniformeOk,
            fotoEntrada = fotoEntrada,
            fotoSalida = fotoSalida,
            mapaEntrada = mapaUrl(
                attendanceCoord(entrada?.entryLatitude),
                attendanceCoord(entrada?.entryLongitude),
            ),
            mapaSalida = mapaUrl(
                attendanceCoord(salida?.exitLatitude),
                attendanceCoord(salida?.exitLongitude),
            ),
            justificacion = justificacion.takeIf { estado == AttendanceEstado.JUSTIFICADA },
            avisosEntrada = AttendanceBadges.de(entrada),
            avisosSalida = AttendanceBadges.de(salida),
            correcciones = raw.attendances.orEmpty().flatMap { it.correcciones.orEmpty() },
        )
    }
    .sortedWith(
        compareBy<AttendancePersona> { if (yoId != null && it.userId == yoId) 0 else 1 }
            .thenBy { it.estado.ordinal }
            .thenBy { it.nombre.lowercase() },
    )

// ── ViewModel ────────────────────────────────────────────────────────────────

class ConsoleAttendanceViewModel(app: Application) : AndroidViewModel(app) {
    private val repo = ConsoleRepository(app.applicationContext)
    private val comidas = ComidasRepository(app.applicationContext)
    private val sesion: SessionUser? = AuthRepository(app.applicationContext).loadSession()

    val viewMode: AttendanceViewMode = attendanceViewMode(sesion)
    val puedeVerTrayectoria: Boolean = attendanceCanSeeTrajectory(sesion)
    /** «Mi recorrido» solo a quien checa y manda su GPS; dirección ve el equipo, no se rastrea (Adam, 17-12). */
    val puedeVerMiRecorrido: Boolean = puedeVerTrayectoria && viewMode.canRegisterSelf &&
        !mx.nexara.mobile.nativeapp.access.PlatformAccounts.isNonEmployeeEmail(sesion?.email)
    /** «Justificar falta»: Christian y RH. */
    val puedeJustificar: Boolean = FaltasJustificadas.puedeJustificar(sesion?.email, sesion?.roleKey)
    private val scope: String? = attendanceScopeParam(sesion)

    private val _state = MutableStateFlow(AttendanceUiState())
    val state: StateFlow<AttendanceUiState> = _state

    /** La checada que esperaba señal ya salió (o se rechazó): se vuelve a leer el día. */
    private val alCambiarLaCola: () -> Unit = {
        if (_state.value.checadaEnCola != null &&
            ChecadaEnCola.de(NexaraOffline.colaSiHay()?.load().orEmpty(), hoyIso()) == null
        ) {
            refresh(initial = false)
        }
    }

    init {
        NexaraOffline.colaSiHay()?.addListener(alCambiarLaCola)
        refresh(initial = true)
        reanudarGpsSiJornadaAbierta()
    }

    override fun onCleared() {
        NexaraOffline.colaSiHay()?.removeListener(alCambiarLaCola)
        super.onCleared()
    }

    fun setFecha(fecha: String) {
        if (fecha == _state.value.fecha) return
        _state.update { it.copy(fecha = fecha) }
        refresh(initial = true)
    }

    fun clearMessage() = _state.update { it.copy(checkInMessage = null) }

    /** La cámara entregó una foto que no se pudo leer: no se mandó nada y hay que decirlo. */
    fun fotoIlegible() = _state.update { it.copy(checkInMessage = "No se pudo leer la foto. Tómala otra vez.", checkInError = true) }

    fun clearBloqueo() = _state.update { it.copy(checkInBloqueo = null) }

    fun refresh(initial: Boolean = true) {
        val fecha = _state.value.fecha
        _state.update {
            it.copy(
                isLoading = initial && it.personas.isEmpty() && it.current == null,
                isRefreshing = !initial,
                error = if (initial) null else it.error,
            )
        }
        viewModelScope.launch {
            var fallo: String? = null
            // Un fallo deja lo que ya se sabía de ese día: con mala señal, a quien está en jornada no se le ofrece «Registrar entrada».
            val antes = _state.value.takeIf { it.miDiaLeido == fecha }
            val leidaJornada = runCatching { withContext(Dispatchers.IO) { repo.attendanceCurrent() } }
            val leidasChecadas = runCatching { withContext(Dispatchers.IO) { repo.attendanceHistory(fecha) } }
            val falloMio = leidaJornada.exceptionOrNull() ?: leidasChecadas.exceptionOrNull()
            if (falloMio is CancellationException) throw falloMio
            val current = if (leidaJornada.isSuccess) leidaJornada.getOrNull() else antes?.current
            val historial = leidasChecadas.getOrNull() ?: antes?.misChecadas.orEmpty()
            // Sin entrada ese día puede haber una falta justificada: solo entonces se pregunta.
            val miJustificacion = if (
                viewMode.canRegisterSelf && historial.none { it.type.equals("entrada", true) }
            ) {
                runCatching {
                    withContext(Dispatchers.IO) { repo.myAttendanceJustifications(from = fecha, to = fecha) }
                }.onFailure { if (it is CancellationException) throw it }
                    .getOrNull()
                    ?.let { FaltasJustificadas.delDia(it, fecha) }
            } else {
                null
            }

            var personas = if (viewMode.canManageTeam) {
                try {
                    val rango = withContext(Dispatchers.IO) {
                        repo.attendanceRange(from = fecha, to = fecha, scope = scope)
                    }
                    mapPersonas(rango.users.orEmpty(), fecha, sesion?.id)
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    fallo = e.toUserMessage("No se pudo cargar el equipo")
                    emptyList()
                }
            } else {
                emptyList()
            }
            if (personas.isNotEmpty()) {
                val idsSinEntrada = runCatching {
                    withContext(Dispatchers.IO) {
                        val board = mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository(getApplication()).board(desde = fecha, hasta = fecha)
                        TrabajandoSinEntrada.ids(
                            board.users.orEmpty().map { u ->
                                TrabajandoSinEntrada.BoardHint(
                                    id = u.id,
                                    entradaHoyAt = u.entradaHoyAt,
                                    currentActivity = u.currentActivity,
                                    openActivities = u.openActivities,
                                    status = u.status,
                                )
                            },
                        )
                    }
                }.getOrDefault(emptySet())
                if (idsSinEntrada.isNotEmpty()) {
                    personas = personas.map { p ->
                        p.copy(
                            trabajandoSinEntrada = TrabajandoSinEntrada.etiqueta(
                                p.userId,
                                p.estado == AttendanceEstado.AUSENTE,
                                idsSinEntrada,
                            ) != null,
                        )
                    }
                }
            }

            val enCola = withContext(Dispatchers.IO) { ChecadaEnCola.de(NexaraOffline.colaSiHay()?.load().orEmpty(), hoyIso()) }
            _state.update {
                it.copy(
                    isLoading = false,
                    isRefreshing = false,
                    current = current,
                    misChecadas = historial,
                    miDiaLeido = if (falloMio == null) fecha else it.miDiaLeido,
                    errorMio = falloMio?.toUserMessage("No se pudo leer tu jornada"),
                    checadaEnCola = enCola,
                    personas = personas,
                    error = fallo,
                    gpsActivo = JornadaGps.isRunning(),
                    miJustificacion = miJustificacion,
                )
            }
        }
    }

    /**
     * Solo Christian: marca el día (el que se está viendo) como «Falta justificada».
     * Lanza el error del servidor para que el diálogo lo muestre; al guardar, recarga.
     */
    suspend fun justificarFalta(userId: Long, motivo: String) {
        val fecha = _state.value.fecha
        withContext(Dispatchers.IO) {
            repo.justificarFalta(userId = userId, fecha = fecha, motivo = FaltasJustificadas.motivoLimpio(motivo))
        }
        refresh(initial = false)
    }

    /** El día vuelve a «Sin entrada». Lanza el error del servidor para que el diálogo lo muestre. */
    suspend fun quitarJustificacion(id: Long) {
        withContext(Dispatchers.IO) { repo.quitarJustificacion(id) }
        refresh(initial = false)
    }

    /** Uniforme de la foto de entrada; [ok] null lo deja sin revisar. */
    suspend fun marcarUniforme(entradaId: Long, ok: Boolean?) {
        withContext(Dispatchers.IO) { repo.marcarUniforme(entradaId, ok) }
        refresh(initial = false)
    }

    fun cargarTrayectoria() {
        if (!puedeVerTrayectoria) return
        val fecha = _state.value.fecha
        _state.update { it.copy(trayectoCargando = true, error = null) }
        viewModelScope.launch {
            var fallo: String? = null
            val equipo = runCatching { withContext(Dispatchers.IO) { repo.gpsTeam() } }
                .onFailure { if (it is CancellationException) throw it }
                .getOrDefault(emptyList())
            val puntos = try {
                withContext(Dispatchers.IO) { repo.gpsTrajectory(date = fecha) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                fallo = e.toUserMessage("No se pudo cargar trayectoria")
                emptyList()
            }
            _state.update {
                it.copy(trayectoCargando = false, equipoGps = equipo, trayecto = puntos, error = fallo)
            }
        }
    }

    /** Una semana mía de lunes a domingo (`attendance/range`); null si no se pudo leer. */
    suspend fun leerSemana(lunes: LocalDate): List<AsistenciaPremiumRules.DiaSemana>? {
        val yo = sesion?.id ?: return null
        val hoy = NxFormat.hoyMexico()
        val hasta = minOf(lunes.plusDays(6), hoy)
        return try {
            val rango = withContext(Dispatchers.IO) { repo.attendanceRangeMia(lunes.toString(), hasta.toString()) }
            val mio = rango.users.orEmpty().firstOrNull { it.userId == yo }
            AsistenciaPremiumRules.semana(
                dias = mio?.days.orEmpty(),
                hoy = hoy,
                lunes = lunes,
                checadas = mio?.attendances.orEmpty(),
                justificadas = (mio?.justificaciones ?: rango.justificaciones).orEmpty().mapNotNull { it.fecha?.take(10) }.toSet(),
            )
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            null
        }
    }

    /** «Esta semana» y mi comida de hoy (solo quien checa). Si el API no contesta, esas filas no inventan nada. */
    fun cargarSemana() {
        if (!viewMode.canRegisterSelf) return
        viewModelScope.launch {
            leerSemana(AsistenciaPremiumRules.lunesDe(NxFormat.hoyMexico()))?.let { dias -> _state.update { it.copy(semana = dias) } }
        }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { comidas.miDia() } }
                .onFailure { if (it is CancellationException) throw it }
                .onSuccess { dia -> _state.update { it.copy(miComida = dia) } }
        }
    }

    /** La cifra «en comida» del equipo, solo hoy; sin respuesta la tira dice «ya salieron». */
    fun cargarComidasDelEquipo() {
        if (!viewMode.canManageTeam) return
        if (_state.value.fecha != hoyIso()) {
            _state.update { it.copy(enComida = null) }
            return
        }
        viewModelScope.launch {
            runCatching { withContext(Dispatchers.IO) { comidas.equipo(null).resumen?.enComida } }
                .onFailure { if (it is CancellationException) throw it }
                .onSuccess { n -> _state.update { it.copy(enComida = n) } }
        }
    }

    /**
     * Registra la checada y, en la entrada, enciende el GPS de jornada: consent
     * en el API + servicio en primer plano. En la salida se apagan los dos.
     */
    fun checkIn(type: String, photoBase64: String, confirmada: Boolean = false) {
        _state.update { it.copy(checkInLoading = true, checkInMessage = null) }
        viewModelScope.launch {
            try {
                // Balanceada y, si sale vacía, GPS fino; sin coordenadas, el motivo.
                val lectura = withContext(Dispatchers.IO) {
                    DeviceLocation.lecturaParaChecada(getApplication())
                }
                val coords = lectura.coords
                val res = withContext(Dispatchers.IO) {
                    repo.attendanceCheckIn(
                        type,
                        lat = coords?.lat,
                        lng = coords?.lng,
                        accuracyM = coords?.accuracyM,
                        // Se manda aunque sea true: el servidor la rechaza y avisa a sus jefes.
                        mockLocation = coords?.mock == true,
                        // De cuándo es la medición: el servidor no acepta una posición
                        // guardada de hace media hora como si fuera de ahora.
                        fixAgeMs = coords?.fixAgeMs,
                        // Para que sus jefes lean «Sin ubicación: …» y no un hueco sin motivo.
                        ubicacionFalla = lectura.falla.takeIf { coords == null },
                        confirmada = confirmada,
                        photoBase64 = photoBase64,
                    )
                }
                val gpsNota = if (type == "entrada") encenderGps(checadaConUbicacion = coords != null) else apagarGps()
                val base = TerminarJornadaRules.mensajeChecada(type, res)
                val geo = AttendanceCheckIn.notaGps(
                    hayCoords = coords != null,
                    accuracyM = coords?.accuracyM,
                    mock = coords?.mock == true,
                    falla = lectura.falla,
                )
                val aviso = AttendanceBadges.deRegistro(res)
                    .takeIf { it.isNotEmpty() }
                    ?.joinToString(" · ") { it.texto }
                    ?.let { " · $it" }
                    .orEmpty()
                _state.update {
                    it.copy(
                        checkInLoading = false,
                        checkInMessage = base + geo + gpsNota + aviso,
                        checkInError = false,
                        checkInBloqueo = null,
                        gpsActivo = JornadaGps.isRunning(),
                    )
                }
                refresh(initial = false)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                val mensaje = e.toUserMessage("Error al registrar")
                val code = (e as? retrofit2.HttpException)?.code()
                // Ubicación simulada, posición vieja, viaje imposible o intento desde fuera
                // de la app: son cuatro rechazos distintos, pero para quien está parado en
                // la puerta todos significan «no se registró». Van al mismo diálogo.
                val rechazada = AttendanceCheckIn.esRechazoDelServidor(code, mensaje)
                _state.update {
                    it.copy(
                        checkInLoading = false,
                        // Un rechazo del servidor se ve en un diálogo, no en una línea gris.
                        checkInMessage = if (rechazada) null else mensaje,
                        checkInError = !rechazada,
                        checkInBloqueo = if (rechazada) {
                            mensaje.takeIf { m -> m.isNotBlank() } ?: AttendanceCheckIn.MOCK_MENSAJE
                        } else {
                            null
                        },
                    )
                }
            }
        }
    }

    /** Qué se detiene si sale ahora; null si no se pudo leer (sin señal, por ejemplo). */
    suspend fun riesgoSalida(): RiesgoSalidaDto? = try {
        withContext(Dispatchers.IO) { repo.riesgoSalida() }
    } catch (e: CancellationException) {
        throw e
    } catch (_: Exception) {
        null
    }

    /** Dentro de los 10 minutos: la jornada vuelve a quedar abierta y el rastreo se reenciende. */
    fun deshacerSalida() {
        _state.update { it.copy(checkInLoading = true, checkInMessage = null) }
        viewModelScope.launch {
            try {
                val res = withContext(Dispatchers.IO) { repo.deshacerSalida() }
                val gpsNota = encenderGps(checadaConUbicacion = false)
                _state.update {
                    it.copy(
                        checkInLoading = false,
                        checkInMessage = TerminarJornadaRules.mensajeDeshecha(res.noCumplidasRegresadas) + gpsNota,
                        checkInError = false,
                        gpsActivo = JornadaGps.isRunning(),
                    )
                }
                refresh(initial = false)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.update {
                    it.copy(
                        checkInLoading = false,
                        checkInMessage = e.toUserMessage("No se pudo deshacer tu salida"),
                        checkInError = true,
                    )
                }
            }
        }
    }

    /**
     * @param checadaConUbicacion la checada llevó coordenadas: el servidor ya guardó ese punto en
     * el recorrido, así que el siguiente sale a los 30 min y no a los segundos.
     */
    private suspend fun encenderGps(checadaConUbicacion: Boolean): String {
        val app = getApplication<Application>()
        if (!JornadaGps.canTrack(app)) return " · sin permiso de ubicación: no se comparte el trayecto"
        runCatching { withContext(Dispatchers.IO) { repo.gpsUpdateConsent(true) } }
        if (checadaConUbicacion) JornadaGps.marcarPuntoEnviado(app)
        JornadaGps.start(app)
        return " · se toma tu ubicación cada 30 min hasta tu salida"
    }

    private suspend fun apagarGps(): String {
        val app = getApplication<Application>()
        JornadaGps.stop(app)
        runCatching { withContext(Dispatchers.IO) { repo.gpsUpdateConsent(false) } }
        return " · se dejó de compartir tu ubicación"
    }

    /** Si el día quedó abierto y el consentimiento sigue puesto, el rastreo vuelve solo. */
    private fun reanudarGpsSiJornadaAbierta() {
        val app = getApplication<Application>()
        if (!JornadaGps.canTrack(app) || JornadaGps.isRunning()) return
        viewModelScope.launch {
            val abierta = runCatching {
                withContext(Dispatchers.IO) { repo.attendanceCurrent() }
            }.getOrNull()?.isOpen == true
            if (!abierta) return@launch
            val consiente = runCatching {
                withContext(Dispatchers.IO) { repo.gpsMe() }
            }.getOrNull()?.consent == true
            if (!consiente) return@launch
            JornadaGps.start(app)
            _state.update { it.copy(gpsActivo = true) }
        }
    }

    /** «Activar ubicación» de Inicio, con la jornada abierta. `false` = sin permiso: se da en Ajustes. */
    fun activarGpsManual(): Boolean {
        if (!JornadaGps.canTrack(getApplication())) return false
        viewModelScope.launch {
            encenderGps(checadaConUbicacion = false)
            _state.update { it.copy(gpsActivo = JornadaGps.isRunning()) }
        }
        return true
    }

    fun detenerGpsManual() {
        val app = getApplication<Application>()
        viewModelScope.launch {
            apagarGps()
            _state.update { it.copy(gpsActivo = false) }
        }
        JornadaGps.stop(app)
    }
}

// ── Pantalla ─────────────────────────────────────────────────────────────────

private const val TAB_EQUIPO = "equipo"
private const val TAB_MIA = "mia"
private const val TAB_SEMANA = "semana"
private const val TAB_COMIDAS = "comidas"
private const val TAB_TRAYECTORIA = "trayectoria"
private const val TAB_HORARIOS = "horarios"
private const val TAB_GUARDIAS = "guardias"
private const val TAB_FESTIVOS = "festivos"

/** Las cifras de una hora o de una duración van de ancho fijo: no bailan al cambiar. */
private fun TextStyle.cifras(): TextStyle = copy(fontFeatureSettings = "tnum")

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ConsoleAttendanceScreen(
    contentPadding: PaddingValues = PaddingValues(NxMedidas.MargenLateral),
    /** `comidas` abre la pestaña de hora de comida (/erp/asistencias?tab=comidas). */
    initialTab: String? = null,
    /** «Terminar la actividad» de la hoja de salida. */
    onTerminarActividad: ((Long) -> Unit)? = null,
    /** «Ver mis actividades» desde la hoja del motivo cuando la API dice que sí tiene pendientes. */
    onVerActividades: (() -> Unit)? = null,
    /** «Vacaciones y permisos», desde «Hoy» y Horarios. */
    onAusencias: (() -> Unit)? = null,
    /** «Ver qué está haciendo»: el día de esa persona. */
    onVerDia: ((Long) -> Unit)? = null,
) {
    val context = LocalContext.current
    val vm: ConsoleAttendanceViewModel = viewModel()
    val state by vm.state.collectAsState()

    var tab by remember { mutableStateOf(if (initialTab == TAB_COMIDAS) TAB_COMIDAS else TAB_EQUIPO) }
    var verHistorial by remember { mutableStateOf(false) }
    LaunchedEffect(initialTab) {
        if (initialTab == TAB_COMIDAS || initialTab == TAB_EQUIPO) tab = initialTab
    }
    // Desde Inicio («2 sin entrada»): abre en «Equipo»; la lista toma ahí esa cifra.
    LaunchedEffect(Unit) { if (AsistenciaEquipoListas.filtroPedido != null && vm.viewMode.canManageTeam) tab = TAB_EQUIPO }

    // «Equipo» sin nadie a cargo no dice nada: quien también checa abre en «Mía». Se decide una vez, con la primera lectura.
    var pestanaDecidida by rememberSaveable { mutableStateOf(initialTab == TAB_EQUIPO) }
    LaunchedEffect(state.isLoading) {
        if (state.isLoading || pestanaDecidida || state.error != null) return@LaunchedEffect
        pestanaDecidida = true
        val yo = AuthRepository(context).loadSession()?.id
        if (tab == TAB_EQUIPO && vm.viewMode.canManageTeam && vm.viewMode.canRegisterSelf && state.personas.none { it.userId != yo }) tab = TAB_MIA
    }

    val conTrayectoria = vm.puedeVerTrayectoria
    val pestanas = buildList {
        // Lo propio de quien además tiene gente va en «Mía»; quien solo checa lo ve en «Hoy».
        if (vm.viewMode.canManageTeam && vm.viewMode.canRegisterSelf) add(TAB_MIA to "Mía")
        add(TAB_EQUIPO to if (vm.viewMode.canManageTeam) "Equipo" else "Hoy")
        if (!vm.viewMode.canManageTeam && vm.viewMode.canRegisterSelf) add(TAB_SEMANA to "Semana")
        add(TAB_COMIDAS to "Comidas")
        add(TAB_HORARIOS to if (vm.viewMode.canManageTeam) "Horarios" else "Horario")
        // Guardias de fin de semana: quién tiene que venir y si llegó (Adam, 19-12-2026). Solo quien tiene equipo.
        if (vm.viewMode.canManageTeam) add(TAB_GUARDIAS to "Guardias")
        if (vm.viewMode.canManageTeam) add(TAB_FESTIVOS to "Festivos")
        if (conTrayectoria) add(TAB_TRAYECTORIA to "Trayectoria")
    }
    val indice = pestanas.indexOfFirst { it.first == tab }.coerceAtLeast(0)

    // Refresco en vivo: cada 15 s mientras la pestaña está a la vista.
    LaunchedEffect(tab, state.fecha) {
        if (tab != TAB_EQUIPO && tab != TAB_MIA) return@LaunchedEffect
        while (true) {
            delay(15_000)
            vm.refresh(initial = false)
        }
    }
    // …y al volver a la app, sin esperar al siguiente tic.
    val lifecycleOwner = LocalLifecycleOwner.current
    DisposableEffect(lifecycleOwner, tab) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME && (tab == TAB_EQUIPO || tab == TAB_MIA)) vm.refresh(initial = false)
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(tab, state.fecha) {
        if (tab == TAB_TRAYECTORIA) vm.cargarTrayectoria()
    }

    Column(Modifier.fillMaxSize().nxFondoProfundo()) {
        // Los chips son la navegación. El día es siempre hoy: elegir otro es un botón chico junto a ellos y, mientras se vea otro
        // día, el navegador «‹ mar 22 dic ›» va arriba de la lista (igual que iPhone).
        val tieneDia = tab == TAB_MIA || tab == TAB_EQUIPO || tab == TAB_COMIDAS || tab == TAB_TRAYECTORIA
        val esHoyElDia = state.fecha == hoyIso()
        Row(verticalAlignment = Alignment.CenterVertically) {
            NxTabs(
                options = pestanas.map { it.second },
                selectedIndex = indice,
                onSelect = { tab = pestanas[it].first },
                modifier = Modifier.weight(1f).padding(vertical = 2.dp),
            )
            if (tieneDia && esHoyElDia) {
                SelectorFecha(fecha = state.fecha, onFecha = vm::setFecha, soloBoton = true, modifier = Modifier.padding(end = NxMedidas.MargenLateral - 6.dp))
            }
        }
        if (tieneDia && !esHoyElDia) {
            SelectorFecha(
                fecha = state.fecha,
                onFecha = vm::setFecha,
                modifier = Modifier.padding(horizontal = NxMedidas.MargenLateral, vertical = 4.dp),
            )
        }

        when (tab) {
            TAB_SEMANA -> AsistenciaSemanaPanel(
                leer = vm::leerSemana,
                modifier = Modifier.weight(1f).fillMaxWidth(),
            )

            TAB_COMIDAS -> mx.nexara.mobile.nativeapp.ui.console.comidas.ComidasPanel(
                modifier = Modifier.weight(1f).fillMaxWidth(),
                fecha = state.fecha,
            )

            TAB_HORARIOS -> mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosPanel(
                checa = vm.viewMode.canRegisterSelf,
                gestiona = vm.viewMode.canManageTeam,
                onAusencias = onAusencias,
                modifier = Modifier.weight(1f).fillMaxWidth(),
            )

            TAB_GUARDIAS -> mx.nexara.mobile.nativeapp.ui.console.guardias.GuardiasPanel(
                modifier = Modifier.weight(1f).fillMaxWidth(),
            )

            TAB_FESTIVOS -> mx.nexara.mobile.nativeapp.ui.console.festivos.CalendarioFestivosPanel(
                modifier = Modifier.weight(1f).fillMaxWidth(),
            )

            TAB_TRAYECTORIA -> TrayectoriaTab(
                state = state,
                modifier = Modifier.weight(1f).fillMaxWidth(),
                contentPadding = contentPadding,
                conMiRecorrido = vm.puedeVerMiRecorrido,
                onReintentar = vm::cargarTrayectoria,
                onAbrir = { url -> openExternalUrl(context, url) },
            )

            else -> NxPullToRefreshBox(
                isRefreshing = state.isRefreshing,
                onRefresh = { vm.refresh(initial = false) },
                modifier = Modifier.weight(1f).fillMaxWidth(),
            ) {
                EquipoTab(
                    onTerminarActividad = onTerminarActividad,
                    onVerActividades = onVerActividades,
                    vm = vm,
                    state = state,
                    contentPadding = contentPadding,
                    soloLoMio = vm.viewMode.canRegisterSelf && (tab == TAB_MIA || !vm.viewMode.canManageTeam),
                    onComidas = { tab = TAB_COMIDAS },
                    onMia = if (vm.viewMode.canRegisterSelf) ({ tab = TAB_MIA }) else null,
                    onHistorial = { if (pestanas.any { it.first == TAB_SEMANA }) tab = TAB_SEMANA else verHistorial = true },
                    onAusencias = onAusencias,
                    onAbrir = { url -> openExternalUrl(context, url) },
                    onVerDia = onVerDia,
                )
            }
        }
    }

    // Quien manda gente no tiene el chip «Semana»: «Ver historial» lo abre en una hoja.
    if (verHistorial) {
        mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet(
            onDismiss = { verHistorial = false },
            titulo = "Mi historial",
            abrirCompleta = true,
            etiquetaCancelar = "Cerrar",
        ) {
            AsistenciaSemanaPanel(leer = vm::leerSemana, dentroDeHoja = true)
        }
    }

    state.checkInBloqueo?.let { mensaje ->
        ChecadaRechazadaDialog(mensaje = mensaje, onDismiss = vm::clearBloqueo)
    }
}

/**
 * 422 del servidor: la checada no se registró.
 *
 * Puede ser GPS falso, una posición guardada de hace rato, una distancia imposible desde
 * la checada anterior, o un intento desde fuera de la app. Se dice completo y en un
 * diálogo —es lo único que importa en ese momento— con lo que hay que hacer para checar,
 * que no es lo mismo en los cuatro casos.
 */
@Composable
internal fun ChecadaRechazadaDialog(mensaje: String, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        icon = {
            Icon(
                Icons.Outlined.ErrorOutline,
                contentDescription = null,
                tint = NxColors.DangerText,
                modifier = Modifier.size(28.dp),
            )
        },
        title = { Text("No se pudo checar", style = MaterialTheme.typography.titleMedium) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(mensaje, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Text(
                    AttendanceCheckIn.ayudaDelRechazo(mensaje),
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                )
            }
        },
        confirmButton = {
            NxPrimaryButton(text = "Entendido", onClick = onDismiss, modifier = Modifier)
        },
    )
}

// ── Selector de día ──────────────────────────────────────────────────────────

private val DIA_FMT: DateTimeFormatter = DateTimeFormatter.ofPattern("EEEE d 'de' MMMM", Locale.forLanguageTag("es-MX"))

/** «Hoy, jueves 17 de septiembre» · «Lunes 14 de septiembre». */
internal fun etiquetaDia(fecha: String, esHoy: Boolean): String {
    val dia = runCatching { LocalDate.parse(fecha, ISO_FECHA).format(DIA_FMT) }.getOrDefault(fecha)
    return if (esHoy) "Hoy, $dia" else dia.replaceFirstChar { it.uppercase() }
}

/** «Hoy · vie 4 dic» · «jue 3 dic» (con otro año, «sáb 26 sep 2025»): el texto del selector de día, igual que en iOS. */
internal fun etiquetaCorta(fecha: String, esHoy: Boolean): String {
    val dia = runCatching {
        val d = LocalDate.parse(fecha, ISO_FECHA)
        GuardiasRules.diaCorto(d) + if (d.year == NxFormat.hoyMexico().year) "" else " ${d.year}"
    }.getOrDefault(fecha)
    return if (esHoy) "Hoy · $dia" else dia
}

/**
 * El día que se está viendo. Es un control, no una cabecera: un botón secundario de 48 dp de alto
 * (el mismo de toda la app), sin caja ni título repetido (la barra de arriba ya dice «Asistencia»).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SelectorFecha(
    fecha: String,
    onFecha: (String) -> Unit,
    modifier: Modifier = Modifier,
    /** Solo el botón chico del calendario, junto a los chips (mientras se ve hoy). */
    soloBoton: Boolean = false,
) {
    var abierto by remember { mutableStateOf(false) }
    val hoy = remember { NxFormat.hoyMexico() }
    val esHoy = fecha == hoy.format(ISO_FECHA)
    val dia = runCatching { LocalDate.parse(fecha, ISO_FECHA) }.getOrDefault(hoy)

    if (soloBoton) {
        val c = NxTheme.colors
        Box(
            modifier
                .size(NxMedidas.Tactil)
                .clip(CircleShape)
                .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Ver otro día") { abierto = true },
            contentAlignment = Alignment.Center,
        ) {
            Box(
                Modifier.size(NxMedidas.AltoChip).clip(CircleShape).background(c.card)
                    .border(1.dp, c.border, CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.CalendarMonth, contentDescription = "Ver otro día", tint = c.fg2, modifier = Modifier.size(18.dp))
            }
        }
    } else Column(modifier = modifier.fillMaxWidth()) {
        NxPeriodNavigator(
            etiqueta = etiquetaCorta(fecha, esHoy),
            onAnterior = { onFecha(dia.minusDays(1).format(ISO_FECHA)) },
            onSiguiente = { onFecha(dia.plusDays(1).format(ISO_FECHA)) },
            siguienteHabilitado = !esHoy,
            motivoSiguiente = "No hay asistencia del futuro",
            // El día mismo abre el calendario: sin un «Elegir fecha» suelto debajo.
            onEtiqueta = { abierto = true },
        )
        if (!esHoy) {
            TextButton(
                onClick = { onFecha(hoy.format(ISO_FECHA)) },
                modifier = Modifier.align(Alignment.CenterHorizontally).heightIn(min = NxMedidas.Tactil),
            ) {
                Text("Volver a hoy", style = MaterialTheme.typography.labelLarge, color = NxColors.BrandDark)
            }
        }
    }

    if (abierto) {
        // No hay asistencia del futuro: el máximo es hoy, como en la web.
        NxHojaCuando("Elegir día", dia = fecha, hora = null, hasta = hoy, onDismiss = { abierto = false }) { d, _ ->
            abierto = false
            onFecha(d)
        }
    }
}

// ── Pestaña «Equipo del día» ─────────────────────────────────────────────────

/** Esqueleto con la forma real de la pestaña: la tira de cifras, los filtros y una lista de personas. */
@Composable
private fun EsqueletoEquipo(modifier: Modifier = Modifier) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        NxSkeletonBlock(Modifier.fillMaxWidth(), height = 104.dp, cornerRadius = 16.dp)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            repeat(3) { NxSkeletonBlock(Modifier.width(96.dp), height = NxMedidas.AltoChip, cornerRadius = 18.dp) }
        }
        NxCard(contentPadding = PaddingValues(0.dp)) {
            repeat(5) { i ->
                if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    NxSkeletonBlock(Modifier.size(40.dp), height = 40.dp, cornerRadius = 20.dp)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        NxSkeletonBlock(Modifier.fillMaxWidth(0.55f), height = 14.dp)
                        NxSkeletonBlock(Modifier.fillMaxWidth(0.8f), height = 12.dp)
                    }
                }
            }
        }
    }
}

@Composable
private fun EquipoTab(
    onTerminarActividad: ((Long) -> Unit)?,
    onVerActividades: (() -> Unit)? = null,
    vm: ConsoleAttendanceViewModel,
    state: AttendanceUiState,
    contentPadding: PaddingValues,
    /** «Mía» / «Hoy»: solo lo propio, sin la lista del equipo. */
    soloLoMio: Boolean,
    onComidas: () -> Unit,
    /** null = quien no checa. */
    onMia: (() -> Unit)?,
    onHistorial: () -> Unit,
    onAusencias: (() -> Unit)?,
    onAbrir: (String) -> Unit,
    onVerDia: ((Long) -> Unit)?,
) {
    val esHoy = state.fecha == hoyIso()
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val yoId = remember(contexto) { AuthRepository(contexto).loadSession()?.id }
    var ahoraMs by remember { mutableLongStateOf(NxReloj.ahoraMs()) }
    /** Persona a la que Christian le está justificando la falta. */
    var justificando by remember { mutableStateOf<AttendancePersona?>(null) }
    var quitandoFalta by remember { mutableStateOf<AttendancePersona?>(null) }
    /** Fila abierta: el detalle se ve a petición, para que la lista siga siendo lista. */
    var expandida by rememberSaveable { mutableStateOf<Long?>(null) }
    // «Corregir» (poner/cambiar/deshacer/quitar una checada): qué puede hacer quien mira lo dice la API; la hoja la abre cada fila.
    val correcciones: CorreccionAsistenciaViewModel = viewModel()
    val permisosCorreccion by correcciones.permisos.collectAsState()
    val bitacorasDelDia by correcciones.bitacoras.collectAsState()
    val versionCorreccion by correcciones.version.collectAsState()
    var corrigiendoId by remember { mutableStateOf<Long?>(null) }
    LaunchedEffect(state.personas) { correcciones.cargarPermisos() }
    /** Cifra tocada de la tira ([AsistenciaEquipoListas]); null = todos. */
    var filtro by rememberSaveable { mutableStateOf<String?>(null) }
    // La cifra tocada en Inicio: se toma una vez, al abrir la lista del equipo.
    LaunchedEffect(soloLoMio) { if (!soloLoMio) AsistenciaEquipoListas.tomarFiltroPedido()?.let { filtro = it } }
    /** Secciones que ya se pidieron completas («Ver los N»). */
    var completas by remember { mutableStateOf(emptySet<String>()) }
    // «Esta semana» y mi comida: se vuelven a pedir al registrar.
    LaunchedEffect(soloLoMio, state.misChecadas.size) { if (soloLoMio) vm.cargarSemana() }
    LaunchedEffect(soloLoMio, state.fecha) { if (!soloLoMio) vm.cargarComidasDelEquipo() }
    LaunchedEffect(expandida, state.fecha, versionCorreccion) {
        expandida?.let { correcciones.cargarBitacora(it, state.fecha) }
    }
    val hayJornadaAbierta = AttendanceUx.hayJornadaAbierta(state.personas, state.current?.isOpen == true)
    // Sin segundos en pantalla: basta un tic cada 30 s para que «2 h 30 min» no se quede viejo.
    LaunchedEffect(hayJornadaAbierta) {
        while (hayJornadaAbierta) {
            ahoraMs = NxReloj.ahoraMs()
            delay(30_000)
        }
    }
    // Solo quien puede, en un día sin entrada que no sea futuro.
    fun puedeJustificarseA(p: AttendancePersona): Boolean = p.estado == AttendanceEstado.AUSENTE && FaltasJustificadas.ofrecerJustificar(
        puede = vm.puedeJustificar,
        hayEntrada = p.entradaIso != null,
        yaJustificada = p.justificacion != null,
        fecha = state.fecha,
        hoy = hoyIso(),
    )
    val motivos by androidx.compose.runtime.produceState(emptyList<mx.nexara.mobile.nativeapp.data.api.MotivoAvisoDto>(), vm.viewMode.canManageTeam, state.personas) {
        if (vm.viewMode.canManageTeam) {
            try {
                value = mx.nexara.mobile.nativeapp.data.console.MotivosAvisoRepository(contexto).porDecidir()
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                // Sin respuesta se queda lo que ya había.
            }
        }
    }
    val estadoEquipo = nxEstadoPantalla(
        cargando = state.isLoading,
        error = state.error,
        hayDatos = state.personas.isNotEmpty(),
    )

    // En tableta hay lugar para todos: «Ver los 9» escondía a tres con media pantalla libre.
    val enTableta = mx.nexara.mobile.nativeapp.ui.enterprise.nxVentanaDeEscritorio()
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = contentPadding,
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        // En «Equipo» lo propio solo aparece mientras falta la entrada (o quedó abierta la de otro día); lo demás vive en «Mía».
        val abierta = state.current?.isOpen == true
        val hayEntrada = state.misChecadas.any { it.type.equals("entrada", true) }
        val abiertaDeOtroDia = abierta && !hayEntrada
        val faltaMiEntrada = esHoy && !abierta && !hayEntrada && state.miJustificacion == null && !state.isLoading
        if (vm.viewMode.canRegisterSelf && (soloLoMio || (esHoy && (abiertaDeOtroDia || faltaMiEntrada)))) {
            item(key = "mi-jornada") {
                // El permiso va con la tarjeta: como renglón propio, ya concedido, dejaba un hueco doble bajo la fecha.
                Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
                    LocationPermissionBanner(
                        message = "La asistencia registra tu GPS al marcar entrada o salida.",
                        requestOnAppear = true,
                    )
                    MiJornadaCard(
                        vm = vm,
                        state = state,
                        esHoy = esHoy,
                        ahoraMs = ahoraMs,
                        onComidas = onComidas,
                        onTerminarActividad = onTerminarActividad,
                        onVerActividades = onVerActividades,
                    )
                }
            }
        }
        if (soloLoMio) {
            val corregir: @Composable (Boolean) -> Unit = { comoFila ->
                CorregirBoton(
                    modulo = ModuloCorreccion.ASISTENCIA,
                    registro = hoyIso(),
                    dias = CorregirRules.dias(hoyIso()),
                    etiqueta = "Corregir mi jornada",
                    comoFila = comoFila,
                    onHecho = { vm.refresh() },
                )
            }
            if (state.errorMio != null && state.miDiaLeido != state.fecha) {
                // Sin haber leído el día no se enseñan renglones en blanco como si no hubiera nada.
                item(key = "corregir-jornada") { corregir(false) }
            } else if (esHoy && state.miJustificacion == null && !abiertaDeOtroDia) {
                item(key = "hoy") {
                    AsistenciaListaHoy(
                        filas = AsistenciaEquipoListas.filasHoy(
                            entrada = parseInstante(state.misChecadas.filter { it.type.equals("entrada", true) }.maxOfOrNull { it.timestamp } ?: state.current?.lastEntryAt?.takeIf { abierta }),
                            comida = state.miComida,
                            salida = parseInstante(state.misChecadas.filter { it.type.equals("salida", true) }.maxOfOrNull { it.timestamp }).takeIf { !abierta },
                            ahora = Instant.ofEpochMilli(ahoraMs),
                        ),
                        gpsActivo = state.gpsActivo,
                        onDetenerGps = vm::detenerGpsManual,
                        clave = state.misChecadas.size,
                        corregir = {
                            corregir(true)
                            if (onAusencias != null) FilaPedirPermiso(onAusencias)
                        },
                    )
                }
                if (state.semana.isNotEmpty()) item(key = "mi-semana") { HistorialSemanaCard(state.semana, onHistorial = onHistorial) }
            } else {
                item(key = "corregir-jornada") { corregir(false) }
            }
            item(key = "pie") { Spacer(Modifier.height(NxMedidas.EntreSecciones)) }
            return@LazyColumn
        }

        if (vm.viewMode.canManageTeam && esHoy) {
            // Sin motivos por decidir no hay renglón: vacío dejaba un hueco doble bajo la fecha.
            if (motivos.isNotEmpty()) item(key = "motivos-equipo") { MotivosEquipoCard(motivos) }
        }

        if (!vm.viewMode.canManageTeam) {
            item {
                NxEmptyState(
                    icon = NxGlyph.ATTENDANCE.icon,
                    title = "Vista de equipo",
                    subtitle = "Disponible para dirección, RRHH y coordinadores.",
                )
            }
            item { Spacer(Modifier.height(NxMedidas.EntreSecciones)) }
            return@LazyColumn
        }

        // Carga, error, vacío y contenido: cuatro caminos que no se cruzan.
        when (estadoEquipo) {
            NxEstadoPantalla.CARGANDO -> item { EsqueletoEquipo() }
            NxEstadoPantalla.ERROR -> item { NxErrorState(message = state.error, onRetry = { vm.refresh() }) }
            NxEstadoPantalla.VACIO -> item {
                NxEmptyState(
                    icon = NxGlyph.ATTENDANCE.icon,
                    title = "Sin registros de asistencia",
                    subtitle = "Nadie a tu cargo tiene registros ${etiquetaDia(state.fecha, esHoy).replaceFirstChar { it.lowercase() }}.",
                    actionLabel = "Actualizar",
                    onAction = { vm.refresh() },
                )
            }
            NxEstadoPantalla.CONTENIDO -> {
                // La recarga falló pero ya hay datos: se avisa sin borrarlos.
                if (state.error != null) {
                    item { NxRefreshErrorBanner(message = state.error, onRetry = { vm.refresh() }) }
                }
                // Las cifras y la gente en listas por estado (maqueta v4). Sin contarme: lo mío vive en «Mía».
                val equipo = state.personas.filter { it.userId != yoId }
                if (equipo.isEmpty()) {
                    // Sin nadie a cargo no hay cifras: «Toca otra vez la cifra» no decía nada.
                    item(key = "sin-equipo") {
                        NxEmptyState(
                            icon = NxGlyph.ATTENDANCE.icon,
                            title = "Nadie en tu equipo",
                            subtitle = "No hay personas a tu cargo para ${etiquetaDia(state.fecha, esHoy).replaceFirstChar { it.lowercase() }}.",
                            actionLabel = if (onMia != null) "Ver mi asistencia" else null,
                            onAction = onMia,
                        )
                    }
                    item { Spacer(Modifier.height(NxMedidas.EntreSecciones)) }
                    return@LazyColumn
                }
                val ahora = Instant.ofEpochMilli(ahoraMs)
                val porEstado = AsistenciaEquipoListas.conFiltro(equipo, filtro).groupBy { AsistenciaEquipoListas.seccionDe(it, ahora) }
                item(key = "equipo-cifras") {
                    ActividadesTiraDeCifras(
                        items = AsistenciaEquipoListas.cifras(equipo, enComida = state.enComida),
                        pie = AsistenciaEquipoListas.pieDeCifras(equipo),
                        seleccion = filtro,
                        onSelect = { clave ->
                            if (clave == AsistenciaEquipoListas.EN_COMIDA) onComidas() else filtro = if (filtro == clave) null else clave
                        },
                    )
                }
                val secciones = AsistenciaEquipoListas.secciones(filtro).filter { !porEstado[it].isNullOrEmpty() }
                if (secciones.isEmpty()) {
                    item {
                        NxEmptyState(
                            icon = NxGlyph.ATTENDANCE.icon,
                            title = if (filtro == AsistenciaEquipoListas.SIN_ENTRADA) "Todos con entrada" else "Nadie por aquí",
                            subtitle = "Toca otra vez la cifra para ver a todos.",
                            actionLabel = "Ver a todos",
                            onAction = { filtro = null },
                        )
                    }
                }
                secciones.forEach { sec ->
                    val gente = porEstado[sec].orEmpty()
                    val todas = filtro != null || enTableta || sec.name in completas || gente.size <= AsistenciaEquipoListas.LIMITE
                    item(key = "seccion-${sec.name}") {
                        NxSeccionMaqueta(
                            titulo = sec.titulo,
                            accion = if (todas) null else "Ver los ${gente.size}",
                            onAccion = { completas = completas + sec.name },
                        ) {
                            NxGrupo(vidrio = true) {
                                val parte: @Composable (AttendancePersona, Boolean) -> Unit = { persona, soloDetalle ->
                                val hayCorreccion = CorreccionAsistenciaRules.opciones(
                                    permisosCorreccion, persona, correcciones.yoId, correcciones.sobreMi, state.fecha, hoyIso(),
                                ).isNotEmpty()
                                PersonaRow(
                                    persona = persona,
                                    ahora = ahora,
                                    esHoy = esHoy,
                                    expandida = expandida == persona.userId,
                                    conCabeza = !soloDetalle,
                                    conDetalle = soloDetalle,
                                    onToggle = {
                                        expandida = if (expandida == persona.userId) null else persona.userId
                                    },
                                    onAbrir = onAbrir,
                                    yoId = yoId,
                                    // Solo Christian, en un día sin entrada que no sea futuro.
                                    onJustificar = if (puedeJustificarseA(persona)) ({ justificando = persona }) else null,
                                    onQuitarJustificacion = if (vm.puedeJustificar && persona.justificacion?.id != null) {
                                        { quitandoFalta = persona }
                                    } else {
                                        null
                                    },
                                    uniforme = persona.entradaId?.takeIf { persona.userId != yoId }?.let { entradaId ->
                                        { UniformeControl(persona.uniformeOk, entradaId) { ok -> vm.marcarUniforme(entradaId, ok) } }
                                    },
                                    onCorregir = if (hayCorreccion) ({ corrigiendoId = persona.userId }) else null,
                                    onVerDia = onVerDia?.let { ver -> { ver(persona.userId) } },
                                    bitacoraDia = if (expandida == persona.userId) {
                                        {
                                            CorreccionBitacoraDia(
                                                estado = bitacorasDelDia[CorreccionAsistenciaViewModel.clave(persona.userId, state.fecha)],
                                                onReintentar = { correcciones.cargarBitacora(persona.userId, state.fecha) },
                                            )
                                        }
                                    } else {
                                        null
                                    },
                                )
                                }
                                mx.nexara.mobile.nativeapp.ui.enterprise.NxParejas(
                                    if (todas) gente else gente.take(AsistenciaEquipoListas.LIMITE),
                                    abierta = { it.userId == expandida },
                                    separador = { HorizontalDivider(color = NxUi.BorderSubtle) },
                                    debajo = { parte(it, true) },
                                ) { parte(it, false) }
                            }
                        }
                    }
                }
            }
        }

        item { Spacer(Modifier.height(NxMedidas.EntreSecciones)) }
    }

    corrigiendoId?.let { id ->
        val persona = state.personas.firstOrNull { it.userId == id }
        if (persona != null) {
            CorreccionAsistenciaHoja(
                persona = persona,
                opciones = CorreccionAsistenciaRules.opciones(
                    permisosCorreccion, persona, correcciones.yoId, correcciones.sobreMi, state.fecha, hoyIso(),
                ),
                fecha = state.fecha,
                vm = correcciones,
                onCerrar = { corrigiendoId = null },
                onListo = {
                    corrigiendoId = null
                    vm.refresh(initial = false)
                },
            )
        }
    }

    quitandoFalta?.let { persona ->
        QuitarJustificacionDialog(
            nombre = persona.nombre,
            dia = etiquetaDia(state.fecha, esHoy),
            onDismiss = { quitandoFalta = null },
            onConfirm = {
                persona.justificacion?.id?.let { vm.quitarJustificacion(it) }
                quitandoFalta = null
            },
        )
    }

    justificando?.let { persona ->
        JustificarFaltaDialog(
            nombre = persona.nombre,
            dia = etiquetaDia(state.fecha, esHoy),
            onDismiss = { justificando = null },
            onConfirm = { motivo ->
                vm.justificarFalta(persona.userId, motivo)
                justificando = null
            },
        )
    }
}

@Composable
private fun JustificarFaltaDialog(
    nombre: String,
    dia: String,
    onDismiss: () -> Unit,
    onConfirm: suspend (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var motivo by remember { mutableStateOf("") }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val ok = FaltasJustificadas.motivoOk(motivo)
    val min = FaltasJustificadas.MOTIVO_MINIMO

    AlertDialog(
        onDismissRequest = { if (!saving) onDismiss() },
        title = { Text("Justificar falta", style = MaterialTheme.typography.titleMedium) },
        text = {
            Column(
                Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "$nombre · ${dia.replaceFirstChar { it.lowercase() }}. El día quedará como «Falta justificada» " +
                        "con tu motivo; no se crea ninguna checada.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Fg2,
                )
                OutlinedTextField(
                    value = motivo,
                    onValueChange = { motivo = it.take(1000) },
                    label = { Text("Motivo") },
                    placeholder = { Text("Ej. Incapacidad del IMSS por tres días.") },
                    minLines = 3,
                    enabled = !saving,
                    isError = error != null,
                    shape = NxShapes.Field,
                    modifier = Modifier.fillMaxWidth(),
                )
                // La ayuda vive bajo el campo y el error la reemplaza mientras dure (regla 5).
                Text(
                    error ?: "Mínimo $min caracteres: queda en el expediente del día.",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (error != null) NxColors.DangerText else NxColors.Muted,
                )
            }
        },
        confirmButton = {
            NxPrimaryButton(
                text = if (saving) "Guardando…" else "Justificar falta",
                onClick = {
                    scope.launch {
                        saving = true
                        error = null
                        try {
                            onConfirm(motivo)
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            error = e.toUserMessage("No se pudo justificar la falta")
                        } finally {
                            saving = false
                        }
                    }
                },
                enabled = ok && !saving,
                modifier = Modifier,
            )
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !saving, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text("Cancelar", color = NxColors.Fg2)
            }
        },
    )
}

/** «Falta justificada · motivo», con quién la justificó. Sin caja: una línea de color basta. */
@Composable
private fun FaltaJustificadaNota(j: AttendanceJustificacionDto, modifier: Modifier = Modifier) {
    val color = AttendanceEstado.JUSTIFICADA.tono()
    Row(
        modifier = modifier.fillMaxWidth().height(IntrinsicSize.Min),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.width(2.dp).fillMaxHeight().background(color))
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                FaltasJustificadas.texto(j),
                style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                color = color,
            )
            FaltasJustificadas.quien(j)?.let {
                Text(it, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
            }
        }
    }
}

/**
 * Mi jornada: la misma tarjeta que en Inicio (tarjeta con borde, icono del estado, título, un
 * renglón de detalle) y UN solo botón primario, que es lo único que se pulsa. El tiempo transcurrido
 * va sin segundos y en fuente normal con cifras de ancho fijo («Entrada 16:42 · 2 h 30 min»).
 */
@Composable
private fun MiJornadaCard(
    vm: ConsoleAttendanceViewModel,
    state: AttendanceUiState,
    esHoy: Boolean,
    ahoraMs: Long,
    onComidas: () -> Unit,
    onTerminarActividad: ((Long) -> Unit)? = null,
    onVerActividades: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    // Sobrevive a que Android recree la actividad mientras la cámara está abierta.
    var pendiente by rememberSaveable { mutableStateOf<String?>(null) }
    var preguntandoSalida by remember { mutableStateOf(false) }
    val tomarFoto = rememberCameraCapture { foto ->
        val tipo = pendiente ?: return@rememberCameraCapture
        pendiente = null
        val dataUrl = ImageDataUrl.fromCaptured(context, foto)
        if (dataUrl.isNullOrBlank()) {
            vm.fotoIlegible()
            return@rememberCameraCapture
        }
        vm.checkIn(tipo, dataUrl, confirmada = tipo == "salida")
    }

    val asegurarUbicacion = rememberAsegurarUbicacion()

    if (preguntandoSalida) {
        TerminarJornadaHoja(
            vm = vm,
            onTerminarActividad = onTerminarActividad,
            onConfirmar = {
                asegurarUbicacion {
                    pendiente = "salida"
                    tomarFoto()
                }
            },
            onCerrar = { preguntandoSalida = false },
        )
    }

    val abierta = state.current?.isOpen == true
    val hayEntrada = state.misChecadas.any { it.type.equals("entrada", true) }
    val haySalida = state.misChecadas.any { it.type.equals("salida", true) }
    // El API contesta 400 a la segunda entrada del día: aquí se apaga antes.
    val puedeEntrada = esHoy && !hayEntrada && !abierta
    val enCola = state.entradaEnCola || state.salidaEnCola
    val sinLeer = state.errorMio != null && state.miDiaLeido != state.fecha && !abierta && !hayEntrada
    val puedeSalida = esHoy && abierta
    val inicioIso = state.current?.lastEntryAt
        ?: state.misChecadas.filter { it.type.equals("entrada", true) }.maxByOrNull { it.timestamp }?.timestamp
    val salidaIso = state.misChecadas.filter { it.type.equals("salida", true) }.maxByOrNull { it.timestamp }?.timestamp
    val miFalta = state.miJustificacion?.takeIf { !abierta && !hayEntrada }
    val completada = haySalida && hayEntrada && !abierta
    val ahora = Instant.ofEpochMilli(ahoraMs)

    val titulo = when {
        abierta -> "Jornada en curso"
        completada -> "Jornada completada"
        miFalta != null -> FaltasJustificadas.ETIQUETA
        else -> "Sin entrada registrada"
    }
    val detalle = AttendanceUx.detalleMiJornada(
        abierta = abierta,
        inicio = parseInstante(inicioIso),
        fin = parseInstante(salidaIso).takeIf { completada },
        ahora = ahora,
        esHoy = esHoy,
    )
    val colores = NxTheme.colors
    val vencida = abierta && transcurridoMs(inicioIso, null, ahoraMs) >= 24 * 3_600_000L

    // Antes de que conteste el servidor, «Aún no registras tu entrada» sería una suposición.
    if (state.miDiaLeido != state.fecha && state.errorMio == null && !abierta && !hayEntrada && !state.checkInLoading) {
        NxSkeletonBlock(Modifier.fillMaxWidth(), height = 132.dp, cornerRadius = 16.dp)
        return
    }

    NxTarjetaVidrio(contentPadding = PaddingValues(16.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            // Maqueta v4 (igual que iPhone): el dibujo de Asistencia, el estado en verde, la línea grande y una de apoyo. Sin mapa ni anillo.
            when {
                abierta && !vencida -> CabezaDeJornada(
                    estado = "En jornada",
                    titulo = "Desde las ${fmtHora(inicioIso)} · ${NxFormatoCampo.duracionMs(transcurridoMs(inicioIso, null, ahoraMs))}",
                    pie = "Al terminar se guardan tu foto y el lugar",
                )
                completada && esHoy -> CabezaDeJornada(
                    estado = "Jornada completada",
                    titulo = "${fmtHora(inicioIso)} a ${fmtHora(salidaIso)} · ${NxFormatoCampo.duracionMs(transcurridoMs(inicioIso, salidaIso, ahoraMs))}",
                    pie = null,
                )
                sinLeer -> CabezaDeJornada(estado = null, titulo = "No se pudo leer tu jornada", pie = "Si ya registraste tu entrada, no la repitas.")
                puedeEntrada && miFalta == null -> CabezaDeJornada(estado = null, titulo = "Aún no registras tu entrada", pie = "Se guardan tu foto y el lugar")
                else -> CabezaDeJornada(estado = null, titulo = titulo, pie = detalle)
            }

            miFalta?.let { FaltaJustificadaNota(it) }
            if (state.errorMio != null) {
                NxRefreshErrorBanner(message = state.errorMio, onRetry = { vm.refresh(initial = false) })
            }

            // El único botón primario de la pantalla: lo que la persona vino a hacer.
            val siguiente = when {
                puedeEntrada -> "entrada"
                puedeSalida -> "salida"
                else -> null
            }
            if (siguiente == "salida") {
                val comida: @Composable (Modifier) -> Unit = { m ->
                    NxSecondaryButton(text = "Comida", icon = Icons.Outlined.Restaurant, onClick = onComidas, contentColor = colores.fg, modifier = m)
                }
                val terminar: @Composable (Modifier) -> Unit = { m ->
                    NxSecondaryButton(
                        text = ChecadaEnCola.letrero("salida", state.checkInLoading, enCola),
                        onClick = { preguntandoSalida = true },
                        enabled = !enCola,
                        loading = state.checkInLoading,
                        contentColor = colores.dangerText,
                        modifier = m,
                    )
                }
                if (androidx.compose.ui.platform.LocalDensity.current.fontScale >= 1.3f) {
                    comida(Modifier.fillMaxWidth())
                    terminar(Modifier.fillMaxWidth())
                } else {
                    // Mitad y mitad, el mismo par que en Inicio.
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        comida(Modifier.weight(1f))
                        terminar(Modifier.weight(1f))
                    }
                }
            } else if (siguiente != null || state.checkInLoading) {
                NxBotonMarca(
                    text = ChecadaEnCola.letrero("entrada", state.checkInLoading, enCola),
                    onClick = {
                        // Primero permiso y ubicación encendida (diálogo del sistema); luego la foto.
                        asegurarUbicacion {
                            pendiente = siguiente
                            tomarFoto()
                        }
                    },
                    enabled = siguiente != null && !enCola,
                    loading = state.checkInLoading,
                    icon = NxGlyph.ENTRY.icon,
                )
            } else if (esHoy && hayEntrada && !haySalida) {
                Text(
                    "Ya registraste tu entrada de hoy.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }

            TerminarJornadaRules.minutosParaDeshacer(salidaIso, ahoraMs)?.takeIf { esHoy && !abierta }?.let { minutos ->
                NxSecondaryButton(
                    text = "Deshacer mi salida · quedan $minutos min",
                    onClick = { vm.deshacerSalida() },
                    enabled = !state.checkInLoading,
                    modifier = Modifier.fillMaxWidth(),
                )
            }

            state.checkInMessage?.takeIf { it.isNotBlank() }?.let { msg ->
                NxIconText(
                    text = msg,
                    icon = if (state.checkInError) Icons.Outlined.ErrorOutline else NxGlyph.APPROVED.icon,
                    fontSize = 13.sp,
                    color = if (state.checkInError) NxColors.DangerText else NxColors.SuccessText,
                    iconSize = 16.dp,
                )
            }

            // La salida honesta ante los avisos insistentes: dejar el motivo (lo revisa su jefe directo).
            MotivosAvisoRules.avisoDelDia(
                esHoy = esHoy,
                jornadaAbierta = state.current?.isOpen == true,
                hayEntrada = state.misChecadas.any { it.type.equals("entrada", true) },
            )?.let { MotivoAvisoFranja(aviso = it, onVerActividades = onVerActividades) }

            // Hoy las checadas viven en la lista «Hoy»: aquí solo las que traen aviso o corrección. Otro día, todas.
            val aLaVista = state.misChecadas.sortedBy { it.timestamp }
                .filter { !esHoy || AttendanceBadges.de(it).isNotEmpty() || it.correcciones.orEmpty().isNotEmpty() }
            if (aLaVista.isNotEmpty()) {
                HorizontalDivider(color = NxUi.BorderSubtle)
                aLaVista.forEach { ev ->
                    val esEntrada = ev.type.equals("entrada", true)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        // Hoy la hora ya está arriba y en la lista «Hoy»: aquí solo de cuál checada es el aviso (como en iPhone).
                        if (esHoy) {
                            Text(if (esEntrada) "Entrada" else "Salida", style = MaterialTheme.typography.labelMedium, color = colores.fg2)
                        } else mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta(
                            titulo = if (esEntrada) "Entrada" else "Salida",
                            subtitulo = "Registrada a las ${fmtHora(ev.timestamp)}",
                            izquierda = { mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado(if (esEntrada) "asistencia" else "operativo") },
                            derecha = {
                                mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila(
                                    fmtHora(ev.timestamp),
                                    color = if (esEntrada) colores.brandText else colores.fg,
                                )
                            },
                        )
                        val avisos = AttendanceBadges.de(ev)
                        if (avisos.isNotEmpty()) AvisosChecada(avisos)
                        ev.correcciones.orEmpty().forEach { c ->
                            Text(
                                AttendanceBadges.correccionTexto(c),
                                style = MaterialTheme.typography.labelSmall,
                                color = nxTinta(AttendanceBadges.MORADO),
                            )
                        }
                    }
                }
            }
        }
    }
}

/** El dibujo de Asistencia, el estado en verde (si hay), la línea grande y una de apoyo (iPhone `AsistenciaMiDiaView.cabeza`). */
@Composable
private fun CabezaDeJornada(estado: String?, titulo: String, pie: String?) {
    val c = NxTheme.colors
    Row(
        Modifier.fillMaxWidth().semantics(mergeDescendants = true) { },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado("asistencia", lado = 48.dp)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            if (estado != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(7.dp).clip(CircleShape).background(c.success))
                    Text(estado, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, color = c.successText)
                }
            }
            Text(titulo, style = MaterialTheme.typography.titleMedium.copy(fontSize = 19.sp, fontWeight = FontWeight.Bold).cifras(), color = c.fg)
            if (!pie.isNullOrBlank()) Text(pie, fontSize = 13.sp, color = c.muted)
        }
    }
}

/**
 * Una persona del equipo en un renglón: foto con el punto de su estado, nombre, su línea y, a la derecha, sus horas o «Justificar».
 * El estado lo dice la sección. Lo demás (fotos, mapas, avisos, correcciones) se despliega al tocarla.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun PersonaRow(
    persona: AttendancePersona,
    ahora: Instant,
    esHoy: Boolean,
    expandida: Boolean,
    onToggle: () -> Unit,
    onAbrir: (String) -> Unit,
    /** «Justificar falta» (solo Christian, día sin entrada). */
    onJustificar: (() -> Unit)? = null,
    /** Quien mira, para no ofrecerse «Escribir» a uno mismo. */
    yoId: Long? = null,
    /** «Corregir» (poner, cambiar, deshacer o quitar una checada): solo si la API le da alguna opción a quien mira (20-12-2026). */
    onCorregir: (() -> Unit)? = null,
    /** «Quitar justificación» del día (los mismos que justifican). */
    onQuitarJustificacion: (() -> Unit)? = null,
    /** «Ver qué está haciendo»: abre el día de la persona. */
    onVerDia: (() -> Unit)? = null,
    /** «Uniforme: sí / no» junto a la foto de entrada; null = no se ofrece. */
    uniforme: (@Composable () -> Unit)? = null,
    /** «Cambios de este día» de la persona; solo se pasa con la fila abierta. */
    bitacoraDia: (@Composable () -> Unit)? = null,
    /** La lista del equipo pinta la fila y, debajo del renglón, su detalle: cada parte por separado (`NxParejas`). */
    conCabeza: Boolean = true,
    conDetalle: Boolean = true,
) {
    // «Sin entrada» hoy: al abrir la fila, «Escribir» ya lleva el saludo preguntando por qué (y «Llamar», si hay teléfono).
    val sinEntradaHoy = esHoy && persona.estado == AttendanceEstado.AUSENTE
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth()) {
        if (conCabeza) mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta(
            titulo = persona.nombre,
            subtitulo = AsistenciaEquipoListas.lineaDeFila(persona, ahora, esHoy),
            colorSubtitulo = if (AsistenciaEquipoListas.fueraDeSitio(persona) != null) nxTinta(AttendanceBadges.AMBAR) else NxColors.Muted,
            modifier = Modifier.clickable(onClickLabel = if (expandida) "Ocultar detalle" else "Ver detalle", onClick = onToggle),
            izquierda = {
                Box {
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar(persona.nombre, modifier = Modifier.abrePersona(persona.userId, persona.nombre), fotoUrl = persona.avatarUrl, lado = 36.dp, semilla = persona.userId.toString())
                    Box(
                        Modifier.align(Alignment.BottomEnd).size(12.dp).clip(CircleShape).background(c.card).padding(2.dp)
                            .clip(CircleShape).background(nxTinta(AttendanceUx.colorDe(persona.estado))),
                    )
                }
            },
            derecha = {
                val horas = AsistenciaEquipoListas.horasDeFila(persona, ahora)
                if (onJustificar != null && !expandida) {
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila(
                        "Justificar",
                        onClick = onJustificar,
                        modifier = Modifier.semantics { contentDescription = "Justificar falta de ${persona.nombre}" },
                    )
                } else if (horas != null) {
                    mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila(horas)
                }
            },
        )

        if (expandida && conDetalle) {
            Column(
                Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                // En tableta el detalle va a la derecha de la lista: dice de quién es.
                if (mx.nexara.mobile.nativeapp.ui.enterprise.nxModoEscritorio()) {
                    Text(persona.nombre, style = MaterialTheme.typography.titleSmall, color = c.fg)
                }
                persona.subtitulo.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                }
                val justificacion = persona.justificacion
                if (persona.estado == AttendanceEstado.JUSTIFICADA && justificacion != null) {
                    // Ni «sin checada» ni horas en cero: el día está justificado.
                    FaltaJustificadaNota(justificacion)
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                        HoraDetalle("Entrada", persona.entradaIso, vacio = "Sin entrada")
                        HoraDetalle("Salida", persona.salidaIso, vacio = "Sin salida")
                    }
                }

                val avisos = (persona.avisosEntrada + persona.avisosSalida).distinctBy { it.texto }
                if (avisos.isNotEmpty()) AvisosChecada(avisos)
                persona.correcciones.forEach { c ->
                    Text(
                        AttendanceBadges.correccionTexto(c),
                        style = MaterialTheme.typography.labelSmall,
                        color = nxTinta(AttendanceBadges.MORADO),
                    )
                }

                bitacoraDia?.invoke()

                if (persona.fotoEntrada != null || persona.fotoSalida != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        persona.fotoEntrada?.let { FotoChecada("Entrada", it, NxGlyph.ENTRY.icon) }
                        persona.fotoSalida?.let { FotoChecada("Salida", it, NxGlyph.EXIT.icon) }
                    }
                }

                uniforme?.invoke()

                // Mismo orden y mismos botones que en iPhone.
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    persona.mapaEntrada?.let { url -> AccionDePersona("Mapa de entrada") { onAbrir(url) } }
                    persona.mapaSalida?.let { url -> AccionDePersona("Mapa de salida") { onAbrir(url) } }
                    NxPersonaAcciones(
                        personaId = persona.userId,
                        yoId = yoId,
                        nombre = persona.nombre,
                        telefono = persona.telefono,
                        borrador = if (sinEntradaHoy) ContactoRules.borradorSinEntrada(persona.nombre) else null,
                    )
                    onCorregir?.let { AccionDePersona("Corregir", onClick = it) }
                    onJustificar?.let { AccionDePersona("Justificar falta", onClick = it) }
                    onQuitarJustificacion?.let { AccionDePersona("Quitar justificación", onClick = it) }
                    onVerDia?.let { AccionDePersona("Ver qué está haciendo", onClick = it) }
                }
            }
        }
    }
}

@Composable
private fun AccionDePersona(texto: String, onClick: () -> Unit) = NxSecondaryButton(text = texto, onClick = onClick, compacto = true)

/** «Entrada» y debajo la hora («08:15») o, si no hay, «Sin entrada» / «Sin salida» en palabras. */
@Composable
private fun HoraDetalle(etiqueta: String, iso: String?, vacio: String) {
    val hay = parseInstante(iso) != null
    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
        Text(etiqueta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
        Text(
            if (hay) fmtHora(iso) else vacio,
            style = MaterialTheme.typography.titleSmall.cifras(),
            color = if (hay) NxColors.Slate else NxColors.Muted,
        )
    }
}

/**
 * Insignias de lo que le pasó a la checada: por qué está para revisar, si se
 * capturó sin conexión, si se cerró sola o si alguien la corrigió. Van como
 * punto y palabra: son avisos, no un semáforo.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AvisosChecada(avisos: List<AttendanceBadge>, modifier: Modifier = Modifier) {
    FlowRow(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        avisos.forEach { aviso ->
            NxStatusDot(aviso.texto, color = aviso.color, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@Composable
private fun FotoChecada(etiqueta: String, url: String, icon: ImageVector) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
        ProtectedImage(
            url = url,
            contentDescription = etiqueta,
            modifier = Modifier.size(62.dp).clip(NxShapes.Field),
        )
        NxIconText(text = etiqueta, icon = icon, fontSize = 12.sp, color = NxColors.Muted, iconSize = 13.dp)
    }
}

// ── Pestaña «Trayectoria» ────────────────────────────────────────────────────

@Composable
private fun TrayectoriaTab(
    state: AttendanceUiState,
    modifier: Modifier,
    contentPadding: PaddingValues,
    conMiRecorrido: Boolean,
    onReintentar: () -> Unit,
    onAbrir: (String) -> Unit,
) {
    val esHoy = state.fecha == hoyIso()
    val ahora = remember(state.equipoGps, state.trayecto) { NxReloj.ahora() }
    val oscuro = NxTheme.colors.isDark
    LazyColumn(
        modifier = modifier.fillMaxSize(),
        contentPadding = contentPadding,
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
    ) {
        if (state.trayectoCargando) {
            item { EsqueletoTrayectoria() }
            return@LazyColumn
        }

        state.error?.let { msg -> item { NxRefreshErrorBanner(message = msg, onRetry = onReintentar) } }

        item {
            NxSectionTitle(
                title = "GPS del equipo",
                subtitle = "Personas con jornada abierta.",
            )
        }

        val pinesEquipo = AsistenciaPremiumRules.pinesEquipo(state.equipoGps, oscuro)
        if (pinesEquipo.isNotEmpty()) {
            item(key = "mapa-equipo") {
                MapaDeTrayecto(pines = pinesEquipo, ruta = emptyList(), descripcion = InicioMapaRules.etiquetaMapaEquipo(pinesEquipo.size))
            }
        }

        if (state.equipoGps.isEmpty()) {
            item {
                NxEmptyState(
                    icon = Icons.Outlined.GpsFixed,
                    title = "Sin ubicaciones",
                    subtitle = "Nadie comparte su GPS en este momento.",
                )
            }
        } else {
            item {
                NxCard(contentPadding = PaddingValues(0.dp)) {
                    state.equipoGps.forEachIndexed { i, punto ->
                        if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                        val lat = attendanceCoord(punto.latitud)
                        val lng = attendanceCoord(punto.longitud)
                        val url = mapaUrl(lat, lng)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .then(
                                    if (url != null) {
                                        Modifier.clickable(onClickLabel = "Ver en el mapa") { onAbrir(url) }
                                    } else {
                                        Modifier
                                    },
                                )
                                .heightIn(min = 56.dp)
                                .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(
                                    punto.usuario?.nombre ?: "Usuario #${punto.usuarioId}",
                                    style = MaterialTheme.typography.titleSmall,
                                    color = NxColors.Slate,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                // Cuándo se actualizó y en qué va, no las coordenadas crudas.
                                Text(
                                    if (lat != null && lng != null) {
                                        AttendanceUx.ubicacionEtiqueta(
                                            actualizadaIso = punto.ultimaActualizacion,
                                            ahora = ahora,
                                            actividad = punto.actividad?.titulo,
                                        )
                                    } else {
                                        "Sin ubicación"
                                    },
                                    style = MaterialTheme.typography.bodySmall.cifras(),
                                    color = NxColors.Muted,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (url != null) {
                                Text(
                                    "Ver en mapa",
                                    style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                                    color = NxColors.BrandDark,
                                )
                            }
                        }
                    }
                }
            }
        }

        if (conMiRecorrido) {
            item {
                NxSectionTitle(
                    title = "Mi recorrido",
                    subtitle = "Entrada, GPS y salida del día que estás viendo.",
                    modifier = Modifier.padding(top = 12.dp),
                )
            }

            if (state.trayecto.isEmpty()) {
                item {
                    NxEmptyState(
                        icon = NxGlyph.ATTENDANCE.icon,
                        title = if (esHoy) "Sin recorrido hoy" else "Sin recorrido ese día",
                        subtitle = "Aquí aparece por dónde pasaste cuando hay puntos de GPS.",
                    )
                }
            } else {
                val recorrido = AsistenciaPremiumRules.recorrido(state.trayecto)
                if (recorrido.isNotEmpty()) {
                    item(key = "mapa-recorrido") {
                        val pines = buildList {
                            add(NxPinMapa(recorrido.first(), NxPinTipo.PERSONA, titulo = "Entrada", iniciales = "E"))
                            if (recorrido.size > 1) add(NxPinMapa(recorrido.last(), NxPinTipo.PROPIA, titulo = "Último punto"))
                        }
                        MapaDeTrayecto(pines = pines, ruta = recorrido, descripcion = "Mapa de tu recorrido con ${recorrido.size} puntos")
                    }
                }
                item {
                    val ruta = state.trayecto.mapNotNull { p ->
                        val lat = attendanceCoord(p.latitud)
                        val lng = attendanceCoord(p.longitud)
                        if (lat != null && lng != null) "${"%.6f".format(lat)},${"%.6f".format(lng)}" else null
                    }
                    if (ruta.isNotEmpty()) {
                        val muestra = if (ruta.size <= 18) {
                            ruta
                        } else {
                            val paso = (ruta.size - 1).toDouble() / 17
                            (0..17).map { ruta[Math.round(it * paso).toInt()] }
                        }
                        NxSecondaryButton(
                            text = "Ver recorrido en Maps",
                            onClick = { onAbrir("https://www.google.com/maps/dir/${muestra.joinToString("/")}") },
                            icon = Icons.Outlined.GpsFixed,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }

        }

        item { Spacer(Modifier.height(NxMedidas.EntreSecciones)) }
    }
}

/** Esqueleto de Trayectoria: un encabezado y una tarjeta con tres filas de dos renglones. */
@Composable
private fun EsqueletoTrayectoria(modifier: Modifier = Modifier) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        NxSkeletonBlock(Modifier.fillMaxWidth(0.4f), height = 17.dp)
        NxCard(contentPadding = PaddingValues(0.dp)) {
            repeat(3) { i ->
                if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                Column(
                    Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    NxSkeletonBlock(Modifier.fillMaxWidth(0.5f), height = 14.dp)
                    NxSkeletonBlock(Modifier.fillMaxWidth(0.7f), height = 12.dp)
                }
            }
        }
    }
}
