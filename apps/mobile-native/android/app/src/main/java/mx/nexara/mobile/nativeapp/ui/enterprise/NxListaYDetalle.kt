package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.ui.draw.alpha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalFichasDe
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import android.content.res.Configuration
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavGraphBuilder
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import kotlinx.coroutines.delay

/**
 * Lista a la izquierda y detalle a la derecha en tableta (Adam, 25-12-2026: que la tableta se vea como el escritorio).
 * En el teléfono no existe: ahí la lista y el detalle siguen siendo dos pantallas. Espejo de `NxListaYDetalle.swift`.
 * Reglas puras en dp: `NxPanelesTest`.
 */
object NxPaneles {
    /** Desde aquí caben la lista y un detalle cómodo: tableta acostada (1280 × 800, 1024 × 768) y pantalla grande. */
    const val ANCHO_MINIMO = 1000
    const val ALTO_MINIMO = 600
    const val LISTA_MIN = 360
    const val LISTA_MAX = 440

    fun dos(anchoDp: Int, altoDp: Int): Boolean = anchoDp >= ANCHO_MINIMO && altoDp >= ALTO_MINIMO

    /** La lista toma un tercio, entre [LISTA_MIN] y [LISTA_MAX]. */
    fun anchoLista(anchoDp: Int): Int = (anchoDp / 3).coerceIn(LISTA_MIN, LISTA_MAX)
}

@Composable
fun nxDosPaneles(): Boolean {
    val c = LocalConfiguration.current
    return NxPaneles.dos(c.screenWidthDp, c.screenHeightDp)
}

/**
 * Lo que va dentro de un panel mide su pantalla con el ancho del panel: una lista de 400 dp se acomoda como en el teléfono y no
 * intenta dos columnas porque la tableta mida 1280.
 */
@Composable
fun NxPanel(anchoDp: Int, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val base = LocalConfiguration.current
    val propia = remember(base, anchoDp) { Configuration(base).apply { screenWidthDp = anchoDp } }
    // Un panel dentro de otro conserva la ventana de verdad, la del de más afuera.
    val ventana = LocalNxVentana.current ?: base
    CompositionLocalProvider(LocalConfiguration provides propia, LocalNxVentana provides ventana) { Box(modifier) { content() } }
}

/** La ventana completa cuando se está dentro de un [NxPanel]; `null` fuera de paneles. */
val LocalNxVentana = compositionLocalOf<Configuration?> { null }

/** Lo que mide la ventana aunque se pregunte desde un panel: una hoja sale encima de los dos, no dentro de uno. */
@Composable
fun nxVentana(): Configuration = LocalNxVentana.current ?: LocalConfiguration.current

@Composable
fun nxVentanaDeEscritorio(): Boolean = nxVentana().let { NxAdaptable.modoEscritorio(it.screenWidthDp, it.screenHeightDp) }

/** El panel de la izquierda: del ancho que toca y con una línea fina a su derecha. */
@Composable
fun NxPanelDeLista(anchoDp: Int, content: @Composable () -> Unit) {
    NxPanel(anchoDp, Modifier.width(anchoDp.dp).fillMaxHeight()) { content() }
    Box(Modifier.width(1.dp).fillMaxHeight().background(NxTheme.colors.border))
}

/** El id de lo que está abierto a la derecha, para marcar su renglón en la lista. `null` en el teléfono. */
val LocalNxAbierto = compositionLocalOf<Long?> { null }

/** Lo que se pinta en el panel derecho: no lleva flecha a la lista, porque la lista está a la vista. */
val LocalNxEnPanelDerecho = compositionLocalOf { false }

/**
 * Cuenta que sube cuando lo abierto a la derecha pudo cambiar la lista (se cerró, se pasó a otro o lleva medio minuto abierto). En
 * el teléfono la lista se relee sola al volver; aquí nunca se fue, así que la pone entre sus claves de carga. Siempre 0 en el teléfono.
 */
val LocalNxRelectura = compositionLocalOf { 0 }

/** Lo que una lista puso en el panel derecho sin navegar: el detalle que en el teléfono es una hoja o tapa la lista. */
class NxAcoplada(val id: Long, val titulo: String?, val cerrar: () -> Unit, val contenido: @Composable () -> Unit)

/** El lugar del panel derecho donde una lista pone su hoja ([NxSheet] con `idEnPanel`) o su ficha ([NxEnMuelle]). */
class NxMuelle {
    var puesta by mutableStateOf<NxAcoplada?>(null)
        private set

    private val pila = mutableListOf<NxAcoplada>()

