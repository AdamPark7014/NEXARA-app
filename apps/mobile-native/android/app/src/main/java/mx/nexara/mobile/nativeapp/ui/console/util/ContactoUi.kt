package mx.nexara.mobile.nativeapp.ui.console.util

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat as ChatLleno
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Navigation
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * La fila de acciones de contacto (Llamar · WhatsApp · Correo · Cómo llegar), como `ContactoBarra` de iOS: celdas del mismo ancho con
 * el icono arriba y la palabra abajo. Solo pinta las que caben con los datos que hay ([ContactoRules.acciones]); sin ninguna no ocupa
 * lugar. Es la misma pieza en Cotización, Cliente y Actividad.
 */
@Composable
fun NxContactoAcciones(
    telefono: String?,
    correo: String?,
    direccion: String?,
    modifier: Modifier = Modifier,
) {
    val c = NxTheme.colors
    val contexto = LocalContext.current
    val acciones = remember(telefono, correo, direccion) { ContactoRules.acciones(telefono, correo, direccion) }
    if (acciones.isEmpty()) return
    // Una sola acción a todo el ancho se leía como el botón principal de la pantalla: va del tamaño de su palabra.
    acciones.singleOrNull()?.let { a ->
        Row(
            modifier
                .heightIn(min = 48.dp)
                .clip(NxShapes.Boton)
                .background(c.brandSoft)
                .clickable(role = Role.Button) { abrirContacto(contexto, a) }
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(iconoDe(a.tipo), contentDescription = null, tint = c.brandText, modifier = Modifier.size(20.dp))
            Text(a.tipo.etiqueta, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.brandText, maxLines = 1)
        }
        return
    }
    Row(modifier = modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        acciones.forEach { a ->
            Column(
                Modifier
                    .weight(1f)
                    .heightIn(min = 56.dp)
                    .clip(NxShapes.Boton)
                    .background(c.brandSoft)
                    .clickable(role = Role.Button) { abrirContacto(contexto, a) }
                    .padding(horizontal = 4.dp, vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterVertically),
            ) {
                Icon(iconoDe(a.tipo), contentDescription = null, tint = c.brandText, modifier = Modifier.size(20.dp))
                Text(
                    a.tipo.etiqueta,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = c.brandText,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

/**
 * «Escribir» y «Llamar» en la fila de una persona (Asistencia «Sin entrada», Usuarios, Mi equipo, Desempeño). «Escribir» abre su mensaje
 * directo en Chat, con [borrador] si lo hay ([LocalAbrirChat]); sin Chat en la cuenta, sin [telefono] o siendo uno mismo, ese botón no
 * se pinta. [nombre] va en la descripción de accesibilidad: «Escribir a Ana».
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun NxPersonaAcciones(
    personaId: Long?,
    yoId: Long?,
    nombre: String?,
    modifier: Modifier = Modifier,
    telefono: String? = null,
    borrador: String? = null,
    /** «Escribir» por omisión; en Aprobaciones «Pedir más información». */
    etiqueta: String = "Escribir",
    /** Antes de pasar a Chat (cerrar la hoja desde la que se tocó). */
    alAbrir: () -> Unit = {},
) {
    val contexto = LocalContext.current
    val abrirChat = LocalAbrirChat.current
    val acciones = ContactoRules.persona(personaId, yoId, telefono, hayChat = abrirChat != null)
    if (!acciones.hay) return
    FlowRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (acciones.escribir && abrirChat != null && personaId != null) {
            NxSecondaryButton(
                text = etiqueta,
                icon = Icons.AutoMirrored.Outlined.Chat,
                compacto = true,
                onClick = {
                    alAbrir()
                    abrirChat.abrirDm(personaId, borrador)
                },
                modifier = Modifier.semantics { contentDescription = "$etiqueta a ${nombre?.takeIf { it.isNotBlank() } ?: "esta persona"}" },
            )
        }
        acciones.llamar?.let { tel ->
            NxSecondaryButton(
                text = "Llamar",
                icon = Icons.Outlined.Call,
                compacto = true,
                onClick = { abrirContacto(contexto, ContactoRules.Accion(ContactoRules.Tipo.LLAMAR, tel)) },
                modifier = Modifier.semantics { contentDescription = "Llamar a ${nombre?.takeIf { it.isNotBlank() } ?: "esta persona"}" },
            )
        }
    }
}

/**
 * «Escribir» como ícono de 48 dp, para filas que no tienen lugar para un botón con texto (la lista de asistencia). Misma regla que
 * [NxPersonaAcciones]: sin Chat en la cuenta o siendo uno mismo, no se pinta.
 */
@Composable
fun NxEscribirIcono(personaId: Long?, yoId: Long?, nombre: String?, modifier: Modifier = Modifier, borrador: String? = null) {
    val abrirChat = LocalAbrirChat.current
    if (abrirChat == null || personaId == null || !ContactoRules.persona(personaId, yoId, null, hayChat = true).escribir) return
    mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonRedondoDeFila(
        icono = Icons.AutoMirrored.Filled.ChatLleno,
        descripcion = "Escribir a ${nombre?.takeIf { it.isNotBlank() } ?: "esta persona"}",
        onClick = { abrirChat.abrirDm(personaId, borrador) },
        modifier = modifier,
    )
}

/**
 * «Llamar» como ícono de 48 dp, junto a [NxEscribirIcono], para filas sin lugar para un botón con texto (Asistencia, Mi equipo). Abre el
 * marcador con el número ya puesto (no llama solo). Sin teléfono que sirva, o siendo uno mismo, no se pinta ([ContactoRules.llamarA]).
 */
@Composable
fun NxLlamarIcono(personaId: Long?, yoId: Long?, telefono: String?, nombre: String?, modifier: Modifier = Modifier) {
    val contexto = LocalContext.current
    val tel = ContactoRules.llamarA(personaId, yoId, telefono) ?: return
    androidx.compose.material3.IconButton(
        onClick = { abrirContacto(contexto, ContactoRules.Accion(ContactoRules.Tipo.LLAMAR, tel)) },
        modifier = modifier.size(NxMedidas.Tactil).semantics { contentDescription = "Llamar a ${nombre?.takeIf { it.isNotBlank() } ?: "esta persona"}" },
    ) {
        Icon(Icons.Outlined.Call, contentDescription = null, tint = NxColors.BrandDark, modifier = Modifier.size(22.dp))
    }
}

private fun iconoDe(tipo: ContactoRules.Tipo): ImageVector = when (tipo) {
    ContactoRules.Tipo.LLAMAR -> Icons.Outlined.Call
    ContactoRules.Tipo.WHATSAPP -> Icons.AutoMirrored.Outlined.Chat
    ContactoRules.Tipo.CORREO -> Icons.Outlined.Email
    ContactoRules.Tipo.MAPA -> Icons.Outlined.Navigation
}

/** Abre la app que corresponde; sin app para eso (tableta sin teléfono, sin cliente de correo) avisa en vez de callar. */
fun abrirContacto(contexto: Context, accion: ContactoRules.Accion) {
    val intent = Intent(accion.tipo.accionIntent, Uri.parse(accion.uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    runCatching { contexto.startActivity(intent) }.onFailure {
        Toast.makeText(contexto, "Este dispositivo no puede ${accion.tipo.etiqueta.lowercase()}", Toast.LENGTH_SHORT).show()
    }
}

/** Al portapapeles; en Android 13 o más el sistema ya avisa «Copiado», antes se avisa con un aviso corto. */
fun copiarAlPortapapeles(contexto: Context, etiqueta: String, valor: String) {
    val cm = contexto.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    cm.setPrimaryClip(ClipData.newPlainText(etiqueta, valor))
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
        Toast.makeText(contexto, "$etiqueta copiado", Toast.LENGTH_SHORT).show()
    }
}

/**
 * «Escribir»: abre el mensaje directo con una persona en Chat, con un borrador opcional (el folio de una aprobación). Lo provee el
 * shell de Core (`ConsoleNavHost`) y vale `null` cuando la cuenta no tiene el módulo Chat: sin él no se muestra el botón.
 */
class AbrirChat(
    /** Abre un canal concreto (la sala de un cliente). */
    val abrirCanal: (canalId: Long) -> Unit = {},
    val abrirDm: (userId: Long, borrador: String?) -> Unit,
)

val LocalAbrirChat = staticCompositionLocalOf<AbrirChat?> { null }

/** Hay una actividad con el reloj corriendo: «No puedo iniciar una actividad» no se ofrece. */
val LocalActividadEnCurso = staticCompositionLocalOf { false }

/** Abre Usuarios; `null` si la cuenta no tiene el módulo. */
val LocalAbrirUsuarios = staticCompositionLocalOf<(() -> Unit)?> { null }

/** Abre Desempeño del equipo, donde se aprueban las horas extra; `null` si la cuenta no tiene ese módulo. */
val LocalAbrirHorasExtra = staticCompositionLocalOf<(() -> Unit)?> { null }

/** Para las capturas y las pantallas que se prueban sueltas: provee [AbrirChat] sin pasar por el shell. */
@Composable
fun ConAbrirChat(abrir: AbrirChat?, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalAbrirChat provides abrir, content = content)
}
