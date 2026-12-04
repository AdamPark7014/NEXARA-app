package mx.nexara.mobile.nativeapp.ui.enterprise

import android.os.Build
import android.provider.Settings
import android.view.HapticFeedbackConstants
import android.view.View
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView

/**
 * Cómo se SIENTE la app (dirección v2): hápticos con significado, resorte de 0.35 s y respuesta al
 * tocar en todo. Respeta «Quitar animaciones» del sistema: sin movimiento, fundido corto.
 */
class NxHaptics internal constructor(private val vista: View) {
    /** Un toque suave: cambiar de chip, de pestaña, soltar una acción. */
    fun tick() {
        vista.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
    }

    /** Éxito: aprobar, registrar, terminar. En Android 11+ es el háptico de «confirmar» del sistema. */
    fun exito() {
        vista.performHapticFeedback(
            if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.LONG_PRESS,
        )
    }

    /** Algo no se pudo: rechazo o error. */
    fun rechazo() {
        vista.performHapticFeedback(
            if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS,
        )
    }

    /** Se cruzó el umbral de un gesto (deslizar para aprobar, bloquear la grabación). */
    fun umbral() {
        vista.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS)
    }
}

@Composable
fun rememberNxHaptics(): NxHaptics {
    val vista = LocalView.current
    return remember(vista) { NxHaptics(vista) }
}

/** `true` si la persona quitó las animaciones en Ajustes del teléfono (escala de animación = 0). */
@Composable
fun rememberReducirMovimiento(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        runCatching {
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        }.getOrDefault(false)
    }
}

/** Lo lee la navegación (que no es composable) para decidir si anima o solo funde. Lo fija el tema. */
object NxMovimientoGlobal {
    @Volatile
    var reducir: Boolean = false
}

object NxMovimiento {
    /** Resorte de la dirección v2: ≈ 0.35 s, sin rebote exagerado. */
    fun <T> resorte(): AnimationSpec<T> = spring(dampingRatio = 0.82f, stiffness = Spring.StiffnessMediumLow)

    /** Con «reducir movimiento»: un fundido corto en lugar del resorte. */
    fun <T> fundido(): AnimationSpec<T> = tween(durationMillis = 120)

    fun <T> segun(reducir: Boolean): AnimationSpec<T> = if (reducir) fundido() else resorte()

    /** Escala de un objeto pulsado. */
    const val ESCALA_PRESIONADO = 0.97f
}

/**
 * Respuesta al tocar: el elemento se encoge un 3 % mientras el dedo está encima y vuelve con resorte.
 * Va con el [interactionSource] del mismo `clickable`.
 */
@Composable
fun Modifier.nxPresion(interactionSource: MutableInteractionSource): Modifier {
    val reducir = rememberReducirMovimiento()
    val presionado by interactionSource.collectIsPressedAsState()
    val escala by animateFloatAsState(
        targetValue = if (presionado && !reducir) NxMovimiento.ESCALA_PRESIONADO else 1f,
        animationSpec = NxMovimiento.segun(reducir),
        label = "nxPresion",
    )
    return this.graphicsLayer {
        scaleX = escala
        scaleY = escala
    }
}