    /** Lo último que se abre va encima; al cerrarlo vuelve lo que estaba (el préstamo sobre la ficha de la unidad). */
    fun poner(hoja: NxAcoplada) {
        pila += hoja
        puesta = hoja
    }

    fun quitar(hoja: NxAcoplada) {
        pila -= hoja
        puesta = pila.lastOrNull()
    }

    fun cerrarTodo() = pila.toList().asReversed().forEach { it.cerrar() }

    /** Lo que se abrió solo al entrar ([NxAbrirPrimero]): el gesto de atrás sale del módulo en vez de vaciar el panel. */
    var idAutomatico by mutableStateOf<Long?>(null)

    /** Lo que se ve ahora no tiene detalle (el organigrama de Usuarios): la lista toma todo el ancho. */
    var soloLista by mutableStateOf(false)
}

/** `null` en el teléfono, en la tableta parada y dentro del propio panel derecho: ahí la hoja sigue siendo hoja. */
val LocalNxMuelle = compositionLocalOf<NxMuelle?> { null }

/** Pone [contenido] en el panel derecho mientras siga en la composición; el gesto de atrás lo cierra. */
@Composable
fun NxEnMuelle(muelle: NxMuelle, id: Long, onCerrar: () -> Unit, titulo: String? = null, contenido: @Composable () -> Unit) {
    val actual by rememberUpdatedState(contenido)
    val cerrar by rememberUpdatedState(onCerrar)
    DisposableEffect(muelle, id, titulo) {
        val puesta = NxAcoplada(id, titulo, cerrar = { cerrar() }, contenido = { actual() })
        muelle.poner(puesta)
        onDispose { muelle.quitar(puesta) }
    }
    BackHandler(enabled = muelle.idAutomatico != id) { cerrar() }
}

/**
 * Al entrar, el panel derecho abre el primer renglón, como el correo en una tableta: dos tercios de pantalla que solo decían «Elige…»
 * no servían de nada. Una vez por visita: si la persona lo cierra, no vuelve a abrirse solo. En el teléfono no hace nada.
 */
@Composable
fun NxAbrirPrimero(
    id: Long?,
    /** El filtro de la lista: al cambiarlo, el panel pasa al primero de lo que quedó a la vista. */
    filtro: String = "",
    abrir: (Long) -> Unit,
) {
    val muelle = LocalNxMuelle.current ?: return
    val abierto = LocalNxAbierto.current
    val alAbrir by rememberUpdatedState(abrir)
    var hecho by rememberSaveable { mutableStateOf(false) }
    var filtroVisto by rememberSaveable { mutableStateOf(filtro) }
    LaunchedEffect(id, abierto, filtro) {
        if (filtro != filtroVisto && id != null) {
            filtroVisto = filtro
            hecho = true
            if (abierto != id) {
                muelle.idAutomatico = id
                alAbrir(id)
            }
        } else if (abierto != null) {
            hecho = true
        } else if (!hecho && id != null) {
            hecho = true
            muelle.idAutomatico = id
            alAbrir(id)
        }
    }
}

/** Con [activo], la lista usa todo el ancho y el panel derecho no se ve. Si algo está abierto a la derecha, el panel se queda. */
@Composable
fun NxSoloLista(activo: Boolean) {
    val muelle = LocalNxMuelle.current ?: return
    DisposableEffect(muelle, activo) {
        muelle.soloLista = activo
        onDispose { muelle.soloLista = false }
    }
}

/** El renglón de lo que está abierto a la derecha, en el verde suave de la marca, como la lista del chat en la web. */
@Composable
fun Modifier.nxRenglonAbierto(id: Long?): Modifier =
    if (id != null && LocalNxAbierto.current == id) {
        this.background(NxTheme.colors.brandSoft).semantics { selected = true }
    } else {
        this
    }

/** Lo mismo que [nxRenglonAbierto] para las listas de tarjetas sueltas (Clientes): un contorno de marca. */
@Composable
fun Modifier.nxTarjetaAbierta(id: Long?): Modifier =
    if (id != null && LocalNxAbierto.current == id) {
        this.border(2.dp, NxTheme.colors.brand, NxShapes.Card).semantics { selected = true }
    } else {
        this
    }

/** El panel derecho sin nada abierto: el dibujo del módulo y qué hacer, sin botones. */
@Composable
fun NxNadaAbierto(titulo: String, detalle: String, dibujo: String?) {
    val c = NxTheme.colors
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(
            Modifier.widthIn(max = 340.dp).padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (NxIconoColor.tiene(dibujo)) NxIconoColorCuadro(dibujo.orEmpty(), lado = 72.dp, modifier = Modifier.padding(bottom = 14.dp))
            Text(titulo, style = MaterialTheme.typography.titleMedium, color = c.fg, textAlign = TextAlign.Center)
            Text(detalle, style = MaterialTheme.typography.bodyMedium, color = c.fg2, textAlign = TextAlign.Center)
        }
    }
}

