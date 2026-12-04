package mx.nexara.mobile.nativeapp.ui.theme

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.R

/**
 * Escala tipográfica NEXARA: la misma jerarquía que el panel web (títulos
 * seminegritas, cuerpo regular, etiquetas medianas) con tamaños legibles en
 * campo. La fuente es la del sistema para no cargar archivos extra.
 */
private val Base = FontFamily.Default

/**
 * Inter Tight (OFL, `res/font`) para títulos y cifras grandes, como Core en la web
 * (`--ui-font-display`). El cuerpo sigue en la fuente del sistema.
 */
val InterTight = FontFamily(
    Font(R.font.inter_tight_semibold, FontWeight.SemiBold),
    Font(R.font.inter_tight_bold, FontWeight.Bold),
)

/**
 * Escala fija del sistema de apps: título de pantalla 22 · sección 17 · cuerpo 15 · secundario 13 ·
 * mínima 12 (más 28 para cifras grandes). Interlineado 1.3–1.45×. Nada por debajo de 12.
 */
val Typography = Typography(
    displaySmall = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 1.21.em, letterSpacing = (-0.25).sp),
    headlineLarge = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 1.21.em, letterSpacing = (-0.25).sp),
    headlineMedium = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.Bold, fontSize = 28.sp, lineHeight = 1.21.em, letterSpacing = (-0.2).sp),
    headlineSmall = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.36.em),
    titleLarge = TextStyle(fontFamily = InterTight, fontWeight = FontWeight.SemiBold, fontSize = 22.sp, lineHeight = 1.36.em),
    titleMedium = TextStyle(fontFamily = Base, fontWeight = FontWeight.SemiBold, fontSize = 17.sp, lineHeight = 1.41.em),
    titleSmall = TextStyle(fontFamily = Base, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 1.4.em),
    bodyLarge = TextStyle(fontFamily = Base, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 1.47.em),
    bodyMedium = TextStyle(fontFamily = Base, fontWeight = FontWeight.Normal, fontSize = 15.sp, lineHeight = 1.4.em),
    bodySmall = TextStyle(fontFamily = Base, fontWeight = FontWeight.Normal, fontSize = 13.sp, lineHeight = 1.38.em),
    labelLarge = TextStyle(fontFamily = Base, fontWeight = FontWeight.SemiBold, fontSize = 15.sp, lineHeight = 1.33.em),
    labelMedium = TextStyle(fontFamily = Base, fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 1.38.em),
    labelSmall = TextStyle(fontFamily = Base, fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 1.33.em),
)
