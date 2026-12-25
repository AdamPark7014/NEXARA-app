package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.more.KpisEquipoRules.Semaforo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTabs
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.bg
import mx.nexara.mobile.nativeapp.ui.enterprise.nxElegidoALaVista
import mx.nexara.mobile.nativeapp.ui.enterprise.punto

/**
 * Piezas que comparten las pantallas de consulta de «Más» (KPIs del equipo, proyectos, almacén,
 * cotizaciones, herramientas). Todo sale del sistema único de las apps (`NxCard`, `NxFilterPill`,
 * `NxSectionTitle`): aquí no hay tarjetas de Material con sombra ni pastillas hechas a mano.
 *
 * Los textos nunca llevan `sp` fijos ni alturas cerradas: con la letra grande del sistema las
 * tarjetas crecen en vez de cortar la frase.
 */

/** El semáforo del servidor con el tono del design system. */
fun Semaforo.tono(): NxTone = when (this) {
    Semaforo.VERDE -> NxTone.Success
    Semaforo.AMARILLO -> NxTone.Warning
    Semaforo.ROJO -> NxTone.Danger
    Semaforo.SIN_DATOS -> NxTone.Neutral
}

/**
 * Cinta de «esto que ves es de hace un momento».
 *
 * Aparece cuando un refresco falla y los datos viejos siguen en pantalla. Es lo
 * contrario de vaciar la lista: dice la verdad sin quitarle a nadie lo que
 * estaba leyendo.
 */