/**
 * El pie fijo de una pantalla (su botón principal). En el teléfono va de orilla a orilla con una línea arriba; en la tableta, sea
 * una columna centrada o el panel del detalle, es una tarjeta redondeada: una franja blanca se cortaba antes de la orilla.
 */
@Composable
fun NxLosaInferior(modifier: Modifier = Modifier, contenido: @Composable () -> Unit) {
    val c = NxTheme.colors
    val enPanel = LocalNxEnPanelDerecho.current
    val enColumna = (enPanel || NxAdaptable.tope(LocalConfiguration.current.screenWidthDp) != null) && !nxEnHoja()
    if (enColumna) {
        val forma = RoundedCornerShape(20.dp)
        Box(
            modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(start = if (enPanel) 12.dp else 0.dp, end = if (enPanel) 12.dp else 0.dp, bottom = 12.dp)
                .clip(forma)
                .background(c.card)
                .border(1.dp, c.border, forma),
        ) { contenido() }
    } else {
        Column(modifier.fillMaxWidth().background(c.card).navigationBarsPadding()) {
            HorizontalDivider(color = c.border)
            contenido()
        }
    }
}

private const val SIN_NADA = "panel/nada"

/** Lo que mide el panel de una tableta: la hoja acoplada lo llena como las demás fichas (a 680 quedaba más angosta que Reuniones o Viáticos). */
private const val ANCHO_DE_HOJA_ACOPLADA = 860

/** Lo que dice el panel derecho antes de abrir algo. */
data class NxTextoNada(val titulo: String, val detalle: String)

/**
 * La lista de un módulo con su detalle al lado. Los detalles ([rutas]) son las mismas pantallas y las mismas rutas del
 * teléfono, pero viven en una navegación propia dentro del panel derecho: abrir otro renglón, volver o cambiar de módulo no
 * mueve la lista. Cada panel lleva su barra: la de la izquierda, con las acciones del módulo; la de la derecha, con las del
 * detalle. En el teléfono y en la tableta parada se pinta solo la [lista] y [irA] navega como siempre.
 *
 * [claveDeCambio] es la marca con la que un formulario avisa «esto cambió» a la lista: aquí también se la pasa al detalle abierto.
 */
