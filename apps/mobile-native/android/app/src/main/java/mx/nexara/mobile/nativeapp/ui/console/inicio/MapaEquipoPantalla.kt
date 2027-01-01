package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.ui.persona.abrePersona
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.GpsLocationDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCentroPuebla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncuadre
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPresencia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta

/*
 * «Tu equipo en el mapa» a pantalla completa (Adam, 24-12-2026: «tiene que ser una forma en la que embebido en la aplicación te muestre la
 * ubicación de todos y su trayectoria, si la picas, algo más dinámico»). Se abre al tocar el mapa de Inicio: el mapa se mueve y se acerca,
 * cada persona es su foto, y al tocarla (en el mapa o en la tira de abajo) se dibuja su recorrido de hoy con su línea de tiempo.
 * iOS: `MapaEquipoPantalla.swift`, con las mismas piezas y textos.
 */

/** El pin de una persona: su retrato (foto o iniciales) y el punto de atención, igual en el mapa chico y en el grande. */
internal fun pinDePersona(p: InicioMapaRules.Persona, atencion: InicioMapaRules.Atencion?, oscuro: Boolean, alpha: Float = 1f) = NxPinMapa(
    punto = p.punto,
    tipo = when (atencion) {
        InicioMapaRules.Atencion.ATRASADA -> NxPinTipo.PERSONA_ATRASADA
        InicioMapaRules.Atencion.SIN_ACTIVIDAD -> NxPinTipo.PERSONA_SIN_ACTIVIDAD
        else -> NxPinTipo.PERSONA
    },
    titulo = p.nombre,
    iniciales = InicioMapaRules.iniciales(p.nombre),
    fotoUrl = p.avatarUrl,
    tinta = NxTintas.dePersona(p.nombre, oscuro).toArgb(),
    alpha = alpha,
)

/** Una persona sola es su retrato; varias en el mismo lugar, un círculo de marca con cuántas son. */
internal fun pinDeGrupo(g: InicioMapaRules.Grupo, atencion: Map<Long, InicioMapaRules.Atencion>, oscuro: Boolean): NxPinMapa {
    val peor = InicioMapaRules.atencionDe(g, atencion)
    val pin = pinDePersona(g.personas.first(), peor, oscuro)
    if (g.personas.size == 1) return pin
    return pin.copy(titulo = "${g.personas.size} personas", iniciales = g.personas.size.toString(), fotoUrl = null, tinta = 0xFF168570.toInt())
}

/** Lo que se sabe del recorrido de la persona elegida. */
internal sealed interface RecorridoEstado {
    data object Cargando : RecorridoEstado
    data class Error(val mensaje: String) : RecorridoEstado
    data class Listo(val paradas: List<MapaEquipoRules.Parada>) : RecorridoEstado
}

@Composable
internal fun MapaEquipoPantalla(
    inicial: List<GpsLocationDto>,
    atencion: Map<Long, InicioMapaRules.Atencion>,
    miId: Long?,
    alcance: String,
    onCerrar: () -> Unit,
    onPersona: (Long) -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { ConsoleRepository(context.applicationContext) }
    val ciclo = LocalLifecycleOwner.current.lifecycle
    var ubicaciones by remember { mutableStateOf(inicial) }
    var aviso by remember { mutableStateOf<String?>(null) }
    var elegido by remember { mutableStateOf<Long?>(null) }
    var recorrido by remember { mutableStateOf<RecorridoEstado>(RecorridoEstado.Cargando) }
    var intento by remember { mutableIntStateOf(0) }

    // Con la app al frente, las posiciones se vuelven a pedir cada 30 s. Sin señal se queda lo último y se dice.
    LaunchedEffect(ciclo) {
        ciclo.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                try {
                    ubicaciones = repo.gpsTeam()
                    aviso = null
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Throwable) {
                    aviso = e.toUserMessage("No se pudo actualizar el mapa")
                }
                delay(MapaEquipoRules.REFRESCO_MS)
            }
        }
    }
    LaunchedEffect(elegido, intento) {
        val id = elegido ?: return@LaunchedEffect
        recorrido = RecorridoEstado.Cargando
        recorrido = try {
            RecorridoEstado.Listo(MapaEquipoRules.paradas(repo.gpsTrajectory(date = CoreActivityKinds.todayInMexico(), userId = id)))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            RecorridoEstado.Error(e.toUserMessage("No se pudo cargar su recorrido"))
        }
    }

    Dialog(
        // «Atrás» primero suelta a la persona y luego cierra el mapa.
        onDismissRequest = { if (elegido != null) elegido = null else onCerrar() },
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        NxVentanaCompleta()
        Surface(Modifier.fillMaxSize(), color = NxTheme.colors.surface) {
            MapaEquipoContenido(
                personas = remember(ubicaciones, miId) { InicioMapaRules.equipoEnCampo(ubicaciones, miId) },
                atencion = atencion,
                alcance = alcance,
                elegido = elegido,
                recorrido = recorrido,
                aviso = aviso,
                onElegir = { elegido = if (elegido == it) null else it },
                onReintentar = { intento++ },
                onCerrar = onCerrar,
                onPersona = onPersona,
            )
        }
    }
}

