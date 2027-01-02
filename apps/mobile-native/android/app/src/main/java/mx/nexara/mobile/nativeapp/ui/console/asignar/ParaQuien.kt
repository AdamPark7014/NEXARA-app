package mx.nexara.mobile.nativeapp.ui.console.asignar

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.PersonaParaAsignarDto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.asignaciones.AsignacionesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «A quién» y «Actividad»: el arranque de los formularios de asignar (vehículo, viático, herramienta y material). Es lo único que asignar
 * tiene de más que pedir; el resto del formulario es el mismo. Web: `ParaQuien.tsx`; espejo iOS: `ParaQuien.swift`.
 */
class ParaQuien(val fija: ActividadFija?) {
    /** `null` mientras carga. */
    var personas by mutableStateOf<List<PersonaParaAsignarDto>?>(null)
        internal set
    var personaId by mutableStateOf(fija?.responsableId)
        private set
    /** Las abiertas de la persona elegida; `null` mientras cargan. */
    var actividades by mutableStateOf<List<ActividadAsignableDto>?>(null)
        internal set
    var actividad by mutableStateOf(fija?.let(AsignarRules::comoAsignable))
        private set
    var error by mutableStateOf<String?>(null)
        internal set
    internal var intento by mutableStateOf(0)
    /** Sus actividades no se pudieron leer: no es que no tenga. */
    var actividadesNoCargaron by mutableStateOf(false)
        internal set
    internal var intentoActividades by mutableStateOf(0)

    val persona: PersonaParaAsignarDto? get() = personas?.firstOrNull { it.id == personaId }

    fun elegirPersona(p: PersonaParaAsignarDto) {
        if (p.id == personaId) return
        personaId = p.id
        // Las actividades son de cada quien: la elegida ya no vale.
        if (fija == null) {
            actividad = null
            actividades = null
            actividadesNoCargaron = false
        }
    }

    fun elegirActividad(a: ActividadAsignableDto?) {
        if (fija == null) actividad = a
    }
}

/** [activo] = false (cuando se pide para uno mismo) no carga nada. */
@Composable
fun rememberParaQuien(fija: ActividadFija? = null, activo: Boolean = true): ParaQuien {
    val contexto = LocalContext.current
    val repo = remember(contexto) { AsignacionesRepository(contexto.applicationContext) }
    val q = remember(fija?.id) { ParaQuien(fija) }
    if (activo) {
        LaunchedEffect(q, q.intento) {
            try {
                q.error = null
                q.personas = repo.opciones().personas.orEmpty()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Throwable) {
                q.error = e.toUserMessage("No se pudo cargar el personal")
            }
        }
        val personaId = q.personaId
        LaunchedEffect(q, personaId, q.intentoActividades) {
            if (fija != null || personaId == null) return@LaunchedEffect
            // Sin sus actividades se puede seguir: la actividad es opcional.
            val suyas = leerDeApoyo { repo.actividadesDe(personaId) }
            q.actividadesNoCargaron = suyas == null
            q.actividades = suyas.orEmpty()
        }
    }
    return q
}

@Composable
fun CampoAQuien(q: ParaQuien, habilitado: Boolean) {
    var eligiendo by remember { mutableStateOf(false) }
    val persona = q.persona
    NxGrupo(titulo = "A quién") {
        NxFila(
            principal = persona?.let(AsignarRules::nombreDe) ?: if (q.personas == null && q.error == null) "Cargando…" else "Elige a la persona",
            secundario = persona?.puesto?.trim()?.takeIf { it.isNotEmpty() },
            inicio = persona?.let { { NxAvatar(it.nombre, fotoUrl = it.avatarUrl, lado = 40.dp) } },
            negrita = persona != null,
            colorPrincipal = if (persona != null) NxColors.Slate else NxColors.Muted,
            onClick = { eligiendo = true }.takeIf { habilitado },
            separador = false,
        )
    }
    if (eligiendo) HojaElegirPersona(q, onCerrar = { eligiendo = false })
}

