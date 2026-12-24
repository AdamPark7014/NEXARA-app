package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.fillMaxSize as fillMaxSizeRuta
import androidx.compose.material3.Surface
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxChipMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaModuloSpec
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPuntoMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo

/*
 * «Ruta del día» (A1 «Obra»): las actividades de la cola con coordenadas sobre un mapa a pantalla completa, numeradas como en la lista, con una
 * línea que las une en el orden de trabajo y un carrusel de tarjetas abajo (deslizar o tocar un número cambia la parada elegida). Las que no
 * traen coordenadas no desaparecen: van en una tarjeta aparte, «Sin ubicación». Los kilómetros son en línea recta (la API no calcula rutas): se
 * dicen con «~» y «en línea recta».
 */

/** Lo que sabe la pantalla de la ruta: las paradas, las que no tienen lugar y si todavía se está preguntando. */
internal data class RutaEstado(
    val paradas: List<ActividadesPremiumRules.Parada>,
    val sinUbicacion: List<MyActivityItemDto>,
    val consultando: Boolean,
    /** Alguna consulta falló por falta de señal: se ofrece «Reintentar». */
    val huboFallo: Boolean,
)

/** El contenido completo de la pantalla (sin el contenedor de ventana, para que las capturas lo pinten tal cual). */
@Composable
internal fun RutaDelDiaContenido(
    estado: RutaEstado,
    posicion: NxPuntoMapa?,
    onCerrar: () -> Unit,
    onReintentar: () -> Unit,
    onAbrir: (Long) -> Unit,
    onComoLlegar: (ActividadesPremiumRules.Parada) -> Unit,
    modifier: Modifier = Modifier,
    seleccionInicial: Int = 0,
) {
    val c = NxTheme.colors
    val paradas = estado.paradas
    val paginas = paradas.size + if (estado.sinUbicacion.isNotEmpty()) 1 else 0
    val pager = rememberPagerState(initialPage = seleccionInicial.coerceIn(0, (paginas - 1).coerceAtLeast(0))) { paginas }
    val alcance = rememberCoroutineScope()
    val elegida = if (paradas.isEmpty()) null else pager.currentPage.coerceAtMost(paradas.lastIndex)
    // El mapa solo se vuelve a armar si cambian las paradas o la posición, no con cada deslizamiento del carrusel.
    val pines = remember(paradas, posicion) {
        paradas.map { p -> NxPinMapa(p.punto, NxPinTipo.PERSONA, titulo = p.actividad.titulo, iniciales = p.numero.toString()) } +
            listOfNotNull(posicion?.let { NxPinMapa(it, NxPinTipo.PROPIA, titulo = "Tu posición") })
    }
    val linea = remember(paradas) { paradas.map { it.punto } }
    Box(modifier.fillMaxSize().nxFondoProfundo()) {
        if (paradas.isNotEmpty()) {
            NxMapaModulo(
                spec = NxMapaModuloSpec(pines = pines, ruta = linea, seleccion = elegida, interactivo = true),
                modifier = Modifier.fillMaxSize().semantics { contentDescription = ActividadesPremiumRules.etiquetaMapaRuta(paradas) },
                relleno = PaddingValues(top = 96.dp, bottom = 300.dp, start = 12.dp, end = 12.dp),
                alTocarPin = { i -> if (i in paradas.indices) alcance.launch { pager.animateScrollToPage(i) } },
            )
        }
        // Arriba: cerrar y el resumen de la ruta.
        Row(
            Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(
                Modifier.size(NxMedidas.Tactil).clip(CircleShape).background(c.card.copy(alpha = 0.96f)),
                contentAlignment = Alignment.Center,
            ) {
                IconButton(onClick = onCerrar, modifier = Modifier.size(NxMedidas.Tactil).semantics { contentDescription = "Cerrar la ruta del día" }) {
                    Icon(Icons.Outlined.Close, contentDescription = null, tint = c.fg, modifier = Modifier.size(22.dp))
                }
            }
            Column(
                Modifier.weight(1f).clip(NxShapes.Pill).background(c.card.copy(alpha = 0.96f)).padding(horizontal = 14.dp, vertical = 7.dp),
            ) {
                Text("Ruta del día", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold), color = c.fg, maxLines = 1)
                if (paradas.isNotEmpty()) {
                    Text(ActividadesPremiumRules.resumenRuta(paradas), style = MaterialTheme.typography.bodySmall, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        if (paradas.isEmpty()) {
            RutaSinMapa(estado, onReintentar, onAbrir, Modifier.align(Alignment.Center))
        } else {
            Column(
                Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (estado.consultando) {
                    NxChipMapa("Buscando el lugar de las demás…", Modifier.padding(start = 16.dp))
                }
                HorizontalPager(
                    state = pager,
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    pageSpacing = 12.dp,
                    modifier = Modifier.fillMaxWidth(),
                ) { pagina ->
                    if (pagina < paradas.size) {
                        TarjetaDeParada(paradas[pagina], posicion, onAbrir = { onAbrir(paradas[pagina].actividad.id) }, onComoLlegar = { onComoLlegar(paradas[pagina]) })
                    } else {
                        TarjetaSinUbicacion(estado, onReintentar, onAbrir)
                    }
                }
            }
        }
    }
}

@Composable
private fun TarjetaDeParada(
    parada: ActividadesPremiumRules.Parada,
    posicion: NxPuntoMapa?,
    onAbrir: () -> Unit,
    onComoLlegar: () -> Unit,
) {
    val c = NxTheme.colors
    val a = parada.actividad
    val (estado, tono) = estadoDeCola(a)
    val lugar = InicioRules.lugar(a)
    val hora = InicioRules.horaDe(a.fechaInicio)
    val cerca = ActividadesPremiumRules.distanciaDeTi(posicion, parada.punto)
    NxTarjetaVidrio(contentPadding = PaddingValues(14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(
                Modifier.fillMaxWidth().clickable(role = Role.Button, onClickLabel = "Abrir la actividad", onClick = onAbrir),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Box(Modifier.size(32.dp).clip(CircleShape).background(c.brand), contentAlignment = Alignment.Center) {
                    Text("${parada.numero}", style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold), color = Color.White)
                }
                Column(Modifier.weight(1f)) {
                    Text(a.titulo.orEmpty(), style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold), color = c.fg, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(
                        listOfNotNull(lugar, hora?.let { "a las $it" }).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = c.fg2,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                NxStatusChip(estado, tono)
                cerca?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = c.fg2, maxLines = 1) }
            }
            parada.direccion?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2, overflow = TextOverflow.Ellipsis) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                NxBotonMarca(
                    text = "Cómo llegar",
                    onClick = onComoLlegar,
                    icon = Icons.Outlined.Navigation,
                    compacto = true,
                    modifier = Modifier.weight(1f),
                )
                NxSecondaryButton(text = "Abrir", onClick = onAbrir, compacto = true, modifier = Modifier.weight(0.6f))
            }
        }
    }
}

