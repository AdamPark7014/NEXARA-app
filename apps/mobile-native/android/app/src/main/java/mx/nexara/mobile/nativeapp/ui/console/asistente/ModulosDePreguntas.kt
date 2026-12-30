package mx.nexara.mobile.nativeapp.ui.console.asistente

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules.Pregunta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

/** Lo que le falta a la IA, una pregunta a la vez: se toca, se escribe otra cosa o se salta si es opcional. */
@Composable
internal fun ModulosDePreguntas(
    preguntas: List<Pregunta>,
    deQuien: (Pregunta) -> String?,
    habilitado: Boolean,
    alMandar: (String, List<String>) -> Unit,
) {
    var respuestas by remember { mutableStateOf<Map<String, String?>>(emptyMap()) }
    var paso by remember { mutableIntStateOf(0) }
    /** Pregunta en la que se abrió «Otra respuesta». */
    var otra by remember { mutableStateOf<String?>(null) }
    val haptics = rememberNxHaptics()

    val n = paso.coerceAtMost(preguntas.lastIndex)
    val q = preguntas.getOrNull(n) ?: return
    val clave = ModulosIaRules.clave(q)
    val varias = preguntas.size > 1
    val entrada = ModulosIaRules.entradaDe(q)
    val dicha = respuestas[clave].orEmpty()
    val escribeOtra = entrada == ModulosIaRules.OPCIONES && (otra == clave || ModulosIaRules.campoAbierto(q) || (dicha.isNotEmpty() && dicha !in q.opciones))
    val contestada = ModulosIaRules.estaContestada(q, respuestas)
    val esFinal = ModulosIaRules.esFinal(preguntas, n, respuestas)

    fun poner(valor: String?): Map<String, String?> = (respuestas + (clave to valor)).also { respuestas = it }
    fun mandar(r: Map<String, String?>) = alMandar(ModulosIaRules.componer(preguntas, r), ModulosIaRules.omitidas(preguntas, r))
    fun elegir(opcion: String) {
        haptics.tick()
        otra = null
        val r = poner(opcion)
        // Una sola pregunta se contesta con un toque.
        if (varias) paso = ModulosIaRules.siguiente(preguntas, n, r) else mandar(r)
    }
    fun saltar() {
        otra = null
        val r = poner(null)
        if (ModulosIaRules.quedaPendiente(preguntas, r)) paso = ModulosIaRules.siguiente(preguntas, n, r) else mandar(r)
    }
    fun seguir() {
        if (!habilitado) return
        if (esFinal) mandar(respuestas) else if (contestada) paso = ModulosIaRules.siguiente(preguntas, n, respuestas)
    }

    NxCard {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        ModulosIaRules.tituloDeFaltantes(preguntas),
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Fg2,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    if (varias) Text("${n + 1} de ${preguntas.size}", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                }
                if (varias) Pasos(preguntas, n, respuestas, habilitado) { paso = it } else Spacer(Modifier.height(4.dp))
                Column(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
                    Text(q.corta ?: q.texto, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
                    deQuien(q)?.let { Text("Para: $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2) }
                }
            }

            when (entrada) {
                ModulosIaRules.OPCIONES -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    q.opciones.forEach { o -> Opcion(o, elegida = dicha == o, habilitado = habilitado, icono = Icons.Filled.Check.takeIf { dicha == o }) { elegir(o) } }
                    if (escribeOtra) {
                        CampoRespuesta(if (dicha in q.opciones) "" else dicha, q, habilitado, 300, 1, ::seguir) { poner(it) }
                    } else {
                        Opcion("Otra respuesta", elegida = false, habilitado = habilitado, icono = Icons.Outlined.Edit) { otra = clave }
                    }
                }
                ModulosIaRules.NUMERO -> Cantidad(dicha, ModulosIaRules.tituloDe(q), habilitado, ::seguir) { poner(it) }
                else -> CampoRespuesta(dicha, q, habilitado, 500, 2, null) { poner(it) }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                if (varias && n > 0) TextButton(onClick = { paso = n - 1 }, enabled = habilitado) { Text("Atrás") }
                Spacer(Modifier.weight(1f))
                if (!q.obligatoria && !contestada) TextButton(onClick = ::saltar, enabled = habilitado) { Text("Saltar") }
                if (esFinal || contestada || entrada != ModulosIaRules.OPCIONES || escribeOtra) {
                    NxPrimaryButton(
                        text = if (!varias) "Enviar respuesta" else if (esFinal) "Enviar respuestas" else "Siguiente",
                        onClick = ::seguir,
                        modifier = Modifier,
                        enabled = habilitado && (esFinal || contestada),
                        compacto = true,
                    )
                }
            }
        }
    }
}

