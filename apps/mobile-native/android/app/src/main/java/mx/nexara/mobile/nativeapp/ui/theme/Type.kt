package mx.nexara.mobile.nativeapp.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/**
 * Tipografía del sistema (dirección v2, decisión 1): Roboto del teléfono con el escalado que la persona
 * eligió en Ajustes, sin fuentes propias ni pesos inventados. Solo 400 / 600 / 700.
 *
 * Escala: título grande 34 · título de pantalla 22 · sección 17 · cuerpo 16 · secundario 15 · apoyo 13
 * (mínimo, también en chips, pestañas, horas e insignias). Interlineado 1.3–1.45×. Todo en `sp`: crece con
 * el tamaño de letra del teléfono y con el ajuste propio de «Mi perfil» (ver [NxPreferencias]).
 */
private val Sistema = FontFamily.Default

/**
 * Antes era Inter Tight (títulos y cifras). Ahora apunta a la fuente del sistema para que las pantallas
 * que aún nombran `InterTight` se vean igual que el resto sin tocarlas.
 */
val InterTight: FontFamily = Sistema

val Typography = Typography(
    displaySmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Bold, fontSize = 34.sp, lineHeight = 1.2.em),
    headlineLarge = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Bold, fontSize = 34.sp, lineHeight = 1.2.em),
    headlineMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 1.21.em),
    headlineSmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.3.em),
    titleLarge = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.3.em),
    titleMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 1.38.em),
    titleSmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 1.38.em),
    bodyLarge = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 1.45.em),
    bodyMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 1.4.em),
    bodySmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 1.38.em),
    labelLarge = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 1.3.em),
    labelMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 1.35.em),
    labelSmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 1.35.em),
)
