package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * Lista agrupada sin borde (dirección v2, decisión 2): superficie blanca sobre el fondo de página,
 * separador fino con sangría y radio de 20. La tarjeta con borde queda solo para el protagonista de la
 * pantalla; todo lo demás va en grupos como estos.
 */
object NxAgrupadaMedidas {
    val Radio = 22.dp
    val AltoFila = 56.dp
    val SangriaSeparador = 16.dp
}

val NxFormaGrupo = RoundedCornerShape(NxAgrupadaMedidas.Radio)

/** Un grupo de filas: encabezado opcional (13, mayúscula inicial) y pie opcional encima/debajo de la superficie. */
@Composable
fun NxGrupo(
    modifier: Modifier = Modifier,
    titulo: String? = null,
    pie: String? = null,
    color: androidx.compose.ui.graphics.Color = NxColors.Card,
    /** Fase 0 del Inicio premium: el grupo como superficie de vidrio ([nxVidrio]) en vez de la tarjeta lisa. Solo Inicio lo pide. */
    vidrio: Boolean = false,
    contenido: @Composable ColumnScope.() -> Unit,
) {
    Column(modifier.fillMaxWidth()) {
        if (titulo != null) {
            // Mismo encabezado que NxSectionTitle (17 seminegrita, alineado con el borde del grupo): antes iba en
            // gris, a 32 dp del borde de la pantalla, y cada pantalla tenía dos estilos de título.
            Text(
                titulo,
                style = MaterialTheme.typography.titleMedium.copy(fontSize = 19.sp),
                fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold,
                color = NxColors.Slate,
                modifier = Modifier
                    .padding(bottom = 8.dp)
                    .semantics { heading() },
            )
        }
        Column(
            Modifier
                .fillMaxWidth()
                .then(
                    if (vidrio) {
                        Modifier.nxVidrio(NxFormaGrupo)
                    } else {
                        // En la página y en las hojas, tarjeta con filo y sombra baja, igual que en iPhone.
                        if (color == NxColors.Card || nxEnHoja()) Modifier.nxTarjeta(NxFormaGrupo) else Modifier.clip(NxFormaGrupo).background(color)
                    },
                ),
            content = contenido,
        )
        if (pie != null) {
            Text(
                pie,
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                modifier = Modifier.padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, top = 8.dp),
            )
        }
    }
}

/** Desde este ancho dos filas caben cómodas una junto a otra (tableta acostada). */
private val AnchoDeParejas = 760.dp

/**
 * Las filas de un grupo: una debajo de otra en el teléfono y de dos en dos en la tableta acostada, donde una sola columna dejaba
 * medio renglón en blanco y la mitad de la lista fuera de la pantalla. Para renglones con acciones, que no abren una ficha.
 * [abierta]: en la tableta acostada la lista se acomoda a la izquierda y su detalle ([debajo]) sale a la derecha; como acordeón
 * empujaba a los demás y dejaba un hueco en blanco a su lado. En el teléfono, el detalle va debajo de su renglón.
 */
