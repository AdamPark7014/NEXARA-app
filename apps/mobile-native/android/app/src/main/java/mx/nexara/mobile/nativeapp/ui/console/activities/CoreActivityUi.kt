package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Star
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.icon

/** Chip de estado con el color de la web (fondo 10 %, borde 35 %) y, si lo hay, su ícono. */
@Composable
fun ToneChip(text: String, color: Long? = null, modifier: Modifier = Modifier, icon: ImageVector? = null) {
    // Chip de estado único: píldora con fondo suave y texto `*-text` (AA), sin borde.
    val c = color?.let { nxTinta(it) }
    Box(
        modifier = modifier
            .clip(NxShapes.Pill)
            .background(c?.copy(alpha = 0.12f) ?: NxColors.NeutralSoft)
            .padding(horizontal = 10.dp, vertical = 4.dp),
    ) {
        NxIconText(
            text = text,
            icon = icon,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            color = c ?: NxColors.NeutralText,
            iconSize = 14.dp,
            spacing = 4.dp,
            maxLines = 1,
        )
    }
}

@Composable
fun ToneChip(tone: CoreActivityRules.Tone, modifier: Modifier = Modifier) {
    ToneChip(text = tone.label, color = tone.color, modifier = modifier, icon = tone.glyph?.icon)
}

/** Foto protegida en círculo o iniciales. */
@Composable
fun PersonAvatar(nombre: String?, url: String?, size: Dp = 44.dp) {
    if (!url.isNullOrBlank()) {
        ProtectedImage(
            url = url,
            contentDescription = null,
            modifier = Modifier.size(size).clip(CircleShape),
        )
    } else {
        Box(
            modifier = Modifier.size(size).clip(CircleShape).background(NxColors.BrandSoft),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                CoreActivityRules.initials(nombre),
                color = NxColors.BrandDark,
                fontWeight = FontWeight.Bold,
                fontSize = (size.value * 0.34f).sp,
            )
        }
    }
}

/** Cinco estrellas (ícono Material): las de la calificación en ámbar, el resto en gris. */
@Composable
fun StarsText(valor: Double?, fontSize: TextUnit = 14.sp) {
    val v = (valor ?: 0.0).roundToInt().coerceIn(0, 5)
    val starSize = (fontSize.value * 1.15f).dp
    Row(horizontalArrangement = Arrangement.spacedBy(1.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(5) { i ->
            Icon(
                Icons.Rounded.Star,
                contentDescription = null,
                tint = if (i < v) NxColors.WarningText else NxColors.BorderStrong,
                modifier = Modifier.size(starSize),
            )
        }
    }
}

@Composable
fun ProgressWithPct(pct: Double?, modifier: Modifier = Modifier) {
    val v = (pct ?: 0.0).coerceIn(0.0, 100.0)
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        LinearProgressIndicator(
            progress = { (v / 100.0).toFloat() },
            modifier = Modifier.weight(1f).height(8.dp).clip(RoundedCornerShape(999.dp)),
            color = if (v >= 100.0) nxTinta(CoreActivityRules.VERDE) else NxColors.Brand,
            trackColor = NxColors.Border,
        )
        Text("${v.roundToInt()}%", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
    }
}

/** Nota con fondo suave (indicaciones, avisos). */
@Composable
fun SoftNote(
    text: String,
    modifier: Modifier = Modifier,
    title: String? = null,
    color: Long? = null,
    icon: ImageVector? = null,
) {
    val c = color?.let { nxTinta(it) }
    if (icon != null) {
        Row(
            modifier = modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp))
                .background(c?.copy(alpha = 0.09f) ?: NxColors.Sunken)
                .padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Icon(
                icon,
                contentDescription = null,
                tint = c ?: NxColors.Muted,
                modifier = Modifier.padding(top = 1.dp).size(18.dp),
            )
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                if (!title.isNullOrBlank()) {
                    Text(title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
                }
                Text(text, fontSize = 13.sp, color = NxColors.Slate, lineHeight = 18.sp)
            }
        }
        return
    }
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(c?.copy(alpha = 0.09f) ?: NxColors.Sunken)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        if (!title.isNullOrBlank()) {
            Text(title, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = NxColors.Slate)
        }
        Text(text, fontSize = 13.sp, color = NxColors.Slate, lineHeight = 18.sp)
    }
}