/** La pantalla sin red ni ventana, para que las capturas la pinten tal cual. */
@Composable
internal fun MapaEquipoContenido(
    personas: List<InicioMapaRules.Persona>,
    atencion: Map<Long, InicioMapaRules.Atencion>,
    alcance: String,
    elegido: Long?,
    recorrido: RecorridoEstado,
    aviso: String?,
    onElegir: (Long?) -> Unit,
    onReintentar: () -> Unit,
    onCerrar: () -> Unit,
    onPersona: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val persona = personas.firstOrNull { it.id == elegido }
    val paradas = if (persona != null) (recorrido as? RecorridoEstado.Listo)?.paradas.orEmpty() else emptyList()
    var foco by remember(elegido) { mutableStateOf<Pair<Int, MapaEquipoRules.Parada>?>(null) }

    // Quienes están juntos salen como uno con su número; tocarlo se acerca y los separa.
    var separado by remember { mutableStateOf<List<NxPuntoMapa>?>(null) }
    val grupos = remember(personas) { InicioMapaRules.grupos(personas) }
    val juntos = persona == null && separado == null
    val pines = remember(personas, atencion, elegido, paradas, c.isDark, juntos) {
        if (juntos) grupos.map { pinDeGrupo(it, atencion, c.isDark) } else personas.map { p -> pinDePersona(p, atencion[p.id], c.isDark, alpha = if (persona == null || p.id == persona.id) 1f else 0.4f) } +
            // El inicio del recorrido, con el alfiler de marca.
            listOfNotNull(paradas.firstOrNull()?.takeIf { paradas.size > 1 }?.let { NxPinMapa(it.punto, NxPinTipo.LUGAR, titulo = "Inicio") })
    }
    val f = foco
    val encuadre = when {
        f != null -> NxEncuadre("parada-${f.first}", listOf(f.second.punto))
        persona != null && paradas.isNotEmpty() -> NxEncuadre("recorrido-${persona.id}", paradas.map { it.punto } + persona.punto)
        persona != null -> NxEncuadre("persona-${persona.id}", listOf(persona.punto))
        separado != null -> NxEncuadre("grupo-${separado.hashCode()}", separado.orEmpty())
        personas.isNotEmpty() -> NxEncuadre("todos", personas.map { it.punto })
        else -> NxEncuadre("nadie", listOf(NxCentroPuebla), zoomUnPunto = 11.5f)
    }

    // Lo que de verdad mide el panel: con una cifra fija, en tableta tapaba el globo de quien estaba más abajo.
    var altoPanel by remember { mutableIntStateOf(0) }
    val libreAbajo = with(androidx.compose.ui.platform.LocalDensity.current) { altoPanel.toDp() } + 24.dp
    Box(modifier.fillMaxSize()) {
        NxMapaModulo(
            spec = NxMapaModuloSpec(
                pines = pines,
                ruta = paradas.map { it.punto },
                seleccion = personas.indexOfFirst { it.id == persona?.id }.takeIf { it >= 0 },
                interactivo = true,
                encuadre = encuadre,
            ),
            modifier = Modifier.fillMaxSize().semantics { contentDescription = "Mapa del equipo, ${InicioMapaRules.enCampoTexto(personas.size)}" },
            relleno = PaddingValues(top = 104.dp, bottom = maxOf(libreAbajo, if (persona == null) 190.dp else 330.dp), start = 16.dp, end = 16.dp),
            alTocarPin = { i ->
                if (juntos) {
                    val g = grupos.getOrNull(i)
                    if (g != null && g.personas.size == 1) {
                        onElegir(g.personas.first().id)
                    } else if (g != null) {
                        separado = g.personas.map { it.punto }
                    }
                } else {
                    personas.getOrNull(i)?.let { onElegir(it.id) }
                }
            },
        )

        Column(Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(NxMedidas.Tactil).clip(CircleShape).background(c.card.copy(alpha = 0.96f)), contentAlignment = Alignment.Center) {
                    IconButton(onClick = onCerrar, modifier = Modifier.size(NxMedidas.Tactil).semantics { contentDescription = "Cerrar el mapa" }) {
                        Icon(Icons.Outlined.Close, contentDescription = null, tint = c.fg, modifier = Modifier.size(22.dp))
                    }
                }
                Column(Modifier.weight(1f, fill = false).clip(NxShapes.Pill).background(c.card.copy(alpha = 0.96f)).padding(horizontal = 16.dp, vertical = 7.dp)) {
                    Text("Tu equipo en el mapa", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = c.fg, maxLines = 1)
                    Text(InicioMapaRules.chipMapa(personas.size, alcance), style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (aviso != null) NxChipMapa(aviso, color = c.warningText)
        }

        Column(
            Modifier
                .align(Alignment.BottomCenter)
                .onSizeChanged { altoPanel = it.height }
                // En tableta el panel no se estira de orilla a orilla.
                .widthIn(max = 640.dp)
                .fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp))
                .background(c.card)
                .navigationBarsPadding()
                .padding(top = 14.dp, bottom = 14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            when {
                persona != null -> PanelDePersona(persona, atencion[persona.id], recorrido, { onElegir(null) }, { foco = ((foco?.first ?: 0) + 1) to it }, onReintentar, onPersona)
                personas.isEmpty() -> Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(MapaEquipoRules.NADIE, style = MaterialTheme.typography.titleMedium, color = c.fg, textAlign = TextAlign.Center)
                    Text(MapaEquipoRules.NADIE_DETALLE, style = MaterialTheme.typography.bodyMedium, color = c.fg2, textAlign = TextAlign.Center)
                }
                else -> {
                    Text(MapaEquipoRules.PISTA, style = MaterialTheme.typography.bodyMedium, color = c.fg2, modifier = Modifier.padding(horizontal = 16.dp))
                    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = 10.dp)) {
                        personas.forEach { p -> CaraDelEquipo(p, atencion[p.id]) { onElegir(p.id) } }
                    }
                }
            }
        }
    }
}

