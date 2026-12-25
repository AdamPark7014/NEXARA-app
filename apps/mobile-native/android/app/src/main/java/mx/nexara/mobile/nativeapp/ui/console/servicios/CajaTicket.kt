package mx.nexara.mobile.nativeapp.ui.console.servicios

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.app.Activity
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.view.WindowManager
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.LockOpen
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.CajaSecretoDto
import mx.nexara.mobile.nativeapp.data.api.CajaVistaDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton

/**
 * Caja fuerte del cliente dentro de la ficha del ticket (16-12-2026, paridad con la web `CajaFuerte.tsx`).
 *
 * En el teléfono va lo que se usa en sitio: ver las contraseñas de la sucursal del ticket y las generales del
 * cliente. Abrirla pide lo mismo que la web (tu contraseña → código al correo → 5 minutos) y cada contraseña vista
 * queda en la bitácora del servidor. Dar de alta, cambiar accesos o borrar sigue en la computadora: es trabajo de
 * escritorio y la web ya tiene la vista previa con IA.
 */
object CajaTicketRules {
    /** Lo que dura la caja abierta (`VIGENCIA_BOVEDA_MS` de la API). El servidor manda; esto solo apaga la pantalla. */
    const val VIGENCIA_MS = 5 * 60 * 1000L

    /** Una contraseña vista se tapa sola a los 30 s. */
    const val VISIBLE_MS = 30_000L

    data class Grupo(val titulo: String, val secretos: List<CajaSecretoDto>)

    /** La sucursal del ticket primero (lo que se necesita en sitio), luego las generales del cliente. */
    fun grupos(vista: CajaVistaDto?, sucursalId: Long?): List<Grupo> {
        if (vista == null) return emptyList()
        val suc = vista.sucursales.orEmpty().firstOrNull { it.id != null && it.id == sucursalId }
        return listOfNotNull(
            suc?.let { s ->
                val nombre = listOfNotNull(s.clave?.ifBlank { null }, s.nombre?.ifBlank { null }).joinToString(" · ")
                Grupo(nombre.ifEmpty { "Sucursal" }, s.secretos.orEmpty())
            },
            Grupo("Generales de ${vista.cliente?.nombre?.ifBlank { null } ?: "el cliente"}", vista.cliente?.secretos.orEmpty()),
        ).filter { it.secretos.isNotEmpty() }
    }

    fun abierta(hasta: Long?, ahora: Long): Boolean = hasta != null && ahora < hasta

    fun codigoValido(codigo: String): Boolean = codigo.trim().length in 4..10 && codigo.trim().all { it.isDigit() }

    fun restante(hasta: Long, ahora: Long): String {
        val s = ((hasta - ahora).coerceAtLeast(0) / 1000).toInt()
        return "%d:%02d".format(s / 60, s % 60)
    }
}

/** Pasos para abrir la caja. */
enum class PasoCaja { CERRADA, CONTRASENA, CODIGO }

/** Lo que la sección le pide al ViewModel (separado para pintarla en las capturas sin sesión). */
internal class CajaAcciones(
    val pedirContrasena: () -> Unit = {},
    val pedirCodigo: (String) -> Unit = {},
    val confirmarCodigo: (String) -> Unit = {},
    val cerrar: () -> Unit = {},
    val ver: (Long) -> Unit = {},
    val tapar: (Long) -> Unit = {},
)

@Composable
internal fun CajaDelTicket(state: ServiciosUiState, vm: ServiciosViewModel) {
    CajaDelTicket(
        state,
        CajaAcciones(
            pedirContrasena = vm::pedirContrasenaCaja,
            pedirCodigo = vm::pedirCodigoCaja,
            confirmarCodigo = vm::confirmarCodigoCaja,
            cerrar = vm::cerrarCaja,
            ver = vm::verSecreto,
            tapar = vm::taparSecreto,
        ),
    )
}

