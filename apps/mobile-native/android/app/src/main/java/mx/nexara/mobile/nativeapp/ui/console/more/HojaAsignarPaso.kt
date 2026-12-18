package mx.nexara.mobile.nativeapp.ui.console.more

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CrearActividadDeProyectoBody
import mx.nexara.mobile.nativeapp.data.api.VisibleUserDto
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «Asignar <paso>» del proyecto (paridad de la web, 18-12-2026): responsable, «Van también», «¿Qué deben documentar?»
 * y «Redactar con IA». Crea la actividad ligada al proyecto con el paso en el título y suma a los demás como técnicos.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun HojaAsignarPaso(
    proyectoId: Long,
    proyecto: String?,
    paso: String,
    onCerrar: () -> Unit,
    onAsignado: (Long) -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreExtrasRepository(context) }
    val consola = remember(context) { ConsoleRepository(context) }
    val scope = rememberCoroutineScope()
    val c = NxTheme.colors
    val nombrePaso = PasoAsignableRules.NOMBRE[paso] ?: paso

    var personas by remember { mutableStateOf<List<VisibleUserDto>>(emptyList()) }
    var titulo by remember { mutableStateOf(PasoAsignableRules.tituloInicial(paso, proyecto)) }
    var responsable by remember { mutableStateOf<VisibleUserDto?>(null) }
    var vanTambien by remember { mutableStateOf<List<VisibleUserDto>>(emptyList()) }
    var indicaciones by remember { mutableStateOf("") }
    var abreResponsable by remember { mutableStateOf(false) }
    var abreOtro by remember { mutableStateOf(false) }
    var redactando by remember { mutableStateOf(false) }
    var avisoIa by remember { mutableStateOf<String?>(null) }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(Unit) { personas = runCatching { consola.usersFetch() }.getOrDefault(emptyList()) }

    ModalBottomSheet(onDismissRequest = onCerrar, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Asignar ${nombrePaso.lowercase()}", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
            OutlinedTextField(
                value = titulo,
                onValueChange = { titulo = it.take(200) },
                label = { Text("Título") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Text("Responsable *", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
            Column {
                NxSecondaryButton(
                    text = responsable?.nombre ?: "Elige a la persona",
                    onClick = { abreResponsable = true },
                    modifier = Modifier.fillMaxWidth(),
                )
                DropdownMenu(expanded = abreResponsable, onDismissRequest = { abreResponsable = false }) {
                    personas.forEach { p ->
                        DropdownMenuItem(text = { Text(p.nombre) }, onClick = {
                            responsable = p
                            vanTambien = vanTambien.filter { it.id != p.id }
                            abreResponsable = false
                        })
                    }
                }
            }
            Text("Van también (opcional)", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                vanTambien.forEach { p ->
                    NxFilterChip(selected = true, onClick = { vanTambien = vanTambien - p }, label = { Text("${p.nombre}  ✕") })
                }
                Column {
                    NxFilterChip(selected = false, onClick = { abreOtro = true }, label = { Text("Agregar persona") })
                    DropdownMenu(expanded = abreOtro, onDismissRequest = { abreOtro = false }) {
                        personas.filter { p -> p.id != responsable?.id && vanTambien.none { it.id == p.id } }.forEach { p ->
                            DropdownMenuItem(text = { Text(p.nombre) }, onClick = {
                                vanTambien = vanTambien + p
                                abreOtro = false
                            })
                        }
                    }
                }
            }
            OutlinedTextField(
                value = indicaciones,
                onValueChange = { indicaciones = it },
                label = { Text("¿Qué deben documentar?") },
                placeholder = { Text("Ej. Foto de cada punto donde va una cámara\nDistancia de cada punto al rack") },
                supportingText = { Text("Una cosa por renglón. Les llega como indicaciones de la actividad.") },
                minLines = 4,
                modifier = Modifier.fillMaxWidth(),
            )
            NxSecondaryButton(
                text = when {
                    redactando -> "Redactando…"
                    indicaciones.isBlank() -> "Redactar con IA"
                    else -> "Mejorar con IA"
                },
                enabled = !redactando,
                onClick = {
                    redactando = true
                    avisoIa = null
                    scope.launch {
                        runCatching { repo.indicacionesDePaso(proyectoId, paso, indicaciones) }
                            .onSuccess { r ->
                                indicaciones = r.indicaciones.orEmpty().joinToString("\n")
                                avisoIa = if (r.conIa == true) "Lo redactó la IA para este proyecto: revísalo y cámbialo si hace falta."
                                else "La IA no contestó: va la lista base."
                            }
                            .onFailure { avisoIa = "No se pudo redactar ahora. Escríbelo a mano." }
                        redactando = false
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
            avisoIa?.let { Text(it, fontSize = 13.sp, color = c.muted) }
            error?.let { Text(it, fontSize = 13.sp, color = c.dangerText) }
            NxPrimaryButton(
                text = if (enviando) "Asignando…" else "Asignar",
                enabled = !enviando && responsable != null && titulo.isNotBlank(),
                onClick = {
                    val r = responsable ?: return@NxPrimaryButton
                    enviando = true
                    error = null
                    scope.launch {
                        runCatching {
                            repo.asignarPaso(
                                proyectoId,
                                CrearActividadDeProyectoBody(
                                    titulo = titulo.trim(),
                                    responsableId = r.id,
                                    indicaciones = PasoAsignableRules.indicacionesComoTexto(indicaciones),
                                    paso = paso,
                                ),
                                vanTambien.map { it.id },
                            )
                        }.onSuccess { id -> onAsignado(id) }
                            .onFailure { e -> error = e.toUserMessage("No se pudo asignar") }
                        enviando = false
                    }
                },
                modifier = Modifier.fillMaxWidth().padding(bottom = 16.dp),
            )
        }
    }
}