@Composable
fun NxListaConDetalle(
    entrada: NavBackStackEntry,
    irA: (String) -> Unit,
    nada: NxTextoNada,
    dibujo: String?,
    tituloDe: (String?) -> String,
    barraDeLista: @Composable (NxCabeceraDestino) -> Unit,
    rutas: NavGraphBuilder.(NavHostController) -> Unit,
    claveDeCambio: String? = null,
    /** De la ruta abierta, el id de su renglón. */
    idDe: (NavBackStackEntry) -> Long? = { it.arguments?.getString("id")?.toLongOrNull() },
    lista: @Composable (irA: (String) -> Unit) -> Unit,
) {
    if (!nxDosPaneles()) {
        lista(irA)
        return
    }
    val panel = rememberNavController()
    val muelle = remember { NxMuelle() }
    val visible by panel.currentBackStackEntryAsState()
    // El renglón marcado es el del detalle que se abrió desde la lista, aunque dentro se siga a su historial.
    var abierto by rememberSaveable { mutableStateOf<Long?>(null) }
    var relectura by remember { mutableIntStateOf(0) }
    var huboDetalle by remember { mutableStateOf(false) }
    LaunchedEffect(visible) {
        val actual = visible ?: return@LaunchedEffect
        if (huboDetalle) relectura++
        huboDetalle = actual.destination.route != SIN_NADA
        if (actual.destination.route == SIN_NADA) {
            abierto = null
        } else if (panel.previousBackStackEntry?.destination?.route == SIN_NADA) {
            abierto = idDe(actual)
        }
    }
    LaunchedEffect(huboDetalle) {
        while (huboDetalle) {
            delay(30_000)
            relectura++
        }
    }
    if (claveDeCambio != null) {
        val cambio by entrada.savedStateHandle.getStateFlow(claveDeCambio, false).collectAsState()
        LaunchedEffect(cambio) {
            if (cambio) panel.currentBackStackEntry?.takeIf { it.destination.route != SIN_NADA }?.savedStateHandle?.set(claveDeCambio, true)
        }
    }
    NxListaYPanel(
        barraDeLista = barraDeLista,
        lista = {
            CompositionLocalProvider(LocalNxAbierto provides (muelle.puesta?.id ?: abierto), LocalNxRelectura provides relectura, LocalNxMuelle provides muelle) {
                lista { ruta ->
                    // Lo que se abre navegando toma el lugar de la hoja que estuviera puesta.
                    muelle.cerrarTodo()
                    panel.navigate(ruta) {
                        popUpTo(SIN_NADA)
                        launchSingleTop = true
                    }
                }
            }
        },
        soloLista = muelle.soloLista && muelle.puesta == null && (visible?.destination?.route ?: SIN_NADA) == SIN_NADA,
        detalle = { cabecera ->
            val puesta = muelle.puesta
            Box(Modifier.fillMaxSize()) {
            // Con una hoja puesta, lo de abajo no se pinta: así la hoja va sobre la misma luz de fondo que el resto y no en un bloque gris.
            Column(Modifier.fillMaxSize().alpha(if (puesta != null) 0f else 1f)) {
                val ruta = visible?.destination?.route
                if (puesta == null && ruta != null && ruta != SIN_NADA) {
                    val masAdentro = panel.previousBackStackEntry?.destination?.route != SIN_NADA
                    NxTopBar(
                        title = cabecera.titulo ?: tituloDe(ruta),
                        onBack = if (masAdentro) ({ panel.popBackStack() }) else null,
                        actions = { cabecera.contenido?.invoke(this) },
                    )
                }
                val fichasDe = LocalFichasDe.current
                CompositionLocalProvider(LocalAbrirFicha provides remember(fichasDe, panel) { fichasDe(panel) }) {
                    NavHost(panel, startDestination = SIN_NADA, modifier = Modifier.weight(1f)) {
                        nxComposable(SIN_NADA) { NxNadaAbierto(nada.titulo, nada.detalle, dibujo) }
                        rutas(panel)
                    }
                }
            }
            if (puesta != null) {
                // Con `key`, tocar otro renglón estrena la hoja: el motivo escrito para uno no se le queda al siguiente.
                key(puesta.id) {
                    Column(
                        // No deja pasar los toques a lo que quedó abajo.
                        Modifier.fillMaxSize().pointerInput(Unit) {},
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        puesta.titulo?.let { NxTopBar(title = cabecera.titulo ?: it, onBack = null, actions = { cabecera.contenido?.invoke(this) }) }
                        Box(Modifier.weight(1f).widthIn(max = ANCHO_DE_HOJA_ACOPLADA.dp).fillMaxWidth()) { puesta.contenido() }
                    }
                }
            }
            }
        },
    )
}

/** Los dos paneles, cada uno con sus propias acciones de cabecera. */
@Composable
fun NxListaYPanel(
    barraDeLista: @Composable (NxCabeceraDestino) -> Unit,
    lista: @Composable () -> Unit,
    detalle: @Composable (NxCabeceraDestino) -> Unit,
    soloLista: Boolean = false,
) {
    val ancho = LocalConfiguration.current.screenWidthDp
    val anchoLista = if (soloLista) ancho else NxPaneles.anchoLista(ancho)
    val cabeceraLista = remember { NxCabeceraDestino() }
    val cabeceraDetalle = remember { NxCabeceraDestino() }
    Row(Modifier.fillMaxSize()) {
        NxPanelDeLista(anchoLista) {
            CompositionLocalProvider(LocalNxCabeceraAcciones provides cabeceraLista) {
                Column(Modifier.fillMaxSize()) {
                    CompositionLocalProvider(LocalNxCabeceraConTope provides soloLista) { barraDeLista(cabeceraLista) }
                    // Sola en la pantalla va centrada; sin `fillMaxWidth` el tope la dejaba pegada a la izquierda.
                    Box(Modifier.weight(1f).fillMaxWidth().then(if (soloLista) Modifier.nxTopeLegible() else Modifier)) { lista() }
                }
            }
        }
        // Sin ancho en vez de quitarlo: su navegación sigue viva y lo que se abra después tiene a dónde llegar.
        NxPanel(if (soloLista) ancho else ancho - anchoLista, if (soloLista) Modifier.width(0.dp).fillMaxHeight().clipToBounds() else Modifier.weight(1f).fillMaxHeight()) {
            CompositionLocalProvider(LocalNxCabeceraAcciones provides cabeceraDetalle, LocalNxEnPanelDerecho provides true) {
                detalle(cabeceraDetalle)
            }
        }
    }
}
