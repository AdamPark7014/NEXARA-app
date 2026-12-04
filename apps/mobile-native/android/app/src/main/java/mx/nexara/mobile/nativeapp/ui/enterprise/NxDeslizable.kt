package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.launch

/** Una acción que sale al deslizar una fila: «Fijar», «Silenciar», «Aprobar»… */
data class NxAccionDeslizable(
    val etiqueta: String,
    val icono: ImageVector,
    val fondo: Color,
    val onClick: () -> Unit,
    val texto: Color = Color.White,
)

/**
 * Fila que se desliza para enseñar sus acciones (dirección v2, decisión 5). Deslizar a la derecha enseña
 * [accionesInicio] y a la izquierda [accionesFin]; cada acción mide [anchoAccion]. Con [completarConGesto]
 * un deslizamiento largo ejecuta la primera acción de ese lado (aprobar con un gesto) y suena el háptico
 * de umbral al cruzar. TalkBack no desliza: las mismas acciones salen como acciones personalizadas.
 * Con «reducir movimiento» la fila vuelve sin resorte.
 */
@Composable
fun NxDeslizable(
    modifier: Modifier = Modifier,
    accionesInicio: List<NxAccionDeslizable> = emptyList(),
    accionesFin: List<NxAccionDeslizable> = emptyList(),
    anchoAccion: Dp = 84.dp,
    completarConGesto: Boolean = false,
    fondoContenido: Color = NxColors.Card,
    forma: Shape = RectangleShape,
    habilitado: Boolean = true,
    contenido: @Composable () -> Unit,
) {
    if (!habilitado || (accionesInicio.isEmpty() && accionesFin.isEmpty())) {
        Box(modifier) { contenido() }
        return
    }
    val densidad = LocalDensity.current
    val ancho = with(densidad) { anchoAccion.toPx() }
    val maxInicio = ancho * accionesInicio.size
    val maxFin = ancho * accionesFin.size
    val desplazamiento = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val haptics = rememberNxHaptics()
    val reducir = rememberReducirMovimiento()
    var cruzoUmbral by remember { mutableStateOf(false) }
    var anchoTotal by remember { mutableStateOf(0f) }

    fun cerrar() {
        scope.launch {
            if (reducir) desplazamiento.snapTo(0f) else desplazamiento.animateTo(0f, NxMovimiento.resorte())
        }
    }

    val acciones = accionesInicio + accionesFin
    val accesibles = acciones.map { a -> CustomAccessibilityAction(a.etiqueta) { a.onClick(); true } }

    Box(
        modifier
            .clip(forma)
            .semantics { customActions = accesibles },
    ) {
        // Fondo: las acciones del lado que se está enseñando.
        val x = desplazamiento.value
        Row(Modifier.matchParentSize(), horizontalArrangement = Arrangement.SpaceBetween) {
            Row(Modifier.fillMaxHeight()) {
                if (x > 0f) accionesInicio.forEach { a -> CasillaAccion(a, anchoAccion) { a.onClick(); cerrar() } }
            }
            Row(Modifier.fillMaxHeight()) {
                if (x < 0f) accionesFin.forEach { a -> CasillaAccion(a, anchoAccion) { a.onClick(); cerrar() } }
            }
        }
        Box(
            Modifier
                .offset { IntOffset(desplazamiento.value.roundToInt(), 0) }
                .background(fondoContenido)
                .draggable(
                    orientation = Orientation.Horizontal,
                    state = rememberDraggableState { delta ->
                        scope.launch {
                            val tope = if (completarConGesto) maxOf(anchoTotal, maxInicio) else maxInicio
                            val topeFin = if (completarConGesto) maxOf(anchoTotal, maxFin) else maxFin
                            val nuevo = (desplazamiento.value + delta).coerceIn(-topeFin, tope)
                            desplazamiento.snapTo(nuevo)
                            if (completarConGesto) {
                                val pasa = abs(nuevo) > anchoTotal * UMBRAL_COMPLETAR
                                if (pasa && !cruzoUmbral) haptics.umbral()
                                cruzoUmbral = pasa
                            }
                        }
                    },
                    onDragStopped = {
                        val x = desplazamiento.value
                        scope.launch {
                            when {
                                completarConGesto && cruzoUmbral -> {
                                    val a = (if (x > 0) accionesInicio else accionesFin).firstOrNull()
                                    cruzoUmbral = false
                                    a?.onClick()
                                    if (reducir) desplazamiento.snapTo(0f) else desplazamiento.animateTo(0f, NxMovimiento.resorte())
                                }
                                x > maxInicio * 0.45f && maxInicio > 0f -> desplazamiento.animateTo(maxInicio, NxMovimiento.segun(reducir))
                                -x > maxFin * 0.45f && maxFin > 0f -> desplazamiento.animateTo(-maxFin, NxMovimiento.segun(reducir))
                                else -> desplazamiento.animateTo(0f, NxMovimiento.segun(reducir))
                            }
                        }
                    },
                )
                .onSizeChanged { anchoTotal = it.width.toFloat() },
        ) { contenido() }
    }
    LaunchedEffect(habilitado) { if (!habilitado) desplazamiento.snapTo(0f) }
}

private const val UMBRAL_COMPLETAR = 0.55f

@Composable
private fun CasillaAccion(accion: NxAccionDeslizable, ancho: Dp, onClick: () -> Unit) {
    Column(
        Modifier
            .width(ancho)
            .fillMaxHeight()
            .background(accion.fondo)
            .clickable(role = Role.Button, onClick = onClick),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Icon(accion.icono, contentDescription = null, tint = accion.texto, modifier = Modifier.size(22.dp))
        Text(
            accion.etiqueta,
            color = accion.texto,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            maxLines = 1,
        )
    }
}
