package mx.nexara.mobile.nativeapp.ui.console.screens

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.RadioButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.CategoriaMotivoDto
import mx.nexara.mobile.nativeapp.data.api.MotivoAvisoDto
import mx.nexara.mobile.nativeapp.data.api.errorDeApi
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.MotivosAvisoRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Motivos de los avisos insistentes (Adam, 03-12-2026): la salida honesta ante «No has registrado tu entrada» o «No
 * tienes actividad en curso». La regla vive en la API (`attendance/motivos-aviso.ts`); aquí solo lo que se pinta.
 */
object MotivosAvisoRules {
    const val SIN_ENTRADA = "sin_entrada"
    const val SIN_ACTIVIDAD = "sin_actividad"
    const val DETALLE_MINIMO = 15

    /** Qué aviso aplica hoy según su jornada: sin entrada; en jornada, sin actividad; ya salió, ninguno. */
    fun avisoDelDia(esHoy: Boolean, jornadaAbierta: Boolean, hayEntrada: Boolean): String? = when {
        !esHoy -> null
        jornadaAbierta -> SIN_ACTIVIDAD
        !hayEntrada -> SIN_ENTRADA
        else -> null
    }

    /** El motivo de hoy que sigue callando ese aviso: pendiente o aceptado y sin vencer. */
    fun vigente(mios: List<MotivoAvisoDto>, aviso: String, ahora: Instant = NxReloj.ahora()): MotivoAvisoDto? =
        mios.firstOrNull { m ->
            m.aviso == aviso &&
                (m.estado == "pendiente" || m.estado == "aceptado") &&
                (m.hasta == null || runCatching { Instant.parse(m.hasta) }.getOrNull()?.isAfter(ahora) != false)
        }

    /** «No puedo iniciar una actividad» sobra mientras hay una corriendo. */
    fun seOfrece(aviso: String, conActividadEnCurso: Boolean): Boolean = aviso != SIN_ACTIVIDAD || !conActividadEnCurso

    fun boton(aviso: String): String =
        if (aviso == SIN_ENTRADA) "Hoy no entro: dejar motivo" else "No puedo iniciar una actividad: dejar motivo"

    fun titulo(aviso: String): String =
        if (aviso == SIN_ENTRADA) "¿Por qué no registras entrada hoy?" else "¿Por qué no tienes una actividad en curso?"

    fun textoVigente(m: MotivoAvisoDto, hora: (String) -> String): String {
        val estado = if (m.estado == "aceptado") "aceptado por tu jefe" else "pendiente de que tu jefe lo revise"
        val pausa = m.hasta?.let { " Los avisos se pausan hasta las ${hora(it)}." } ?: " Los avisos de hoy se pausan."
        return "Motivo registrado: ${m.etiqueta} ($estado).$pausa"
    }

    fun minimo(c: CategoriaMotivoDto?): Int = c?.detalleMinimo ?: DETALLE_MINIMO
}

private val HORA = DateTimeFormatter.ofPattern("HH:mm", Locale.forLanguageTag("es-MX"))
private fun horaCorta(iso: String): String =
    runCatching { Instant.parse(iso).atZone(ZoneId.of("America/Mexico_City")).format(HORA) }.getOrDefault("")

/** `code` del 400 cuando la persona sí tiene actividades pendientes y dice que no le asignan nada. */
const val CODIGO_SIN_ASIGNAR = "SIN_ASIGNAR"

