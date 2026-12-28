package mx.nexara.mobile.nativeapp.ui.console.reuniones

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.AcuerdoDto
import mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoDto
import mx.nexara.mobile.nativeapp.data.api.InvitadoExternoRequest
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.NuevoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.ReunionDetalleDto
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilFilaInterruptor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSegmented
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton

/** Lo que contestó el servidor, dentro de la hoja: lo escrito sigue ahí para volver a intentar. */
@Composable
internal fun ErrorDeHoja(error: String?) {
    if (error == null) return
    Text(
        error,
        style = MaterialTheme.typography.bodyMedium,
        color = NxColors.DangerText,
        modifier = Modifier.fillMaxWidth().background(NxColors.DangerSoft, RoundedCornerShape(12.dp)).padding(12.dp).semantics { liveRegion = LiveRegionMode.Polite },
    )
}

/** Quién sí estuvo. Se guarda la lista completa (así lo hace el API: a quien no va en la lista se le quita). */
@Composable
internal fun HojaAsistencia(
    reunion: ReunionDetalleDto,
    s: ReunionDetalleUiState,
    onCargarPersonas: () -> Unit,
    onDismiss: () -> Unit,
    onGuardar: (Map<Long, Boolean>) -> Unit,
) {
    var lista by remember {
        mutableStateOf(reunion.asistentes.orEmpty().mapNotNull { a -> a.userId?.let { it to (a.asistio == true) } }.toMap())
    }
    var buscando by remember { mutableStateOf(false) }
    val gente = remember(reunion, s.personas) {
        s.personas.associateBy { it.id } + reunion.asistentes.orEmpty().mapNotNull { a -> a.user?.let { a.userId to it } }
    }
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Pasar lista",
        subtitulo = "Marca a quien sí estuvo.",
        fraccionDeAlto = 0.85f,
        etiquetaAccion = "Guardar",
        onAccion = { onGuardar(lista) },
        accionCargando = s.ocupado == AccionReunion.LISTA,
        accionHabilitada = s.ocupado == null,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            ErrorDeHoja(s.avisoError)
            if (lista.isEmpty()) {
                Text("Nadie convocado todavía.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            } else {
                NxGrupo(color = NxColors.Sunken) {
                    lista.forEach { (id, asistio) ->
                        val quien = gente[id]
                        PerfilFilaInterruptor(
                            titulo = quien?.nombre ?: "Persona $id",
                            checked = asistio,
                            onChange = { v -> lista = lista + (id to v) },
                            inicio = { NxAvatar(nombre = quien?.nombre, fotoUrl = quien?.avatarUrl, lado = 32.dp) },
                        )
                    }
                }
            }
            NxTextButton(text = "Agregar o quitar personas", onClick = { onCargarPersonas(); buscando = true }, icon = Icons.Default.Add)
        }
    }
    if (buscando) {
        HojaPersonas(
            titulo = "Quiénes estuvieron",
            personas = s.personas,
            elegidas = lista.keys,
            varias = true,
            onDismiss = { buscando = false },
            onConfirmar = { ids ->
                // Las que ya estaban conservan su marca; quien se suma aquí es porque sí estuvo.
                lista = ids.associateWith { lista[it] ?: true }
                buscando = false
            },
            cargando = s.cargandoPersonas,
            error = s.errorPersonas,
            onReintentar = onCargarPersonas,
        )
    }
}

