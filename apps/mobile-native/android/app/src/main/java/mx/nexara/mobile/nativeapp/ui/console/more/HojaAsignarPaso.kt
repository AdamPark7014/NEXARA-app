package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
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
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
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
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.data.console.CoreExtrasRepository
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.activities.CatalogoTiposDto
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.SistemaActividadRules
import mx.nexara.mobile.nativeapp.ui.console.activities.SistemaCampo
import mx.nexara.mobile.nativeapp.ui.console.activities.TipoActividadDto
import mx.nexara.mobile.nativeapp.ui.console.activities.TiposActividadRules
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoDia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * «Asignar <paso>» del proyecto (paridad de la web, 18-12-2026): responsable, «Van también», «¿Qué deben documentar?»
 * y «Redactar con IA». Crea la actividad ligada al proyecto con el paso en el título y suma a los demás como técnicos.
 * Con [paso] null es «Nueva actividad»: se elige el tipo de Proyectos, el levantamiento incluido (24-12-2026).
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun HojaAsignarPaso(
    proyectoId: Long,
    proyecto: String?,
    paso: String?,
    onCerrar: () -> Unit,
    onAsignado: (Long) -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { CoreExtrasRepository(context) }
    val consola = remember(context) { ConsoleRepository(context) }
    val scope = rememberCoroutineScope()
    val c = NxTheme.colors
    val actividades = remember(context) { CoreActivitiesRepository(context) }

    var catalogo by remember { mutableStateOf<CatalogoTiposDto?>(null) }
    var tipoElegido by remember { mutableStateOf<TipoActividadDto?>(null) }
    var sistema by remember { mutableStateOf("") }
    var fecha by remember { mutableStateOf("") }

    var personas by remember { mutableStateOf<List<VisibleUserDto>>(emptyList()) }
    var titulo by remember { mutableStateOf(paso?.let { PasoAsignableRules.tituloInicial(it, proyecto) }.orEmpty()) }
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
    // Si no cargan los tipos se puede crear igual: la API lo deduce del título.
    LaunchedEffect(Unit) { catalogo = runCatching { actividades.tiposActividad() }.getOrNull() }

    val tipos = PasoAsignableRules.tiposDeProyecto(catalogo)
    val tipo = if (paso != null) tipos.firstOrNull { it.clave == PasoAsignableRules.tipoDePaso(paso) } else tipoElegido
    val pasoVigente = paso ?: PasoAsignableRules.pasoDeTipo(tipo?.clave)
    val pideTipo = paso == null && tipos.isNotEmpty()
    val pideSistema = SistemaActividadRules.pide(tipo)
    val lista = responsable != null && titulo.trim().length >= 3 && (!pideTipo || tipo != null) &&
        (!pideSistema || SistemaActividadRules.validar(sistema) == null)

    ModalBottomSheet(onDismissRequest = onCerrar, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true), containerColor = mx.nexara.mobile.nativeapp.ui.enterprise.nxColorDeHoja()) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                paso?.let { "Asignar ${(PasoAsignableRules.NOMBRE[it] ?: it).lowercase()}" } ?: "Nueva actividad",
                fontSize = 22.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
            )
            if (paso == null && !proyecto.isNullOrBlank()) Text("Para el proyecto $proyecto", fontSize = 13.sp, color = c.muted)
            if (pideTipo) {
                PickerField(
                    label = "¿Qué tipo de trabajo es? *",
                    value = tipo?.nombre,
                    placeholder = "Elige el tipo",
                    options = tipos,
                    optionText = { it.nombre },
                    onPick = { nuevo ->
                        titulo = PasoAsignableRules.tituloAlCambiarTipo(titulo, tipoElegido, nuevo, proyecto)
                        tipoElegido = nuevo
                        if (!SistemaActividadRules.pide(nuevo)) sistema = ""
                    },
                    allowClear = false,
                )
                tipo?.let { Text("${it.ayuda} ${TiposActividadRules.cierreTexto(it)}", fontSize = 13.sp, color = c.muted) }
            }
            OutlinedTextField(
                value = titulo,
                onValueChange = { titulo = it.take(200) },
                label = { Text(if (paso == null) "¿Qué hay que hacer? *" else "Título") },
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
            CampoDia(etiqueta = "¿Cuándo? (opcional)", valor = fecha, onChange = { fecha = it }, modifier = Modifier.fillMaxWidth())
            if (pideSistema) SistemaCampo(value = sistema, onChange = { sistema = it }, sistemas = catalogo?.sistemas)
            if (pasoVigente != null) {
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
                            runCatching { repo.indicacionesDePaso(proyectoId, pasoVigente, indicaciones) }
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
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = c.dangerText) }
            NxPrimaryButton(
                text = if (enviando) "Asignando…" else if (paso == null) "Crear actividad" else "Asignar",
                enabled = !enviando && lista,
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
                                    fecha = fecha.ifBlank { null },
                                    // Lo escrito para un paso no se manda si después se eligió otro tipo.
                                    indicaciones = pasoVigente?.let { PasoAsignableRules.indicacionesComoTexto(indicaciones) },
                                    paso = pasoVigente,
                                    tipoClave = tipo?.clave,
                                    sistema = if (pideSistema) SistemaActividadRules.paraGuardar(sistema) else null,
                                ),
                                if (pasoVigente != null) vanTambien.map { it.id } else emptyList(),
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
