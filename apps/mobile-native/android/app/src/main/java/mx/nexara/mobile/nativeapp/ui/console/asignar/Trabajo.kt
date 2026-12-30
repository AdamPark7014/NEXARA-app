package mx.nexara.mobile.nativeapp.ui.console.asignar

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.leerDeApoyo
import mx.nexara.mobile.nativeapp.data.tools.HerramientasRepository
import mx.nexara.mobile.nativeapp.data.tools.paraElegir
import mx.nexara.mobile.nativeapp.data.tools.sugerida
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoElegido
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGasto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.DestinoGastoRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.OpcionesDestino
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SeccionDestinoGasto

/** Para qué es cuando no hay actividad, con lo que se elige de proyectos y clientes. */
internal class ParaQue {
    var destino by mutableStateOf<DestinoGasto?>(DestinoGasto.PROYECTO)
    var eleccion by mutableStateOf<Pair<Long, String>?>(null)

    val elegido: DestinoElegido?
        get() = DestinoGastoRules.elegido(
            destino,
            proyectoId = eleccion?.first.takeIf { destino == DestinoGasto.PROYECTO },
            clienteId = eleccion?.first.takeIf { destino == DestinoGasto.SERVICIO },
            foraneo = false,
        )

    val falta: String?
        get() = when {
            elegido != null -> null
            destino == DestinoGasto.SERVICIO -> "Elige el cliente o la actividad."
            else -> "Elige el proyecto o la actividad."
        }
}

@Composable
internal fun SeccionParaQue(para: ParaQue, opciones: OpcionesDestino?, habilitado: Boolean, onReintentar: () -> Unit) = SeccionDestinoGasto(
    destino = para.destino,
    onDestino = { para.destino = it },
    eleccion = para.eleccion,
    onEleccion = { para.eleccion = it },
    foraneo = false,
    onForaneo = {},
    opciones = opciones,
    error = null,
    habilitado = habilitado,
    conForaneo = false,
    titulo = "¿Para qué es?",
    onReintentar = onReintentar,
)

/**
 * A quién, a qué actividad o para qué: lo que comparten pedir y asignar herramienta o material. Con actividad, lo elegido se carga a ese
 * trabajo y ya no se pregunta para qué. Web: `Trabajo.tsx`; espejo iOS: `Trabajo.swift`.
 */
internal class Trabajo(
    /** Solo existe al asignar. */
    val quien: ParaQuien?,
) {
    val para = ParaQue()
    var misActividades by mutableStateOf<List<ActividadAsignableDto>>(emptyList())
    var destinos by mutableStateOf<OpcionesDestino?>(null)
    /** Mis actividades no se pudieron leer. */
    var actividadesNoCargaron by mutableStateOf(false)
    internal var intento by mutableIntStateOf(0)
    private var miActividad by mutableStateOf<ActividadAsignableDto?>(null)
    /** La que trae corriendo o la única de hoy: viene puesta al abrir y se puede cambiar. */
    internal var propuesta by mutableStateOf<ActividadAsignableDto?>(null)
        private set

    val asigna: Boolean get() = quien != null
    val actividad: ActividadAsignableDto? get() = if (quien != null) quien.actividad else miActividad
    val faltaQuien: String? get() = "Elige a quién.".takeIf { quien != null && quien.persona == null }
    val falta: String? get() = para.falta.takeIf { actividad == null }

    /** `null` con actividad: el destino sale de ella. */
    val destino: DestinoElegido? get() = para.elegido.takeIf { actividad == null }

    val tocado: Boolean get() = para.eleccion != null || miActividad?.id != propuesta?.id || (quien != null && quien.fija == null && quien.personaId != null)

    fun elegirActividad(a: ActividadAsignableDto?) {
        if (quien != null) quien.elegirActividad(a) else miActividad = a
    }

    /** Solo si la persona no ha elegido nada. */
    internal fun proponer(a: ActividadAsignableDto?) {
        if (a == null || quien != null || propuesta != null || tocado) return
        propuesta = a
        miActividad = a
    }
}

@Composable
internal fun rememberTrabajo(asigna: Boolean, fija: ActividadFija? = null): Trabajo {
    val contexto = LocalContext.current
    val quien = rememberParaQuien(fija, activo = asigna)
    val trabajo = remember(quien) { Trabajo(quien.takeIf { asigna }) }
    LaunchedEffect(trabajo, trabajo.intento) {
        val repo = HerramientasRepository(contexto.applicationContext)
        // Si algo no llega se puede seguir: «Operativo» no necesita proyectos y la actividad es opcional.
        trabajo.destinos = leerDeApoyo { listOf(repo.destinos()) }.let { if (it == null) OpcionesDestino.NADA else it.firstOrNull() ?: OpcionesDestino() }
        if (!asigna) {
            val mias = leerDeApoyo {
                repo.misActividades()
            }
            trabajo.actividadesNoCargaron = mias == null
            if (mias != null) {
                trabajo.misActividades = mias.mapNotNull { it.paraElegir() }
                trabajo.proponer(mias.sugerida())
            }
        }
    }
    return trabajo
}

/** [onActividad] recibe el día de la elegida, para proponer las fechas. */
@Composable
internal fun CamposTrabajo(t: Trabajo, habilitado: Boolean, onActividad: (String?) -> Unit) {
    val quien = t.quien
    LaunchedEffect(t.propuesta) { t.propuesta?.let { onActividad(it.fecha) } }
    val reintentar: (() -> Unit)? = when {
        quien != null -> ({ quien.intentoActividades++; Unit }).takeIf { quien.actividadesNoCargaron }
        else -> ({ t.intento++; Unit }).takeIf { t.actividadesNoCargaron && t.misActividades.isEmpty() }
    }
    if (quien != null || t.misActividades.isNotEmpty() || reintentar != null) {
        CampoActividad(
            actividades = if (quien != null) quien.actividades else t.misActividades,
            elegida = t.actividad,
            onElegir = {
                t.elegirActividad(it)
                onActividad(it?.fecha)
            },
            habilitado = habilitado,
            fija = quien?.fija != null,
            esperaPersona = quien != null && quien.personaId == null,
            onReintentar = reintentar,
        )
    }
    if (t.actividad == null) SeccionParaQue(t.para, t.destinos, habilitado) { t.intento++ }
}
