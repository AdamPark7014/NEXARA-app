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
 * Tipografía de la plataforma: IBM Plex Sans en todo (Adam, 28-12-2026; antes Roboto en el texto e Inter Tight en los
 * títulos), igual que la web y el iPhone. Pesos 400 / 500 / 600 / 700.
 *
 * Escala (maqueta v4, 24-12-2026; la misma de iPhone en `NxV2Type`): título de pantalla 30 · título de módulo 22 · sección 19 ·
 * título de tarjeta 18 · fila y botón 15 · secundario 13 a 14 · nota 12. Todo en `sp`: crece con
 * el tamaño de letra del teléfono y con el ajuste propio de «Mi perfil» (ver [NxPreferencias]).
 */
val LetraNexara: FontFamily = FontFamily(
    Font(R.font.ibm_plex_sans_regular, FontWeight.Normal),
    Font(R.font.ibm_plex_sans_medium, FontWeight.Medium),
    Font(R.font.ibm_plex_sans_semibold, FontWeight.SemiBold),
    Font(R.font.ibm_plex_sans_bold, FontWeight.Bold),
)

/** Interletra cerrada (-0.02em) solo en tamaños de título. */
private val Cerrado = (-0.02).em

val Typography = Typography(
    displaySmall = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, lineHeight = 1.2.em, letterSpacing = Cerrado),
    headlineLarge = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, lineHeight = 1.2.em, letterSpacing = Cerrado),
    headlineMedium = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 30.sp, lineHeight = 1.2.em, letterSpacing = Cerrado),
    headlineSmall = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.3.em, letterSpacing = Cerrado),
    titleLarge = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.3.em, letterSpacing = Cerrado),
    titleMedium = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 18.sp, lineHeight = 1.38.em),
    titleSmall = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 1.38.em),
    bodyLarge = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.Normal, fontSize = 16.sp, lineHeight = 1.45.em),
    bodyMedium = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.Normal, fontSize = 14.sp, lineHeight = 1.4.em),
    bodySmall = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 1.38.em),
    labelLarge = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 1.3.em),
    labelMedium = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 1.35.em),
    labelSmall = TextStyle(fontFamily = LetraNexara, fontWeight = FontWeight.SemiBold, fontSize = 12.sp, lineHeight = 1.35.em),
)
