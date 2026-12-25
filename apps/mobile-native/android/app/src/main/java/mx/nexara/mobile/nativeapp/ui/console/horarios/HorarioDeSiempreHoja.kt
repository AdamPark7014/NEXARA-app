package mx.nexara.mobile.nativeapp.ui.console.horarios

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.PersonaHorarioDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.HorariosRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/** El horario de siempre de una persona de su gente: de aquí salen sus retardos y su tiempo extra. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun HojaHorarioDeSiempre(persona: PersonaHorarioDto, onGuardado: () -> Unit, onCerrar: () -> Unit) {
    val id = persona.id ?: return
    val context = LocalContext.current
    val repo = remember(context) { HorariosRepository(context) }
    val scope = rememberCoroutineScope()
    var inicial by remember(id) { mutableStateOf<HorarioDeSiempreRules.Formulario?>(null) }
    var f by remember(id) { mutableStateOf(HorarioDeSiempreRules.Formulario()) }
    var recarga by remember(id) { mutableIntStateOf(0) }
    var errorDeCarga by remember(id) { mutableStateOf<String?>(null) }
    var error by remember(id) { mutableStateOf<String?>(null) }
    var guardando by remember(id) { mutableStateOf(false) }

    LaunchedEffect(id, recarga) {
        errorDeCarga = null
        try {
            HorarioDeSiempreRules.desde(repo.deSiempre(id)).let {
                inicial = it
                f = it
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            errorDeCarga = e.toUserMessage("No se pudo cargar su horario")
        }
    }

    val poner = { nuevo: HorarioDeSiempreRules.Formulario ->
        f = nuevo
        error = null
    }

    fun guardar() {
        HorarioDeSiempreRules.falta(f)?.let {
            error = it
            return
        }
        if (guardando) return
        guardando = true
        error = null
        scope.launch {
            try {
                repo.guardarDeSiempre(HorarioDeSiempreRules.cuerpo(id, f))
                onGuardado()
                onCerrar()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudo guardar el horario")
            } finally {
                guardando = false
            }
        }
    }

    NxSheet(
        onDismiss = { if (!guardando) onCerrar() },
        titulo = "Horario de siempre",
        subtitulo = persona.nombre,
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Guardar",
        accionHabilitada = inicial != null && f != inicial,
        accionCargando = guardando,
        onAccion = { guardar() },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val falloDeCarga = errorDeCarga
            if (inicial == null) {
                if (falloDeCarga != null) NxErrorState(message = falloDeCarga, onRetry = { recarga++ }) else NxSkeletonList(itemCount = 3, itemHeight = 56.dp)
                return@Column
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            Text(
                "Lo que dejes vacío queda como el de todos: 10:00 a 18:00, de lunes a viernes, 8 horas y 15 minutos de tolerancia.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                HorarioDeSiempreRules.DIAS.forEach { (dia, nombre) ->
                    NxFilterChip(
                        selected = dia in f.dias,
                        onClick = { poner(f.alternar(dia)) },
                        enabled = !guardando,
                        label = { Text(nombre) },
                        modifier = Modifier.heightIn(min = 48.dp),
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                NxFormTextField(value = f.entra, onValueChange = { poner(f.copy(entra = it.take(5))) }, label = "Entra (24 h)", modifier = Modifier.weight(1f))
                NxFormTextField(value = f.sale, onValueChange = { poner(f.copy(sale = it.take(5))) }, label = "Sale (24 h)", modifier = Modifier.weight(1f))
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                NxFormTextField(
                    value = f.jornada,
                    onValueChange = { poner(f.copy(jornada = it.take(4))) },
                    label = "Horas al día",
                    modifier = Modifier.weight(1f),
                    keyboardType = KeyboardType.Decimal,
                )
                NxFormTextField(
                    value = f.tolerancia,
                    onValueChange = { poner(f.copy(tolerancia = it.take(3))) },
                    label = "Tolerancia (min)",
                    modifier = Modifier.weight(1f),
                    keyboardType = KeyboardType.Number,
                )
            }
            Text(
                "Con este horario se miden sus retardos y su tiempo extra.",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
            )
            if (!f.plantilla) {
                NxTextButton("Dejar el de todos", onClick = { poner(HorarioDeSiempreRules.Formulario()) }, enabled = !guardando)
            }
        }
    }
}
