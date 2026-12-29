package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import kotlinx.coroutines.launch
import kotlin.math.roundToInt
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.ActivityAssigneeRefDto
import mx.nexara.mobile.nativeapp.data.api.ActivityDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAnilloBrillo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDimens
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara

/**
 * Tarjeta CLARA con los tokens del tema (capataz 13-12: la banda oscura era lo único oscuro del detalle y pesaba
 * más que la tarea). Nada fijo, todo sale de [NxTheme]. Sin aurora ni degradados.
 */
private val TiempoFondo: Color @Composable get() = NxTheme.colors.card
private val TiempoTexto: Color @Composable get() = NxTheme.colors.fg
private val TiempoTenue: Color @Composable get() = NxTheme.colors.muted
private val TiempoPie: Color @Composable get() = NxTheme.colors.muted
private val TiempoVerde: Color @Composable get() = NxTheme.colors.brandText

/** Anillo y píldora de estado por color: verde en tiempo, ámbar cerca del tope, rojo excedida. */
private data class TonoTiempo(val anillo: Color, val pildora: Color, val texto: Color)

@Composable
private fun tonoDe(estado: ActividadTiempoRules.Estado): TonoTiempo {
    val c = NxTheme.colors
    return when (estado) {
        ActividadTiempoRules.Estado.EN_TIEMPO -> TonoTiempo(c.brand, c.brandSoft, c.brandText)
        ActividadTiempoRules.Estado.CERCA -> TonoTiempo(c.warning, c.warningSoft, c.warningText)
        ActividadTiempoRules.Estado.EXCEDIDA -> TonoTiempo(c.danger, c.dangerSoft, c.dangerText)
        ActividadTiempoRules.Estado.SIN_PLAN -> TonoTiempo(c.brand, c.surface, c.muted)
    }
}

/**
 * Tarjeta «Tiempo» del detalle (web `TiempoActividad.tsx`, 28-10): lo trabajado contra lo
 * planeado y el tope, con un anillo que da la vuelta en el plan. Tarjeta clara, sin degradados. «En curso» si el reloj de cualquiera del equipo está corriendo.
 * Sin plan y sin nada trabajado no se pinta.
 */
@Composable
fun ActividadTiempoCard(
    detail: ActivityDto,
    miFila: ActivityAssigneeRefDto?,
    modifier: Modifier = Modifier,
    soyQuienEjecuta: Boolean = false,
    onDecirTiempo: suspend (Int) -> Unit = {},
    /** A1 «Obra»: pasos de evidencia hechos de los que lleva (el trazo interior del anillo) y su texto «2/4» para el centro. */
    avanceEvidencia: Float? = null,
    pasosTexto: String? = null,
    /** Desde cuándo corre y la entrega, junto al tiempo (tableta): en el teléfono van en su tira. */
    datos: List<Pair<String, String>> = emptyList(),
) {
    val m = ActividadTiempoRules.medidorDe(detail, miFila)
    if (!ActividadTiempoRules.visible(m)) return
    val enCurso = ActividadTiempoRules.enCurso(detail.assignees)
    val tono = tonoDe(m.estado)
    val shape = RoundedCornerShape(NxDimens.PanelRadius)
    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(shape)
            .background(TiempoFondo)
            .border(1.dp, NxTheme.colors.border, shape)
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            if (m.plan != null) {
                // El anillo con brillo del Inicio: por fuera el tiempo contra el plan; por dentro, la evidencia (si la actividad la lleva).
                val descripcion = ActividadTiempoRules.etiquetaAccesible(m) + (pasosTexto?.let { ". Evidencia $it" } ?: "")
                NxAnilloBrillo(
                    avanceTiempo = m.avance ?: 0f,
                    avanceEvidencia = avanceEvidencia,
                    excedida = m.estado == ActividadTiempoRules.Estado.EXCEDIDA,
                    tamano = 72.dp,
                    modifier = Modifier.semantics { contentDescription = descripcion },
                ) {
                    if (pasosTexto != null) {
                        Text(pasosTexto, fontFamily = LetraNexara, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = TiempoTexto, style = TextStyle(fontFeatureSettings = "tnum"), maxLines = 1)
                    }
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp), modifier = Modifier.weight(1f)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        ActividadTiempoRules.realTexto(m),
                        fontFamily = LetraNexara,
                        fontSize = 24.sp,
                        lineHeight = 30.sp,
                        fontWeight = FontWeight.Bold,
                        color = TiempoTexto,
                        style = TextStyle(fontFeatureSettings = "tnum"),
                        maxLines = 1,
                    )
                    if (enCurso) {
                        Text(
                            "En curso",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = NxTheme.colors.brandText,
                            modifier = Modifier
                                .clip(NxShapes.Pill)
                                .background(TiempoVerde.copy(alpha = 0.25f))
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                }
                Text(ActividadTiempoRules.contraTexto(m), fontSize = 13.sp, color = TiempoTenue)
                // Sin empezar no hay nada que calificar: «0 min · dentro de lo planeado» sonaba a trabajo hecho.
                if (m.real > 0) Text(
                    m.texto,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = tono.texto,
                    modifier = Modifier
                        .padding(top = 4.dp)
                        .clip(NxShapes.Pill)
                        .background(tono.pildora)
                        .padding(horizontal = 9.dp, vertical = 2.dp),
                )
            }
            datos.forEach { (etiqueta, valor) ->
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(etiqueta, fontSize = 12.sp, color = TiempoTenue, maxLines = 1)
                    Text(valor, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = TiempoTexto, maxLines = 1)
                }
            }
        }
        ActividadTiempoRules.pieEstandar(detail.tiempoEstandarMin, m)?.let {
            Text(it, fontSize = 12.sp, color = TiempoPie)
        }
        ActividadTiempoRules.pieTope(m, detail.tiempoMaximoMin?.toDouble())?.let {
            Text(it, fontSize = 12.sp, color = TiempoPie)
        }
        TiempoDichoFila(
            relojMin = (detail.minutosReales ?: 0.0).roundToInt(),
            dichoInicial = detail.tiempoDichoMin,
            preguntar = detail.preguntarTiempo == true,
            soyQuienEjecuta = soyQuienEjecuta,
            onDecir = onDecirTiempo,
        )
    }
}

