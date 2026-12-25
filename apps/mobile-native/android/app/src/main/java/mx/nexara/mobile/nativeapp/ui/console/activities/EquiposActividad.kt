package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.MenuAnchorType
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelShell
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton

/**
 * Equipos de la actividad (modelo único, Adam 18-12-2026: «que no solo sean cámaras… que se puedan buscar como en
 * un catálogo, le puedas poner otro»). Espejo de la web (`apps/web/lib/equipos-api.ts`, `EquiposDeActividad.tsx`,
 * b0a9aa3a7). Cada unidad se vuelve un punto a documentar con fotos.
 */
data class CampoEquipoDto(val clave: String = "", val etiqueta: String = "", val tipo: String = "texto")
data class FamiliaEquipoDto(val clave: String = "", val nombre: String = "", val campos: List<CampoEquipoDto> = emptyList())
data class EquipoCatalogoDto(
    val clave: String = "",
    val familia: String = "",
    val nombre: String = "",
    val marca: String? = null,
    val modelo: String? = null,
    val base: Boolean = false,
)
data class CatalogoEquiposDto(val familias: List<FamiliaEquipoDto> = emptyList(), val equipos: List<EquipoCatalogoDto> = emptyList())
data class AgregarEquipoBody(val familia: String, val nombre: String, val marca: String? = null, val modelo: String? = null)
data class EquipoElegido(val clave: String?, val familia: String, val nombre: String, val cantidad: Int)
data class EquiposActividadBody(val equipos: List<EquipoElegido>)
data class CampoEvidenciaBody(val nombre: String, val momentos: List<String>)
data class CamposEvidenciaBody(val campos: List<CampoEvidenciaBody>)

object EquiposRules {
    const val MAX_PUNTOS = 40

    /** «Impresora · HP LaserJet M404». */
    fun nombreDeEquipo(e: EquipoCatalogoDto): String {
        val extra = listOfNotNull(e.marca, e.modelo).filter { it.isNotBlank() }.joinToString(" ")
        return if (extra.isEmpty()) e.nombre else "${e.nombre} · $extra"
    }

    /** Agregar uno ya puesto suma una unidad (máximo 200). */
    fun poner(lista: List<EquipoElegido>, e: EquipoCatalogoDto): List<EquipoElegido> {
        val ya = lista.indexOfFirst { it.clave == e.clave }
        return if (ya >= 0) {
            lista.mapIndexed { i, x -> if (i == ya) x.copy(cantidad = minOf(200, x.cantidad + 1)) else x }
        } else {
            lista + EquipoElegido(e.clave, e.familia, nombreDeEquipo(e), 1)
        }
    }

    /** «Cámara domo 1», «Cámara domo 2»… (una sola: sin número). */
    fun puntosDeEquipo(nombre: String, cantidad: Int): List<String> {
        val n = cantidad.coerceIn(1, 200)
        return if (n == 1) listOf(nombre) else (1..n).map { "$nombre $it" }
    }

    /** Levantamiento: antes; entrega y pruebas: después; lo demás: antes y después. */
    fun momentosDeEquipo(tipoClave: String?): List<String> = when {
        tipoClave == null -> listOf("ANTES", "DESPUES")
        tipoClave.endsWith(".levantamiento") -> listOf("ANTES")
        tipoClave.endsWith(".entrega") || tipoClave.endsWith(".pruebas") -> listOf("DESPUES")
        else -> listOf("ANTES", "DESPUES")
    }

    /** Un punto con foto por unidad, sin repetir nombres, máximo 40 (igual que `camposConEquipos` de la web). */
    fun puntos(equipos: List<EquipoElegido>, tipoClave: String?): List<CampoEvidenciaBody> {
        val ya = HashSet<String>()
        val out = ArrayList<CampoEvidenciaBody>()
        for (e in equipos) {
            for (nombre in puntosDeEquipo(e.nombre, e.cantidad)) {
                if (out.size >= MAX_PUNTOS) return out
                if (!ya.add(nombre.lowercase())) continue
                out += CampoEvidenciaBody(nombre.take(120), momentosDeEquipo(tipoClave))
            }
        }
        return out
    }

