package mx.nexara.mobile.nativeapp.ui.correcciones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.widget.Toast
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.correcciones.CorreccionesDto
import mx.nexara.mobile.nativeapp.data.correcciones.CorreccionesRepository
import mx.nexara.mobile.nativeapp.data.correcciones.OpcionCorreccionDto
import mx.nexara.mobile.nativeapp.data.correcciones.SolicitudCorreccionDto
import mx.nexara.mobile.nativeapp.data.offline.NetworkMonitor
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoDia
import mx.nexara.mobile.nativeapp.ui.console.reuniones.CampoHora
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterBar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxInfoNote
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi

/** Módulos que aceptan «Corregir» (los de la API). */
object ModuloCorreccion {
    const val ASISTENCIA = "asistencia"
    const val COMIDA = "comida"
    const val ACTIVIDAD = "actividad"
    const val VEHICULO = "vehiculo"
    const val HERRAMIENTA = "herramienta"
    const val KIT = "kit"
    const val TICKET = "ticket"
    const val REUNION = "reunion"
    const val PERMISO = "permiso"
    const val EXTRA = "extra"
    const val DOCUMENTO = "documento"
    const val RECEPCION = "recepcion"
}

/**
 * «Corregir»: el mismo botón y la misma hoja en cada módulo. Enseña lo que esta persona puede deshacer de este registro, o pedir
 * que le deshagan, y en qué van sus peticiones. Sin nada que corregir no ocupa lugar.
 *
 * @param version cambia cuando cambia el registro (su estado, por ejemplo) y vuelve a preguntar qué se puede.
 * @param dias para elegir de qué día es (jornada y comida); [registro] es el que sale primero.
 * @param alAbrir en listas: el botón sale siempre y solo pregunta al abrirse, para no pedir una vez por renglón.
 */