/**
 * «¿Te tomó…?» (Velocidad Core, Ola 4; web `TiempoDicho.tsx`): quien la ejecutó confirma el reloj o dice
 * otro tiempo, una vez y si quiere. No toca reloj, KPI ni nómina: enseña a los tiempos que se sugieren.
 */
@Composable
private fun TiempoDichoFila(
    relojMin: Int,
    dichoInicial: Int?,
    preguntar: Boolean,
    soyQuienEjecuta: Boolean,
    onDecir: suspend (Int) -> Unit,
) {
    var dicho by remember(dichoInicial) { mutableStateOf(dichoInicial) }
    var otro by remember { mutableStateOf(false) }
    var horas by remember { mutableStateOf("") }
    var minutos by remember { mutableStateOf("") }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()

    dicho?.let {
        Text(ActividadTiempoRules.textoDicho(it, soyQuienEjecuta), fontSize = 12.sp, color = TiempoPie)
        return
    }
    if (!preguntar || !soyQuienEjecuta) return

    fun guardar(valor: Int) {
        guardando = true
        error = null
        scope.launch {
            runCatching { onDecir(valor) }
                .onSuccess { dicho = valor }
                .onFailure { error = "No se pudo guardar. Intenta de nuevo." }
            guardando = false
        }
    }
    val escrito = ActividadTiempoRules.minutosEscritos(horas, minutos)

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        HorizontalDivider(color = TiempoTexto.copy(alpha = 0.14f))
        Text(
            "¿Te tomó ${ActividadTiempoRules.formatoMinutos(relojMin)}?",
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = TiempoTexto,
        )
        Text("Así mejoran los tiempos que se sugieren.", fontSize = 12.sp, color = TiempoPie)
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (otro) {
                CampoDeTiempo(horas, "h", 3) { horas = it }
                CampoDeTiempo(minutos, "min", 2) { minutos = it }
                BotonDeTiempo("Guardar", principal = true, activo = !guardando && escrito >= 1) { guardar(escrito) }
            } else {
                BotonDeTiempo("Sí", principal = true, activo = !guardando) { guardar(relojMin) }
                BotonDeTiempo("Fue otro tiempo", principal = false, activo = !guardando) { otro = true }
            }
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 12.sp, color = NxTheme.colors.dangerText) }
    }
}

@Composable
private fun BotonDeTiempo(texto: String, principal: Boolean, activo: Boolean, alTocar: () -> Unit) {
    val forma = NxShapes.Pill
    Box(
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(forma)
            .background(if (principal) TiempoTexto.copy(alpha = if (activo) 1f else 0.55f) else Color.Transparent)
            .border(1.dp, if (principal) Color.Transparent else TiempoTexto.copy(alpha = 0.35f), forma)
            .clickable(enabled = activo, onClick = alTocar)
            .padding(horizontal = 14.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            texto,
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (principal) TiempoFondo else TiempoTexto,
        )
    }
}

@Composable
private fun CampoDeTiempo(valor: String, unidad: String, largo: Int, alCambiar: (String) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        BasicTextField(
            value = valor,
            onValueChange = { alCambiar(it.filter(Char::isDigit).take(largo)) },
            singleLine = true,
            textStyle = TextStyle(color = TiempoTexto, fontSize = 15.sp, textAlign = TextAlign.Center),
            cursorBrush = SolidColor(TiempoTexto),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier
                .width(48.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(TiempoTexto.copy(alpha = 0.08f))
                .border(1.dp, TiempoTexto.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
                .padding(vertical = 10.dp)
                .semantics { contentDescription = if (unidad == "h") "Horas" else "Minutos" },
        )
        Text(unidad, fontSize = 13.sp, color = TiempoTexto)
    }
}