/** Registrar a mano un acuerdo, una lección o un riesgo de la reunión, o corregir uno ya guardado (`FormAcuerdo.tsx`). */
@Composable
internal fun HojaAcuerdo(
    /** Con él se corrige; sin él es uno nuevo. */
    acuerdo: AcuerdoDto?,
    s: ReunionDetalleUiState,
    onCargarPersonas: () -> Unit,
    onDismiss: () -> Unit,
    onRegistrar: (NuevoAcuerdoRequest) -> Unit,
    onCorregir: (EditarAcuerdoRequest) -> Unit,
) {
    var tipo by remember { mutableStateOf(acuerdo?.tipo ?: "ACUERDO") }
    var descripcion by remember { mutableStateOf(acuerdo?.descripcion.orEmpty()) }
    var responsableId by remember { mutableStateOf(acuerdo?.responsableId ?: acuerdo?.responsable?.id) }
    var fecha by remember { mutableStateOf(ReunionesTablero.claveDia(acuerdo?.fechaCompromiso)) }
    var crear by remember { mutableStateOf(true) }
    var eligiendo by remember { mutableStateOf(false) }
    val falta = MinutaRules.errorDeAcuerdoManual(tipo, descripcion, responsableId)
    NxSheet(
        onDismiss = onDismiss,
        titulo = if (acuerdo == null) "Registrar en la reunión" else "Corregir el acuerdo",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Guardar",
        onAccion = {
            if (acuerdo == null) {
                onRegistrar(MinutaRules.cuerpoDeAcuerdoManual(tipo, descripcion, responsableId, fecha, crear))
            } else {
                onCorregir(MinutaRules.cuerpoDeCorreccion(tipo, descripcion, responsableId, fecha))
            }
        },
        accionCargando = s.ocupado == AccionReunion.ACUERDO,
        accionHabilitada = s.ocupado == null && falta == null,
        motivoDeshabilitada = falta,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            ErrorDeHoja(s.avisoError)
            if (acuerdo == null) NxSegmented(TIPOS.map { MinutaRules.TIPO_ETIQUETA[it].orEmpty() }, TIPOS.indexOf(tipo), { tipo = TIPOS[it] })
            NxFormTextField(
                value = descripcion,
                onValueChange = { descripcion = it.take(4000) },
                label = when (tipo) { "LECCION" -> "Qué aprendimos"; "RIESGO" -> "Qué puede salir mal"; else -> "Qué se acordó" },
                singleLine = false,
                minLines = 3,
            )
            if (tipo == "ACUERDO") {
                CampoPersona("A quién le toca", (s.personas.find { it.id == responsableId } ?: acuerdo?.responsable?.takeIf { it.id == responsableId })) { onCargarPersonas(); eligiendo = true }
                CampoDia(etiqueta = "Para cuándo", valor = fecha, onChange = { fecha = it })
                if (acuerdo == null) {
                    val solicita = solicitaActividadPara(responsableId)
                    NxGrupo(color = NxColors.Sunken) {
                        PerfilFilaInterruptor(titulo = if (solicita) "Solicitar su actividad" else "Crear su actividad", descripcion = if (solicita) "Se le pide a tu superior, que la crea y la asigna." else "Le llega a quien le toca, para ese día.", checked = crear, onChange = { crear = it })
                    }
                } else if (acuerdo.activity != null) {
                    Text(
                        "Su actividad ${acuerdo.activity.anNumber.orEmpty()} ya está creada. Si cambia de persona o de día, muévela también en Actividades.",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
        }
    }
    if (eligiendo) {
        HojaPersonas(
            titulo = "A quién le toca",
            personas = s.personas,
            elegidas = setOfNotNull(responsableId),
            varias = false,
            onDismiss = { eligiendo = false },
            onConfirmar = { ids -> responsableId = ids.firstOrNull(); eligiendo = false },
            cargando = s.cargandoPersonas,
            error = s.errorPersonas,
            onReintentar = onCargarPersonas,
        )
    }
}

private val TIPOS = listOf("ACUERDO", "LECCION", "RIESGO")

/** Invitados de fuera de una reunión que ya existe (la lista completa se reemplaza al guardar). */
@Composable
internal fun HojaInvitados(
    actuales: List<InvitadoExternoDto>,
    s: ReunionDetalleUiState,
    onDismiss: () -> Unit,
    onGuardar: (List<InvitadoExternoRequest>) -> Unit,
) {
    var lista by remember {
        mutableStateOf(actuales.map { ConvocarRules.InvitadoEditable(it.nombre.orEmpty(), it.empresa.orEmpty(), it.puesto.orEmpty(), it.correo.orEmpty()) })
    }
    var intentado by remember { mutableStateOf(false) }
    val error = lista.filterNot { it.vacio }.firstNotNullOfOrNull(ConvocarRules::errorDeInvitado)
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Invitados de fuera",
        subtitulo = "Gente de otra empresa. No necesita cuenta; sale en la minuta.",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Guardar",
        onAccion = {
            intentado = true
            if (error == null) onGuardar(ConvocarRules.invitadosParaEnviar(lista))
        },
        accionCargando = s.ocupado == AccionReunion.INVITADOS,
        accionHabilitada = s.ocupado == null,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            ErrorDeHoja(s.avisoError)
            InvitadosEditor(lista = lista, onCambio = { lista = it }, mostrarErrores = intentado)
        }
    }
}

/** La minuta de una reunión que no se grabó: con la transcripción pegada, o con lo que se escriba o dicte. */
@Composable
internal fun HojaMisNotas(s: ReunionDetalleUiState, onDismiss: () -> Unit, onEnviar: (String) -> Unit) {
    var texto by remember { mutableStateOf("") }
    val falta = MinutaRules.errorDeTexto(texto)
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Usar mis notas",
        subtitulo = "Pega la transcripción, escribe o dicta con el teclado. NEXARA la ordena y la revisas antes de repartirla.",
        fraccionDeAlto = 0.9f,
        etiquetaAccion = "Escribir la minuta",
        onAccion = { onEnviar(texto) },
        accionCargando = s.ocupado == AccionReunion.TEXTO,
        accionHabilitada = s.ocupado == null && falta == null,
        motivoDeshabilitada = falta,
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            ErrorDeHoja(s.avisoError)
            NxFormTextField(value = texto, onValueChange = { texto = it }, label = "Qué se habló, qué se decidió y a quién le toca qué", singleLine = false, minLines = 8)
        }
    }
}

