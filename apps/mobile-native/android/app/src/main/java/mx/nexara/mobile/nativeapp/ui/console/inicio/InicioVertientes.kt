package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.console.InicioCifrasRules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio

/*
 * Las 3 áreas arriba del Inicio (Adam, 24-12-2026: «hay 3 modulitos que aparecen hasta arriba en iOS en el inicio… en Android en inicio no
 * aparece nada; tienes que homologarlos»). Espejo de `InicioVertientes.swift`: mismas tarjetas, frases, cifras y regla de quién las ve.
 */

object InicioVertientesRules {
    /** La frase corta de la tarjeta cuando no hay cifra que contar. */
    fun frase(v: ModulosRules.Vertiente): String = when (v) {
        ModulosRules.Vertiente.PROYECTOS -> "Obra y cotizaciones"
        ModulosRules.Vertiente.SERVICIOS -> "Pólizas y tickets"
        ModulosRules.Vertiente.COMERCIAL -> "Ventas y entregas"
        ModulosRules.Vertiente.OPERATIVO -> "Tareas de la oficina"
    }

    /**
     * Las de Módulos, máximo tres, y solo las que tienen pantalla que abrir. Comercial vive dentro de Operativo y no lleva tarjeta,
     * salvo para quien solo lleva clientes comerciales: ahí va primero y en lugar de Operativo.
     */
    fun cuadros(todos: List<ModulosRules.CuadroVertiente>, comercialPrimero: Boolean = false): List<ModulosRules.CuadroVertiente> {
        val fuera = if (comercialPrimero) ModulosRules.Vertiente.OPERATIVO else ModulosRules.Vertiente.COMERCIAL
        return todos
            .filter { it.vertiente != fuera && (it.modulo == null || it.modulo.extra != null) }
            .sortedByDescending { it.vertiente == ModulosRules.Vertiente.COMERCIAL }
            .take(3)
    }

    /** «3 en obra»: la primera cifra que no vale cero. */
    fun cifra(cifras: List<InicioCifrasRules.Cifra>?): String? = InicioCifrasRules.principal(cifras)?.let { "${it.valor} ${it.etiqueta}" }
}

@Composable
internal fun InicioVertientes(
    cuadros: List<ModulosRules.CuadroVertiente>,
    /** Las cifras de cada área; null mientras no llegan o si el rol no las lee: sale su frase. */
    cifras: (ModulosRules.Vertiente) -> List<InicioCifrasRules.Cifra>?,
    onAbrir: (ModulosRules.CuadroVertiente) -> Unit,
) {
    val c = NxTheme.colors
    Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        cuadros.forEach { cuadro ->
            val cifra = InicioVertientesRules.cifra(cifras(cuadro.vertiente))
            val texto = cifra ?: InicioVertientesRules.frase(cuadro.vertiente)
            val base = Color(ModulosRules.colorDeVertiente(cuadro.vertiente))
            val partida = InicioCifrasRules.principal(cifras(cuadro.vertiente))
            Column(
                Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .heightIn(min = 124.dp)
                    .nxVidrio()
                    .clickable(role = Role.Button, onClickLabel = "Abrir ${cuadro.vertiente.titulo}") { onAbrir(cuadro) }
                    .semantics(mergeDescendants = true) { contentDescription = "${cuadro.vertiente.titulo}, $texto" }
                    .padding(12.dp),
            ) {
                NxIconoTintado(cuadro.vertiente.name.lowercase(), lado = 34.dp)
                Spacer(Modifier.height(8.dp))
                Text(cuadro.vertiente.titulo, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (partida != null) {
                    // Maqueta v4: la cifra manda y su palabra va debajo. En oscuro el color del área se aclara para que se lea.
                    Text(
                        "${partida.valor}",
                        style = MaterialTheme.typography.headlineMedium.copy(fontSize = 26.sp, fontFeatureSettings = "tnum"),
                        color = if (c.isDark) lerp(base, Color.White, 0.4f) else base,
                        maxLines = 1,
                    )
                    Text(partida.etiqueta, fontSize = 12.sp, color = c.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                } else {
                    Text(texto, fontSize = 12.sp, lineHeight = 16.sp, color = c.muted, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 2.dp))
                }
            }
        }
    }
}