@Composable
internal fun CajaDelTicket(state: ServiciosUiState, vm: CajaAcciones) {
    val vista = state.caja ?: return
    val grupos = CajaTicketRules.grupos(vista, state.ticket?.sucursal?.id)
    if (grupos.isEmpty()) return
    var ahora by remember { mutableStateOf(System.currentTimeMillis()) }
    val abierta = CajaTicketRules.abierta(state.cajaHasta, ahora)
    LaunchedEffect(state.cajaHasta) {
        while (state.cajaHasta != null) {
            ahora = System.currentTimeMillis()
            if (!CajaTicketRules.abierta(state.cajaHasta, ahora)) {
                vm.cerrar()
                break
            }
            delay(1000)
        }
    }
    // Mientras se ve una contraseña, nada de capturas de pantalla ni vista previa en «recientes».
    val contexto = LocalContext.current
    val visible = state.cajaVisible.isNotEmpty()
    DisposableEffect(visible) {
        val w = (contexto as? Activity)?.window
        if (visible) w?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { if (visible) w?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }

    Column(Modifier.testTag("caja-del-ticket"), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        grupos.forEachIndexed { gi, g ->
            NxGrupo(
                titulo = if (gi == 0) "Contraseñas · ${g.titulo}" else g.titulo,
                pie = if (gi == grupos.lastIndex) {
                    when {
                        abierta -> "Caja abierta · se cierra en ${CajaTicketRules.restante(state.cajaHasta!!, ahora)}. Cada contraseña que ves queda en la bitácora."
                        vista.puedeAbrir == true -> "Para verlas abre la caja: tu contraseña y un código a tu correo."
                        else -> "La abren dirección y quien lleva la cuenta."
                    }
                } else null,
            ) {
                g.secretos.forEachIndexed { i, sec ->
                    val vista2 = state.cajaVisible[sec.id]
                    LaunchedEffect(vista2) {
                        if (vista2 != null) {
                            delay(CajaTicketRules.VISIBLE_MS)
                            vm.tapar(sec.id)
                        }
                    }
                    val finSlot: (@Composable () -> Unit)? = if (vista2 != null) {
                        {
                            IconButton(onClick = { copiarSensible(contexto, sec.etiqueta ?: "Contraseña", vista2) }) {
                                Icon(Icons.Outlined.ContentCopy, contentDescription = "Copiar contraseña")
                            }
                        }
                    } else if (!abierta) {
                        { Icon(Icons.Outlined.Lock, contentDescription = null, tint = NxColors.Muted) }
                    } else {
                        null
                    }
                    NxFila(
                        principal = sec.etiqueta?.ifBlank { null } ?: "Sin nombre",
                        secundario = listOfNotNull(
                            sec.usuario?.ifBlank { null }?.let { "Usuario: $it" },
                            if (vista2 != null) "Contraseña: $vista2" else null,
                        ).joinToString("\n").ifEmpty { null },
                        maxLineasSecundario = 3,
                        separador = i < g.secretos.lastIndex,
                        negrita = false,
                        onClick = if (abierta && vista2 == null) ({ vm.ver(sec.id) }) else null,
                        fin = finSlot,
                    )
                }
            }
        }
        state.cajaError?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        if (!abierta && vista.puedeAbrir == true) AbrirCaja(state, vm)
    }
}

@Composable
private fun AbrirCaja(state: ServiciosUiState, vm: CajaAcciones) {
    var texto by rememberSaveable(state.cajaPaso) { mutableStateOf("") }
    val ocupado = state.cajaOcupado
    when (state.cajaPaso) {
        PasoCaja.CERRADA -> NxSecondaryButton(
            text = "Abrir caja fuerte",
            icon = Icons.Outlined.LockOpen,
            onClick = vm.pedirContrasena,
            modifier = Modifier.fillMaxWidth(),
        )
        PasoCaja.CONTRASENA -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = texto,
                onValueChange = { texto = it.take(200) },
                label = { Text("Tu contraseña de NEXARA") },
                singleLine = true,
                visualTransformation = PasswordVisualTransformation(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                modifier = Modifier.fillMaxWidth().testTag("caja-contrasena"),
            )
            NxPrimaryButton(text = "Mandarme el código", loading = ocupado, enabled = texto.isNotEmpty(), onClick = { vm.pedirCodigo(texto) })
            NxSecondaryButton(text = "Cancelar", enabled = !ocupado, onClick = vm.cerrar, modifier = Modifier.fillMaxWidth())
        }
        PasoCaja.CODIGO -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                "Te mandamos un código a ${state.cajaEnviadoA ?: "tu correo"}. Vence en 10 minutos.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Slate,
            )
            OutlinedTextField(
                value = texto,
                onValueChange = { v -> texto = v.filter { it.isDigit() }.take(10) },
                label = { Text("Código") },
                singleLine = true,
                textStyle = MaterialTheme.typography.titleLarge.copy(fontFamily = FontFamily.Monospace),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp).testTag("caja-codigo"),
            )
            NxPrimaryButton(text = "Abrir", loading = ocupado, enabled = CajaTicketRules.codigoValido(texto), onClick = { vm.confirmarCodigo(texto) })
            NxSecondaryButton(text = "Cancelar", enabled = !ocupado, onClick = vm.cerrar, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Al portapapeles marcada como sensible: Android 13+ no la enseña en la vista previa. */
private fun copiarSensible(contexto: Context, etiqueta: String, valor: String) {
    val cm = contexto.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    val clip = ClipData.newPlainText(etiqueta, valor)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
    }
    cm.setPrimaryClip(clip)
}