    fun unidades(equipos: List<EquipoElegido>): Int = equipos.sumOf { it.cantidad }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SeccionEquipos(
    repo: CoreActivitiesRepository,
    value: List<EquipoElegido>,
    onChange: (List<EquipoElegido>) -> Unit,
) {
    var q by remember { mutableStateOf("") }
    var catalogo by remember { mutableStateOf(CatalogoEquiposDto()) }
    var buscando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var otro by remember { mutableStateOf<AgregarEquipoBody?>(null) }
    var guardandoOtro by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    LaunchedEffect(q) {
        buscando = true
        delay(250)
        runCatching { repo.buscarEquipos(q) }
            .onSuccess { catalogo = it; error = null }
            .onFailure { error = "No se pudo cargar el catálogo. Intenta de nuevo." }
        buscando = false
    }
    fun nombreFamilia(clave: String) = catalogo.familias.firstOrNull { it.clave == clave }?.nombre ?: "Otro"

    NxPanelShell {
        Text("Equipos (opcional)", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = NxColors.Slate)
        Spacer(Modifier.height(8.dp))
        value.forEachIndexed { i, e ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(e.nombre, fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = NxColors.Slate)
                    Text(nombreFamilia(e.familia), fontSize = 12.sp, color = NxColors.Muted)
                }
                TextButton(
                    onClick = { onChange(value.mapIndexed { j, x -> if (j == i) x.copy(cantidad = x.cantidad - 1) else x }) },
                    enabled = e.cantidad > 1,
                ) { Text("−", fontSize = 18.sp) }
                Text("${e.cantidad}", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = NxColors.Slate)
                TextButton(
                    onClick = { onChange(value.mapIndexed { j, x -> if (j == i) x.copy(cantidad = x.cantidad + 1) else x }) },
                    enabled = e.cantidad < 200,
                ) { Text("+", fontSize = 18.sp) }
                TextButton(onClick = { onChange(value.filterIndexed { j, _ -> j != i }) }) { Text("Quitar") }
            }
        }
        val unidades = EquiposRules.unidades(value)
        if (unidades > 0) {
            Text(
                "Se pedirá foto de ${if (unidades == 1) "1 punto" else "$unidades puntos"} y, en sitio, sus datos (serie, IP, ubicación…).",
                fontSize = 12.sp,
                color = NxColors.Muted,
            )
            Spacer(Modifier.height(8.dp))
        }
        OutlinedTextField(
            value = q,
            onValueChange = { q = it },
            label = { Text("Buscar en el catálogo") },
            placeholder = { Text("Cámara, impresora, switch, UPS, marca o modelo…") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(6.dp))
        // Sin búsqueda, solo unas sugerencias: la lista completa saturaba el formulario (capataz 19-12).
        val sinBusqueda = q.isBlank()
        catalogo.equipos.take(if (sinBusqueda) 4 else 12).forEach { e ->
            Row(
                Modifier.fillMaxWidth().clickable { onChange(EquiposRules.poner(value, e)) }.padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(EquiposRules.nombreDeEquipo(e), Modifier.weight(1f), fontSize = 14.sp, color = NxColors.Slate)
                Spacer(Modifier.width(8.dp))
                Text(nombreFamilia(e.familia), fontSize = 12.sp, color = NxColors.Muted)
            }
        }
        if (sinBusqueda && catalogo.equipos.size > 4) {
            Text("Escribe para buscar entre todo el catálogo.", fontSize = 12.sp, color = NxColors.Muted)
        }
        if (!buscando && catalogo.equipos.isEmpty() && error == null) {
            Text("No está en el catálogo. Agrégalo abajo.", fontSize = 12.sp, color = NxColors.Muted)
        }
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 12.sp, color = NxColors.Danger) }
        Spacer(Modifier.height(8.dp))
        val nuevo = otro
        if (nuevo == null) {
            NxSecondaryButton(
                text = "Agregar otro",
                onClick = {
                    otro = AgregarEquipoBody(catalogo.familias.lastOrNull()?.clave ?: "otros", q.trim(), "", "")
                },
            )
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                var abierto by remember { mutableStateOf(false) }
                ExposedDropdownMenuBox(expanded = abierto, onExpandedChange = { abierto = it }) {
                    OutlinedTextField(
                        value = nombreFamilia(nuevo.familia),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text("Familia *") },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(abierto) },
                        modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable),
                    )
                    ExposedDropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
                        catalogo.familias.forEach { f ->
                            DropdownMenuItem(text = { Text(f.nombre) }, onClick = { otro = nuevo.copy(familia = f.clave); abierto = false })
                        }
                    }
                }
                OutlinedTextField(nuevo.nombre, { otro = nuevo.copy(nombre = it.take(120)) }, label = { Text("Nombre *") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(nuevo.marca.orEmpty(), { otro = nuevo.copy(marca = it.take(80)) }, label = { Text("Marca") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(nuevo.modelo.orEmpty(), { otro = nuevo.copy(modelo = it.take(120)) }, label = { Text("Modelo") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    NxSecondaryButton(text = "Cancelar", onClick = { otro = null }, enabled = !guardandoOtro, modifier = Modifier.weight(1f))
                    NxPrimaryButton(
                        text = "Agregar y poner",
                        loading = guardandoOtro,
                        enabled = nuevo.nombre.trim().length >= 2,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            scope.launch {
                                guardandoOtro = true
                                error = null
                                try {
                                    val creado = repo.agregarEquipo(
                                        nuevo.copy(
                                            nombre = nuevo.nombre.trim(),
                                            marca = nuevo.marca?.trim()?.ifEmpty { null },
                                            modelo = nuevo.modelo?.trim()?.ifEmpty { null },
                                        ),
                                    )
                                    onChange(EquiposRules.poner(value, creado))
                                    otro = null
                                    q = ""
                                } catch (e: Exception) {
                                    error = e.toUserMessage("No se pudo agregar el equipo.")
                                } finally {
                                    guardandoOtro = false
                                }
                            }
                        },
                    )
                }
            }
        }
    }
}

