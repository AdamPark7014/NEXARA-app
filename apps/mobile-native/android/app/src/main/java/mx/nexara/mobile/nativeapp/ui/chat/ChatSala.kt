package mx.nexara.mobile.nativeapp.ui.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ChatCarrilDto
import mx.nexara.mobile.nativeapp.data.api.ChatMessageDto
import mx.nexara.mobile.nativeapp.data.api.ChatMotivoGuardiaDto

/**
 * Sala del cliente (16-12-2026, paridad con la web `lib/sala-cliente.ts` + `components/chat/SalaCarriles.tsx` y con
 * iOS `UI/Chat/ChatSala.swift`).
 *
 * Un canal privado por cliente de servicio (`servicio-<id>`) con carriles: «Cliente directo» y uno por sucursal (los ve
 * el cliente), «Campo» y «Administración» (solo el equipo). La API decide quién ve qué; aquí solo se elige dónde se
 * lee y dónde se escribe. Lo que va a un carril del cliente pasa antes por el guardia (`POST chat/guardia-cliente`).
 */
object ChatSala {
    /** Sala del cliente de servicio (`servicio-N`) o de un proyecto (`proyecto-N`). */
    private val SLUG = Regex("""^(servicio|proyecto)-\d+$""")

    fun esSala(slug: String?): Boolean = slug != null && SLUG.matches(slug)

    fun esSucursal(c: ChatCarrilDto): Boolean = c.clave.startsWith("sucursal:")

    /** Mismos colores que la maqueta que aprobó Adam (ARGB). */
    fun colorArgb(clave: String): Long = when {
        clave == "cliente" -> 0xFF6EC6D9
        clave.startsWith("sucursal:") -> 0xFFFBC223
        clave == "campo" -> 0xFF2FBF9F
        clave == "administracion" -> 0xFFC56AB6
        else -> 0xFF8A94A6
    }

    /** La sala abre en «Todo» (null). Con un solo carril no hay nada que elegir y abre en él. */
    fun carrilInicial(carriles: List<ChatCarrilDto>): Long? = carriles.singleOrNull()?.id

    /** Con un carril elegido, solo sus mensajes; con «Todo» (null), todos los que la persona ve. */
    fun filtrar(mensajes: List<ChatMessageDto>, carril: Long?): List<ChatMessageDto> =
        if (carril == null) mensajes else mensajes.filter { it.audienciaId == carril }

    /**
     * A quién le llega un mensaje nuevo: la pestaña abierta o, en «Todo», lo que la persona eligió. Null = falta elegir y
     * no sale nada (30-12-2026: antes caía en el del cliente y se le podía mandar algo interno sin querer).
     */
    fun carrilDeEnvio(carriles: List<ChatCarrilDto>, activo: Long?, elegido: Long? = null): ChatCarrilDto? {
        val id = activo ?: elegido ?: carrilInicial(carriles)
        return carriles.firstOrNull { it.id == id }
    }

    /** Lo elegido en «Todo» después de enviar: al equipo se queda; al cliente se elige en cada mensaje. */
    fun elegidoTrasEnviar(destino: ChatCarrilDto?): Long? = destino?.takeUnless { it.externa }?.id

    /** Lo que dice el botón de enviar. */
    fun destinoDelBoton(c: ChatCarrilDto): String = if (c.externa) "Al cliente" else "Al equipo"

    const val FALTA_DESTINO = "Elige a quién le llega antes de enviar."

    fun mensajeGuardia(motivos: List<ChatMotivoGuardiaDto>, carril: String): String {
        val razones = motivos.joinToString(" ") { m ->
            if (m.fragmento.isBlank()) m.texto else "${m.texto} («${m.fragmento}»)"
        }
        return "$razones ¿Lo mandas así a «$carril»?".trim()
    }
}

/** Un envío detenido por el guardia, esperando «Enviar así» o «Corregir». */
data class ChatGuardiaPendiente(
    val texto: String,
    val parentId: Long?,
    val carril: ChatCarrilDto,
    val motivos: List<ChatMotivoGuardiaDto>,
) {
    val mensaje: String get() = ChatSala.mensajeGuardia(motivos, carril.nombre)
}

/** Barra de carriles bajo el título. Las sucursales van en un menú para que una cuenta con 80 tiendas no la llene. */
@Composable
internal fun ChatSalaBarra(
    carriles: List<ChatCarrilDto>,
    activo: Long?,
    onCambiar: (Long?) -> Unit,
) {
    Column(Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surface).testTag("chat-sala-carriles")) {
        PastillasDeCarril(carriles, activo, conTodo = true, onCambiar)
        HorizontalDivider()
    }
}

