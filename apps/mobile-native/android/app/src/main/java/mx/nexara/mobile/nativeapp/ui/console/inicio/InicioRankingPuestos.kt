package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import mx.nexara.mobile.nativeapp.data.api.DesempenoFilaDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoGrupoDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoRankingDto
import mx.nexara.mobile.nativeapp.data.api.DesempenoResumenDto
import mx.nexara.mobile.nativeapp.data.console.DesempenoRepository
import mx.nexara.mobile.nativeapp.ui.console.desempeno.DesempenoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila

/**
 * «Cómo va cada puesto» en el Inicio de dirección (Adam, 21-12-2026: «métele muchísimo a la vista del CEO… que vean cómo van con base
 * a sus compañeros»). Espejo de `InicioRankingPuestos.swift`: los tres primeros de la semana con su medalla y, si no está entre ellos,
 * quien va al final. La regla (quién tiene lugar, el orden) vive en la API (`GET desempeno?grupo=`).
 */
object InicioRankingReglas {
    data class Fila(val persona: Long, val nombre: String, val foto: String?, val lugar: Int, val resumen: DesempenoResumenDto, val ultimo: Boolean)

    fun filas(ranking: DesempenoRankingDto): List<Fila> {
        val con = ranking.filas.orEmpty().mapNotNull { f -> f.lugar?.let { f to it } }
        if (con.isEmpty()) return emptyList()
        fun fila(p: Pair<DesempenoFilaDto, Int>, ultimo: Boolean) =
            Fila(p.first.persona.id, p.first.persona.nombre.orEmpty(), p.first.persona.avatarUrl, p.second, p.first.resumen, ultimo)
        val salida = con.take(3).map { fila(it, false) }.toMutableList()
        if (con.size > 3) salida.add(fila(con.last(), true))
        return salida
    }

    /** «12 de 14 a tiempo · 1 no cumplida». */
    fun detalle(r: DesempenoResumenDto): String {
        val aTiempo = r.alto + r.enTiempo
        val base = "$aTiempo de ${r.medidas} a tiempo"
        return when {
            r.noCumplidas == 1 -> "$base · 1 no cumplida"
            r.noCumplidas > 1 -> "$base · ${r.noCumplidas} no cumplidas"
            else -> base
        }
    }

    fun chip(g: DesempenoGrupoDto): String = when (g.id) {
        "campo" -> "Campo y soporte"
        "mandos" -> "Administración y mandos"
        else -> g.titulo ?: g.id
    }
}

@Composable
internal fun InicioRankingPuestos(recarga: Int, onAbrir: (() -> Unit)?, onPersona: (Long) -> Unit) {
    val context = LocalContext.current
    val repo = remember(context) { DesempenoRepository(context.applicationContext) }
    var grupo by rememberSaveable { mutableStateOf("campo") }
    var ranking by remember { mutableStateOf<DesempenoRankingDto?>(null) }
    LaunchedEffect(grupo, recarga) {
        val rango = DesempenoRules.periodoDe(DesempenoRules.Periodo.SEMANA, NxReloj.hoyEn(NxFormat.ZONA_MEXICO))
        try {
            ranking = repo.ranking(rango.desde.toString(), rango.hasta.toString(), grupo)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Sin ranking (403 o red) la sección no sale; con uno previo se queda el último.
        }
    }
    val r = ranking ?: return
    val c = NxTheme.colors
    val filas = remember(r) { InicioRankingReglas.filas(r) }
    NxSeccionMaqueta("Cómo va cada puesto", accion = if (onAbrir != null) "Ranking completo" else null, onAccion = onAbrir) {
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            r.grupos.orEmpty().forEach { g ->
                val activo = g.id == grupo
                Box(
                    Modifier
                        .height(32.dp)
                        .background(if (activo) c.fg else c.card, CircleShape)
                        .border(1.dp, if (activo) Color.Transparent else c.borderSubtle, CircleShape)
                        .clickable { grupo = g.id }
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(InicioRankingReglas.chip(g), fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = if (activo) c.surface else c.fg2)
                }
            }
        }
        NxGrupo(vidrio = true) {
            if (filas.isEmpty()) {
                Text(
                    "Aún nadie junta ${r.minimoMedidas} actividades medidas esta semana.",
                    fontSize = 13.sp,
                    color = c.muted,
                    modifier = Modifier.padding(14.dp),
                )
            }
            filas.forEachIndexed { i, f ->
                if (i > 0) HorizontalDivider(Modifier.padding(start = 16.dp), color = c.borderSubtle, thickness = 0.5.dp)
                val color = when {
                    f.ultimo || f.resumen.nivel == "BAJO" -> c.dangerText
                    f.resumen.nivel == "ALTO" -> c.successText
                    else -> c.fg
                }
                val indice = f.resumen.indice?.let { Math.round(it).toString() } ?: "—"
                Row(
                    Modifier
                        .clickable { onPersona(f.persona) }
                        .padding(start = 14.dp)
                        .semantics(mergeDescendants = true) { contentDescription = "Lugar ${f.lugar}, ${f.nombre}, índice $indice" },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Medalla(f.lugar)
                    NxFilaMaqueta(
                        titulo = f.nombre,
                        subtitulo = InicioRankingReglas.detalle(f.resumen),
                        modifier = Modifier.padding(start = 0.dp),
                        izquierda = { NxAvatar(nombre = f.nombre, fotoUrl = f.foto, lado = 36.dp) },
                        derecha = { NxValorFila(indice, nota = "índice", color = color) },
                    )
                }
            }
        }
    }
}

@Composable
private fun Medalla(lugar: Int) {
    val c = NxTheme.colors
    val fondo = when (lugar) {
        1 -> Color(0xFFE0A321)
        2 -> Color(0xFF9AA6B5)
        3 -> Color(0xFFC27C4A)
        else -> c.borderSubtle
    }
    Box(Modifier.size(22.dp).background(fondo, CircleShape), contentAlignment = Alignment.Center) {
        Text("$lugar", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (lugar <= 3) Color.White else c.fg2)
    }
}
