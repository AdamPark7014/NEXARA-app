package mx.nexara.mobile.nativeapp.ui.console.ausencias

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import java.time.YearMonth
import mx.nexara.mobile.nativeapp.ui.console.horarios.HorariosRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCuandoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPeriodNavigator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRueda
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

private val LETRAS = listOf("L", "M", "M", "J", "V", "S", "D")
private val MESES = listOf("Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre")

/**
 * Un mes para tocar días sueltos o un rango. Lo usan vacaciones, permisos y el periodo de la nómina. [ocupados] son los días
 * que ya tienen algo (se ven marcados y no se tocan) con su nombre.
 */
@Composable
fun CalendarioDeDias(
    mes: YearMonth,
    onMes: (YearMonth) -> Unit,
    elegidos: Set<LocalDate>,
    onTocar: (LocalDate) -> Unit,
    modifier: Modifier = Modifier,
    minimo: LocalDate? = null,
    ocupados: Map<LocalDate, String> = emptyMap(),
    hoy: LocalDate = HorariosRules.hoy(),
    /** Después de este día no se puede tocar. */
    maximo: LocalDate? = null,
    /** Con [onElegirMes], el mes se toca y salen las ruedas de mes y año. */
    eligeMes: Boolean = false,
    onElegirMes: (() -> Unit)? = null,
) {
    Column(modifier.fillMaxWidth()) {
        NxPeriodNavigator(
            etiqueta = AusenciasRules.tituloMes(mes),
            onAnterior = { onMes(mes.minusMonths(1)) },
            onSiguiente = { onMes(mes.plusMonths(1)) },
            anteriorHabilitado = minimo == null || mes.isAfter(YearMonth.from(minimo)),
            motivoAnterior = "esos días ya pasaron",
            siguienteHabilitado = maximo == null || mes.isBefore(YearMonth.from(maximo)),
            motivoSiguiente = "todavía no se puede elegir",
            onEtiqueta = onElegirMes,
        )
        if (eligeMes) {
            val anios = remember(hoy, minimo, maximo) { NxCuandoRules.anios(hoy, minimo, maximo) }
            val actual by rememberUpdatedState(mes)
            Row(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                NxRueda(MESES, mes.monthValue - 1, "Mes", Modifier.weight(1.4f)) { onMes(actual.withMonth(it + 1)) }
                NxRueda(anios.map(Int::toString), anios.indexOf(mes.year).coerceAtLeast(0), "Año", Modifier.weight(1f)) { onMes(actual.withYear(anios[it])) }
            }
            return@Column
        }
        Row(Modifier.fillMaxWidth().clearAndSetSemantics { }) {
            LETRAS.forEach {
                Text(
                    it,
                    modifier = Modifier.weight(1f).padding(vertical = 4.dp),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.labelMedium,
                    color = NxColors.Muted,
                )
            }
        }
        val huecos = mes.atDay(1).dayOfWeek.value - 1
        val celdas: List<LocalDate?> = List(huecos) { null } + (1..mes.lengthOfMonth()).map { mes.atDay(it) }
        celdas.chunked(7).forEach { semana ->
            Row(Modifier.fillMaxWidth()) {
                (0..6).forEach { i ->
                    val dia = semana.getOrNull(i)
                    if (dia == null) {
                        Box(Modifier.weight(1f).heightIn(min = 48.dp))
                    } else {
                        Dia(
                            dia = dia,
                            elegido = dia in elegidos,
                            ocupado = ocupados[dia],
                            habilitado = (minimo == null || !dia.isBefore(minimo)) && (maximo == null || !dia.isAfter(maximo)) && dia !in ocupados,
                            esHoy = dia == hoy,
                            onTocar = { onTocar(dia) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun Dia(
    dia: LocalDate,
    elegido: Boolean,
    ocupado: String?,
    habilitado: Boolean,
    esHoy: Boolean,
    onTocar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val forma = RoundedCornerShape(12.dp)
    val fondo = when {
        elegido -> NxColors.Brand
        ocupado != null -> NxColors.BrandSoft
        else -> Color.Transparent
    }
    val descripcion = HorariosRules.dia(dia.toString()) + ocupado?.let { ", $it" }.orEmpty()
    Box(
        modifier
            .padding(2.dp)
            .heightIn(min = 48.dp)
            .clip(forma)
            .background(fondo)
            .then(if (esHoy && !elegido) Modifier.border(1.dp, NxColors.BorderStrong, forma) else Modifier)
            .clickable(enabled = habilitado, role = Role.Button, onClick = onTocar)
            .semantics(mergeDescendants = true) {
                contentDescription = descripcion
                selected = elegido
            },
        contentAlignment = Alignment.Center,
    ) {
        Text(
            dia.dayOfMonth.toString(),
            modifier = Modifier.clearAndSetSemantics { },
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = if (elegido || esHoy) FontWeight.SemiBold else FontWeight.Normal),
            color = when {
                elegido -> Color.White
                ocupado != null -> NxTheme.acentoTexto
                habilitado -> NxColors.Slate
                else -> NxColors.Muted
            },
        )
    }
}