@Composable
fun CorregirBoton(
    modulo: String,
    registro: String,
    onHecho: () -> Unit,
    modifier: Modifier = Modifier,
    version: Any? = null,
    dias: List<CorregirRules.Dia> = emptyList(),
    alAbrir: Boolean = false,
    etiqueta: String = "Corregir",
    /** Como último renglón de una lista agrupada (Asistencia), con su línea divisoria, en vez de botón suelto. */
    comoFila: Boolean = false,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { CorreccionesRepository(contexto.applicationContext) }
    val scope = rememberCoroutineScope()
    val enLinea by NetworkMonitor.isOnline.collectAsState()
    val perezoso = alAbrir || dias.isNotEmpty()

    var dia by remember(registro) { mutableStateOf(registro) }
    var datos by remember(modulo, registro) { mutableStateOf<CorreccionesDto?>(null) }
    var abierta by remember(modulo, registro) { mutableStateOf(false) }
    var elegida by remember(modulo, registro) { mutableStateOf<OpcionCorreccionDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var ocupado by remember { mutableStateOf(false) }
    var recarga by remember { mutableIntStateOf(0) }

    LaunchedEffect(modulo, dia, version, recarga, abierta && perezoso) {
        if (perezoso && !abierta) return@LaunchedEffect
        try {
            datos = withContext(Dispatchers.IO) { repo.ver(modulo, dia) }
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            datos = null
            error = e.toUserMessage("No se pudo ver qué se puede corregir")
        }
    }

    fun enUnaSolaVez(respaldo: String, accion: suspend () -> Unit) {
        if (ocupado) return // doble toque
        if (!NetworkMonitor.isOnline.value) {
            error = CorregirRules.SIN_CONEXION
            return
        }
        ocupado = true
        error = null
        scope.launch {
            try {
                accion()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage(respaldo)
            } finally {
                ocupado = false
            }
        }
    }

    if (perezoso || abierta || CorregirRules.hayAlgo(datos)) {
        val abrir = {
            error = null
            dia = registro
            elegida = if (perezoso) null else CorregirRules.directa(datos)
            abierta = true
        }
        if (comoFila) {
            androidx.compose.material3.HorizontalDivider(color = mx.nexara.mobile.nativeapp.ui.enterprise.NxColors.BorderSubtle)
            mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta(
                titulo = etiqueta,
                subtitulo = "Si algo quedó mal registrado",
                modifier = modifier.clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = abrir),
                izquierda = { mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado("actividades") },
                derecha = {
                    androidx.compose.material3.Icon(
                        Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                        contentDescription = null,
                        tint = mx.nexara.mobile.nativeapp.ui.enterprise.NxColors.Muted,
                        modifier = Modifier.size(20.dp),
                    )
                },
            )
        } else {
            NxTextButton(text = etiqueta, icon = Icons.AutoMirrored.Outlined.Undo, modifier = modifier, onClick = abrir)
        }
    }

    if (!abierta) return
    val opcion = elegida
    if (opcion == null) {
        NxSheet(
            onDismiss = { if (!ocupado) abierta = false },
            titulo = datos?.titulo ?: etiqueta,
            // Alto fijo: el contenido cambia al cargar y al elegir el día.
            fraccionDeAlto = 0.7f,
            etiquetaCancelar = "Cerrar",
        ) {
            CorregirListaContenido(
                datos = datos,
                dias = dias,
                dia = dia,
                error = error,
                ocupado = ocupado,
                onDia = {
                    if (it != dia) {
                        datos = null
                        error = null
                        dia = it
                    }
                },
                onElegir = {
                    error = null
                    elegida = it
                },
                onRetirar = { solicitud ->
                    solicitud.id?.let { id ->
                        enUnaSolaVez("No se pudo retirar tu petición") {
                            withContext(Dispatchers.IO) { repo.cancelar(id) }
                            recarga++
                        }
                    }
                },
                onReintentar = { recarga++ },
            )
        }
    } else {
        val minimo = CorregirRules.minimo(datos)
        var borrador by remember(opcion) { mutableStateOf(CorregirRules.borrador(opcion)) }
        val falta = CorregirRules.falta(opcion, borrador, minimo)
        NxSheet(
            onDismiss = { if (!ocupado) abierta = false },
            titulo = opcion.titulo,
            subtitulo = opcion.detalle,
            abrirCompleta = true,
            etiquetaAccion = opcion.boton ?: "Corregir",
            onAccion = {
                enUnaSolaVez("No se pudo corregir") {
                    val r = withContext(Dispatchers.IO) { repo.corregir(modulo, dia, CorregirRules.cuerpo(opcion, borrador)) }
                    Toast.makeText(contexto, r.mensaje ?: "Listo", Toast.LENGTH_LONG).show()
                    abierta = false
                    elegida = null
                    recarga++
                    onHecho()
                }
            },
            accionHabilitada = falta == null && enLinea && !ocupado,
            accionCargando = ocupado,
        ) {
            CorregirFormularioContenido(
                opcion = opcion,
                borrador = borrador,
                minimo = minimo,
                enLinea = enLinea,
                error = error,
                habilitado = !ocupado,
                onBorrador = {
                    borrador = it
                    error = null
                },
            )
        }
    }
}

