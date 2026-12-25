package mx.nexara.mobile.nativeapp.ui.console.recibos

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import mx.nexara.mobile.nativeapp.data.api.ReciboNominaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat

/**
 * La hoja de firma: el texto de conformidad (igual que el del PDF), «Recibí el pago y estoy de acuerdo», el lienzo para firmar
 * con el dedo y «Firmar de conformidad». En pantalla completa y sin lista que se desplace debajo del lienzo, para que el dedo
 * dibuje y no mueva la pantalla. No deja firmar vacío ni sin marcar la casilla; con la firma en vuelo no deja tocar dos veces.
 */
@Composable
fun ReciboFirmaHoja(
    recibo: ReciboNominaDto,
    firmando: Boolean,
    error: String?,
    onFirmar: (ByteArray) -> Unit,
    onCerrar: () -> Unit,
) {
    var acepto by rememberSaveable { mutableStateOf(false) }
    // Los trazos viven mientras la hoja está abierta; al girar el teléfono se pide la firma de nuevo (un trazo no se guarda en el estado).
    val trazos = remember { mutableStateListOf<List<PuntoFirma>>() }
    var tamano by remember { mutableStateOf(IntSize.Zero) }
    val escala = FirmaReglas.escalaA(tamano.width.toFloat())
    val trazoOk = FirmaReglas.trazoSuficiente(trazos.toList(), escala)
    val falta = RecibosNominaRules.faltaParaFirmar(acepto, trazoOk)

    Dialog(
        onDismissRequest = { if (!firmando) onCerrar() },
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false, dismissOnClickOutside = false),
    ) {
        Surface(Modifier.fillMaxSize(), color = NxColors.Surface) {
            Column(
                Modifier.systemBarsPadding().imePadding().padding(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    "Firma tu recibo",
                    style = MaterialTheme.typography.titleLarge,
                    color = NxColors.Slate,
                )
                // Lo que se firma: el importe y el texto de conformidad. Si el teléfono es chico se desplaza esta parte, no el lienzo.
                Column(
                    Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    NxDineroText(
                        NxFormat.money(recibo.total, recibo.moneda),
                        style = MaterialTheme.typography.headlineMedium,
                        color = NxColors.Slate,
                    )
                    Text(
                        listOfNotNull(recibo.folio, RecibosNominaRules.tituloPeriodo(recibo)).joinToString(" · "),
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Muted,
                    )
                    Text(
                        RecibosNominaRules.conformidadDe(recibo),
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Fg2,
                    )
                }

                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .toggleable(value = acepto, enabled = !firmando, role = Role.Checkbox, onValueChange = { acepto = it }),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Checkbox(checked = acepto, onCheckedChange = null, enabled = !firmando)
                    Text(RecibosNominaRules.TEXTO_ACEPTO, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                }

                LienzoFirma(
                    trazos = trazos,
                    enabled = !firmando,
                    onTamano = { tamano = it },
                )
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        "Firma con el dedo dentro del recuadro",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                        modifier = Modifier.weight(1f),
                    )
                    NxTextButton(
                        text = "Borrar",
                        onClick = { trazos.clear() },
                        enabled = !firmando && trazos.isNotEmpty(),
                    )
                }

                error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
                if (falta != null && !firmando) {
                    Text(falta, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                }
                NxPrimaryButton(
                    text = if (firmando) "Firmando…" else "Firmar de conformidad",
                    onClick = {
                        if (falta == null && !firmando) {
                            onFirmar(FirmaPng.deTrazos(trazos.toList(), tamano.width.toFloat(), tamano.height.toFloat()))
                        }
                    },
                    enabled = falta == null,
                    loading = firmando,
                )
                NxSecondaryButton(
                    text = "Ahora no",
                    onClick = onCerrar,
                    enabled = !firmando,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** El lienzo: proporción 3:1 (la del PNG), línea guía abajo y trazo con el dedo. Cada trazo es una lista de puntos. */
@Composable
private fun LienzoFirma(
    trazos: androidx.compose.runtime.snapshots.SnapshotStateList<List<PuntoFirma>>,
    enabled: Boolean,
    onTamano: (IntSize) -> Unit,
) {
    val tinta = NxColors.Slate
    val guia = NxColors.BorderStrong
    val enCurso = remember { mutableStateListOf<PuntoFirma>() }
    val habilitado by rememberUpdatedState(enabled)
    val forma = RoundedCornerShape(16.dp)
    Box(
        Modifier
            .fillMaxWidth()
            .aspectRatio(FirmaReglas.PROPORCION)
            .clip(forma)
            .background(NxColors.Card)
            .border(1.dp, NxColors.BorderStrong, forma)
            .onSizeChanged(onTamano)
            .semantics { contentDescription = "Lienzo para firmar con el dedo" }
            .pointerInput(Unit) {
                detectDragGestures(
                    onDragStart = { inicio ->
                        if (!habilitado) return@detectDragGestures
                        enCurso.clear()
                        enCurso.add(PuntoFirma(inicio.x, inicio.y))
                    },
                    onDrag = { cambio, _ ->
                        if (!habilitado) return@detectDragGestures
                        cambio.consume()
                        enCurso.add(PuntoFirma(cambio.position.x, cambio.position.y))
                    },
                    onDragEnd = {
                        if (enCurso.isNotEmpty()) trazos.add(enCurso.toList())
                        enCurso.clear()
                    },
                    onDragCancel = {
                        if (enCurso.isNotEmpty()) trazos.add(enCurso.toList())
                        enCurso.clear()
                    },
                )
            },
    ) {
        Canvas(Modifier.fillMaxSize()) {
            val y = size.height * 0.78f
            drawLine(guia, Offset(size.width * 0.06f, y), Offset(size.width * 0.94f, y), strokeWidth = 1.5f)
            val trazo = Stroke(width = 4.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
            fun dibujar(puntos: List<PuntoFirma>) {
                if (puntos.isEmpty()) return
                if (puntos.size == 1) {
                    drawCircle(tinta, radius = 2.dp.toPx(), center = Offset(puntos[0].x, puntos[0].y))
                    return
                }
                val ruta = Path()
                ruta.moveTo(puntos[0].x, puntos[0].y)
                for (i in 1 until puntos.size) {
                    val a = puntos[i - 1]
                    val b = puntos[i]
                    ruta.quadraticBezierTo(a.x, a.y, (a.x + b.x) / 2f, (a.y + b.y) / 2f)
                }
                ruta.lineTo(puntos.last().x, puntos.last().y)
                drawPath(ruta, tinta, style = trazo)
            }
            trazos.forEach(::dibujar)
            dibujar(enCurso.toList())
        }
    }
}
