package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Archive
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp

/**
 * Cabecera única de las pestañas raíz (dirección v2, decisión 3): título de 30 que se encoge a 20
 * al desplazar la lista, y a la derecha las acciones de la pantalla y el avatar. La campana
 * vive solo en Inicio. Las pantallas de detalle siguen con [NxTopBar] (flecha de volver).
 *
 * El colapso lo mueve [NxCabeceraEstado], que se conecta con `Modifier.nestedScroll` al contenedor de la
 * pantalla: cualquier lista de adentro (LazyColumn, scroll vertical) lo mueve sin cambiar su código.
 */
object NxCabeceraMedidas {
    val Expandida = 68.dp
    val Colapsada = 56.dp
    /** Título expandido y colapsado: 30 → 22 (el 22 es el de [NxTopBar]: al colapsar son la misma cabecera). */
    const val TituloGrande = 30f
    const val TituloChico = 22f
}

@Stable
class NxCabeceraEstado(
    private val maxPx: Float,
    private val minPx: Float,
) {
    var alturaPx by mutableFloatStateOf(maxPx)
        private set

    /** En la raíz de un módulo la barra es siempre la compacta (como en iPhone): se sabe si la lista se movió, pero no cambia de alto. */
    var fija by mutableStateOf(false)
        internal set

    val altoPx: Float get() = if (fija) minPx else alturaPx

    /** 1 = expandida, 0 = colapsada. */
    val fraccion: Float get() = if (maxPx == minPx) 1f else ((alturaPx - minPx) / (maxPx - minPx)).coerceIn(0f, 1f)

    fun reiniciar() {
        alturaPx = maxPx
    }

    val conexion = object : NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
            val dy = available.y
            if (dy < 0f && alturaPx > minPx) {
                val antes = alturaPx
                alturaPx = (alturaPx + dy).coerceIn(minPx, maxPx)
                return if (fija) Offset.Zero else Offset(0f, alturaPx - antes)
            }
            return Offset.Zero
        }

        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
            val dy = available.y
            if (dy > 0f && alturaPx < maxPx) {
                val antes = alturaPx
                alturaPx = (alturaPx + dy).coerceIn(minPx, maxPx)
                return if (fija) Offset.Zero else Offset(0f, alturaPx - antes)
            }
            return Offset.Zero
        }
    }
}

@Composable
fun rememberNxCabeceraEstado(): NxCabeceraEstado {
    val d = LocalDensity.current
    return remember(d) {
        with(d) { NxCabeceraEstado(NxCabeceraMedidas.Expandida.toPx(), NxCabeceraMedidas.Colapsada.toPx()) }
    }
}

/**
 * Las acciones que una pantalla pone en la cabecera («Nueva», «Asignar»…). La pantalla las declara con
 * [NxCabeceraAcciones] y el shell las pinta a la derecha del título; así la pantalla no necesita su propia barra.
 */
@Stable
class NxCabeceraDestino {
    var contenido by mutableStateOf<(@Composable RowScope.() -> Unit)?>(null)

    /** Lo que está abierto dentro del módulo («Nuevo documento»): sustituye al nombre del módulo mientras dura. */
    var titulo by mutableStateOf<String?>(null)
}

val LocalNxCabeceraAcciones = compositionLocalOf<NxCabeceraDestino?> { null }

@Composable
fun NxCabeceraAcciones(contenido: @Composable RowScope.() -> Unit) {
    val destino = LocalNxCabeceraAcciones.current ?: return
    val ultimo by rememberUpdatedState(contenido)
    DisposableEffect(destino) {
        destino.contenido = { ultimo() }
        onDispose { destino.contenido = null }
    }
}

/** La pantalla que se abre dentro de un módulo se nombra en la barra, no en un segundo título debajo. */
@Composable
fun NxCabeceraTitulo(titulo: String) {
    val destino = LocalNxCabeceraAcciones.current ?: return
    DisposableEffect(destino, titulo) {
        destino.titulo = titulo
        onDispose { if (destino.titulo == titulo) destino.titulo = null }
    }
}

