package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.data.api.VisibleUserDto
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.AsistenteIaViewModel
import mx.nexara.mobile.nativeapp.ui.console.asistente.AtajoIaRules
import mx.nexara.mobile.nativeapp.ui.console.asistente.FaseAsistente
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/**
 * «Escribe el atajo» (Adam, 20-12-2026): se escribe lo que se quiere asignar, la IA lo interpreta para la persona elegida
 * en «Quién», se ve «Entendí: …» y «Aplicar» crea lo que no necesita revisión (un toque de confirmación: la IA nunca crea
 * sola). No sustituye a «Asignar con IA»: lo que sí necesita revisión se manda allá. Espejo de `AtajoEscrito.tsx`.
 *
 * Usa el mismo asistente de «Asignar con IA y por voz» (su ViewModel, con otra llave para no mezclar sus propuestas): lo que
 * sigue a crear (puntos de foto, herramientas, equipo, cliente comercial y «Deshacer») es lo de siempre. Reglas en [AtajoIaRules].
 */
@Composable
fun AtajoEscrito(
    persona: VisibleUserDto?,
    onAbrirActividad: (Long) -> Unit,
    modifier: Modifier = Modifier,
    /** Abre «Asignar con IA» con lo escrito, para lo que necesita revisión; null si la cuenta no lo tiene. */
    onAbrirEnAsistente: ((String) -> Unit)? = null,
    vm: AsistenteIaViewModel = viewModel(key = "atajo-escrito"),
) {
    val c = NxTheme.colors
    val estado by vm.state.collectAsState()
    var texto by rememberSaveable { mutableStateOf("") }
    var paraId by remember { mutableStateOf<Long?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    val hoy = remember { NxFormat.hoyMexico() }
    LaunchedEffect(Unit) { if (vm.state.value.fase == FaseAsistente.VERIFICANDO) vm.abrir() }

    // Quien no puede usar la IA, o solo se autoasigna, no ve el campo (como el panel de «Asignar con IA»).
    if (estado.fase == FaseAsistente.NO_DISPONIBLE || estado.paraMi) return
    if (estado.fase == FaseAsistente.VERIFICANDO) return

    val pensando = estado.fase == FaseAsistente.PENSANDO
    val propuestas = estado.propuestas
    val vigente = persona != null && paraId == persona.id && propuestas.isNotEmpty()
    val motivos = propuestas.map { AtajoIaRules.motivos(it, vm.permitidosPara(it)) }
    val pendientes = propuestas.indices.filter {
        motivos[it].isEmpty() && !propuestas[it].yaCreada && propuestas[it].creacion !is AsistenteIaRules.Creacion.Creando
    }
    val huboErrores = propuestas.any { it.creacion is AsistenteIaRules.Creacion.Fallo }
    val creadas = propuestas.count { it.yaCreada }
    val porRevisar = propuestas.indices.count { motivos[it].isNotEmpty() && !propuestas[it].yaCreada }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle(
            title = "Escribe el atajo",
            subtitle = "Dilo con tus palabras y vemos si lo entendemos bien antes de crear nada. Se asigna a quien elijas en «Quién».",
        )
        OutlinedTextField(
            value = texto,
            onValueChange = {
                texto = it.take(AtajoIaRules.MAX_LARGO)
                error = null
                // Lo entendido ya no vale con otro texto (como la web); lo que ya se creó se queda creado.
                if (propuestas.isNotEmpty() && !pensando) vm.volverAEscribir()
            },
            label = { Text("Escribe el atajo") },
            placeholder = { Text("instalación de 6 cámaras en Toks Angelópolis el lunes") },
            minLines = 2,
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Escribe el atajo" },
        )
        NxSecondaryButton(
            text = if (pensando) "Entendiendo…" else "Interpretar",
            onClick = {
                val falta = AtajoIaRules.faltaParaInterpretar(persona != null, texto)
                if (falta != null || persona == null) {
                    error = falta
                } else {
                    error = null
                    paraId = persona.id
                    vm.interpretarPara(PersonaAsignableDto(id = persona.id, nombre = persona.nombre, email = persona.email), texto)
                }
            },
            enabled = !pensando && !estado.hayCreacionEnCurso,
            modifier = Modifier.fillMaxWidth(),
        )
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = c.dangerText) }
        if (!pensando && propuestas.isEmpty()) {
            estado.mensajeFalla?.let {
                Text(it, fontSize = 13.sp, color = c.dangerText, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            }
        }
        if (propuestas.isNotEmpty() && !pensando && !vigente) {
            Text("Cambiaste de persona: vuelve a interpretar para ella.", fontSize = 13.sp, color = c.muted)
        }
        if (vigente && !pensando) {
            Text("Entendí:", fontSize = 14.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
            propuestas.forEachIndexed { i, p ->
                val (titulo, detalle) = AtajoIaRules.lineaEntendida(p, hoy)
                NxCard(modifier = Modifier.fillMaxWidth(), contentPadding = androidx.compose.foundation.layout.PaddingValues(12.dp)) {
                    Text(titulo, fontSize = 15.sp, fontWeight = FontWeight.Bold, color = c.fg)
                    if (detalle.isNotBlank()) Text(detalle, fontSize = 12.sp, color = c.muted)
                    when (val creacion = p.creacion) {
                        // El atajo no solicita: lo que hay que dar de alta se manda a «Asignar con IA» (AtajoIaRules.motivos).
                        is AsistenteIaRules.Creacion.Solicitada -> Text(creacion.mensaje, fontSize = 13.sp, color = c.fg2)
                        is AsistenteIaRules.Creacion.Creada -> {
                            val id = creacion.id
                            if (id != null) {
                                Text(
                                    "Abrir la actividad",
                                    fontSize = 13.sp,
                                    color = c.brandText,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = NxMedidas.Tactil)
                                        .clickable { onAbrirActividad(id) }
                                        .padding(vertical = 14.dp),
                                )
                            } else {
                                Text("Creada.", fontSize = 13.sp, color = c.fg2)
                            }
                        }
                        AsistenteIaRules.Creacion.EnCola ->
                            Text("Sin señal: quedó en la cola y se manda al volver.", fontSize = 13.sp, color = c.fg2)
                        AsistenteIaRules.Creacion.Creando -> Text("Creando…", fontSize = 13.sp, color = c.muted)
                        is AsistenteIaRules.Creacion.Fallo ->
                            Text("No se pudo crear: ${creacion.mensaje}", fontSize = 13.sp, color = c.dangerText)
                        AsistenteIaRules.Creacion.Pendiente -> Unit
                    }
                    p.avisoPosterior?.let { Text(it, fontSize = 12.sp, color = c.fg2) }
                    if (!p.yaCreada && motivos[i].isNotEmpty()) {
                        Text(
                            "Falta revisar: ${motivos[i].joinToString(" ")}",
                            fontSize = 12.sp,
                            color = c.dangerText,
                        )
                        if (onAbrirEnAsistente != null) {
                            TextButton(
                                onClick = { onAbrirEnAsistente(texto) },
                                modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                            ) { Text("Abrir en Asignar con IA") }
                        }
                    }
                }
            }
            if (pendientes.isNotEmpty()) {
                NxPrimaryButton(
                    text = AtajoIaRules.etiquetaAplicar(pendientes.size, huboErrores),
                    // Un toque de confirmación: la IA solo propone, esto es lo que crea.
                    onClick = { pendientes.forEach { vm.crear(propuestas[it].indice) } },
                )
                AtajoIaRules.avisoDeRevision(porRevisar)?.let { Text(it, fontSize = 12.sp, color = c.muted) }
            } else if (creadas > 0 && !huboErrores && porRevisar == 0) {
                Text(
                    AtajoIaRules.listo(creadas, persona?.nombre),
                    fontSize = 14.sp,
                    color = c.fg,
                    modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
        }
    }
}
