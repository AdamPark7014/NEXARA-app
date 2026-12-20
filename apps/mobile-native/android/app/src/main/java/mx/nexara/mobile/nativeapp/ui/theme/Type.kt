package mx.nexara.mobile.nativeapp.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import mx.nexara.mobile.nativeapp.R
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/**
 * Tipografía del sistema (dirección v2, decisión 1): Roboto del teléfono con el escalado que la persona
 * eligió en Ajustes, sin fuentes propias ni pesos inventados. Solo 400 / 600 / 700.
 *
 * Escala de CINCO tamaños (Ola 1 de UI/UX de teléfono, 19-12-2026; antes había seis con el 34 y el 17): cifra y título grande 28 ·
 * título de pantalla 22 · cuerpo y sección 16 (la sección se distingue por el peso, no por un tamaño más) · secundario 14 ·
 * apoyo 13 (mínimo, también en chips, pestañas, horas e insignias). Interlineado 1.3–1.45×. Todo en `sp`: crece con
 * el tamaño de letra del teléfono y con el ajuste propio de «Mi perfil» (ver [NxPreferencias]).
 */
private val Sistema = FontFamily.Default

/**
 * Títulos y cifras en Inter Tight, como las maquetas aprobadas el 16-12-2026 (y iOS). El cuerpo sigue en la
 * fuente del teléfono. Interletra cerrada (-0.02em) solo en tamaños de título.
 */
val InterTight: FontFamily = FontFamily(
    Font(R.font.inter_tight_semibold, FontWeight.SemiBold),
    Font(R.font.inter_tight_bold, FontWeight.Bold),
)
private val Cerrado = (-0.02).em

val Typography = Typography(
    displaySmall = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 28.sp, lineHeight = 1.2.em, letterSpacing = Cerrado),
    headlineLarge = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 28.sp, lineHeight = 1.2.em, letterSpacing = Cerrado),
    headlineMedium = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 28.sp, lineHeight = 1.21.em, letterSpacing = Cerrado),
    headlineSmall = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.3.em, letterSpacing = Cerrado),
    titleLarge = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.3.em, letterSpacing = Cerrado),
    titleMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 1.38.em),
    titleSmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 1.38.em),
    bodyLarge = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 1.45.em),
    bodyMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 1.4.em),
    bodySmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 1.38.em),
    labelLarge = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, lineHeight = 1.3.em),
    labelMedium = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 1.35.em),
    labelSmall = TextStyle(fontFamily = Sistema, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 1.35.em),
)
