package mx.nexara.mobile.nativeapp.ui.console.asignar

import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ActividadAsignableDto
import mx.nexara.mobile.nativeapp.data.api.PersonaParaAsignarDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.asignaciones.AsignacionesRepository
import mx.nexara.mobile.nativeapp.data.tools.HerramientasRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * La actividad a la que se carga un viático o un vehículo (Adam, 28-12-2026: «debe de haber un porqué de los gastos con una actividad
 * ligada… y si no está, deben solicitárselas a sus superiores»). Busca en la API, no en una lista recortada.
 * Web: `ElegirActividad.tsx`; espejo iOS: `ElegirActividad.swift`.
 */
@Composable
fun CampoActividadDelGasto(
    elegidas: List<ActividadAsignableDto>,
    onCambio: (List<ActividadAsignableDto>) -> Unit,
    habilitado: Boolean,
    varias: Boolean = false,
    /** Un gasto se captura después: también ofrece lo terminado hace poco. */
    terminadas: Boolean = false,
    /** Propone la que trae corriendo o la única de hoy; se puede cambiar. No al asignarle a otra persona: su trabajo es otro. */
    proponer: Boolean = false,
) {
    if (proponer) {
        val contexto = LocalContext.current
        val puestas by rememberUpdatedState(elegidas)
        val cambiar by rememberUpdatedState(onCambio)
        LaunchedEffect(Unit) {
            if (puestas.isNotEmpty()) return@LaunchedEffect
            val suya = HerramientasRepository(contexto.applicationContext).actividadSugerida()
            if (suya != null && puestas.isEmpty()) cambiar(listOf(suya))
        }
    }
    var eligiendo by remember { mutableStateOf(false) }
    val abrir = { eligiendo = true }.takeIf { habilitado }
    NxGrupo(titulo = if (varias) "Actividades que cubre" else "Actividad") {
        elegidas.forEachIndexed { i, a ->
            NxFila(
                principal = AsignarRules.tituloDe(a),
                secundario = AsignarRules.detalleDe(a),
                fin = if (varias && habilitado) ({ NxTextButton(text = "Quitar", onClick = { onCambio(elegidas.filter { it.id != a.id }) }) }) else null,
                onClick = abrir.takeIf { !varias },
                separador = varias || i < elegidas.lastIndex,
            )
        }
        if (elegidas.isEmpty() || varias) {
            NxFila(
                principal = if (elegidas.isEmpty()) "Elige la actividad" else "Agregar otra actividad",
                negrita = false,
                colorPrincipal = if (elegidas.isEmpty()) NxColors.Muted else NxColors.Slate,
                onClick = abrir,
                separador = false,
            )
        }
    }
    if (eligiendo) {
        HojaBuscarActividad(
            elegidas = elegidas,
            terminadas = terminadas,
            onElegir = { a ->
                val ya = elegidas.any { it.id == a.id }
                onCambio(if (!varias) listOf(a) else if (ya) elegidas.filter { it.id != a.id } else elegidas + a)
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
    }
}

@Composable
private fun HojaBuscarActividad(
    elegidas: List<ActividadAsignableDto>,
    terminadas: Boolean,
    onElegir: (ActividadAsignableDto) -> Unit,
    onCerrar: () -> Unit,
) {
    val contexto = LocalContext.current
    val repo = remember(contexto) { AsignacionesRepository(contexto.applicationContext) }
    var consulta by remember { mutableStateOf("") }
    var lista by remember { mutableStateOf<List<ActividadAsignableDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var solicitando by remember { mutableStateOf(false) }

    LaunchedEffect(consulta, intento) {
        // Al abrir se pide enseguida; al escribir se espera a que termine la palabra.
        if (consulta.isNotBlank()) delay(300)
        try {
            lista = repo.buscarActividades(consulta, terminadas)
            error = null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            lista = null
            error = e.toUserMessage("No se pudieron cargar las actividades")
        }
    }

    if (solicitando) {
        HojaSolicitarActividad(repo, inicial = consulta.trim(), onCerrar = { solicitando = false })
        return
    }
    NxSheet(onDismiss = onCerrar, titulo = "¿A qué actividad?", fraccionDeAlto = 0.92f) {
        NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Trabajo, cliente, proyecto o persona")
        val visibles = lista
        val falla = error
        when {
            falla != null -> NxErrorBlock(falla, onRetry = { intento += 1 })
            visibles == null -> NxSkeletonList(itemCount = 5, itemHeight = 56.dp)
            else -> {
                if (visibles.isEmpty()) {
                    Text(
                        if (consulta.isBlank()) "No hay actividades abiertas." else "Ninguna coincide con «${consulta.trim()}».",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Muted,
                        modifier = Modifier.padding(vertical = 16.dp),
                    )
                }
                NxGrupo {
                    visibles.forEach { a ->
                        NxFila(
                            principal = AsignarRules.tituloDe(a),
                            secundario = AsignarRules.detalleDe(a),
                            fin = if (elegidas.any { it.id == a.id }) {
                                { Icon(Icons.Default.Check, contentDescription = "Elegida", tint = NxTheme.colors.brandText) }
                            } else {
                                null
                            },
                            flecha = false,
                            onClick = { onElegir(a) },
                        )
                    }
                    NxFila(
                        principal = "¿No está? Solicítala",
                        secundario = "Se la pides a quien crea las actividades.",
                        negrita = false,
                        separador = false,
                        onClick = { solicitando = true },
                    )
                }
            }
        }
    }
}

/** Quien solo agrega sus tareas (Lizeth, ventas y finanzas; Adam, 28-12-2026) la de otra persona la solicita. */
@Composable
internal fun BotonSolicitarActividad(trabajo: String, paraQue: String) {
    val contexto = androidx.compose.ui.platform.LocalContext.current
    val repo = remember(contexto) { AsignacionesRepository(contexto) }
    var abierta by remember { mutableStateOf(false) }
    NxTextButton(text = "¿Es para otra persona? Solicítala", onClick = { abierta = true })
    if (abierta) HojaSolicitarActividad(repo, inicial = trabajo.trim(), paraQue = paraQue, onCerrar = { abierta = false })
}

@Composable
private fun HojaSolicitarActividad(repo: AsignacionesRepository, inicial: String, paraQue: String = "", onCerrar: () -> Unit) {
    val alcance = rememberCoroutineScope()
    var aQuien by remember { mutableStateOf<PersonaParaAsignarDto?>(null) }
    var cargando by remember { mutableStateOf(true) }
    var intento by remember { mutableIntStateOf(0) }
    var trabajo by remember { mutableStateOf(inicial) }
    var nota by remember { mutableStateOf(paraQue) }
    var enviando by remember { mutableStateOf(false) }
    var enviada by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(intento) {
        cargando = true
        error = null
        try {
            aQuien = repo.opciones().solicitarA
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudo leer a quién enviarla")
        }
        cargando = false
    }
    val para = aQuien
    val nombre = para?.let(AsignarRules::nombreDe)
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Solicitar actividad",
        etiquetaAccion = when {
            enviada -> "Listo"
            nombre != null -> "Solicitar a $nombre"
            else -> "Solicitar"
        },
        accionHabilitada = enviada || (para != null && trabajo.isNotBlank()),
        accionCargando = enviando,
        motivoDeshabilitada = when {
            enviada || cargando -> null
            para == null -> "Pídesela a tu jefe por el chat"
            trabajo.isBlank() -> "Escribe qué trabajo es"
            else -> null
        },
        onAccion = {
            if (enviada) {
                onCerrar()
            } else if (para != null && !enviando) {
                enviando = true
                error = null
                alcance.launch {
                    try {
                        repo.solicitarActividad(para.id, trabajo, nota)
                        enviada = true
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: Throwable) {
                        error = e.toUserMessage("No se pudo enviar la solicitud")
                    }
                    enviando = false
                }
            }
        },
    ) {
        if (enviada) {
            Text(
                if (paraQue.isEmpty()) "Se la pedimos a $nombre. Cuando la cree, búscala aquí y termina el registro." else "Se la pedimos a $nombre, que la crea y la asigna.",
                style = MaterialTheme.typography.bodyLarge,
                color = NxColors.Slate,
            )
        } else {
            NxFormTextField(value = trabajo, onValueChange = { trabajo = it.take(180) }, label = "Qué trabajo es", imeAction = ImeAction.Next)
            NxFormTextField(
                value = nota,
                onValueChange = { nota = it.take(500) },
                label = "Para qué la necesitas (opcional)",
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )
            error?.let { falla -> NxErrorBlock(falla, onRetry = { intento += 1 }.takeIf { para == null }) }
        }
    }
}
