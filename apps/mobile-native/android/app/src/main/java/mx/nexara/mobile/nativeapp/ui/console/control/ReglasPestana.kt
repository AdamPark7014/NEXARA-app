package mx.nexara.mobile.nativeapp.ui.console.control

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.ui.console.control.ReglasControlRules.Posicion
import mx.nexara.mobile.nativeapp.ui.console.control.ReglasControlRules.Regla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/** Las reglas que se prenden, aprenden o se apagan. Tocar una abre su hoja: qué hace, cómo va y a dónde se mueve. */
@Composable
internal fun ReglasPestana(vm: ControlViewModel, st: ControlUiState, r: ResumenControlDto) {
    val ahora = ControlRules.instante(r.generadoAt) ?: NxReloj.ahora()
    val pausa = ControlRules.botonRojo(r)
    val filas = remember(r) { ReglasControlRules.filas(r, ahora) }
    var abierta by rememberSaveable { mutableStateOf<String?>(null) }
    var enPausa by rememberSaveable { mutableStateOf(false) }

    ListaDeControl {
        avisoDeRefresco(vm, st)
        if (pausa) item(key = "pausa") { AvisoDeControl("Las reglas nuevas están en pausa: ninguna actúa ni cuenta.", NARANJA) }
        if (ReglasControlRules.faltan(r)) item(key = "faltan") { AvisoDeControl("No se pudieron leer todas las reglas. Jala hacia abajo para volver a intentar.", NARANJA) }
        items(ReglasControlRules.grupos(filas), key = { it.titulo }) { g ->
            NxSeccionMaqueta(g.titulo) {
                NxGrupo(vidrio = true) {
                    g.filas.forEachIndexed { i, f ->
                        FilaQueAbre(f.titulo, ReglasControlRules.detalle(f), separador = i > 0) { vm.limpiarError(); abierta = f.clave }
                    }
                }
            }
        }
        if (r.reglas?.ok == true) item(key = "boton-rojo") {
            NxGrupo(vidrio = true) {
                FilaQueAbre(
                    if (pausa) "Reanudar las reglas nuevas" else "Pausar las reglas nuevas",
                    if (pausa) "Cada una vuelve a la posición que tenía" else "Para detener de una vez todo lo que se está probando",
                    separador = false,
                ) { vm.limpiarError(); enPausa = true }
            }
        }
    }

    filas.firstOrNull { it.clave == abierta }?.let { f ->
        HojaRegla(f, pausa, st, onCerrar = { abierta = null }) { a -> vm.mover(f, a) { abierta = null } }
    }
    if (enPausa) {
        HojaPausa(pausa, st, onCerrar = { enPausa = false }) { vm.pausar(!pausa) { enPausa = false } }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HojaRegla(f: Regla, pausa: Boolean, st: ControlUiState, onCerrar: () -> Unit, onMover: (Posicion) -> Unit) {
    var elegida by rememberSaveable(f.clave, f.posicion) { mutableStateOf(f.posicion) }
    val fija = ReglasControlRules.porQueFija(f, pausa)
    val cambia = elegida != f.posicion
    NxSheet(
        onDismiss = onCerrar,
        titulo = f.titulo,
        etiquetaAccion = if (fija != null) null else if (cambia) elegida.verbo else "Guardar",
        onAccion = if (fija != null) null else ({ onMover(elegida) }),
        accionHabilitada = cambia && !st.guardando,
        accionCargando = st.guardando,
        motivoDeshabilitada = if (cambia) null else "Elige otra posición para cambiarla",
    ) {
        CuerpoDeHoja(st.errorAlGuardar) {
            Text(f.descripcion, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            f.comoVa?.let { va -> Bloque("Cómo va", listOf(va, f.cuando).filter { it.isNotBlank() }.joinToString(" ")) }
            if (f.ilegible) NxInfoNote("Lo que está guardado no se entiende, así que corre apagada. Elige una posición para arreglarlo.")
            if (fija != null) {
                NxInfoNote(fija)
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Rotulo("Posición")
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        f.posiciones.forEach { p -> NxFilterPill(p.palabra, count = null, selected = p == elegida, onClick = { if (!st.guardando) elegida = p }) }
                    }
                }
                if (cambia) Bloque("Qué cambia", ReglasControlRules.queCambia(f, elegida))
            }
        }
    }
}

@Composable
private fun HojaPausa(pausa: Boolean, st: ControlUiState, onCerrar: () -> Unit, onCambiar: () -> Unit) {
    NxSheet(
        onDismiss = onCerrar,
        titulo = if (pausa) "Reanudar las reglas nuevas" else "Pausar las reglas nuevas",
        etiquetaAccion = if (pausa) "Reanudar" else "Pausar",
        onAccion = onCambiar,
        accionHabilitada = !st.guardando,
        accionCargando = st.guardando,
    ) {
        CuerpoDeHoja(st.errorAlGuardar) {
            Text(
                if (pausa) {
                    "Cada regla nueva vuelve a la posición que tenía: las activas actúan y las otras siguen aprendiendo."
                } else {
                    "Ninguna regla nueva actúa ni cuenta hasta que las reanudes. Lo demás sigue igual."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Fg2,
            )
        }
    }
}

// ───────────────────────── Piezas que comparten Reglas y Empresa ─────────────────────────

@Composable
internal fun ListaDeControl(contenido: LazyListScope.() -> Unit) {
    LazyColumn(
        contentPadding = PaddingValues(
            start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral,
            top = NxMedidas.MargenLateral, bottom = NxMedidas.RellenoFab,
        ),
        verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreTarjetas),
        modifier = Modifier.fillMaxSize(),
        content = contenido,
    )
}

/** Lo que se ve quedó de antes: el refresco falló. */
internal fun LazyListScope.avisoDeRefresco(vm: ControlViewModel, st: ControlUiState) {
    st.avisoRefresco?.let { a -> item(key = "refresco") { AvisoDeControl(a, NARANJA, accion = "Entendido", onAccion = vm::descartarAviso) } }
}

/** Una fila que abre su hoja: nombre, una línea de apoyo y, si trae [valor], a la derecha en vez de la flecha. */
@Composable
internal fun FilaQueAbre(titulo: String, detalle: String, separador: Boolean, valor: String? = null, onAbrir: () -> Unit) {
    if (separador) HorizontalDivider(Modifier.padding(start = 14.dp), color = NxColors.BorderSubtle, thickness = 0.5.dp)
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onAbrir).heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(titulo, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (detalle.isNotBlank()) Text(detalle, fontSize = 13.sp, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
        if (valor != null) {
            Text(
                valor, fontSize = 15.sp, fontWeight = FontWeight.Medium, color = NxColors.Fg2, textAlign = TextAlign.End,
                maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 130.dp),
            )
        } else {
            Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
        }
    }
}

@Composable
internal fun CuerpoDeHoja(error: String?, contenido: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (error != null) Text(error, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText)
        contenido()
    }
}

@Composable
internal fun Rotulo(texto: String) = Text(texto, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = NxColors.Slate)

@Composable
private fun Bloque(rotulo: String, texto: String) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Rotulo(rotulo)
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
    }
}