/** En «Todo» no hay destino por omisión: se elige aquí, sobre el redactor, antes de enviar. */
@Composable
internal fun ChatSalaElegirDestino(carriles: List<ChatCarrilDto>, elegido: Long?, falta: Boolean, onElegir: (Long?) -> Unit) {
    val actual = carriles.firstOrNull { it.id == elegido }
    Column(Modifier.fillMaxWidth().padding(top = 6.dp).testTag("chat-sala-destino")) {
        Text(
            when {
                actual?.externa == true -> "Lo ve el cliente"
                actual != null -> "Solo el equipo"
                falta -> ChatSala.FALTA_DESTINO
                else -> "¿A quién le llega?"
            },
            style = MaterialTheme.typography.labelMedium,
            color = if (falta && actual == null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(horizontal = 16.dp).semantics { liveRegion = LiveRegionMode.Polite },
        )
        PastillasDeCarril(carriles, elegido, conTodo = false, onElegir)
    }
}

@Composable
private fun PastillasDeCarril(carriles: List<ChatCarrilDto>, activo: Long?, conTodo: Boolean, onCambiar: (Long?) -> Unit) {
    val sucursales = carriles.filter(ChatSala::esSucursal)
    val fijos = carriles.filterNot(ChatSala::esSucursal)
    var menu by remember { mutableStateOf(false) }
    Row(
        Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (conTodo) PastillaCarril("Todo", MaterialTheme.colorScheme.onSurfaceVariant, activo == null, false) { onCambiar(null) }
        // Al elegir destino va primero el equipo: en el teléfono tienen que verse las dos salidas sin deslizar.
        if (!conTodo) fijos.filter { it.clave != "cliente" }.forEach { c ->
            PastillaCarril(c.nombre, Color(ChatSala.colorArgb(c.clave)), activo == c.id, c.externa) { onCambiar(c.id) }
        }
        fijos.filter { it.clave == "cliente" }.forEach { c ->
            PastillaCarril(c.nombre, Color(ChatSala.colorArgb(c.clave)), activo == c.id, c.externa && conTodo) { onCambiar(c.id) }
        }
        if (sucursales.isNotEmpty()) {
            val actual = sucursales.firstOrNull { it.id == activo }
            Box {
                PastillaCarril(
                    actual?.nombre ?: "Sucursales · ${sucursales.size} ▾",
                    Color(ChatSala.colorArgb("sucursal:0")),
                    actual != null,
                    true,
                ) { menu = true }
                DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
                    sucursales.forEach { s ->
                        DropdownMenuItem(text = { Text(s.nombre) }, onClick = { menu = false; onCambiar(s.id) })
                    }
                }
            }
        }
        if (conTodo) fijos.filter { it.clave != "cliente" }.forEach { c ->
            PastillaCarril(c.nombre, Color(ChatSala.colorArgb(c.clave)), activo == c.id, c.externa) { onCambiar(c.id) }
        }
    }
}

@Composable
private fun PastillaCarril(nombre: String, color: Color, seleccionada: Boolean, externa: Boolean, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(50),
        color = if (seleccionada) color.copy(alpha = 0.16f) else Color.Transparent,
        border = BorderStroke(1.dp, if (seleccionada) color else MaterialTheme.colorScheme.outlineVariant),
        modifier = Modifier
            .heightIn(min = 40.dp)
            .semantics {
                role = Role.Tab
                selected = seleccionada
            },
    ) {
        Row(
            Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(Modifier.size(8.dp).background(color, CircleShape))
            Text(
                nombre,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = if (seleccionada) FontWeight.SemiBold else FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            if (externa) {
                Text("cliente", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

/** La línea sobre el redactor: en qué carril cae lo que se escribe y si lo ve el cliente. */
@Composable
internal fun ChatSalaDondeEscribes(carril: ChatCarrilDto) {
    val color = Color(ChatSala.colorArgb(carril.clave))
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp).testTag("chat-sala-donde"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Box(Modifier.size(8.dp).background(color, CircleShape))
        Text(
            if (carril.externa) "En «${carril.nombre}» · lo ve el cliente" else "En «${carril.nombre}» · solo el equipo",
            style = MaterialTheme.typography.labelMedium,
            color = if (carril.externa) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}