@Composable
fun <T> NxParejas(
    items: List<T>,
    abierta: (T) -> Boolean = { false },
    separador: @Composable () -> Unit = { HorizontalDivider(color = NxColors.BorderSubtle, modifier = Modifier.padding(start = 14.dp)) },
    debajo: @Composable (T) -> Unit = {},
    fila: @Composable (T) -> Unit,
) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val ancho = maxWidth >= AnchoDeParejas
        val porRenglon = if (ancho && items.size > 1) 2 else 1
        val deQuien = items.firstOrNull(abierta).takeIf { ancho }
        Column(Modifier.fillMaxWidth()) {
            // El renglón abierto va hundido: así se sabe de quién es el detalle de la derecha.
            val hundido = NxTheme.colors.sunken
            if (deQuien != null) {
                val raya = NxColors.BorderSubtle
                Row(
                    Modifier.fillMaxWidth().drawBehind {
                        drawLine(raya, Offset(size.width / 2, 0f), Offset(size.width / 2, size.height), 1.dp.toPx())
                    },
                ) {
                    Column(Modifier.weight(1f)) {
                        items.forEachIndexed { i, item ->
                            if (i > 0) separador()
                            Column(Modifier.fillMaxWidth().then(if (abierta(item)) Modifier.background(hundido) else Modifier)) { fila(item) }
                        }
                    }
                    Column(Modifier.weight(1f).padding(top = 12.dp)) {
                        // Otra persona estrena su detalle: nada de lo escrito en la anterior se queda.
                        androidx.compose.runtime.key(items.indexOf(deQuien)) { debajo(deQuien) }
                    }
                }
            } else items.chunked(porRenglon).forEachIndexed { i, juntos ->
                if (i > 0) separador()
                if (porRenglon == 1) {
                    fila(juntos.first())
                    if (abierta(juntos.first())) debajo(juntos.first())
                } else {
                    // Una raya entre las dos columnas: sin ella dos solicitudes con botones parecían una sola.
                    val raya = NxColors.BorderSubtle
                    Row(
                        Modifier.fillMaxWidth().drawBehind {
                            if (juntos.size > 1) drawLine(raya, Offset(size.width / 2, 0f), Offset(size.width / 2, size.height), 1.dp.toPx())
                        },
                    ) {
                        juntos.forEach { Column(Modifier.weight(1f)) { fila(it) } }
                        if (juntos.size == 1) Spacer(Modifier.weight(1f))
                    }
                }
            }
        }
    }
}

/** Pinta [items] como filas de un mismo grupo: el separador fino va entre filas, no tras la última. */
@Composable
fun <T> NxGrupoLista(
    items: List<T>,
    modifier: Modifier = Modifier,
    titulo: String? = null,
    pie: String? = null,
    fila: @Composable (item: T, esUltima: Boolean) -> Unit,
) {
    NxGrupo(modifier = modifier, titulo = titulo, pie = pie) {
        items.forEachIndexed { i, item -> fila(item, i == items.lastIndex) }
    }
}

/**
 * Una fila de lista agrupada: [principal] arriba (16, seminegrita), [secundario] debajo (13–15 gris),
 * algo a la izquierda ([inicio]) y a la derecha ([fin], por omisión la flecha cuando es tocable).
 * Alto mínimo de 56 (no fijo: crece con el texto grande). Una sola unidad para TalkBack.
 */
@Composable
fun NxFila(
    principal: String,
    modifier: Modifier = Modifier,
    secundario: String? = null,
    inicio: (@Composable () -> Unit)? = null,
    fin: (@Composable () -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    separador: Boolean = true,
    /** Sangría del separador: por omisión alineado con el texto (16 + el ancho de [inicio]). */
    sangriaSeparador: Dp? = null,
    flecha: Boolean = onClick != null && fin == null,
    maxLineasSecundario: Int = 2,
    /** 1 en listas que se comparan de un vistazo (aprobaciones): todas las filas del mismo alto. */
    maxLineasPrincipal: Int = 2,
    /** Rojo solo en lo que quita o cancela. */
    colorPrincipal: Color = NxColors.Slate,
    negrita: Boolean = true,
    /** Una tercera línea dentro de la fila (p. ej. «Vence en 2 días»): queda ANTES del separador, con su fila. */
    extra: (@Composable () -> Unit)? = null,
) {
    val fuente = remember { MutableInteractionSource() }
    val sangria = sangriaSeparador ?: if (inicio != null) 68.dp else NxAgrupadaMedidas.SangriaSeparador
    Column(modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .then(
                    if (onClick != null) {
                        Modifier
                            .nxPresion(fuente)
                            .clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), role = Role.Button, onClick = onClick)
                    } else {
                        Modifier
                    },
                )
                .heightIn(min = NxAgrupadaMedidas.AltoFila)
                .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            inicio?.invoke()
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    principal,
                    style = if (negrita) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyLarge,
                    color = colorPrincipal,
                    maxLines = maxLineasPrincipal,
                    overflow = TextOverflow.Ellipsis,
                )
                if (!secundario.isNullOrBlank()) {
                    Text(
                        secundario,
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Muted,
                        maxLines = maxLineasSecundario,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                extra?.invoke()
            }
            fin?.invoke()
            if (flecha) {
                Icon(
                    Icons.AutoMirrored.Filled.KeyboardArrowRight,
                    contentDescription = null,
                    tint = NxColors.Muted,
                    modifier = Modifier.size(20.dp),
                )
            }
        }
        if (separador) {
            HorizontalDivider(
                modifier = Modifier.padding(start = sangria),
                color = NxColors.BorderSubtle,
                thickness = 0.5.dp,
            )
        }
    }
}

