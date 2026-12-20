package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.em

/**
 * Las cifras de dinero con los centavos más chicos (Ola 2 de UI/UX de teléfono, 19-12-2026, punto 7: «como iOS»).
 *
 * «$154,512.00» se lee primero por los pesos: los centavos van a 68 % del tamaño, en la misma línea base y el mismo color, y
 * la cifra deja de verse como un renglón de ceros. Una sola función para listas y totales: [NxDineroText] pinta el texto y
 * [NxDinero.anotar] lo arma para quien necesita un `AnnotatedString` (por ejemplo dentro de otro texto).
 *
 * Ojo: solo se le pasan importes. Cualquier «.dd» que siga a un dígito se achica (también el de «por grupo: equipos
 * $78,400.00 · materiales $12,600.00», que es lo que se quiere), así que no sirve para versiones («1.25») ni distancias.
 */
object NxDinero {
    /** Tamaño de los centavos respecto al de los pesos. */
    const val ESCALA_CENTAVOS = 0.68f

    // Un punto con exactamente dos dígitos, detrás de un dígito y sin otro dígito después: «.00» de «$1,234.00».
    private val CENTAVOS = Regex("""(?<=\d)\.\d{2}(?!\d)""")

    /** Los tramos de [texto] que son centavos («.00»), para pintarlos aparte y para probarlos sin Compose. */
    fun rangosDeCentavos(texto: String): List<IntRange> = CENTAVOS.findAll(texto).map { it.range }.toList()

    /** [texto] con cada «.dd» de importe a [escala] del tamaño del resto. Sin centavos devuelve el texto tal cual. */
    fun anotar(texto: String, escala: Float = ESCALA_CENTAVOS): AnnotatedString {
        val rangos = rangosDeCentavos(texto)
        if (rangos.isEmpty()) return AnnotatedString(texto)
        return buildAnnotatedString {
            var desde = 0
            rangos.forEach { r ->
                append(texto.substring(desde, r.first))
                withStyle(SpanStyle(fontSize = escala.em)) { append(texto.substring(r.first, r.last + 1)) }
                desde = r.last + 1
            }
            append(texto.substring(desde))
        }
    }
}

/**
 * Un importe en una lista o un total: los pesos al tamaño de [style] y los centavos más chicos ([NxDinero.ESCALA_CENTAVOS]).
 * Tabular, para que las columnas de una lista queden alineadas.
 */
@Composable
fun NxDineroText(
    texto: String,
    modifier: Modifier = Modifier,
    style: TextStyle = LocalTextStyle.current,
    color: Color = Color.Unspecified,
    fontWeight: FontWeight? = null,
    textAlign: TextAlign? = null,
    maxLines: Int = 1,
    overflow: TextOverflow = TextOverflow.Ellipsis,
) {
    val anotado = remember(texto) { NxDinero.anotar(texto) }
    Text(
        anotado,
        modifier = modifier,
        style = style.copy(fontFeatureSettings = "tnum"),
        color = color,
        fontWeight = fontWeight,
        textAlign = textAlign,
        maxLines = maxLines,
        overflow = overflow,
    )
}