/** Franja de «Mi jornada»: dejar motivo, o el que ya dejó. Se carga sola; sin red, sigue ofreciendo el botón. */
@Composable
fun MotivoAvisoFranja(
    aviso: String,
    modifier: Modifier = Modifier,
    /** «Ver mis actividades» cuando la API responde que sí tiene pendientes (`SIN_ASIGNAR`). */
    onVerActividades: (() -> Unit)? = null,
) {
    // Con una en curso ya inició: el botón se desmentía con la barra de abajo.
    if (!MotivosAvisoRules.seOfrece(aviso, mx.nexara.mobile.nativeapp.ui.console.util.LocalActividadEnCurso.current)) return
    val context = LocalContext.current
    val repo = remember { MotivosAvisoRepository(context) }
    val scope = rememberCoroutineScope()
    var mios by remember { mutableStateOf<List<MotivoAvisoDto>>(emptyList()) }
    var catalogo by remember { mutableStateOf<List<CategoriaMotivoDto>>(emptyList()) }
    var abierta by remember { mutableStateOf(false) }
    var categoria by remember { mutableStateOf<String?>(null) }
    var detalle by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    /** La API dijo que «no me asignan nada» no vale: tiene pendientes (17b9e67). */
    var tienePendientes by remember { mutableStateOf(false) }

    LaunchedEffect(aviso) { runCatching { repo.mios() }.onSuccess { mios = it } }

    val vigente = MotivosAvisoRules.vigente(mios, aviso)
    val objetado = mios.firstOrNull { it.aviso == aviso && it.estado == "objetado" }

    // Va dentro de la tarjeta de «Mi jornada», debajo de su botón, igual que en iPhone.
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (vigente != null) {
            Text(MotivosAvisoRules.textoVigente(vigente, ::horaCorta), style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
        } else {
            // Capataz 13-12: solo se escribe algo si el jefe objetó; si no, el botón ya dice qué hacer.
            if (objetado != null) {
                Text(
                    "Tu jefe objetó tu motivo${objetado.nota?.let { ": «$it»" } ?: ""}. Los avisos siguen.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Fg2,
                )
            }
            // Renglón con flecha y no otro botón grande: el de la tarjeta es «Terminar jornada» o «Registrar entrada».
            Row(
                Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable(role = Role.Button) {
                        error = null
                        abierta = true
                        if (catalogo.isEmpty()) {
                            scope.launch {
                                runCatching { repo.catalogo()[aviso].orEmpty() }
                                    .onSuccess { catalogo = it }
                                    .onFailure { error = it.toUserMessage("No se pudo cargar la lista de motivos") }
                            }
                        }
                    }
                    .heightIn(min = 32.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    MotivosAvisoRules.boton(aviso),
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.SemiBold),
                    color = NxColors.BrandDark,
                )
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.size(20.dp))
            }
        }
    }

    if (abierta) {
        val elegida = catalogo.firstOrNull { it.clave == categoria }
        val minimo = MotivosAvisoRules.minimo(elegida)
        NxSheet(
            onDismiss = { if (!enviando) abierta = false },
            titulo = MotivosAvisoRules.titulo(aviso),
            subtitulo = "Tu jefe directo lo revisa. Si lo objeta, los avisos vuelven.",
            abrirCompleta = true,
            etiquetaAccion = "Enviar motivo",
            accionHabilitada = categoria != null && detalle.trim().length >= minimo,
            accionCargando = enviando,
            onAccion = onAccion@{
                val clave = categoria ?: return@onAccion
                enviando = true
                error = null
                tienePendientes = false
                scope.launch {
                    runCatching { repo.registrar(aviso, clave, detalle.trim()) }
                        .onSuccess {
                            mios = listOf(it) + mios
                            abierta = false
                            categoria = null
                            detalle = ""
                        }
                        .onFailure { e ->
                            // El texto del servidor tal cual («Eso no justifica… Tienes 2 pendientes: …»).
                            val err = e.errorDeApi("No se pudo registrar el motivo")
                            error = err.mensaje
                            tienePendientes = err.codigo == CODIGO_SIN_ASIGNAR
                        }
                    enviando = false
                }
            },
        ) {
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                catalogo.forEach { c ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .selectable(selected = categoria == c.clave, onClick = { categoria = c.clave }, role = Role.RadioButton),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        RadioButton(selected = categoria == c.clave, onClick = null)
                        Text(c.etiqueta, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                    }
                }
            }
            if (elegida?.pideAutorizo == true) {
                Text(
                    "Queda a nombre de tu jefe directo como quien lo autorizó; él lo confirma o lo objeta.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                )
            }
            OutlinedTextField(
                value = detalle,
                onValueChange = { detalle = it.take(500) },
                label = { Text("Explica el motivo") },
                placeholder = {
                    Text(
                        if (aviso == MotivosAvisoRules.SIN_ENTRADA) "Ej. Luis me dio el día por cubrir el sábado en la obra."
                        else "Ej. Junta con el cliente de la torre médica hasta las 12:00.",
                    )
                },
                minLines = 3,
                enabled = !enviando,
                isError = error != null,
                shape = NxShapes.Field,
                modifier = Modifier.fillMaxWidth(),
            )
            Text(
                error ?: "Mínimo $minimo caracteres: qué, dónde y con quién.",
                style = MaterialTheme.typography.labelSmall,
                color = if (error != null) NxColors.DangerText else NxColors.Muted,
            )
            if (tienePendientes && onVerActividades != null) {
                NxSecondaryButton(
                    text = "Ver mis actividades",
                    onClick = {
                        abierta = false
                        tienePendientes = false
                        onVerActividades()
                    },
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

/** Bandeja del jefe: aceptar u objetar los motivos de su gente. Sin pendientes (o sin permiso) no se pinta. */
@Composable
fun MotivosEquipoCard(porDecidir: List<MotivoAvisoDto>, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val repo = remember { MotivosAvisoRepository(context) }
    val scope = rememberCoroutineScope()
    var lista by remember(porDecidir) { mutableStateOf(porDecidir) }
    var objetando by remember { mutableStateOf<MotivoAvisoDto?>(null) }
    var nota by remember { mutableStateOf("") }
    var enviando by remember { mutableStateOf<Long?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    if (lista.isEmpty()) return

    fun decidir(m: MotivoAvisoDto, decision: String, texto: String? = null) {
        enviando = m.id
        error = null
        scope.launch {
            runCatching { repo.decidir(m.id, decision, texto) }
                .onSuccess {
                    lista = lista.filterNot { it.id == m.id }
                    objetando = null
                    nota = ""
                }
                .onFailure { error = it.toUserMessage("No se pudo guardar tu decisión") }
            enviando = null
        }
    }

    Column(modifier.padding(horizontal = NxMedidas.MargenLateral), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Motivos de tu equipo", style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
        Text(
            if (lista.size == 1) "1 espera tu decisión" else "${lista.size} esperan tu decisión",
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
        )
        error?.takeIf { objetando == null }?.let {
            Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
        }
        lista.forEach { m ->
            NxCard {
                Text(m.persona ?: "Alguien de tu equipo", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Text(
                    (if (m.aviso == MotivosAvisoRules.SIN_ENTRADA) "Sin entrada · " else "Sin actividad · ") + m.etiqueta +
                        (m.hasta?.let { " · hasta las ${horaCorta(it)}" } ?: ""),
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Fg2,
                )
                Text("«${m.detalle}»", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(
                        onClick = { objetando = m },
                        enabled = enviando != m.id,
                        modifier = Modifier.weight(1f).heightIn(min = NxMedidas.Tactil),
                    ) { Text("Objetar", color = NxColors.DangerText, style = MaterialTheme.typography.labelLarge) }
                    NxPrimaryButton(
                        text = "Aceptar",
                        onClick = { decidir(m, "aceptar") },
                        loading = enviando == m.id,
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }

    objetando?.let { m ->
        NxSheet(
            onDismiss = { if (enviando == null) objetando = null },
            titulo = "Objetar motivo",
            subtitulo = "A ${m.persona ?: "la persona"} le vuelven los avisos y recibe tu nota.",
            etiquetaAccion = "Objetar",
            accionHabilitada = nota.trim().length >= 5,
            accionCargando = enviando != null,
            onAccion = { decidir(m, "objetar", nota.trim()) },
        ) {
            Text("${m.etiqueta}: «${m.detalle}»", style = MaterialTheme.typography.bodyMedium, color = NxColors.Fg2)
            OutlinedTextField(
                value = nota,
                onValueChange = { nota = it.take(500) },
                label = { Text("Por qué lo objetas") },
                minLines = 2,
                isError = error != null,
                shape = NxShapes.Field,
                modifier = Modifier.fillMaxWidth(),
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.labelSmall, color = NxColors.DangerText) }
        }
    }
}
