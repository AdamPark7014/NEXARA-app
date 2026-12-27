package mx.nexara.mobile.nativeapp.ui.console.control

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material.icons.outlined.KeyboardArrowUp
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.FlujoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.data.api.VistaConfigLlamadasDto
import mx.nexara.mobile.nativeapp.ui.console.control.ReglasControlRules.Area
import mx.nexara.mobile.nativeapp.ui.console.control.ReglasControlRules.Parametro
import mx.nexara.mobile.nativeapp.ui.console.control.ReglasControlRules.Paso
import mx.nexara.mobile.nativeapp.ui.console.servicios.CampoDeLista
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCampoHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaInterruptor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField

/** Los parámetros de la empresa, quién firma cada flujo y las llamadas. Cada renglón abre el control que le toca. */
@Composable
internal fun EmpresaPestana(vm: ControlViewModel, st: ControlUiState, e: EmpresaUiState, r: ResumenControlDto) {
    var abierto by rememberSaveable { mutableStateOf<String?>(null) }
    var flujo by rememberSaveable { mutableStateOf<String?>(null) }
    var area by rememberSaveable { mutableStateOf<String?>(null) }
    val lista = e.parametros
    if (lista == null) {
        Column(Modifier.padding(NxMedidas.MargenLateral)) {
            if (e.error != null) NxErrorBlock(e.error, onRetry = vm::cargarEmpresa) else NxSkeletonList(itemCount = 6, itemHeight = 56.dp)
        }
        return
    }
    val reglas = remember(r) { r.interruptores?.datos.orEmpty().filter { it.tipo != "fija" }.mapNotNull { it.clave }.toSet() }
    val parametros = remember(lista, reglas) { ReglasControlRules.parametros(lista, reglas) }
    val llamadas = remember(e.llamadas) { e.llamadas?.config?.let(ReglasControlRules::llamadas).orEmpty() }

    ListaDeControl {
        avisoDeRefresco(vm, st)
        if (e.error != null || e.incompleta) item(key = "error") {
            NxErrorBlock(e.error ?: "No se pudo leer todo. Falta quién firma o las llamadas.", onRetry = vm::cargarEmpresa)
        }
        if (!e.firmas.isNullOrEmpty()) item(key = "firma") {
            NxSeccionMaqueta("Quién firma") {
                NxGrupo(pie = "Se firma en orden. Lo que ya iba en camino termina con la cadena con la que se pidió.", vidrio = true) {
                    e.firmas.forEachIndexed { i, f ->
                        FilaQueAbre(f.etiqueta.orEmpty(), ReglasControlRules.resumenFirma(f.pasos), separador = i > 0) { vm.limpiarError(); flujo = f.flujo }
                    }
                }
            }
        }
        items(ReglasControlRules.porGrupo(parametros + llamadas), key = { it.first }) { (grupo, filas) ->
            NxSeccionMaqueta(grupo) {
                NxGrupo(vidrio = true) {
                    filas.forEachIndexed { i, p -> FilaDeParametro(p, separador = i > 0) { vm.limpiarError(); abierto = p.clave } }
                }
            }
        }
        if (e.llamadas?.config?.carriles != null) item(key = "areas") {
            NxSeccionMaqueta("A quién le suena") {
                NxGrupo(pie = "Los de una tanda suenan juntos. Si nadie contesta, suena la siguiente.", vidrio = true) {
                    ReglasControlRules.AREAS.forEachIndexed { i, a ->
                        val tandas = ReglasControlRules.tandas(e.llamadas.config, a.clave).orEmpty()
                        FilaQueAbre(a.titulo, ReglasControlRules.resumenTandas(e.llamadas, tandas), separador = i > 0) { vm.limpiarError(); area = a.clave }
                    }
                }
            }
        }
    }

    (parametros + llamadas).firstOrNull { it.clave == abierto }?.let { p ->
        val puede = p.activo && (!ReglasControlRules.esDeLlamadas(p.clave) || e.llamadas?.puedeEditar == true)
        HojaParametro(p, puede, st, onCerrar = { abierto = null }) { v -> vm.guardarParametro(p, v) { abierto = null } }
    }
    e.firmas?.firstOrNull { it.flujo == flujo }?.let { f ->
        HojaFirma(f, st, onCerrar = { flujo = null }) { pasos -> vm.guardarFirma(f, pasos) { flujo = null } }
    }
    ReglasControlRules.AREAS.firstOrNull { it.clave == area }?.let { a ->
        HojaArea(a, e.llamadas, st, onCerrar = { area = null }) { tandas -> vm.guardarArea(a, tandas) { area = null } }
    }
}