/** «Archivo» en la barra de un módulo: lo vencido, que se ve y se reactiva. El mismo ícono que en iOS. */
@Composable
fun NxBotonArchivo(onClick: () -> Unit) {
    IconButton(onClick = onClick) { Icon(Icons.Outlined.Archive, contentDescription = "Archivo", tint = NxTheme.colors.brandText) }
}

/**
 * La barra de las pestañas raíz y de la raíz de cada módulo en UNA sola fila (como la maqueta): el título a la izquierda
 * (28 que se encoge a 22 al desplazar, la misma fuente y posición que [NxTopBar]), las acciones de la pantalla y, en las pestañas,
 * la campana y el avatar de 40 (abre el perfil). En la raíz de un módulo lleva la flecha de volver y el cuadro de su ícono
 * ([moduloIcono]), siempre en el tamaño compacto, y la barra se pinta con la tinta suave de ese módulo (Ola 1 de UI/UX, 19-12-2026, puntos 1 y 2).
 */
@Composable
fun NxLargeTopBar(
    titulo: String,
    estado: NxCabeceraEstado,
    modifier: Modifier = Modifier,
    avatar: (@Composable () -> Unit)? = null,
    onAvatar: (() -> Unit)? = null,
    descripcionAvatar: String = "Mi perfil",
    acciones: (@Composable RowScope.() -> Unit)? = null,
    /** La campana de todas las pantallas raíz (la misma de Inicio, con su insignia); sin [onCampana] no se pinta. */
    unreadCount: Int = 0,
    onCampana: (() -> Unit)? = null,
    /** Raíz de un módulo: la flecha de volver a «Módulos». */
    onBack: (() -> Unit)? = null,
    moduloIcono: androidx.compose.ui.graphics.vector.ImageVector? = null,
    moduloColor: androidx.compose.ui.graphics.Color? = null,
    moduloClave: String? = null,
) {
    val f = estado.fraccion
    val enModulo = onBack != null
    androidx.compose.runtime.SideEffect { estado.fija = enModulo }
    val alto = if (enModulo) NxCabeceraMedidas.Colapsada else with(LocalDensity.current) { estado.altoPx.toDp() }
    val tam = if (enModulo) NxCabeceraMedidas.TituloChico else lerp(NxCabeceraMedidas.TituloChico, NxCabeceraMedidas.TituloGrande, f)
    NxFilaDeCabecera(
        titulo = titulo,
        tamTitulo = tam,
        alto = alto,
        modifier = modifier,
        onBack = onBack,
        moduloIcono = moduloIcono,
        moduloColor = moduloColor,
        moduloClave = moduloClave,
        // El divisor solo aparece cuando la lista ya se movió: colapsada.
        divisor = f < 0.05f,
        acciones = {
            if (acciones != null) acciones()
            if (onCampana != null) NxBellButton(unreadCount = unreadCount, onClick = onCampana)
            if (avatar != null) {
                Box(
                    Modifier
                        .size(NxMedidas.Tactil)
                        .clip(CircleShape)
                        .then(
                            if (onAvatar != null) {
                                Modifier.clickable(role = Role.Button, onClick = onAvatar)
                                    .semantics { contentDescription = descripcionAvatar }
                            } else {
                                Modifier
                            },
                        ),
                    contentAlignment = Alignment.Center,
                ) { avatar() }
            }
        },
    )
}

/** Un botón de la cabecera: glifo de 24 en 48 dp, con su descripción para TalkBack. */
@Composable
fun NxAccionCabecera(
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    descripcion: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tinte: androidx.compose.ui.graphics.Color = NxColors.Slate,
) {
    NxTactil(onClick = onClick, modifier = modifier, descripcion = descripcion) {
        androidx.compose.material3.Icon(icono, contentDescription = null, tint = tinte, modifier = Modifier.size(24.dp))
    }
}
