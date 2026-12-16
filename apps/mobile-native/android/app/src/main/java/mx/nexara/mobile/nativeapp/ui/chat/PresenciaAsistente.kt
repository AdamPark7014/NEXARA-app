package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberReducirMovimiento

// La presencia del Asistente NEXARA: una esfera oscura con el emblema, que respira. Es la misma de la web
// (`apps/web/components/asistente/Presencia.tsx`): mismos colores del logotipo, mismos tiempos ([PresenciaRitmo]) y
// los mismos cuatro estados. Va igual sobre tema claro y oscuro porque la esfera trae su propio fondo.

/** La rueda de color del borde y del halo: los cinco colores del logotipo, cerrada en el primero. */
private val RUEDA = listOf(
    Color(0xFF6EC6D9),
    Color(0xFF2FBF9F),
    Color(0xFFFBC223),
    Color(0xFFF0704A),
    Color(0xFFC56AB6),
    Color(0xFF6EC6D9),
)
private val ESFERA = Color(0xFF0A1220)
private val NUCLEO = listOf(Color(0xFF22344E), Color(0xFF101B2C), Color(0xFF0A1220))
private val BRILLO = listOf(Color(0x4DFFFFFF), Color(0x00FFFFFF))
private val ONDA = Color(0xFF6EC6D9)
private val LUZ = Color(0xE6FFFFFF)

/** La web arranca la rueda en 200° contados desde arriba; el lienzo cuenta desde la derecha. */
private const val GIRO_BASE = 110f

/** Parte de la esfera que ocupa el núcleo (el resto es el borde de color) y ancho del emblema, como en la web. */
private const val NUCLEO_RADIO = 0.82f
private const val EMBLEMA_ANCHO = 0.57f

/** Una pieza del emblema lista para pintarse, en unidades del emblema. */
private class PiezaLista(val trazo: Path, val color: Color, val brocha: Brush?)

private fun piezasDelEmblema(): List<PiezaLista> {
    val brochas = EmblemaNexara.DEGRADADOS.map { g ->
        Brush.linearGradient(
            colors = g.colores.map { Color(it) },
            start = Offset(g.x1, g.y1),
            end = Offset(g.x2, g.y2),
        )
    }
    return EmblemaNexara.PIEZAS.map { pieza ->
        val trazo = Path()
        EmblemaNexara.poligonos(pieza.d).forEach { puntos ->
            trazo.moveTo(puntos[0], puntos[1])
            var i = 2
            while (i < puntos.size) {
                trazo.lineTo(puntos[i], puntos[i + 1])
                i += 2
            }
            trazo.close()
        }
        PiezaLista(trazo, Color(pieza.color), brochas.getOrNull(pieza.degradado))
    }
}

/**
 * @param estado cómo está el asistente: en reposo respira, atento se acerca, pensando una luz le da la vuelta y al
 *   hablar suelta dos ondas.
 * @param talla lado del orbe. El halo se sale un poco de esa caja, como en la web: déjale aire alrededor.
 * @param quieta sin movimiento (listas largas). También queda quieta si el teléfono pide reducir el movimiento.
 */
@Composable
internal fun PresenciaAsistente(
    modifier: Modifier = Modifier,
    estado: EstadoPresencia = EstadoPresencia.REPOSO,
    talla: Dp = 40.dp,
    quieta: Boolean = false,
) {
    val anima = !quieta && !rememberReducirMovimiento()
    val piezas = remember { piezasDelEmblema() }
    // Se leen solo al pintar: cada cuadro repinta el lienzo, sin recomponer la pantalla.
    val reloj = remember { mutableStateOf(0f) }
    val inicioDelEstado = remember { mutableStateOf(0f) }

    LaunchedEffect(estado) { inicioDelEstado.value = reloj.value }
    LaunchedEffect(anima) {
        if (!anima) return@LaunchedEffect
        val inicio = withFrameNanos { it }
        while (true) {
            withFrameNanos { ahora -> reloj.value = (ahora - inicio) / 1_000_000_000f }
        }
    }

    Canvas(modifier.size(talla)) {
        val t = reloj.value
        dibujarPresencia(
            estado = estado,
            t = t,
            tEstado = (t - inicioDelEstado.value).coerceAtLeast(0f),
            anima = anima,
            piezas = piezas,
        )
    }
}