@Composable
private fun FilaDeParametro(p: Parametro, separador: Boolean, onAbrir: () -> Unit) {
    val valor = ReglasControlRules.visible(p)
    // Una lista de puestos no cabe a la derecha: va debajo del nombre.
    val larga = p.tipo == "lista"
    val detalle = when {
        larga -> valor
        !p.activo -> "Aún fijo en el sistema"
        p.ajustado -> "De fábrica: ${ReglasControlRules.visible(p, p.fabrica)}"
        else -> ""
    }
    FilaQueAbre(p.etiqueta, detalle, separador, valor = if (larga) null else valor, onAbrir = onAbrir)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HojaParametro(p: Parametro, puede: Boolean, st: ControlUiState, onCerrar: () -> Unit, onGuardar: (String) -> Unit) {
    var valor by rememberSaveable(p.clave) { mutableStateOf(p.valor) }
    val falta = ReglasControlRules.falta(p, valor)
    NxSheet(
        onDismiss = onCerrar,
        titulo = p.etiqueta,
        etiquetaAccion = if (puede) "Guardar" else null,
        onAccion = if (puede) ({ onGuardar(ReglasControlRules.limpio(p, valor)) }) else null,
        accionHabilitada = falta == null && !st.guardando,
        accionCargando = st.guardando,
        motivoDeshabilitada = falta,
    ) {
        CuerpoDeHoja(st.errorAlGuardar) {
            if (p.ayuda.isNotBlank()) Text(p.ayuda, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            when {
                !puede -> NxInfoNote(
                    if (p.activo) "Vale ${ReglasControlRules.visible(p)}. Lo cambia dirección." else "Vale ${ReglasControlRules.visible(p)}. Aún está fijo en el sistema y no se puede cambiar.",
                )
                p.siNo -> NxFilaInterruptor(if (valor == "0") "Apagado" else "Prendido", valor != "0", { valor = if (it) "1" else "0" }, habilitado = !st.guardando)
                p.tipo == "hora" -> NxCampoHora(p.etiqueta, valor, { valor = it }, habilitado = !st.guardando)
                p.tipo == "lista" -> {
                    val elegidas = ReglasControlRules.elegidas(valor)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        p.opciones.forEach { (clave, nombre) ->
                            val si = clave in elegidas
                            NxFilterPill(nombre, count = null, selected = si, onClick = {
                                if (!st.guardando) valor = (if (si) elegidas - clave else elegidas + clave).joinToString(", ")
                            })
                        }
                    }
                }
                else -> OutlinedTextField(
                    value = valor,
                    onValueChange = { valor = it.take(12) },
                    label = { Text(p.etiqueta) },
                    prefix = if (p.unidad == "$") ({ Text("$") }) else null,
                    suffix = if (p.unidad.isNotBlank() && p.unidad != "$") ({ Text(p.unidad) }) else null,
                    supportingText = ReglasControlRules.rango(p)?.let { { Text(it) } },
                    singleLine = true,
                    enabled = !st.guardando,
                    keyboardOptions = KeyboardOptions(keyboardType = if (p.tipo == "entero") KeyboardType.Number else KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            if (puede && !p.siNo && ReglasControlRules.limpio(p, valor) != p.fabrica) {
                NxSecondaryButton("Poner el de fábrica", onClick = { valor = p.fabrica }, enabled = !st.guardando)
            }
        }
    }
}

/** La cadena de un flujo: cada paso con su nombre, quién lo firma y, si aplica, desde qué monto. */
@Composable
private fun HojaFirma(f: FlujoFirmaDto, st: ControlUiState, onCerrar: () -> Unit, onGuardar: (List<Paso>?) -> Unit) {
    val inicial = remember(f) { ReglasControlRules.pasos(f) }
    var pasos by remember(f) { mutableStateOf(inicial) }
    val libre = !st.guardando
    val falta = ReglasControlRules.faltaFirma(pasos) ?: if (pasos == inicial) "Sigue igual que antes" else null
    fun cambiar(id: Int, cambio: (Paso) -> Paso) { pasos = pasos.map { if (it.id == id) cambio(it) else it } }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Quién firma ${f.etiqueta.orEmpty().lowercase()}",
        etiquetaAccion = "Guardar",
        onAccion = { onGuardar(pasos) },
        accionHabilitada = falta == null && libre,
        accionCargando = st.guardando,
        motivoDeshabilitada = falta,
    ) {
        CuerpoDeHoja(st.errorAlGuardar) {
            Text("Un paso con monto solo firma desde esa cantidad.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            pasos.forEachIndexed { i, p ->
                key(p.id) {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) { Rotulo("Paso ${i + 1}") }
                            if (pasos.size > 1) {
                                Accion(Icons.Outlined.KeyboardArrowUp, "Subir el paso ${i + 1}", libre && i > 0) { pasos = ReglasControlRules.mover(pasos, i, -1) }
                                Accion(Icons.Outlined.KeyboardArrowDown, "Bajar el paso ${i + 1}", libre && i < pasos.lastIndex) { pasos = ReglasControlRules.mover(pasos, i, 1) }
                                Accion(Icons.Outlined.Close, "Quitar el paso ${i + 1}", libre) { pasos = pasos.filter { it.id != p.id } }
                            }
                        }
                        CampoDeLista("Quién firma", "Elige", ReglasControlRules.rolesPara(f.flujo), p.rol, conNada = false) { r -> r?.let { rol -> cambiar(p.id) { it.copy(rol = rol) } } }
                        NxFormTextField(p.nombre, { n -> cambiar(p.id) { it.copy(nombre = n.take(120)) } }, label = "Nombre del paso", readOnly = !libre)
                        CampoImporte(p.monto, { m -> cambiar(p.id) { it.copy(monto = m) } }, label = "Desde (opcional)", enabled = libre)
                    }
                }
            }
            if (pasos.size < ReglasControlRules.MAX_PASOS) {
                NxSecondaryButton("Agregar paso", onClick = { pasos = pasos + Paso((pasos.maxOfOrNull { it.id } ?: 0) + 1, "ceo", "Autorización", "") }, enabled = libre)
            }
            if (f.esPorOmision == false) NxSecondaryButton("Volver a los de fábrica", onClick = { onGuardar(null) }, enabled = libre)
        }
    }
}

