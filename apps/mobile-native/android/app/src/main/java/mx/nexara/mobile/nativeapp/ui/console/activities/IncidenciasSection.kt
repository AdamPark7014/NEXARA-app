package mx.nexara.mobile.nativeapp.ui.console.activities

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.ActivityIncidentDto
import mx.nexara.mobile.nativeapp.data.api.ActivityRecommendationDto
import mx.nexara.mobile.nativeapp.data.api.isForbidden
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import retrofit2.HttpException

private sealed interface HojaIncidencias {
    data object NuevaIncidencia : HojaIncidencias
    data object NuevaRecomendacion : HojaIncidencias
    data class Incidencia(val id: Long) : HojaIncidencias
    data class Recomendacion(val id: Long) : HojaIncidencias
}

/**
 * «Incidencias y recomendaciones» del detalle, como la web (`ActivityIssuesPanel.tsx`): lo que impidió o retrasó el
 * trabajo y lo que conviene venderle al cliente. La incidencia («Faltó material») la registra también quien ejecuta
 * ([puedeRegistrar]) y la resuelve su encargado; las recomendaciones son de quien reparte el trabajo ([puedeGestionar]). Los
 * demás las leen. Sin nada que enseñar y sin poder registrar, no se pinta.
 */
@Composable
internal fun IncidenciasSection(
    activityId: Long,
    puedeGestionar: Boolean,
    puedeRegistrar: Boolean,
    /** RH no ve ni captura precios (Adam, 18-12-2026). */
    conCostos: Boolean,
    refreshKey: Int,
    onAviso: (String) -> Unit,
) {
    val context = LocalContext.current
    val repo = remember(context) { ConsoleRepository(context) }
    val scope = rememberCoroutineScope()
    var incidencias by remember(activityId) { mutableStateOf<List<ActivityIncidentDto>?>(null) }
    var recomendaciones by remember(activityId) { mutableStateOf<List<ActivityRecommendationDto>>(emptyList()) }
    var error by remember(activityId) { mutableStateOf<String?>(null) }
    var recarga by remember(activityId) { mutableIntStateOf(0) }
    var hoja by remember(activityId) { mutableStateOf<HojaIncidencias?>(null) }
    var guardando by remember(activityId) { mutableStateOf(false) }
    var errorHoja by remember(activityId) { mutableStateOf<String?>(null) }

    LaunchedEffect(activityId, refreshKey, recarga) {
        try {
            val (i, r) = withContext(Dispatchers.IO) { repo.activityIncidents(activityId) to repo.activityRecommendations(activityId) }
            incidencias = i
            recomendaciones = r
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Sin permiso de verlas no es un error del detalle: no va.
            error = if (e.isForbidden() || (e as? HttpException)?.code() == 404) null else e.toUserMessage("No se pudieron cargar las incidencias")
        }
    }

    fun abrir(h: HojaIncidencias) {
        errorHoja = null
        hoja = h
    }

    fun mandar(aviso: String, accion: suspend () -> Any) {
        if (guardando) return
        guardando = true
        errorHoja = null
        scope.launch {
            try {
                withContext(Dispatchers.IO) { accion() }
                hoja = null
                recarga++
                onAviso(aviso)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                errorHoja = e.toUserMessage("No se pudo guardar")
            } finally {
                guardando = false
            }
        }
    }

    val lista = incidencias
    if (lista == null) {
        if (puedeRegistrar) error?.let { NxErrorBlock(it, onRetry = { recarga++ }) }
        return
    }
    if (!puedeRegistrar && lista.isEmpty() && recomendaciones.isEmpty()) return

    if (lista.isNotEmpty() || puedeRegistrar) {
        NxGrupo(titulo = "Incidencias · ${lista.size}", color = NxColors.Surface) {
            lista.forEachIndexed { n, i ->
                Renglon(
                    IncidenciasRules.nombre(IncidenciasRules.TIPOS_INCIDENCIA, i.tipo), i.descripcion, IncidenciasRules.marca(i),
                    separador = n < lista.lastIndex || puedeRegistrar,
                ) { abrir(HojaIncidencias.Incidencia(i.id)) }
            }
            if (puedeRegistrar) NxFila(principal = "Registrar incidencia", onClick = { abrir(HojaIncidencias.NuevaIncidencia) }, separador = false)
        }
    }
    if (recomendaciones.isNotEmpty() || puedeGestionar) {
        NxGrupo(titulo = "Recomendaciones · ${recomendaciones.size}", color = NxColors.Surface) {
            recomendaciones.forEachIndexed { n, r ->
                Renglon(
                    IncidenciasRules.nombre(IncidenciasRules.TIPOS_RECOMENDACION, r.tipo), r.descripcion, IncidenciasRules.marca(r),
                    separador = n < recomendaciones.lastIndex || puedeGestionar,
                ) { abrir(HojaIncidencias.Recomendacion(r.id)) }
            }
            if (puedeGestionar) NxFila(principal = "Registrar recomendación", onClick = { abrir(HojaIncidencias.NuevaRecomendacion) }, separador = false)
        }
    }

    val cerrar = { if (!guardando) hoja = null }
    when (val h = hoja) {
        null -> Unit
        HojaIncidencias.NuevaIncidencia -> HojaAlta(
            titulo = "Registrar incidencia",
            subtitulo = "Lo que impidió o retrasó el trabajo",
            tipos = IncidenciasRules.TIPOS_INCIDENCIA,
            tipoInicial = "FALTA_MATERIAL",
            etiquetaGrado = "Severidad",
            grados = IncidenciasRules.SEVERIDADES,
            pregunta = "¿Qué pasó?",
            etiquetaNumero = "Horas perdidas (opcional)",
            queEs = IncidenciasRules.HORAS,
            conAccion = true,
            guardando = guardando,
            error = errorHoja,
            onCerrar = cerrar,
        ) { tipo, grado, texto, numero, accion ->
            mandar("Incidencia registrada") { repo.addActivityIncident(activityId, tipo, texto, grado, accion, numero) }
        }
        HojaIncidencias.NuevaRecomendacion -> HojaAlta(
            titulo = "Registrar recomendación",
            subtitulo = "Lo que conviene hacer después; Ventas la puede cotizar",
            tipos = IncidenciasRules.TIPOS_RECOMENDACION,
            tipoInicial = "MEJORA",
            etiquetaGrado = "Prioridad",
            grados = IncidenciasRules.PRIORIDADES,
            pregunta = "¿Qué se recomienda y por qué?",
            etiquetaNumero = "Costo estimado (opcional)".takeIf { conCostos },
            queEs = IncidenciasRules.COSTO,
            conAccion = false,
            guardando = guardando,
            error = errorHoja,
            onCerrar = cerrar,
        ) { tipo, grado, texto, numero, _ ->
            mandar("Recomendación registrada") { repo.addActivityRecommendation(activityId, tipo, texto, grado, numero) }
        }
        is HojaIncidencias.Incidencia -> lista.firstOrNull { it.id == h.id }?.let { i ->
            var accion by rememberSaveable(i.id) { mutableStateOf("") }
            val resuelta = !i.resueltoAt.isNullOrBlank()
            val puedeResolver = i.puedeResolver ?: puedeGestionar
            NxSheet(onDismiss = cerrar, titulo = IncidenciasRules.nombre(IncidenciasRules.TIPOS_INCIDENCIA, i.tipo), subtitulo = IncidenciasRules.pie(i), etiquetaCancelar = "Cerrar") {
                TextoError(errorHoja)
                Text(i.descripcion, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                i.accionTomada?.takeIf { it.isNotBlank() }?.let { Text("Qué se hizo: $it", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted) }
                if (puedeResolver && resuelta) {
                    NxSecondaryButton(
                        text = "Reabrir", modifier = Modifier.fillMaxWidth(), enabled = !guardando,
                        onClick = { mandar("Incidencia reabierta") { repo.reopenActivityIncident(activityId, i.id) } },
                    )
                } else if (puedeResolver) {
                    NxFormTextField(value = accion, onValueChange = { accion = it.take(4000) }, label = "¿Cómo se resolvió? (opcional)", singleLine = false, minLines = 2, imeAction = ImeAction.Default)
                    NxPrimaryButton(
                        text = "Resolver", modifier = Modifier.fillMaxWidth(), loading = guardando,
                        onClick = { mandar("Incidencia resuelta") { repo.resolveActivityIncident(activityId, i.id, accion.trim().ifEmpty { null }) } },
                    )
                }
            }
        }
        is HojaIncidencias.Recomendacion -> recomendaciones.firstOrNull { it.id == h.id }?.let { r ->
            NxSheet(onDismiss = cerrar, titulo = IncidenciasRules.nombre(IncidenciasRules.TIPOS_RECOMENDACION, r.tipo), subtitulo = IncidenciasRules.pie(r), etiquetaCancelar = "Cerrar") {
                TextoError(errorHoja)
                Text(r.descripcion, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                val sigue = IncidenciasRules.siguienteEstado(r)
                if (puedeGestionar && sigue != null) {
                    val descarta = sigue == "DESCARTADA"
                    NxSecondaryButton(
                        text = if (descarta) "Descartar" else "Reabrir", modifier = Modifier.fillMaxWidth(), enabled = !guardando,
                        onClick = {
                            mandar(if (descarta) "Recomendación descartada" else "Recomendación reabierta") {
                                repo.updateActivityRecommendation(activityId, r.id, estado = sigue)
                            }
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun TextoError(texto: String?) {
    texto?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

@Composable
private fun Renglon(titulo: String, detalle: String, marca: IncidenciasRules.Marca, separador: Boolean, onClick: () -> Unit) {
    NxFila(principal = titulo, secundario = detalle, fin = { NxStatusChip(marca.texto, marca.tono) }, onClick = onClick, separador = separador)
}

/** El alta de las dos cosas: tipo, grado, qué pasó y un número opcional. Un error del servidor no borra lo escrito. */
@Composable
private fun HojaAlta(
    titulo: String,
    subtitulo: String,
    tipos: List<Pair<String, String>>,
    tipoInicial: String,
    etiquetaGrado: String,
    grados: List<Pair<String, String>>,
    pregunta: String,
    /** null = no se pide. */
    etiquetaNumero: String?,
    queEs: String,
    conAccion: Boolean,
    guardando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onGuardar: (tipo: String, grado: String, texto: String, numero: Double?, accion: String?) -> Unit,
) {
    var tipo by rememberSaveable { mutableStateOf(tipoInicial) }
    var grado by rememberSaveable { mutableStateOf("MEDIA") }
    var texto by rememberSaveable { mutableStateOf("") }
    var numero by rememberSaveable { mutableStateOf("") }
    var accion by rememberSaveable { mutableStateOf("") }
    val falta = IncidenciasRules.falta(texto, numero, queEs)
    NxSheet(
        onDismiss = onCerrar,
        titulo = titulo,
        subtitulo = subtitulo,
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Registrar",
        accionHabilitada = falta == null,
        accionCargando = guardando,
        motivoDeshabilitada = falta,
        onAccion = { onGuardar(tipo, grado, texto.trim(), IncidenciasRules.numero(numero), accion.trim().ifEmpty { null }) },
    ) {
        TextoError(error)
        PickerField(
            label = "Tipo", value = IncidenciasRules.nombre(tipos, tipo), placeholder = "Elige", options = tipos,
            optionText = { it.second }, onPick = { p -> p?.let { tipo = it.first } }, allowClear = false,
        )
        PickerField(
            label = etiquetaGrado, value = IncidenciasRules.nombre(grados, grado), placeholder = "Elige", options = grados,
            optionText = { it.second }, onPick = { p -> p?.let { grado = it.first } }, allowClear = false,
        )
        NxFormTextField(value = texto, onValueChange = { texto = it.take(4000) }, label = pregunta, singleLine = false, minLines = 3, imeAction = ImeAction.Default)
        if (conAccion) {
            NxFormTextField(value = accion, onValueChange = { accion = it.take(4000) }, label = "¿Qué se hizo en el momento? (opcional)", singleLine = false, minLines = 2, imeAction = ImeAction.Default)
        }
        if (etiquetaNumero != null) {
            NxFormTextField(value = numero, onValueChange = { numero = it.take(14) }, label = etiquetaNumero, keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done)
        }
    }
}
