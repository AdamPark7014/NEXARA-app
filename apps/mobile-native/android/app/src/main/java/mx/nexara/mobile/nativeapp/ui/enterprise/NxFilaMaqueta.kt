package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

// El «lenguaje de lista» de la maqueta aprobada (Adam, 21-12-2026: «Exacto de eso hablo»). Espejo de `NxFilaMaqueta.swift`:
// listas agrupadas; cada fila con su dibujo de color en un cuadro TINTADO (o la foto de la persona), título, una línea abajo y la
// cifra a la derecha. Espaciado compacto.

object NxIconoTinte {
    fun color(clave: String): Color {
        val nombre = NxIconoColor.dibujo(clave) ?: clave
        return when (nombre) {
            "barras", "asistencia", "maleta", "cotizaciones", "chat", "herramientas", "comercial" -> Color(59, 125, 216).copy(alpha = 0.11f)
            "servicios", "reuniones" -> Color(124, 98, 201).copy(alpha = 0.12f)
            "operativo", "vehiculo" -> Color(240, 138, 60).copy(alpha = 0.13f)
            "aprobaciones", "actividades", "inicio", "usuarios", "tarjeta" -> Color(43, 179, 160).copy(alpha = 0.13f)
            "desempeno", "almacen" -> Color(245, 185, 66).copy(alpha = 0.17f)
            "incidencias" -> Color(229, 72, 58).copy(alpha = 0.11f)
            "factura" -> Color(201, 80, 122).copy(alpha = 0.12f)
            "pagos" -> Color(63, 174, 107).copy(alpha = 0.12f)
            else -> Color(107, 118, 134).copy(alpha = 0.10f)
        }
    }
}

/** El dibujo de color sobre su cuadro tintado (36 dp en filas). */
@Composable
fun NxIconoTintado(clave: String, lado: Dp = 36.dp) {
    Box(
        Modifier.size(lado).background(NxIconoTinte.color(clave), RoundedCornerShape(lado * 0.31f)),
        contentAlignment = Alignment.Center,
    ) {
        NxIconoColorDibujo(clave, lado * 0.62f)
    }
}

/** La cifra de la derecha: valor y, si hay, una nota chica abajo («de 19», «índice»). */
@Composable
fun NxValorFila(valor: String, nota: String? = null, color: Color = NxTheme.colors.fg) {
    Column(horizontalAlignment = Alignment.End) {
        Text(valor, style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold, fontFeatureSettings = "tnum"), color = color, maxLines = 1)
        if (!nota.isNullOrBlank()) Text(nota, fontSize = 11.sp, color = NxTheme.colors.muted, maxLines = 1)
    }
}

/** Una fila de lista: [izquierda] (dibujo tintado o foto), título, línea de abajo y lo de la derecha. */
@Composable
fun NxFilaMaqueta(
    titulo: String,
    modifier: Modifier = Modifier,
    subtitulo: String? = null,
    colorSubtitulo: Color = NxTheme.colors.muted,
    izquierda: (@Composable () -> Unit)? = null,
    derecha: (@Composable () -> Unit)? = null,
) {
    val c = NxTheme.colors
    Row(
        modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        izquierda?.invoke()
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(titulo, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (!subtitulo.isNullOrBlank()) {
                Text(subtitulo, fontSize = 13.sp, color = colorSubtitulo, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        derecha?.invoke()
    }
}

/** Encabezado de sección de la maqueta: título y «Ver …» en el color de marca. */
@Composable
fun NxSeccionMaqueta(
    titulo: String,
    modifier: Modifier = Modifier,
    accion: String? = null,
    onAccion: (() -> Unit)? = null,
    contenido: @Composable () -> Unit,
) {
    val c = NxTheme.colors
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(
                titulo,
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold, fontSize = 19.sp),
                color = c.fg,
                modifier = Modifier.weight(1f).semantics { heading() },
            )
            if (accion != null && onAccion != null) {
                // Alto de 32 como en iPhone; Compose extiende solo el área de toque a 48.
                Box(Modifier.heightIn(min = 32.dp).clickable(role = Role.Button, onClick = onAccion), contentAlignment = Alignment.Center) {
                    Text(accion, color = c.brandText, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                }
            }
        }
        contenido()
    }
}

/**
 * Las cifras que filtran, como chips de la maqueta 21-12 (igual que iOS `ActividadesCifras`): «Por atender 4», «Hechas hoy 1»;
 * el elegido en tinta. Un punto rojo si la pista habla de urgentes. Tocar el elegido otra vez lo suelta (lo decide quien llama).
 */
@Composable
fun NxChipsCifras(items: List<NxMetric>, seleccion: String?, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    if (items.isEmpty()) return
    val c = NxTheme.colors
    androidx.compose.foundation.layout.Row(
        modifier.fillMaxWidth().horizontalScroll(androidx.compose.foundation.rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        items.forEach { m ->
            val activa = seleccion != null && seleccion == m.clave
            val urgente = m.pista?.contains("urgente") == true
            val descripcion = listOfNotNull(m.etiqueta, m.valor, m.pista).joinToString(", ")
            androidx.compose.foundation.layout.Row(
                Modifier
                    .heightIn(min = NxMedidas.AltoChip)
                    .clip(androidx.compose.foundation.shape.CircleShape)
                    .background(if (activa) c.fg else c.card)
                    .border(1.dp, if (activa) Color.Transparent else c.border, androidx.compose.foundation.shape.CircleShape)
                    .clickable(role = androidx.compose.ui.semantics.Role.Button) { onSelect(m.clave) }
                    .semantics(mergeDescendants = true) { contentDescription = descripcion; selected = activa }
                    .padding(horizontal = 14.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Text(m.etiqueta, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (activa) c.surface else c.fg, maxLines = 1)
                Text(m.valor, fontSize = 13.sp, fontWeight = FontWeight.Bold, color = if (activa) c.surface.copy(alpha = 0.75f) else c.muted, maxLines = 1)
                if (urgente) {
                    androidx.compose.foundation.layout.Box(Modifier.size(7.dp).clip(androidx.compose.foundation.shape.CircleShape).background(c.danger))
                }
            }
        }
    }
}

/** La acción de una fila («Aprobar»): pastilla de 32 a la derecha; Compose extiende el toque a 48. Igual que `NxBotonDeFila` de iPhone. */
@Composable
fun NxBotonDeFila(
    titulo: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    lleno: Boolean = true,
    habilitado: Boolean = true,
) {
    val c = NxTheme.colors
    androidx.compose.foundation.layout.Box(
        modifier
            .heightIn(min = 32.dp)
            .clip(NxShapes.Pill)
            .background(if (!habilitado) c.sunken else if (lleno) NxProfundidad.BotonMedio else c.brandSoft)
            .clickable(enabled = habilitado, role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 6.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            titulo,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (!habilitado) c.fg2 else if (lleno) Color.White else c.brandText,
            maxLines = 1,
        )
    }
}

/** La acción redonda de una fila (el globo de chat): 36 a la vista, el toque llega a 48. */
@Composable
fun NxBotonRedondoDeFila(icono: androidx.compose.ui.graphics.vector.ImageVector, descripcion: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    val c = NxTheme.colors
    androidx.compose.foundation.layout.Box(
        modifier
            .size(36.dp)
            .clip(androidx.compose.foundation.shape.CircleShape)
            .background(c.brandSoft)
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = descripcion },
        contentAlignment = Alignment.Center,
    ) {
        androidx.compose.material3.Icon(icono, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
    }
}