/** Lo de adentro de la hoja cuando hay que elegir. Sin estado propio, para poder capturarlo en la JVM. */
@Composable
internal fun CorregirListaContenido(
    datos: CorreccionesDto?,
    dias: List<CorregirRules.Dia>,
    dia: String,
    error: String?,
    ocupado: Boolean,
    onDia: (String) -> Unit,
    onElegir: (OpcionCorreccionDto) -> Unit,
    onRetirar: (SolicitudCorreccionDto) -> Unit,
    onReintentar: () -> Unit,
) {
    if (dias.isNotEmpty()) {
        NxFilterBar(contentPadding = PaddingValues(horizontal = NxMedidas.MargenLateral), sangrado = NxMedidas.MargenLateral) {
            dias.forEach { d -> NxFilterPill(label = d.etiqueta, count = null, selected = d.valor == dia, onClick = { if (!ocupado) onDia(d.valor) }) }
        }
    }
    error?.let {
        TextoDeError(it)
        if (datos == null) NxTextButton(text = "Reintentar", onClick = onReintentar)
    }
    if (datos == null) {
        if (error == null) NxSkeletonList(itemCount = 2, itemHeight = 60.dp)
        return
    }
    CorregirRules.solicitudes(datos).forEach { s ->
        val pendiente = s.estado == "pendiente"
        NxCard {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(s.titulo.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    (s.respuesta ?: s.motivo)?.takeIf { it.isNotBlank() }?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
                    }
                }
                NxStatusChip(if (pendiente) "En espera" else "No se aprobó", if (pendiente) NxTone.Warning else NxTone.Danger)
            }
            if (pendiente) {
                NxTextButton(text = "Retirar petición", enabled = !ocupado, contentColor = NxColors.DangerText, onClick = { onRetirar(s) })
            }
        }
    }
    val opciones = CorregirRules.opciones(datos)
    if (opciones.isNotEmpty()) {
        NxCard(contentPadding = PaddingValues(0.dp)) {
            opciones.forEachIndexed { i, o ->
                if (i > 0) HorizontalDivider(color = NxUi.BorderSubtle)
                FilaDeOpcion(o, habilitada = !ocupado, onClick = { onElegir(o) })
            }
        }
    } else if (CorregirRules.solicitudes(datos).isEmpty()) {
        Text(CorregirRules.NADA, style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
    }
}

@Composable
private fun FilaDeOpcion(o: OpcionCorreccionDto, habilitada: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = habilitada, role = Role.Button, onClick = onClick)
            .heightIn(min = 60.dp)
            .padding(horizontal = NxMedidas.MargenLateral, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(o.titulo.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(CorregirRules.detalle(o), style = MaterialTheme.typography.bodySmall, color = NxColors.Fg2)
        }
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(24.dp))
    }
}

/** Hora o fecha si hacen falta y qué pasó. */
@Composable
internal fun CorregirFormularioContenido(
    opcion: OpcionCorreccionDto,
    borrador: CorregirRules.Borrador,
    minimo: Int,
    enLinea: Boolean,
    error: String?,
    habilitado: Boolean,
    onBorrador: (CorregirRules.Borrador) -> Unit,
) {
    if (CorregirRules.sePide(opcion)) {
        NxInfoNote("Se lo pedimos a ${CorregirRules.aQuien(opcion)}. Te avisamos en cuanto responda.")
    }
    opcion.campos.orEmpty().forEach { c ->
        val clave = c.clave ?: return@forEach
        val cambiar: (String) -> Unit = { if (habilitado) onBorrador(borrador.copy(campos = borrador.campos + (clave to it))) }
        if (c.tipo == "hora") {
            CampoHora(etiqueta = c.etiqueta ?: "Hora", valor = borrador.campos[clave].orEmpty(), onChange = cambiar)
        } else {
            CampoDia(etiqueta = c.etiqueta ?: "Día", valor = borrador.campos[clave].orEmpty(), onChange = cambiar)
        }
    }
    if (opcion.pideMotivo == true) {
        OutlinedTextField(
            value = borrador.motivo,
            onValueChange = { onBorrador(borrador.copy(motivo = it.take(CorregirRules.MOTIVO_MAXIMO))) },
            label = { Text("Qué pasó") },
            placeholder = { Text("Por ejemplo: la cerré sin querer.") },
            supportingText = { Text("Al menos $minimo letras") },
            minLines = 3,
            enabled = habilitado,
            shape = NxShapes.Field,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = NxColors.Brand,
                unfocusedBorderColor = MaterialTheme.colorScheme.outline,
                cursorColor = NxColors.Brand,
            ),
            modifier = Modifier.fillMaxWidth(),
        )
    }
    if (!enLinea) NxInfoNote(CorregirRules.SIN_CONEXION)
    error?.let { TextoDeError(it) }
}

@Composable
private fun TextoDeError(texto: String) {
    NxIconText(text = texto, icon = Icons.Outlined.ErrorOutline, fontSize = 13.sp, color = NxColors.DangerText, iconSize = 16.dp, modifier = Modifier.nxSeVe(texto))
}
