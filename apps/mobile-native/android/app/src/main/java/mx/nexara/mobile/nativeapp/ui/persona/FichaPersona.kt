package mx.nexara.mobile.nativeapp.ui.persona

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.outlined.Assignment
import androidx.compose.material.icons.outlined.Badge
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Videocam
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.AuthRepository
import mx.nexara.mobile.nativeapp.data.api.ApiClient
import mx.nexara.mobile.nativeapp.data.api.FichaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaApi
import mx.nexara.mobile.nativeapp.data.api.PersonaCortaDto
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirChat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLoadingBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * Abre la ficha de una persona con su id. La pone [ConFichaDePersona] en el shell; `null` donde no hay ficha (portal del
 * cliente): ahí la foto no se toca.
 *
 * Para que una foto o un nombre abra la ficha: `Modifier.abrePersona(id, nombre)`.
 */
val LocalAbrirPersona = staticCompositionLocalOf<((userId: Long) -> Unit)?> { null }

/** Hace tocable una foto o un nombre: abre la ficha de esa persona. Sin ficha disponible o sin id, no hace nada. */
@Composable
fun Modifier.abrePersona(userId: Long?, nombre: String?): Modifier {
    val abrir = LocalAbrirPersona.current ?: return this
    val id = userId?.takeIf { it > 0L } ?: return this
    return this.clickable(role = Role.Button, onClickLabel = "Ver la ficha de ${nombre?.takeIf { it.isNotBlank() } ?: "esta persona"}") { abrir(id) }
}

/** Una puerta de la ficha: qué dice y a dónde lleva. */
internal data class PuertaDePersona(val texto: String, val icono: ImageVector, val onAbrir: () -> Unit)

/**
 * Provee [LocalAbrirPersona] y pinta la ficha encima de lo que haya. [onActividades] abre su día; [onExpediente] es `null`
 * si la cuenta no tiene Usuarios. Qué puertas salen lo decide la API (`puede`).
 */
@Composable
fun ConFichaDePersona(
    onActividades: (Long) -> Unit,
    onExpediente: (() -> Unit)?,
    contenido: @Composable () -> Unit,
) {
    var abierta by rememberSaveable { mutableStateOf<Long?>(null) }
    val abrir = remember { { id: Long -> abierta = id.takeIf { it > 0L } } }
    CompositionLocalProvider(LocalAbrirPersona provides abrir) {
        contenido()
        abierta?.let { id ->
            NxSheet(onDismiss = { abierta = null }) {
                FichaPersona(
                    userId = id,
                    onPersona = { abierta = it },
                    onActividades = { abierta = null; onActividades(it) },
                    onExpediente = onExpediente?.let { ir -> { abierta = null; ir() } },
                    onSalir = { abierta = null },
                )
            }
        }
    }
}

@Composable
private fun FichaPersona(
    userId: Long,
    onPersona: (Long) -> Unit,
    onActividades: (Long) -> Unit,
    onExpediente: (() -> Unit)?,
    onSalir: () -> Unit,
) {
    val ctx = LocalContext.current
    val api = remember(ctx) {
        val auth = AuthRepository(ctx.applicationContext)
        ApiClient.authed(tokenProvider = { auth.token() }, companyIdProvider = { auth.companyId() }).create(PersonaApi::class.java)
    }
    var ficha by remember(userId) { mutableStateOf<FichaPersonaDto?>(null) }
    var error by remember(userId) { mutableStateOf<String?>(null) }
    var intento by remember(userId) { mutableIntStateOf(0) }
    LaunchedEffect(userId, intento) {
        error = null
        try {
            ficha = withContext(Dispatchers.IO) { api.ficha(userId) }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Throwable) {
            error = e.toUserMessage("No se pudo abrir la ficha")
        }
    }
    val chat = LocalAbrirChat.current
    val llamadas by produceState(false) { value = mx.nexara.mobile.nativeapp.llamadas.LlamadasRepository(ctx).activo() }
    val llamar: (Boolean) -> Unit = { video ->
        onSalir()
        ctx.startActivity(mx.nexara.mobile.nativeapp.llamadas.LlamadaActivity.llamar(ctx, listOf(userId), video = video))
    }
    val f = ficha
    when {
        f != null -> FichaPersonaContenido(
            ficha = f,
            onPersona = onPersona,
            onEscribir = chat?.let { { onSalir(); it.abrirDm(userId, null) } },
            onLlamar = if (llamadas) llamar else null,
            onActividades = { onActividades(userId) },
            onExpediente = onExpediente,
        )
        error != null -> Box(Modifier.padding(NxMedidas.MargenLateral)) { NxErrorBlock(error.orEmpty()) { intento++ } }
        else -> NxLoadingBlock("Abriendo la ficha…")
    }
}