/** Un tramo por pregunta: verde contestada, apagado saltada; se toca para volver a ella. */
@Composable
private fun Pasos(preguntas: List<Pregunta>, actual: Int, respuestas: Map<String, String?>, habilitado: Boolean, alTocar: (Int) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.fillMaxWidth()) {
        preguntas.forEachIndexed { i, q ->
            val contestada = ModulosIaRules.estaContestada(q, respuestas)
            val estado = if (contestada) "contestada" else if (ModulosIaRules.clave(q) in respuestas) "saltada" else "pendiente"
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .weight(1f)
                    .height(NxMedidas.Tactil)
                    .selectable(selected = i == actual, enabled = habilitado, role = Role.Tab) { alTocar(i) }
                    .semantics { contentDescription = "${ModulosIaRules.tituloDe(q)}, $estado" },
            ) {
                Box(
                    Modifier.fillMaxWidth().height(if (i == actual) 6.dp else 4.dp).clip(CircleShape)
                        .background(if (contestada) NxColors.Success else if (i == actual) NxColors.Brand else NxColors.BorderStrong),
                )
            }
        }
    }
}

@Composable
private fun Opcion(texto: String, elegida: Boolean, habilitado: Boolean, icono: ImageVector?, alTocar: () -> Unit) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxWidth()
            .clip(NxShapes.Field)
            .background(if (elegida) NxColors.BrandSoft else NxColors.Card)
            .border(1.dp, if (elegida) NxColors.Brand else NxColors.Border, NxShapes.Field)
            .selectable(selected = elegida, enabled = habilitado, role = Role.Button, onClick = alTocar)
            .heightIn(min = NxMedidas.Tactil)
            .padding(horizontal = 14.dp, vertical = 10.dp),
    ) {
        Text(texto, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate, modifier = Modifier.weight(1f))
        icono?.let { Icon(it, contentDescription = null, tint = if (elegida) NxColors.BrandDark else NxColors.Muted, modifier = Modifier.size(20.dp)) }
    }
}

@Composable
private fun CampoRespuesta(valor: String, q: Pregunta, habilitado: Boolean, maximo: Int, minLineas: Int, alTerminar: (() -> Unit)?, onCambio: (String) -> Unit) {
    OutlinedTextField(
        value = valor,
        onValueChange = { onCambio(it.take(maximo)) },
        enabled = habilitado,
        label = { Text(ModulosIaRules.tituloDe(q)) },
        placeholder = { Text(q.ejemplo?.let { "Ej. $it" } ?: "Escribe tu respuesta", color = NxColors.Muted) },
        modifier = Modifier.fillMaxWidth(),
        singleLine = alTerminar != null,
        minLines = minLineas,
        textStyle = MaterialTheme.typography.bodyLarge,
        shape = NxShapes.Field,
        keyboardOptions = KeyboardOptions(
            capitalization = KeyboardCapitalization.Sentences,
            imeAction = if (alTerminar != null) ImeAction.Next else ImeAction.Default,
        ),
        keyboardActions = KeyboardActions(onNext = { alTerminar?.invoke() }),
        colors = coloresCampo(),
    )
}

/** Cuántos: con − y +, con los números más usados o escribiéndolo. */
@Composable
private fun Cantidad(valor: String, titulo: String, habilitado: Boolean, alTerminar: () -> Unit, onCambio: (String) -> Unit) {
    val cantidad = valor.toIntOrNull() ?: 0
    Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
            BotonCantidad(Icons.Filled.Remove, "Uno menos", habilitado && cantidad > 1) { onCambio("${cantidad - 1}") }
            OutlinedTextField(
                value = valor,
                onValueChange = { onCambio(ModulosIaRules.cantidadEscrita(it)) },
                enabled = habilitado,
                placeholder = { Text("0", style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center, color = NxColors.Muted, modifier = Modifier.fillMaxWidth()) },
                singleLine = true,
                textStyle = MaterialTheme.typography.headlineSmall.copy(textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold),
                shape = NxShapes.Field,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Next),
                keyboardActions = KeyboardActions(onNext = { alTerminar() }),
                colors = coloresCampo(),
                modifier = Modifier.width(120.dp).semantics { contentDescription = titulo },
            )
            BotonCantidad(Icons.Filled.Add, "Uno más", habilitado && cantidad < 9999) { onCambio("${cantidad + 1}") }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally), modifier = Modifier.fillMaxWidth()) {
            ModulosIaRules.CANTIDADES.forEach { c ->
                NxFilterChip(selected = cantidad == c, enabled = habilitado, onClick = { onCambio("$c") }, label = { Text("$c", maxLines = 1) })
            }
        }
    }
}

@Composable
private fun BotonCantidad(icono: ImageVector, descripcion: String, habilitado: Boolean, alTocar: () -> Unit) {
    Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
            .size(52.dp)
            .clip(CircleShape)
            .background(NxColors.Sunken)
            .clickable(enabled = habilitado, role = Role.Button, onClick = alTocar),
    ) {
        Icon(icono, contentDescription = descripcion, tint = if (habilitado) NxColors.Slate else NxColors.Muted)
    }
}

@Composable
private fun coloresCampo() = OutlinedTextFieldDefaults.colors(
    focusedBorderColor = NxColors.Brand,
    unfocusedBorderColor = MaterialTheme.colorScheme.outline,
    focusedContainerColor = NxColors.Card,
    unfocusedContainerColor = NxColors.Card,
)