/** `GET activities/:id/equipos` (f228482a4): cada equipo con los campos de su familia y lo llenado por unidad. */
data class EquipoDeActividadDto(
    val id: Long = 0,
    val clave: String? = null,
    val familia: String = "",
    val nombre: String = "",
    val cantidad: Int = 1,
    val campos: List<CampoEquipoDto> = emptyList(),
    val valores: List<Map<String, Any?>?> = emptyList(),
)
data class ValoresEquipoBody(val valores: List<Map<String, String>>)

object DatosEquiposRules {
    /** Una fila por unidad con cada campo de la familia ("" si no se ha llenado). */
    fun filas(e: EquipoDeActividadDto): List<Map<String, String>> = (0 until e.cantidad.coerceAtLeast(1)).map { i ->
        e.campos.associate { c ->
            val v = e.valores.getOrNull(i)?.get(c.clave)
            c.clave to when (v) {
                null -> ""
                is Double -> if (v % 1.0 == 0.0) v.toLong().toString() else v.toString()
                else -> v.toString()
            }
        }
    }

    /** Lo que se manda: por unidad, solo lo que trae texto. */
    fun valores(filas: List<Map<String, String>>): List<Map<String, String>> =
        filas.map { f -> f.filterValues { it.isNotBlank() }.mapValues { it.value.trim() } }
}

/** «Equipos»: quien la hace llena serie, IP, ubicación… de cada unidad en sitio; los demás lo leen. Sin equipos no se pinta. */
@Composable
internal fun DatosDeEquiposSection(activityId: Long, puedeLlenar: Boolean, refreshKey: Any?) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val repo = remember(context) { CoreActivitiesRepository(context) }
    val scope = rememberCoroutineScope()
    var equipos by remember(activityId) { mutableStateOf<List<EquipoDeActividadDto>>(emptyList()) }
    var borrador by remember(activityId) { mutableStateOf<Map<Long, List<Map<String, String>>>>(emptyMap()) }
    var guardando by remember(activityId) { mutableStateOf<Long?>(null) }
    var aviso by remember(activityId) { mutableStateOf<Map<Long, String>>(emptyMap()) }

    LaunchedEffect(activityId, refreshKey) {
        val r = runCatching { repo.equiposDeActividad(activityId) }.getOrNull() ?: return@LaunchedEffect
        equipos = r
        borrador = r.associate { it.id to DatosEquiposRules.filas(it) }
    }
    if (equipos.isEmpty()) return

    NxPanelShell {
        Text("Equipos", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = NxColors.Slate)
        Text(
            if (puedeLlenar) "Llena los datos de cada equipo en sitio." else "Lo que se registró de cada equipo.",
            fontSize = 12.sp,
            color = NxColors.Muted,
        )
        equipos.forEach { e ->
            val nombres = EquiposRules.puntosDeEquipo(e.nombre, e.cantidad)
            val filas = borrador[e.id] ?: DatosEquiposRules.filas(e)
            Spacer(Modifier.height(12.dp))
            Text("${e.nombre} × ${e.cantidad}", fontWeight = FontWeight.SemiBold, fontSize = 14.sp, color = NxColors.Slate)
            filas.forEachIndexed { i, f ->
                Spacer(Modifier.height(6.dp))
                Text(nombres.getOrElse(i) { e.nombre }, fontSize = 13.sp, fontWeight = FontWeight.Medium, color = NxColors.Fg2)
                e.campos.forEach { c ->
                    if (puedeLlenar) {
                        OutlinedTextField(
                            value = f[c.clave].orEmpty(),
                            onValueChange = { v ->
                                borrador = borrador + (e.id to filas.mapIndexed { j, x -> if (j == i) x + (c.clave to v.take(200)) else x })
                            },
                            label = { Text(c.etiqueta) },
                            singleLine = true,
                            keyboardOptions = if (c.tipo == "numero") {
                                androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Decimal)
                            } else {
                                androidx.compose.foundation.text.KeyboardOptions.Default
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    } else {
                        Text("${c.etiqueta}: ${f[c.clave].orEmpty().ifBlank { "—" }}", fontSize = 13.sp, color = NxColors.Slate)
                    }
                }
            }
            if (puedeLlenar) {
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    aviso[e.id]?.takeIf { it.isNotEmpty() }?.let {
                        Text(it, Modifier.weight(1f), fontSize = 12.sp, color = NxColors.Muted)
                    } ?: Spacer(Modifier.weight(1f))
                    NxSecondaryButton(
                        text = "Guardar datos",
                        loading = guardando == e.id,
                        onClick = {
                            scope.launch {
                                guardando = e.id
                                aviso = aviso + (e.id to "")
                                aviso = try {
                                    repo.guardarDatosDeEquipo(activityId, e.id, DatosEquiposRules.valores(filas))
                                    aviso + (e.id to "Guardado.")
                                } catch (ex: Exception) {
                                    aviso + (e.id to ex.toUserMessage("No se pudo guardar."))
                                }
                                guardando = null
                            }
                        },
                    )
                }
            }
        }
    }
}