@Composable
private fun TarjetaSinUbicacion(estado: RutaEstado, onReintentar: () -> Unit, onAbrir: (Long) -> Unit) {
    val c = NxTheme.colors
    NxTarjetaVidrio(contentPadding = PaddingValues(14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                "Sin ubicación (${estado.sinUbicacion.size})",
                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                color = c.fg,
            )
            Text(
                if (estado.huboFallo) "No se pudo preguntar el lugar de algunas. Revisa tu señal." else "El sistema no tiene el lugar de estas en el mapa.",
                style = MaterialTheme.typography.bodySmall,
                color = c.fg2,
            )
            estado.sinUbicacion.take(3).forEach { a ->
                Row(
                    Modifier.fillMaxWidth().heightIn(min = NxMedidas.Tactil).clickable(role = Role.Button) { onAbrir(a.id) },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(a.titulo.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = c.brandText, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            if (estado.sinUbicacion.size > 3) Text("y ${estado.sinUbicacion.size - 3} más", style = MaterialTheme.typography.bodySmall, color = c.muted)
            if (estado.huboFallo) NxTextButton(text = "Reintentar", onClick = onReintentar)
        }
    }
}

/** Sin una sola parada con coordenadas: se dice por qué (buscando, sin señal o sin lugares) y qué hacer; nunca una pantalla en blanco. */
@Composable
private fun RutaSinMapa(estado: RutaEstado, onReintentar: () -> Unit, onAbrir: (Long) -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth().padding(horizontal = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        when {
            estado.consultando -> {
                CircularProgressIndicator(color = c.brand, modifier = Modifier.size(32.dp))
                Text("Buscando el lugar de tus actividades…", style = MaterialTheme.typography.bodyLarge, color = c.fg2)
            }
            else -> {
                Text(
                    if (estado.huboFallo) "No se pudo cargar la ruta" else "Ninguna actividad con ubicación",
                    style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
                    color = c.fg,
                )
                Text(
                    if (estado.huboFallo) "Revisa tu señal e inténtalo otra vez." else "Cuando el sistema tenga el lugar de tus actividades, las verás aquí en el mapa.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = c.fg2,
                )
                if (estado.huboFallo) NxBotonMarca(text = "Reintentar", onClick = onReintentar, compacto = true, modifier = Modifier.fillMaxWidth())
                if (estado.sinUbicacion.isNotEmpty()) TarjetaSinUbicacion(estado.copy(huboFallo = false), onReintentar, onAbrir)
            }
        }
        Spacer(Modifier.size(0.dp))
    }
}

/**
 * La «Ruta del día» como pantalla completa: pide el lugar de las primeras de la cola (una consulta por actividad, en paralelo, solo al abrir) y
 * pinta el mapa con lo que haya. Lo que no se pudo preguntar queda en «Sin ubicación» con su «Reintentar»; nada desaparece sin avisar.
 */
@Composable
internal fun RutaDelDiaPantalla(
    open: List<MyActivityItemDto>,
    destinos: ActividadesDestinos,
    posicion: NxPuntoMapa?,
    onCerrar: () -> Unit,
    onAbrir: (Long) -> Unit,
) {
    val context = LocalContext.current
    val ids = remember(open) { ActividadesPremiumRules.candidatas(open).map { it.id } }
    var version by remember { mutableIntStateOf(0) }
    var intento by remember { mutableIntStateOf(0) }
    var consultando by remember { mutableStateOf(true) }
    LaunchedEffect(ids, intento) {
        consultando = true
        coroutineScope {
            ids.map { id -> async { if (destinos.asegurar(listOf(id))) version++ } }.awaitAll()
        }
        consultando = false
    }
    val estado = remember(version, consultando, open) {
        RutaEstado(
            paradas = ActividadesPremiumRules.paradas(open) { destinos.destino(it) },
            sinUbicacion = ActividadesPremiumRules.sinUbicacion(open) { destinos.destino(it) },
            consultando = consultando,
            huboFallo = !consultando && destinos.hayFallos(ids),
        )
    }
    Dialog(onDismissRequest = onCerrar, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        mx.nexara.mobile.nativeapp.ui.enterprise.NxVentanaCompleta()
        Surface(Modifier.fillMaxSizeRuta(), color = NxTheme.colors.surface) {
            RutaDelDiaContenido(
                estado = estado,
                posicion = posicion,
                onCerrar = onCerrar,
                onReintentar = { destinos.reintentar(ids); intento++ },
                onAbrir = onAbrir,
                onComoLlegar = { p -> abrirComoLlegar(context, p.punto, InicioRules.lugar(p.actividad)) },
            )
        }
    }
}