private fun DrawScope.dibujarPresencia(
    estado: EstadoPresencia,
    t: Float,
    tEstado: Float,
    anima: Boolean,
    piezas: List<PiezaLista>,
) {
    val c = center
    val radio = size.minDimension / 2f
    val respiro = if (anima) PresenciaRitmo.respiro(estado, t) else 0f
    val esfera = radio * PresenciaRitmo.escalaEsfera(respiro)
    val rueda = Brush.sweepGradient(RUEDA, c)

    // Halo: la rueda de color asomando detrás de la esfera, más abierta y más encendida cuando inhala.
    val halo = radio * PresenciaRitmo.escalaHalo(respiro)
    val luzHalo = PresenciaRitmo.opacidadHalo(respiro)
    withTransform({ rotate(GIRO_BASE, c) }) {
        drawCircle(brush = rueda, radius = halo * 1.04f, center = c, alpha = luzHalo * 0.42f)
        drawCircle(brush = rueda, radius = halo * 1.11f, center = c, alpha = luzHalo * 0.2f, style = Stroke(width = radio * 0.1f))
        drawCircle(brush = rueda, radius = halo * 1.2f, center = c, alpha = luzHalo * 0.09f, style = Stroke(width = radio * 0.1f))
    }

    // Esfera y borde: dos ruedas de color que giran en sentidos contrarios.
    drawCircle(color = ESFERA, radius = esfera, center = c)
    val giro = if (anima) PresenciaRitmo.giroBorde(t) else 0f
    val giroContrario = if (anima) PresenciaRitmo.giroBordeContrario(t) else 0f
    withTransform({ rotate(GIRO_BASE + giro, c) }) {
        drawCircle(brush = rueda, radius = esfera, center = c, alpha = 0.92f)
    }
    withTransform({ rotate(GIRO_BASE + 140f + giroContrario, c) }) {
        drawCircle(brush = rueda, radius = esfera, center = c, alpha = 0.4f)
    }

    // Núcleo oscuro con su brillo de cristal arriba a la izquierda.
    val nucleo = esfera * NUCLEO_RADIO
    drawCircle(
        brush = Brush.radialGradient(colors = NUCLEO, center = Offset(c.x, c.y - esfera * 0.3f), radius = esfera * 1.1f),
        radius = nucleo,
        center = c,
    )
    drawCircle(
        brush = Brush.radialGradient(
            colors = BRILLO,
            center = Offset(c.x - esfera * 0.4f, c.y - esfera * 0.6f),
            radius = esfera * 0.72f,
        ),
        radius = nucleo,
        center = c,
    )

    // Emblema, centrado; late según el estado.
    val latido = if (anima) PresenciaRitmo.escalaEmblema(estado, tEstado) else PresenciaRitmo.escalaEmblema(estado, 0f)
    val escala = esfera * 2f * EMBLEMA_ANCHO / EmblemaNexara.ANCHO * latido
    val izquierda = c.x - EmblemaNexara.ANCHO * escala / 2f
    val arriba = c.y - EmblemaNexara.ALTO * escala / 2f
    withTransform({
        translate(izquierda, arriba)
        scale(escala, escala, Offset.Zero)
    }) {
        piezas.forEach { pieza ->
            if (pieza.brocha != null) drawPath(path = pieza.trazo, brush = pieza.brocha)
            else drawPath(path = pieza.trazo, color = pieza.color)
        }
    }

    if (!anima) return

    // Pensando: una luz blanca le da la vuelta por dentro del borde.
    if (estado == EstadoPresencia.PENSANDO) {
        val r = esfera * 0.86f
        drawArc(
            color = LUZ,
            startAngle = PresenciaRitmo.giroLuz(tEstado) - 90f,
            sweepAngle = 64f,
            useCenter = false,
            topLeft = Offset(c.x - r, c.y - r),
            size = Size(r * 2f, r * 2f),
            style = Stroke(width = esfera * 0.07f, cap = StrokeCap.Round),
        )
    }

    // Hablando: dos ondas que se abren y se apagan.
    PresenciaRitmo.onda(estado, tEstado)?.let { onda ->
        drawCircle(
            color = ONDA,
            radius = esfera * onda.escala,
            center = c,
            alpha = onda.opacidad,
            style = Stroke(width = esfera * 0.06f),
        )
    }
}
