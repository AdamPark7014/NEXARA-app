package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.ui.semantics.Role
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
 * a sus compañeros»). Espejo de `InicioRankingPuestos.swift`: los cinco primeros de la semana, seguidos, y «Ver completo» para desplegar
 * ahí mismo a todos los del rango, también a quien aún no tiene lugar (Adam, 27-12: «aquí se salta lugares… no enseña todos»; antes salían
 * los tres primeros y el último). La regla (quién tiene lugar, el orden) vive en la API (`GET desempeno?grupo=`).
 */
object InicioRankingReglas {
    const val A_LA_VISTA = 5

    /** Cerrado, los primeros con lugar y seguidos; completo, todos: primero quien tiene lugar y luego quien aún no. */
    fun filas(ranking: DesempenoRankingDto, completo: Boolean): List<DesempenoFilaDto> {
        val (con, sin) = ranking.filas.orEmpty().partition { it.lugar != null }
        return if (completo) con + sin else con.take(A_LA_VISTA)
    }

    /** «Ver completo · 14 personas»; `null` si ya se ven todas. */
    fun botonCompleto(ranking: DesempenoRankingDto, completo: Boolean): String? {
        val total = ranking.filas.orEmpty().size
        return when {
            total <= filas(ranking, completo = false).size -> null
            completo -> "Ver menos"
            total == 1 -> "Ver completo · 1 persona"
            else -> "Ver completo · $total personas"
        }
    }

    /** Cuántas actividades medidas le faltan para tener lugar; `null` si ya lo tiene. */
    fun faltan(f: DesempenoFilaDto, minimo: Int): String? {
        val n = minimo - f.resumen.medidas
        return if (f.lugar != null || n <= 0) null else if (n == 1) "falta 1" else "faltan $n"
    }

    /** «12 de 14 a tiempo · 1 no cumplida». */
    fun detalle(r: DesempenoResumenDto): String {
        val aTiempo = r.alto + r.enTiempo
        val base = "$aTiempo de ${r.medidas} a tiempo"
        return when {
            r.medidas == 0 && r.noCumplidas == 0 -> "Sin actividades medidas esta semana"
            r.medidas == 0 -> if (r.noCumplidas == 1) "1 no cumplida" else "${r.noCumplidas} no cumplidas"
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
    var completo by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(grupo, recarga) {
        val rango = DesempenoRules.periodoDe(DesempenoRules.Periodo.SEMANA, NxReloj.hoyEn(NxFormat.ZONA_MEXICO))
        try {
            ranking = repo.ranking(rango.desde.toString(), rango.hasta.toString(), grupo)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Throwable) {
            // Sin ranking (403 o red) la sección no sale; con uno previo se queda ese, con su pestaña marcada.
            ranking?.grupo?.let { grupo = it }
        }
    }
    val r = ranking ?: return
    val c = NxTheme.colors
    val filas = remember(r, completo) { InicioRankingReglas.filas(r, completo) }
    val boton = InicioRankingReglas.botonCompleto(r, completo)
    NxSeccionMaqueta("Cómo va cada puesto", accion = if (onAbrir != null) "Desempeño" else null, onAccion = onAbrir) {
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
        NxGrupo(
            vidrio = true,
            pie = "Para tener lugar hacen falta ${r.minimoMedidas} actividades medidas en la semana.".takeIf { completo && filas.any { it.lugar == null } },
        ) {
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
                    f.lugar == null -> c.muted
                    f.resumen.nivel == "BAJO" -> c.dangerText
                    f.resumen.nivel == "ALTO" -> c.successText
                    else -> c.fg
                }
                val nombre = f.persona.nombre.orEmpty()
                val lugar = f.lugar
                val faltan = InicioRankingReglas.faltan(f, r.minimoMedidas)
                // Lo que aún no cuenta no se califica: sin lugar no hay índice.
                val indice = f.resumen.indice?.takeIf { lugar != null }?.let { Math.round(it).toString() } ?: "—"
                Row(
                    Modifier
                        .clickable { onPersona(f.persona.id) }
                        .padding(start = 14.dp)
                        .semantics(mergeDescendants = true) {
                            contentDescription = if (lugar != null) "Lugar $lugar, $nombre, índice $indice" else listOfNotNull("Sin lugar", nombre, faltan).joinToString(", ")
                        },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Medalla(lugar)
                    NxFilaMaqueta(
                        titulo = nombre,
                        subtitulo = InicioRankingReglas.detalle(f.resumen),
                        modifier = Modifier.padding(start = 0.dp),
                        izquierda = { NxAvatar(nombre = nombre, fotoUrl = f.persona.avatarUrl, lado = 36.dp) },
                        derecha = { NxValorFila(indice, nota = if (lugar != null) "índice" else faltan, color = color) },
                    )
                }
            }
            if (boton != null) {
                HorizontalDivider(color = c.borderSubtle, thickness = 0.5.dp)
                Box(
                    Modifier.fillMaxWidth().clickable(role = Role.Button) { completo = !completo }.heightIn(min = 48.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(boton, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.brandText)
                }
            }
        }
    }
}

@Composable
private fun Medalla(lugar: Int?) {
    val c = NxTheme.colors
    val fondo = when (lugar) {
        1 -> Color(0xFFE0A321)
        2 -> Color(0xFF9AA6B5)
        3 -> Color(0xFFC27C4A)
        else -> c.borderSubtle
    }
    Box(Modifier.size(22.dp).background(fondo, CircleShape), contentAlignment = Alignment.Center) {
        Text(lugar?.toString() ?: "–", fontSize = 11.sp, fontWeight = FontWeight.Bold, color = if (lugar != null && lugar <= 3) Color.White else c.fg2)
    }
}