/** El mosaico de color de un módulo: fondo de la tinta, glifo blanco, radio ≈ 25 % (continuo) y tamaño [lado]. */
@Composable
fun NxMosaico(
    tinta: NxTinta,
    icono: androidx.compose.ui.graphics.vector.ImageVector,
    modifier: Modifier = Modifier,
    lado: Dp = 56.dp,
    /** Clave del módulo: si tiene dibujo de color, va ese sobre su cuadro tintado (24-12: el mismo ícono en Android, iPhone y web). */
    clave: String? = null,
) {
    if (clave != null && NxIconoColor.tiene(clave)) {
        Box(modifier) { NxIconoTintado(clave, lado) }
        return
    }
    Box(
        modifier
            .size(lado)
            .clip(RoundedCornerShape(lado * 0.25f))
            .background(tinta.relleno),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icono, contentDescription = null, tint = androidx.compose.ui.graphics.Color.White, modifier = Modifier.size(lado * 0.5f))
    }
}

/** Espacio fijo a la izquierda para alinear texto sin ícono con filas que sí lo traen. */
@Composable
fun NxHueco(ancho: Dp) {
    androidx.compose.foundation.layout.Spacer(Modifier.width(ancho))
}

/**
 * Esqueleto con la forma REAL de Inicio (dirección v2): opcionalmente un bloque grande arriba (la tarjeta «Ahora» o las
 * dos cifras) y una lista agrupada de [filas] con su mosaico, dos renglones y la cifra. No una pila de tarjetas con borde.
 */
@Composable
fun NxEsqueletoInicio(filas: Int = 4, bloqueAlto: androidx.compose.ui.unit.Dp? = 120.dp, dosBloques: Boolean = false, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth(), verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
        if (bloqueAlto != null) {
            if (dosBloques) {
                Row(horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp)) {
                    NxSkeletonBlock(Modifier.weight(1f), height = bloqueAlto, cornerRadius = NxAgrupadaMedidas.Radio)
                    NxSkeletonBlock(Modifier.weight(1f), height = bloqueAlto, cornerRadius = NxAgrupadaMedidas.Radio)
                }
            } else {
                NxSkeletonBlock(Modifier.fillMaxWidth(), height = bloqueAlto, cornerRadius = NxAgrupadaMedidas.Radio)
            }
        }
        NxGrupo {
            repeat(filas) { i ->
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp),
                ) {
                    NxSkeletonBlock(Modifier.size(40.dp), height = 40.dp, cornerRadius = 10.dp)
                    Column(Modifier.weight(1f), verticalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                        NxSkeletonBlock(Modifier.fillMaxWidth(0.6f), height = 14.dp)
                        NxSkeletonBlock(Modifier.fillMaxWidth(0.4f), height = 12.dp)
                    }
                    NxSkeletonBlock(Modifier.width(52.dp), height = 14.dp)
                }
                if (i < filas - 1) HorizontalDivider(modifier = Modifier.padding(start = 68.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
            }
        }
    }
}