/** La transcripción completa, para leerla. */
@Composable
internal fun HojaTranscripcion(texto: String, onDismiss: () -> Unit) {
    NxSheet(onDismiss = onDismiss, titulo = "Transcripción", subtitulo = "Se hizo en nuestro servidor; el audio ya se borró.", fraccionDeAlto = 0.95f) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState())) {
            SelectionContainer { Text(texto, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate) }
        }
    }
}

/** Lo que NEXARA fue anotando mientras hablaban, de unos minutos en otros. */
@Composable
internal fun HojaNotasPorTramo(notas: List<NotasGuardadasDto>, onDismiss: () -> Unit) {
    val tramos = remember(notas) { MinutaRules.tramos(notas) }
    NxSheet(onDismiss = onDismiss, titulo = "Notas por tramo", subtitulo = "Lo que NEXARA fue anotando mientras hablaban.", fraccionDeAlto = 0.95f) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            if (tramos.isEmpty()) Text("Esta reunión no tiene notas por tramo.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            tramos.forEach { TramoDeNotas(it) }
        }
    }
}

@Composable
private fun TramoDeNotas(t: MinutaRules.Tramo) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(t.rango, style = MaterialTheme.typography.labelLarge, color = NxColors.Muted, modifier = Modifier.semantics { heading() })
        if (t.vacio) Text("Sin asuntos de trabajo en este tramo.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        t.temas.forEach { (titulo, puntos) ->
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                puntos.forEach { Text("• $it", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2) }
            }
        }
        t.marcas.forEach { m ->
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(m.tipo, style = MaterialTheme.typography.labelMedium, color = if (m.tipo == "Riesgo") NxColors.WarningText else NxColors.BrandDark)
                Text(m.texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                m.dato?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
            }
        }
    }
}

/** Corregir a mano lo que escribió la IA. Los temas van por posición (no se agregan ni se quitan). Un punto por renglón. */
@Composable
internal fun HojaEditarMinuta(
    minuta: MinutaDto,
    s: ReunionDetalleUiState,
    onDismiss: () -> Unit,
    onGuardar: (MinutaRules.MinutaEditable) -> Unit,
) {
    val original = remember(minuta) { MinutaRules.editableDe(minuta) }
    var e by remember(minuta) { mutableStateOf(original) }
    var intentado by remember { mutableStateOf(false) }
    val error = MinutaRules.errorDeEdicion(e)
    NxSheet(
        onDismiss = onDismiss,
        titulo = "Editar la minuta",
        subtitulo = "Lo que guardes es lo que sale en el PDF y en el correo. En las listas, un renglón por punto.",
        fraccionDeAlto = 0.95f,
        etiquetaAccion = "Guardar",
        onAccion = {
            intentado = true
            if (error == null) onGuardar(e)
        },
        accionCargando = s.ocupado == AccionReunion.EDITAR_MINUTA,
        accionHabilitada = s.ocupado == null && MinutaRules.hayCambios(original, e),
    ) {
        Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            ErrorDeHoja(s.avisoError)
            NxFormTextField(value = e.resumen, onValueChange = { e = e.copy(resumen = it) }, label = "Resumen", singleLine = false, minLines = 3, error = if (intentado && e.resumen.isBlank()) "El resumen no puede quedar vacío." else null)
            Renglones("Lo más importante", e.loMasImportante) { e = e.copy(loMasImportante = it) }
            Renglones("Decisiones", e.decisiones) { e = e.copy(decisiones = it) }
            Renglones("Pendientes sin responsable", e.pendientes) { e = e.copy(pendientes = it) }
            Renglones("Preguntas abiertas", e.preguntasAbiertas) { e = e.copy(preguntasAbiertas = it) }
            Renglones("Lo que sigue", e.proximosPasos) { e = e.copy(proximosPasos = it) }
            e.temas.forEachIndexed { i, t ->
                Text("Tema ${i + 1}", style = MaterialTheme.typography.labelLarge, color = NxColors.Muted)
                NxFormTextField(value = t.titulo, onValueChange = { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(titulo = v) else x }) }, label = "Título", error = if (intentado && t.titulo.isBlank()) "Cada tema necesita su título." else null)
                NxFormTextField(value = t.resumen, onValueChange = { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(resumen = v) else x }) }, label = "Qué se planteó", singleLine = false, minLines = 2)
                Renglones("Puntos", t.puntos) { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(puntos = v) else x }) }
                NxFormTextField(value = t.conclusion, onValueChange = { v -> e = e.copy(temas = e.temas.mapIndexed { j, x -> if (j == i) x.copy(conclusion = v) else x }) }, label = "Cómo quedó", singleLine = false, minLines = 2)
            }
        }
    }
}

@Composable
private fun Renglones(etiqueta: String, valor: String, onChange: (String) -> Unit) {
    NxFormTextField(value = valor, onValueChange = onChange, label = etiqueta, singleLine = false, minLines = 2, keyboardType = KeyboardType.Text)
}
