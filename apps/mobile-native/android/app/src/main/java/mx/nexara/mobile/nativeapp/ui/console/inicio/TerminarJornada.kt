package mx.nexara.mobile.nativeapp.ui.console.inicio

import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import mx.nexara.mobile.nativeapp.data.api.ActividadEnRiesgoDto
import mx.nexara.mobile.nativeapp.data.api.AttendanceRegisterResponse
import mx.nexara.mobile.nativeapp.data.api.RiesgoSalidaDto
import mx.nexara.mobile.nativeapp.ui.console.screens.ConsoleAttendanceViewModel
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * Salir de la jornada no es salir de la actividad (Adam, 01-11-2026): «se confunden y marcan salida
 * en asistencia en lugar de salida de su actividad». Mockup aprobado, Programa Velocidad Core Ola 3.
 */
object TerminarJornadaRules {
    /** La propia persona deshace su salida dentro de este tiempo; después, su jefe con motivo. */
    const val VENTANA_DESHACER_MS = 10L * 60_000L

    /** Por su nombre (nadie se sabe los folios); sin título, el folio. */
    private fun nombres(lista: List<ActividadEnRiesgoDto>?): List<String> = lista.orEmpty().mapNotNull { a ->
        val titulo = a.titulo.trim()
        when {
            titulo.isNotEmpty() -> "«${if (titulo.length > 48) titulo.take(47).trimEnd() + "…" else titulo}»"
            else -> a.folio.trim().ifBlank { null }
        }
    }

    /** «Si sigues: se detiene el reloj de «Revisar el NVR» y queda «No cumplida» porque vence hoy…». */
    fun textoSiSigues(riesgo: RiesgoSalidaDto?): String? {
        val corriendo = nombres(riesgo?.corriendo)
        val porCerrar = nombres(riesgo?.porCerrar)
        if (corriendo.isEmpty() && porCerrar.isEmpty()) return null
        val partes = mutableListOf<String>()
        fun lista(folios: List<String>) = if (folios.size < 2) folios.joinToString() else folios.dropLast(1).joinToString(", ") + " y " + folios.last()
        if (corriendo.size == 1) partes += "se detiene el reloj de ${corriendo[0]}"
        if (corriendo.size > 1) partes += "se detienen los relojes de ${lista(corriendo)}"
        val mismas = riesgo?.corriendo.orEmpty().map { it.id to it.folio }.toSet() == riesgo?.porCerrar.orEmpty().map { it.id to it.folio }.toSet()
        when {
            porCerrar.isEmpty() -> Unit
            mismas && porCerrar.size == 1 -> partes += "queda «No cumplida» porque vence hoy y no la has entregado"
            mismas -> partes += "quedan «No cumplida» porque vencen hoy y no las has entregado"
            porCerrar.size == 1 -> partes += "${porCerrar[0]} queda «No cumplida» porque vence hoy y no la has entregado"
            else -> partes += "${lista(porCerrar)} quedan «No cumplida» porque vencen hoy y no las has entregado"
        }
        return "Si sigues: " + partes.joinToString(if (mismas) " y " else "; además, ") + "."
    }

    /** Lo que vence hoy sin empezar no se «termina»: se abre. */
    fun etiquetaTerminar(riesgo: RiesgoSalidaDto?): String =
        if (riesgo?.corriendo.isNullOrEmpty()) "Ver la actividad" else "Terminar la actividad"

    fun subtitulo(riesgo: RiesgoSalidaDto?): String = "Es tu salida del día." + when {
        textoSiSigues(riesgo) == null -> ""
        riesgo?.corriendo.isNullOrEmpty() -> " Te queda trabajo de hoy sin entregar."
        (riesgo?.corriendo.orEmpty() + riesgo?.porCerrar.orEmpty()).distinctBy { it.id to it.folio }.size > 1 -> " Tus actividades siguen abiertas."
        else -> " Tu actividad sigue abierta."
    }

    /** Lo que se cierra, antes de cerrarlo: «Entraste 08:52 · llevas 6 h 12 min». Sin entrada legible no se inventa. */
    fun textoDelDia(entradaIso: String?, ahoraMs: Long): String? {
        val entrada = entradaIso?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: return null
        val hora = mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo.horaIso(entradaIso) ?: return null
        return "Entraste $hora · llevas ${mx.nexara.mobile.nativeapp.ui.enterprise.NxFormatoCampo.duracionMs(ahoraMs - entrada)}"
    }

    /** A cuál lleva «Terminar la actividad»: la que corre o, si ninguna, la que vence. */
    fun actividadParaTerminar(riesgo: RiesgoSalidaDto?): Long? =
        (riesgo?.corriendo.orEmpty() + riesgo?.porCerrar.orEmpty()).firstOrNull { it.id > 0 }?.id

