package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.common.AvatarFoto

/** Estado de una persona como punto de 12 (dirección v2): nunca anillo más glifo. */
enum class NxPresencia { Ninguna, Trabajando, SinActividad, Atrasada, SinEntrada }

/**
 * Avatar: foto real encima de las iniciales; si no hay foto (o no llega), las iniciales sobre un color estable por persona (ocho tintas apagadas, el
 * mismo nombre siempre da el mismo color) y, si se pide, el estado como punto de 12 con borde del fondo.
 */
@Composable
fun NxAvatar(
    nombre: String?,
    modifier: Modifier = Modifier,
    fotoUrl: String? = null,
    lado: Dp = 40.dp,
    presencia: NxPresencia = NxPresencia.Ninguna,
    /** Solo se usa si no hay nombre (id de la persona): el color sale del nombre para que no cambie entre pantallas. */
    semilla: String? = null,
) {
    val oscuro = NxTheme.colors.isDark
    val c = NxTheme.colors
    val iniciales = remember(nombre) {
        nombre.orEmpty().trim().split(Regex("\\s+")).filter { it.isNotBlank() }.take(2)
            .joinToString("") { it.take(1) }.uppercase().ifBlank { "?" }
    }
    // El color sale del NOMBRE: la misma persona se ve igual en la cabecera, el perfil, el chat y las listas. La
    // semilla (id) solo desempata cuando no hay nombre que dar.
    val tinta = remember(nombre, semilla, oscuro) { NxTintas.dePersona((nombre?.trim()?.takeIf { it.isNotBlank() } ?: semilla).orEmpty().ifBlank { "?" }, oscuro) }
    val sinPersona = nombre.isNullOrBlank() && semilla.isNullOrBlank()
    Box(modifier.size(lado).clearAndSetSemantics { }, contentAlignment = Alignment.Center) {
        // Las iniciales sobre el color de la persona van SIEMPRE debajo; la foto, si hay, se pinta encima cuando llega. Así, mientras carga, sin señal o si el
        // archivo ya no existe, se ve la persona (no un círculo gris con un ícono roto).
        Box(Modifier.size(lado).clip(CircleShape).background(if (sinPersona) c.brandSoft else tinta), contentAlignment = Alignment.Center) {
            Text(iniciales, color = if (sinPersona) c.brandText else Color.White, fontWeight = FontWeight.SemiBold, fontSize = (lado.value * 0.38f).sp)
        }
        if (!fotoUrl.isNullOrBlank()) {
            AvatarFoto(url = fotoUrl, modifier = Modifier.size(lado).clip(CircleShape))
        }
        if (presencia != NxPresencia.Ninguna) {
            val color = when (presencia) {
                NxPresencia.Trabajando -> c.success
                NxPresencia.SinActividad -> c.warning
                NxPresencia.Atrasada -> c.danger
                NxPresencia.SinEntrada -> c.muted
                NxPresencia.Ninguna -> Color.Transparent
            }
            Box(
                Modifier
                    .align(Alignment.BottomEnd)
                    .offset(x = 1.dp, y = 1.dp)
                    .size(12.dp)
                    .clip(CircleShape)
                    .background(color)
                    .border(2.dp, c.card, CircleShape),
            )
        }
    }
}