@Composable
private fun HojaElegirPersona(q: ParaQuien, onCerrar: () -> Unit) {
    var consulta by remember { mutableStateOf("") }
    val personas = q.personas
    NxSheet(onDismiss = onCerrar, titulo = "¿A quién?", fraccionDeAlto = 0.92f) {
        val error = q.error
        when {
            personas == null && error != null -> NxErrorBlock(error, onRetry = { q.intento += 1 })
            personas == null -> NxSkeletonList(itemCount = 5, itemHeight = 56.dp)
            else -> {
                if (personas.size > 8) NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar por nombre o puesto")
                val visibles = AsignarRules.buscarPersonas(personas, consulta)
                if (visibles.isEmpty()) {
                    SinNada(if (personas.isEmpty()) "No hay personas a quienes asignar." else "Nadie coincide con «${consulta.trim()}».")
                } else {
                    NxGrupo {
                        visibles.forEachIndexed { i, p ->
                            NxFila(
                                principal = AsignarRules.nombreDe(p),
                                secundario = p.puesto?.trim()?.takeIf { it.isNotEmpty() },
                                inicio = { NxAvatar(p.nombre, fotoUrl = p.avatarUrl, lado = 40.dp) },
                                fin = Elegida.takeIf { p.id == q.personaId },
                                flecha = false,
                                separador = i < visibles.lastIndex,
                                onClick = {
                                    q.elegirPersona(p)
                                    onCerrar()
                                },
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * La actividad, opcional: con ella lo asignado se carga solo a ese trabajo y ya no se pregunta «para qué». La misma fila sirve para pedir
 * (con mis actividades) y para asignar (con las de la persona).
 */
@Composable
fun CampoActividad(
    /** `null` mientras cargan. */
    actividades: List<ActividadAsignableDto>?,
    elegida: ActividadAsignableDto?,
    onElegir: (ActividadAsignableDto?) -> Unit,
    habilitado: Boolean,
    /** La actividad ya viene puesta y no se cambia. */
    fija: Boolean = false,
    esperaPersona: Boolean = false,
    /** Presente cuando no se pudieron leer. */
    onReintentar: (() -> Unit)? = null,
) {
    var eligiendo by remember { mutableStateOf(false) }
    val sePuede = habilitado && !fija && !esperaPersona && !actividades.isNullOrEmpty()
    NxGrupo(titulo = if (fija) "Actividad" else "Actividad (opcional)") {
        NxFila(
            principal = when {
                elegida != null -> AsignarRules.tituloDe(elegida)
                esperaPersona -> "Primero elige a la persona"
                actividades == null -> "Cargando…"
                actividades.isEmpty() && onReintentar != null -> "Sin actividad"
                actividades.isEmpty() -> "No tiene actividades abiertas"
                else -> "Sin actividad"
            },
            secundario = elegida?.let(AsignarRules::detalleDe),
            negrita = elegida != null,
            colorPrincipal = if (elegida != null) NxColors.Slate else NxColors.Muted,
            onClick = { eligiendo = true }.takeIf { sePuede },
            separador = false,
        )
    }
    if (onReintentar != null) NxAvisoDeApoyo(listOf("las actividades"), onReintentar)
    if (eligiendo) {
        HojaElegirActividad(
            actividades = actividades.orEmpty(),
            elegida = elegida,
            onElegir = {
                onElegir(it)
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
    }
}

@Composable
private fun HojaElegirActividad(
    actividades: List<ActividadAsignableDto>,
    elegida: ActividadAsignableDto?,
    onElegir: (ActividadAsignableDto?) -> Unit,
    onCerrar: () -> Unit,
) {
    var consulta by remember { mutableStateOf("") }
    NxSheet(onDismiss = onCerrar, titulo = "¿A qué actividad?", fraccionDeAlto = 0.92f) {
        if (actividades.size > 8) NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar actividad")
        val visibles = AsignarRules.buscarActividades(actividades, consulta)
        if (visibles.isEmpty()) SinNada("Nada coincide con «${consulta.trim()}».")
        NxGrupo {
            NxFila(
                principal = "Sin actividad",
                negrita = false,
                fin = Elegida.takeIf { elegida == null },
                flecha = false,
                separador = visibles.isNotEmpty(),
                onClick = { onElegir(null) },
            )
            visibles.forEachIndexed { i, a ->
                NxFila(
                    principal = AsignarRules.tituloDe(a),
                    secundario = AsignarRules.detalleDe(a),
                    fin = Elegida.takeIf { a.id == elegida?.id },
                    flecha = false,
                    separador = i < visibles.lastIndex,
                    onClick = { onElegir(a) },
                )
            }
        }
    }
}

private val Elegida: @Composable () -> Unit = {
    Icon(Icons.Default.Check, contentDescription = "Elegida", tint = NxTheme.colors.brandText)
}

@Composable
private fun SinNada(texto: String) =
    Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted, modifier = Modifier.padding(vertical = 16.dp))