/** Lo que se ve en la ficha, sin red: así se prueba y se captura suelta. */
@Composable
internal fun FichaPersonaContenido(
    ficha: FichaPersonaDto,
    onPersona: (Long) -> Unit,
    onEscribir: (() -> Unit)?,
    onLlamar: ((video: Boolean) -> Unit)?,
    onActividades: () -> Unit,
    onExpediente: (() -> Unit)?,
) {
    val c = NxTheme.colors
    Column(
        Modifier.fillMaxWidth().padding(horizontal = NxMedidas.MargenLateral).padding(bottom = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            NxAvatar(ficha.nombre, fotoUrl = foto(ficha.avatarUrl), lado = 104.dp, semilla = ficha.id.toString(), modifier = Modifier.padding(bottom = 8.dp))
            Text(
                ficha.nombre + if (ficha.soyYo) " (tú)" else "",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { heading() },
            )
            listOfNotNull(ficha.puesto, ficha.area).distinct().joinToString(" · ").takeIf { it.isNotBlank() }?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = c.muted, textAlign = TextAlign.Center)
            }
            if (!ficha.activa) Text("Ya no trabaja aquí", style = MaterialTheme.typography.bodyMedium, color = c.warningText)
        }
        if (!ficha.soyYo && ficha.activa && (onEscribir != null || onLlamar != null)) {
            Row(Modifier.fillMaxWidth().widthIn(max = 420.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                onEscribir?.let { BotonDeFicha(Icons.AutoMirrored.Outlined.Chat, "Escribir", it, Modifier.weight(1f)) }
                onLlamar?.let { llamar ->
                    BotonDeFicha(Icons.Outlined.Call, "Llamar", { llamar(false) }, Modifier.weight(1f))
                    BotonDeFicha(Icons.Outlined.Videocam, "Video", { llamar(true) }, Modifier.weight(1f))
                }
            }
        }
        val puertas = buildList {
            if (ficha.puede.actividades) add(PuertaDePersona(if (ficha.soyYo) "Mi día y mis actividades" else "Su día y sus actividades", Icons.AutoMirrored.Outlined.Assignment, onActividades))
            if (ficha.puede.expediente && onExpediente != null) add(PuertaDePersona("Personal y expedientes", Icons.Outlined.Badge, onExpediente))
        }
        if (puertas.isNotEmpty()) {
            NxGrupo {
                puertas.forEachIndexed { i, p ->
                    NxFila(
                        principal = p.texto,
                        inicio = { Icon(p.icono, contentDescription = null, tint = c.brandText, modifier = Modifier.size(24.dp)) },
                        onClick = p.onAbrir,
                        separador = i < puertas.lastIndex,
                        sangriaSeparador = 56.dp,
                    )
                }
            }
        }
        ficha.jefe?.let { jefe -> NxGrupo(titulo = "Reporta a") { FilaPersonaCorta(jefe, separador = false, onPersona) } }
        if (ficha.equipo.isNotEmpty()) {
            NxGrupo(titulo = if (ficha.equipo.size == 1) "Su equipo · 1 persona" else "Su equipo · ${ficha.equipo.size} personas") {
                ficha.equipo.forEachIndexed { i, p -> FilaPersonaCorta(p, separador = i < ficha.equipo.lastIndex, onPersona) }
            }
        }
    }
}

@Composable
private fun FilaPersonaCorta(p: PersonaCortaDto, separador: Boolean, onPersona: (Long) -> Unit) = NxFila(
    principal = p.nombre,
    inicio = { NxAvatar(p.nombre, fotoUrl = foto(p.avatarUrl), lado = 40.dp, semilla = p.id.toString()) },
    onClick = { onPersona(p.id) },
    separador = separador,
)

/** Botón de la ficha y de la info de una conversación: ícono arriba, palabra abajo, todo tocable. */
@Composable
internal fun BotonDeFicha(icono: ImageVector, texto: String, onClick: () -> Unit, modifier: Modifier = Modifier, enabled: Boolean = true) {
    val c = NxTheme.colors
    Column(
        modifier
            .clip(RoundedCornerShape(16.dp))
            .background(c.brandSoft)
            .clickable(enabled = enabled, role = Role.Button, onClickLabel = texto, onClick = onClick)
            .heightIn(min = 64.dp)
            .padding(vertical = 10.dp, horizontal = 4.dp)
            .semantics(mergeDescendants = true) { contentDescription = texto },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
    ) {
        Icon(icono, contentDescription = null, tint = if (enabled) c.brandText else c.muted, modifier = Modifier.size(24.dp).clip(CircleShape))
        Text(texto, style = MaterialTheme.typography.labelMedium, color = if (enabled) c.brandText else c.muted, maxLines = 1)
    }
}

private fun foto(url: String?): String? = url?.takeIf { it.isNotBlank() }?.let { toAbsoluteAssetUrl(it) }