@Composable
fun MoreAvisoDesactualizado(
    mensaje: String,
    onCerrar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    NxCard(
        modifier = modifier,
        color = NxColors.WarningSoft,
        borderColor = NxColors.Warning.copy(alpha = 0.35f),
        contentPadding = PaddingValues(start = 16.dp, top = 4.dp, bottom = 4.dp, end = 4.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                Icons.Default.CloudOff,
                contentDescription = null,
                tint = NxColors.WarningText,
                modifier = Modifier.size(20.dp),
            )
            Column(modifier = Modifier.weight(1f).padding(vertical = 8.dp)) {
                Text(
                    "Sigues viendo lo último que se pudo cargar",
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.Slate,
                )
                Text(mensaje, style = MaterialTheme.typography.labelSmall, color = NxColors.WarningText)
            }
            IconButton(onClick = onCerrar, modifier = Modifier.size(NxMedidas.Tactil)) {
                Icon(
                    Icons.Default.Close,
                    contentDescription = "Ocultar el aviso",
                    tint = NxColors.WarningText,
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

/** Lo que acaba de quedar hecho («REQ-000002 enviado»): en verde, no con la cinta de «sin conexión». */
@Composable
fun MoreAvisoHecho(mensaje: String, onCerrar: () -> Unit, modifier: Modifier = Modifier, fallo: Boolean = false) {
    NxCard(modifier = modifier, contentPadding = PaddingValues(start = 16.dp, end = 4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                if (fallo) Icons.Default.ErrorOutline else Icons.Default.CheckCircle,
                contentDescription = null,
                tint = if (fallo) NxColors.DangerText else NxColors.Brand,
                modifier = Modifier.size(20.dp),
            )
            Text(mensaje, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.weight(1f).padding(vertical = 12.dp))
            IconButton(onClick = onCerrar, modifier = Modifier.size(NxMedidas.Tactil)) {
                Icon(Icons.Default.Close, contentDescription = "Ocultar el aviso", tint = NxColors.Muted, modifier = Modifier.size(18.dp))
            }
        }
    }
}

/**
 * Lo que esta pantalla NO hace, al pie: una tarjeta `info` del sistema ([NxInfoNote]), un solo estilo
 * en todos los módulos. Dice qué falta y dónde se hace, sin echar a nadie al navegador a volver a
 * iniciar sesión. Una frase corta; el detalle no va aquí.
 */
@Composable
fun MoreNotaDeAlcance(texto: String, modifier: Modifier = Modifier) {
    NxInfoNote(texto = texto, modifier = modifier.padding(top = NxMedidas.EntreTarjetas))
}

/** Una pastilla de filtro con su cuenta: «Necesitan atención 3». */
data class MorePastilla(
    val etiqueta: String,
    val conteo: Int? = null,
    val seleccionada: Boolean = false,
    val onClick: () -> Unit,
)

/**
 * Fila de pastillas que se desliza en horizontal, con el degradado al borde derecho que avisa que
 * hay más. Es el carrusel único de la app ([NxFilterBar] + [NxFilterPill]: «Todos 10», sin
 * paréntesis ni punto medio). Con cuatro filtros y letra grande no caben en el ancho, y partirlas
 * en dos renglones mueve la lista hacia abajo cada vez que cambia el texto.
 *
 * [sangrado] saca la fila del margen de 16 de la lista para que llegue al borde de la pantalla; el
 * primer chip queda en el margen. Pásale 0 si la fila ya está fuera de un contenedor con relleno.
 */
@Composable
fun MoreFilaDePastillas(
    pastillas: List<MorePastilla>,
    modifier: Modifier = Modifier,
    sangrado: Dp = NxMedidas.MargenLateral,
    /** Para elegir vista: la elegida se acomoda sola a la vista. En un filtro la fila se queda donde la dejaron. */
    elegidaALaVista: Boolean = false,
) {
    NxFilterBar(
        modifier = modifier,
        contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral),
        sangrado = sangrado,
    ) {
        pastillas.forEach { pastilla ->
            NxFilterPill(
                label = pastilla.etiqueta,
                count = pastilla.conteo,
                selected = pastilla.seleccionada,
                onClick = pastilla.onClick,
                modifier = if (elegidaALaVista) Modifier.nxElegidoALaVista(pastilla.seleccionada) else Modifier,
            )
        }
    }
}

/**
 * Vistas de una pantalla: de dos a cuatro opciones, las pestañas con subrayado ([NxTabs]); con más,
 * el carrusel de pastillas. Un solo sistema para elegir QUÉ parte del módulo se ve; las pastillas de
 * filtro van aparte, dentro de la lista, y nunca hay dos filas de chips. El recuento se dice en el
 * título de la lista, nunca en la pestaña (igual que iPhone).
 */
@Composable
fun MoreSelectorDeVista(
    opciones: List<MorePastilla>,
    modifier: Modifier = Modifier,
) {
    if (opciones.size in 2..4) {
        NxTabs(
            options = opciones.map { it.etiqueta },
            selectedIndex = opciones.indexOfFirst { it.seleccionada }.coerceAtLeast(0),
            onSelect = { i -> opciones[i].onClick() },
            modifier = modifier,
        )
    } else {
        MoreFilaDePastillas(opciones, modifier.padding(vertical = 4.dp), sangrado = 0.dp, elegidaALaVista = true)
    }
}

/**
 * Un número con su etiqueta, su pie y su color de semáforo.
 *
 * El color nunca va solo: el valor y el pie dicen lo mismo con palabras, para
 * quien no distingue el verde del rojo.
 */
@Composable
fun MoreDatoCard(
    dato: KpisEquipoRules.Dato,
    modifier: Modifier = Modifier,
) {
    val tono = dato.tono.tono()
    NxCard(
        modifier = modifier.semantics {
            contentDescription = "${dato.etiqueta}: ${dato.valor}. ${dato.pie}"
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(dato.etiqueta, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                        .background(tono.punto()),
                )
                Text(
                    dato.valor,
                    style = MaterialTheme.typography.headlineSmall,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(dato.pie, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
        }
    }
}

/**
 * Un dato por renglón. En el teléfono dos o tres cifras en la misma fila se
 * aprietan. [columnas] se queda en la firma porque la ficha de una persona
 * todavía lo pasa; ya no parte la lista.
 */
@Composable
fun MoreRejillaDeDatos(
    datos: List<KpisEquipoRules.Dato>,
    modifier: Modifier = Modifier,
    @Suppress("UNUSED_PARAMETER") columnas: Int = 1,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas)) {
        datos.forEach { dato ->
            MoreDatoCard(dato, modifier = Modifier.fillMaxWidth())
        }
    }
}

/**
 * Los datos de una tarjeta en filas de hasta [columnas] celdas planas: etiqueta, cifra con su punto de
 * semáforo y pie, sin caja propia (una tarjeta dentro de otra tarjeta era el defecto de Desempeño).
 */
@Composable
fun MoreDatosEnFila(
    datos: List<KpisEquipoRules.Dato>,
    modifier: Modifier = Modifier,
    columnas: Int = 3,
) {
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        datos.chunked(columnas.coerceAtLeast(1)).forEach { fila ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                fila.forEach { dato ->
                    Column(
                        modifier = Modifier.weight(1f).semantics(mergeDescendants = true) {
                            contentDescription = "${dato.etiqueta}: ${dato.valor}. ${dato.pie}"
                        },
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Text(dato.etiqueta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(8.dp).clip(RoundedCornerShape(4.dp)).background(dato.tono.tono().punto()))
                            Text(
                                dato.valor,
                                style = MaterialTheme.typography.titleMedium,
                                color = NxColors.Slate,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Text(dato.pie, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
                    }
                }
                repeat(columnas - fila.size) { Spacer(Modifier.weight(1f)) }
            }
        }
    }
}

/**
 * Barra de avance con su porcentaje. [progreso] `null` = desconocido, que no es
 * cero: se dibuja una barra vacía en gris y el texto lo dice.
 */
@Composable
fun MoreBarra(
    progreso: Float?,
    etiqueta: String,
    tono: NxTone = NxTone.Brand,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        LinearProgressIndicator(
            progress = { progreso?.coerceIn(0f, 1f) ?: 0f },
            modifier = Modifier
                .fillMaxWidth()
                .height(8.dp)
                .clip(RoundedCornerShape(4.dp))
                // El valor ya se dice con palabras en la etiqueta de abajo.
                .clearAndSetSemantics { },
            color = if (progreso == null) NxColors.Muted else if (tono == NxTone.Brand) NxTheme.acento else tono.punto(),
            trackColor = tono.bg(),
            drawStopIndicator = {},
        )
        Text(etiqueta, style = MaterialTheme.typography.labelSmall, color = NxColors.Muted)
    }
}

/** La barra de nivel con su «75 %» al lado, igual que `NxProgressBar` de iPhone: pista gris, sin el punto final de Material. */
@Composable
internal fun BarraConPorcentaje(avance: Float, color: Color, modifier: Modifier = Modifier) {
    val v = avance.coerceIn(0f, 1f)
    Row(
        modifier.fillMaxWidth().clearAndSetSemantics { },
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(Modifier.weight(1f).height(6.dp).clip(RoundedCornerShape(3.dp)).background(NxColors.Border)) {
            Box(Modifier.fillMaxWidth(v).height(6.dp).clip(RoundedCornerShape(3.dp)).background(color))
        }
        Text("${Math.round(v * 100)} %", style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"), color = NxColors.Fg2)
    }
}

/** Chip de semáforo con su palabra; el color solo acompaña. */
@Composable
fun MoreChipSemaforo(semaforo: Semaforo, etiqueta: String = semaforo.etiqueta) {
    NxStatusChip(etiqueta, semaforo.tono())
}

/** Separación uniforme entre bloques de una pantalla de consulta. */
@Composable
fun MoreEspacio(alto: Int = 12) {
    Spacer(Modifier.height(alto.dp))
}

/**
 * Cabecera de un bloque dentro de la lista: título 17 y subtítulo 13 ([NxSectionTitle]). La cuenta va
 * DENTRO del título («Pendientes · 6»), nunca como número suelto a la derecha.
 */
@Composable
fun MoreCabecera(
    titulo: String,
    subtitulo: String? = null,
    trailing: String? = null,
    modifier: Modifier = Modifier,
) {
    NxSectionTitle(
        title = if (trailing.isNullOrBlank()) titulo else "$titulo · $trailing",
        modifier = modifier,
        subtitle = subtitulo,
    )
}

/** Tarjeta estándar de estas pantallas ([NxCard]: borde de 1 px, radio 16, sin sombra), con o sin toque. */
@Composable
fun MoreTarjeta(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    contenido: @Composable ColumnScope.() -> Unit,
) {
    NxCard(modifier = modifier, onClick = onClick) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp), content = contenido)
    }
}

/** Puntito de color con su palabra al lado; el color nunca informa solo. */
@Composable
fun MorePunto(color: Color, modifier: Modifier = Modifier, tamano: Int = 10) {
    Box(
        modifier = modifier
            .size(tamano.dp)
            .clip(RoundedCornerShape(tamano.dp))
            .background(color),
    )
}

/** Ancho fijo pequeño, para alinear columnas de números en una fila. */
@Composable
fun MoreAnchoFijo(ancho: Int, contenido: @Composable () -> Unit) {
    Box(modifier = Modifier.width(ancho.dp), contentAlignment = Alignment.CenterEnd) { contenido() }
}