/** A quién le suena un área: hasta cuatro tandas de seis personas. Quien no es de dirección solo la consulta. */
@Composable
private fun HojaArea(a: Area, vista: VistaConfigLlamadasDto?, st: ControlUiState, onCerrar: () -> Unit, onGuardar: (List<List<Long>>) -> Unit) {
    val inicial = remember(a.clave) { ReglasControlRules.tandas(vista?.config, a.clave).orEmpty() }
    // Sin nadie, se abre con la primera tanda lista para llenarse.
    var tandas by remember(a.clave) { mutableStateOf(inicial.ifEmpty { listOf(emptyList()) }) }
    val sinLista = vista?.equipo.isNullOrEmpty()
    val puede = vista?.puedeEditar == true && !sinLista
    val libre = !st.guardando
    val falta = ReglasControlRules.faltaTandas(vista, inicial, tandas)
    val opciones = ReglasControlRules.porAgregar(vista, tandas).map { (id, nombre) -> id.toString() to nombre }
    fun cambiar(i: Int, cambio: (List<Long>) -> List<Long>) { tandas = tandas.mapIndexed { j, t -> if (j == i) cambio(t) else t } }
    NxSheet(
        onDismiss = onCerrar,
        titulo = a.titulo,
        etiquetaAccion = if (puede) "Guardar" else null,
        onAccion = if (puede) ({ onGuardar(tandas) }) else null,
        accionHabilitada = falta == null && libre,
        accionCargando = st.guardando,
        motivoDeshabilitada = falta,
    ) {
        CuerpoDeHoja(st.errorAlGuardar) {
            Text(a.ayuda, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            if (!puede) NxInfoNote(if (vista?.puedeEditar == true) "No se pudo leer la lista del equipo. Cierra y jala hacia abajo para volver a intentar." else "Lo cambia dirección.")
            tandas.forEachIndexed { i, t ->
                Column {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) { Rotulo(ReglasControlRules.rotuloTanda(i)) }
                        if (puede && tandas.size > 1) Accion(Icons.Outlined.Close, "Quitar la tanda ${i + 1}", libre) { tandas = tandas.filterIndexed { j, _ -> j != i } }
                    }
                    t.forEach { id ->
                        val nombre = ReglasControlRules.nombreEnLlamadas(vista, id)
                        val baja = ReglasControlRules.dadoDeBaja(vista, id)
                        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                if (baja) "$nombre (ya no está activo)" else nombre,
                                style = MaterialTheme.typography.bodyLarge, color = if (baja) NxColors.DangerText else NxColors.Slate, modifier = Modifier.weight(1f),
                            )
                            if (puede) Accion(Icons.Outlined.Close, "Quitar a $nombre", libre) { cambiar(i) { it - id } }
                        }
                    }
                    if (puede && libre && t.size < ReglasControlRules.MAX_POR_TANDA && opciones.isNotEmpty()) {
                        CampoDeLista("Agregar persona", "Elige", opciones, null, conNada = false) { e -> e?.toLongOrNull()?.let { id -> cambiar(i) { it + id } } }
                    }
                }
            }
            if (ReglasControlRules.tandasLimpias(tandas).isEmpty()) {
                // Se pierden llamadas: es un aviso, no una nota informativa. Igual en iPhone.
                androidx.compose.material3.Text(
                    ReglasControlRules.AREA_SIN_NADIE,
                    style = androidx.compose.material3.MaterialTheme.typography.bodyMedium,
                    color = mx.nexara.mobile.nativeapp.ui.enterprise.NxColors.WarningText,
                    modifier = Modifier.fillMaxWidth()
                        .background(mx.nexara.mobile.nativeapp.ui.enterprise.NxColors.WarningSoft, androidx.compose.foundation.shape.RoundedCornerShape(14.dp))
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                )
            }
            if (puede && tandas.size < ReglasControlRules.MAX_TANDAS && tandas.none { it.isEmpty() }) {
                NxSecondaryButton("Agregar tanda", onClick = { tandas = tandas + listOf(emptyList()) }, enabled = libre)
            }
        }
    }
}

@Composable
private fun Accion(icono: ImageVector, nombre: String, activa: Boolean, onClick: () -> Unit) {
    IconButton(onClick = onClick, enabled = activa) {
        Icon(icono, contentDescription = nombre, tint = if (activa) NxColors.Fg2 else NxColors.Muted.copy(alpha = 0.4f), modifier = Modifier.size(22.dp))
    }
}
