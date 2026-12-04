package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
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
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.util.lerp

/**
 * Cabecera única de las pestañas raíz (dirección v2, decisión 3): título grande de 34 que se encoge a 17
 * al desplazar la lista, avatar a la izquierda y las acciones de la pantalla a la derecha. La campana
 * vive solo en Inicio. Las pantallas de detalle siguen con [NxTopBar] (flecha de volver).
 *
 * El colapso lo mueve [NxCabeceraEstado], que se conecta con `Modifier.nestedScroll` al contenedor de la
 * pantalla: cualquier lista de adentro (LazyColumn, scroll vertical) lo mueve sin cambiar su código.
 */
object NxCabeceraMedidas {
    val Expandida = 104.dp
    val Colapsada = 56.dp
    const val TituloGrande = 34f
    const val TituloChico = 17f
}

@Stable
class NxCabeceraEstado(
    private val maxPx: Float,
    private val minPx: Float,
) {
    var alturaPx by mutableFloatStateOf(maxPx)
        private set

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
                return Offset(0f, alturaPx - antes)
            }
            return Offset.Zero
        }

        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
            val dy = available.y
            if (dy > 0f && alturaPx < maxPx) {
                val antes = alturaPx
                alturaPx = (alturaPx + dy).coerceIn(minPx, maxPx)
                return Offset(0f, alturaPx - antes)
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

/** La barra grande: avatar a la izquierda (abre el perfil), título que se encoge y las acciones de la pantalla. */
@Composable
fun NxLargeTopBar(
    titulo: String,
    estado: NxCabeceraEstado,
    modifier: Modifier = Modifier,
    avatar: (@Composable () -> Unit)? = null,
    onAvatar: (() -> Unit)? = null,
    descripcionAvatar: String = "Mi perfil",
    acciones: (@Composable RowScope.() -> Unit)? = null,
) {
    val f = estado.fraccion
    val alto = with(LocalDensity.current) { estado.alturaPx.toDp() }
    val tam = lerp(NxCabeceraMedidas.TituloChico, NxCabeceraMedidas.TituloGrande, f)
    Column(modifier.background(NxColors.Surface)) {
        Box(
            Modifier
                .windowInsetsPadding(WindowInsets.statusBars)
                .fillMaxWidth()
                .height(alto),
        ) {
            // Fila de arriba: avatar y acciones, centrados en los 56 de la barra colapsada.
            Row(
                Modifier
                    .fillMaxWidth()
                    .height(NxCabeceraMedidas.Colapsada)
                    .padding(horizontal = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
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
                Box(Modifier.weight(1f))
                if (acciones != null) acciones()
            }
            // El título: abajo a la izquierda cuando está expandida; al centro de la fila, tras el avatar, al colapsar.
            val izq = lerp(if (avatar != null) 56f else 16f, 16f, f).dp
            val abajo = lerp(((NxCabeceraMedidas.Colapsada.value - tam * 1.3f) / 2f).coerceAtLeast(0f), 6f, f).dp
            Text(
                titulo,
                modifier = Modifier
                    .align(Alignment.BottomStart)
                    .padding(start = izq, bottom = abajo, end = 72.dp)
                    .semantics { heading() },
                color = NxColors.Slate,
                fontSize = tam.sp,
                lineHeight = (tam * 1.2f).sp,
                fontWeight = if (f > 0.5f) FontWeight.Bold else FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        // El divisor solo aparece cuando la lista ya se movió: colapsada.
        if (f < 0.05f) HorizontalDivider(color = NxColors.Border, thickness = 1.dp)
    }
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