    /** Minutos que quedan para deshacerla (al menos 1), o null si ya no se puede. */
    fun minutosParaDeshacer(salidaIso: String?, ahoraMs: Long): Int? {
        val salida = salidaIso?.let { runCatching { Instant.parse(it).toEpochMilli() }.getOrNull() } ?: return null
        // La hora de la salida es la del servidor: con el reloj del teléfono atrasado queda «en el futuro» y el botón no salía nunca.
        val pasados = (ahoraMs - salida).coerceAtLeast(0L)
        if (pasados > VENTANA_DESHACER_MS) return null
        return ((VENTANA_DESHACER_MS - pasados + 59_999L) / 60_000L).toInt().coerceAtLeast(1)
    }

    /** Sin señal todavía no se registró: decir «registrada» hacía creer que ya estaba. */
    fun mensajeChecada(type: String, res: AttendanceRegisterResponse): String = when {
        res.queued == true && type == "salida" -> "Sin señal: tu salida se enviará en cuanto vuelva la red"
        res.queued == true -> "Sin señal: tu entrada se enviará en cuanto vuelva la red"
        else -> res.message ?: if (type == "entrada") "Entrada registrada" else "Salida registrada"
    }

    fun mensajeDeshecha(regresadas: List<String?>?): String {
        val folios = regresadas.orEmpty().filterNotNull()
        return when {
            folios.isEmpty() -> "Tu jornada sigue abierta"
            folios.size == 1 -> "Tu jornada sigue abierta y ${folios[0]} ya no queda «No cumplida»"
            else -> "Tu jornada sigue abierta y ${folios.joinToString(", ")} ya no quedan «No cumplida»"
        }
    }
}

/** La hoja del mockup, sin estado propio: para la pantalla y para las capturas en la JVM. */
@Composable
internal fun TerminarJornadaContenido(
    riesgo: RiesgoSalidaDto?,
    cargando: Boolean,
    /** Con una actividad abierta el botón grande es terminarla; cerrar así queda como segunda opción. */
    onCerrarIgual: (() -> Unit)?,
    delDia: String? = null,
) {
    val c = NxTheme.colors
    val nota = TerminarJornadaRules.textoSiSigues(riesgo)
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        delDia?.let { Text(it, fontSize = 17.sp, fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold, color = c.fg) }
        Text(
            TerminarJornadaRules.subtitulo(riesgo),
            fontSize = 15.sp,
            color = c.fg2,
        )
        if (cargando) {
            CircularProgressIndicator(
                modifier = Modifier.align(Alignment.CenterHorizontally).padding(4.dp),
                strokeWidth = 2.dp,
                color = c.brand,
            )
        }
        nota?.let {
            Text(
                it,
                fontSize = 13.sp,
                color = c.fg,
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(c.warningSoft)
                    .padding(12.dp),
            )
        }
        if (nota != null && onCerrarIgual != null) {
            // Dos salidas claras: terminarla (el botón principal) o irse dejándola abierta.
            NxSecondaryButton("Salir sin terminarla", onClick = onCerrarIgual, modifier = Modifier.fillMaxWidth(), contentColor = c.dangerText)
        }
    }
}

/**
 * Lee qué se detiene y lo dice antes de abrir la cámara. Si no se puede leer (sin señal), se puede
 * salir igual: lo capturado sin conexión no se frena.
 */
@Composable
internal fun TerminarJornadaHoja(
    vm: ConsoleAttendanceViewModel,
    onTerminarActividad: ((Long) -> Unit)?,
    onConfirmar: () -> Unit,
    onCerrar: () -> Unit,
) {
    var riesgo by remember { mutableStateOf<RiesgoSalidaDto?>(null) }
    var cargando by remember { mutableStateOf(true) }
    val delDia = remember {
        val entrada = vm.state.value.misChecadas.filter { it.type.equals("entrada", true) }.maxOfOrNull { it.timestamp.orEmpty() }
        TerminarJornadaRules.textoDelDia(entrada, mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj.ahora().toEpochMilli())
    }
    LaunchedEffect(Unit) {
        riesgo = vm.riesgoSalida()
        cargando = false
    }
    val actividad = TerminarJornadaRules.actividadParaTerminar(riesgo).takeIf { TerminarJornadaRules.textoSiSigues(riesgo) != null }
    val cerrarJornada = {
        onCerrar()
        onConfirmar()
    }
    val terminar: (() -> Unit)? = if (actividad != null && onTerminarActividad != null) {
        {
            onCerrar()
            onTerminarActividad(actividad)
        }
    } else {
        null
    }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Tu salida",
        etiquetaAccion = if (terminar != null) TerminarJornadaRules.etiquetaTerminar(riesgo) else "Tomar foto",
        onAccion = terminar ?: cerrarJornada,
        accionHabilitada = !cargando,
        motivoDeshabilitada = "Revisando qué se detiene…",
    ) {
        TerminarJornadaContenido(
            riesgo = riesgo,
            cargando = cargando,
            onCerrarIgual = cerrarJornada.takeIf { terminar != null },
            delDia = delDia,
        )
    }
}