private fun presencia(a: InicioMapaRules.Atencion?) = when (a) {
    InicioMapaRules.Atencion.ATRASADA -> NxPresencia.Atrasada
    InicioMapaRules.Atencion.SIN_ACTIVIDAD -> NxPresencia.SinActividad
    else -> NxPresencia.Trabajando
}

@Composable
private fun CaraDelEquipo(p: InicioMapaRules.Persona, atencion: InicioMapaRules.Atencion?, onClick: () -> Unit) {
    Column(
        Modifier
            .width(76.dp)
            .clip(RoundedCornerShape(14.dp))
            .clickable(role = Role.Button, onClickLabel = "Ver su recorrido", onClick = onClick)
            .semantics(mergeDescendants = true) { contentDescription = p.nombre }
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        NxAvatar(p.nombre, fotoUrl = p.avatarUrl, lado = 52.dp, presencia = presencia(atencion))
        Text(CoreActivityRules.firstName(p.nombre), style = MaterialTheme.typography.labelMedium, color = NxTheme.colors.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun PanelDePersona(
    p: InicioMapaRules.Persona,
    atencion: InicioMapaRules.Atencion?,
    recorrido: RecorridoEstado,
    onSoltar: () -> Unit,
    onParada: (MapaEquipoRules.Parada) -> Unit,
    onReintentar: () -> Unit,
    onPersona: (Long) -> Unit,
) {
    val c = NxTheme.colors
    Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        NxAvatar(p.nombre, modifier = Modifier.abrePersona(p.id, p.nombre), fotoUrl = p.avatarUrl, lado = 48.dp, presencia = presencia(atencion))
        Column(Modifier.weight(1f)) {
            Text(p.nombre, style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.SemiBold), color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            Text(
                MapaEquipoRules.detalle(p.actualizado, (recorrido as? RecorridoEstado.Listo)?.paradas?.size),
                style = MaterialTheme.typography.bodySmall,
                color = c.fg2,
                maxLines = 2,
            )
        }
        IconButton(onClick = onSoltar, modifier = Modifier.size(NxMedidas.Tactil).semantics { contentDescription = "Ver a todos" }) {
            Icon(Icons.Outlined.Close, contentDescription = null, tint = c.fg2, modifier = Modifier.size(20.dp))
        }
    }
    when (recorrido) {
        RecorridoEstado.Cargando -> Box(Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
            CircularProgressIndicator(Modifier.size(24.dp), color = c.brand, strokeWidth = 2.5.dp)
        }
        is RecorridoEstado.Error -> Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(recorrido.mensaje, style = MaterialTheme.typography.bodyMedium, color = c.dangerText, modifier = Modifier.weight(1f))
            NxTextButton(text = "Reintentar", onClick = onReintentar)
        }
        is RecorridoEstado.Listo -> if (recorrido.paradas.isEmpty()) {
            Text(MapaEquipoRules.SIN_PUNTOS, style = MaterialTheme.typography.bodyMedium, color = c.fg2, modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp))
        } else {
            Column(Modifier.fillMaxWidth().heightIn(max = 168.dp).verticalScroll(rememberScrollState())) {
                val visibles = MapaEquipoRules.visibles(recorrido.paradas)
                visibles.forEachIndexed { i, parada ->
                    if (i > 0) HorizontalDivider(color = c.borderSubtle, modifier = Modifier.padding(start = 16.dp))
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable(role = Role.Button, onClickLabel = "Acercar el mapa a ese punto") { onParada(parada) }
                            .heightIn(min = NxMedidas.Tactil)
                            .padding(horizontal = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(parada.hora, style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = "tnum"), color = c.fg, modifier = Modifier.widthIn(min = 58.dp))
                        Text(parada.titulo, style = MaterialTheme.typography.bodyLarge, color = c.fg, modifier = Modifier.weight(1f))
                        Icon(Icons.Outlined.MyLocation, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
    NxSecondaryButton(text = "Ver su día", onClick = { onPersona(p.id) }, modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp))
}
