package mx.nexara.mobile.nativeapp.security

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBaldosaLogo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnlaceAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlifoBiometrico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxAccesoCorto
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara

private val Slate: Color
    @Composable @ReadOnlyComposable get() = NxColors.Slate
private val Sub: Color
    @Composable @ReadOnlyComposable get() = NxColors.Muted

/**
 * Desbloqueo al volver (20-12-2026, maqueta `login.html`): la marca arriba, la cara de quien usa la app, «Hola de nuevo, Diego»,
 * el glifo con su línea de escaneo, «Desbloquear con huella o rostro» (el aviso del sistema se pide solo al volver; el botón es
 * por si se canceló), «Usar código del teléfono» (directo al PIN, patrón o contraseña) y «Cerrar sesión» (con confirmación).
 * Sin [onUsarCodigo] o sin [onCerrarSesion] su botón no sale. [insetSuperior] solo se pasa a mano en las pruebas.
 */
@Composable
fun AppLockScreen(
    isUnlocking: Boolean,
    onUnlock: () -> Unit,
    modifier: Modifier = Modifier,
    nombre: String? = null,
    correo: String? = null,
    fotoUrl: String? = null,
    onUsarCodigo: (() -> Unit)? = null,
    onCerrarSesion: (() -> Unit)? = null,
    insetSuperior: Dp = NxAcceso.insetSuperior(),
) {
    val c = NxTheme.colors
    val corto = nxAccesoCorto()
    var confirmarSalida by remember { mutableStateOf(false) }
    val persona = nombre?.takeIf { it.isNotBlank() } ?: correo

    BoxWithConstraints(modifier.fillMaxSize().nxFondoProfundo()) {
        val alto = maxHeight
        val glifo = when {
            corto -> 110.dp
            alto < 640.dp -> 150.dp
            alto < 740.dp -> 190.dp
            else -> 224.dp
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = alto)
                    .padding(horizontal = 24.dp)
                    .padding(top = insetSuperior + 18.dp)
                    .navigationBarsPadding()
                    .padding(bottom = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    NxBaldosaLogo(36.dp, marino = true)
                    Text(
                        "NEXARA",
                        fontFamily = LetraNexara,
                        fontSize = 18.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 3.6.sp,
                        color = c.fg,
                    )
                }

                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(vertical = 8.dp)) {
                    if (persona != null) {
                        Box(
                            Modifier
                                .size(82.dp)
                                .border(2.dp, NxAcceso.g1(c.isDark).copy(alpha = 0.6f), CircleShape)
                                .padding(5.dp),
                            contentAlignment = Alignment.Center,
                        ) { NxAvatar(nombre = persona, fotoUrl = fotoUrl, lado = 70.dp) }
                        Spacer(Modifier.height(12.dp))
                    }
                    Text(
                        ActivaBiometriaReglas.saludoDeDesbloqueo(nombre, correo),
                        fontFamily = LetraNexara,
                        fontSize = 32.sp,
                        lineHeight = 34.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.8).sp,
                        color = c.fg,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        "NEXARA está bloqueada. Confirma que eres tú para seguir donde ibas.",
                        fontSize = 17.sp,
                        lineHeight = 24.sp,
                        color = c.fg2,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(start = 8.dp, end = 8.dp, top = 10.dp),
                    )
                    Spacer(Modifier.height(8.dp))
                    NxGlifoBiometrico(icono = Icons.Default.Fingerprint, tamano = glifo, escaneo = true)
                }

                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    NxBotonMarca(
                        text = "Desbloquear con huella o rostro",
                        onClick = onUnlock,
                        enabled = !isUnlocking,
                        loading = isUnlocking,
                        icon = Icons.Default.Fingerprint,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (onUsarCodigo != null) {
                        NxSecundarioAcceso(texto = "Usar código del teléfono", habilitado = !isUnlocking, onClick = onUsarCodigo)
                    }
                    if (onCerrarSesion != null) {
                        NxEnlaceAcceso(
                            texto = "Cerrar sesión",
                            onClick = { confirmarSalida = true },
                            color = c.dangerText,
                            enabled = !isUnlocking,
                        )
                    }
                }
            }
        }
    }

    if (confirmarSalida && onCerrarSesion != null) {
        AlertDialog(
            onDismissRequest = { confirmarSalida = false },
            title = { Text("¿Cerrar sesión?") },
            text = { Text("Tendrás que volver a entrar con tu correo y contraseña.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmarSalida = false
                    onCerrarSesion()
                }) { Text("Cerrar sesión", color = NxColors.DangerText, fontWeight = FontWeight.SemiBold) }
            },
            dismissButton = {
                TextButton(onClick = { confirmarSalida = false }) { Text("Cancelar") }
            },
        )
    }
}

/** El secundario del desbloqueo («Usar código del teléfono»): relleno suave de tinta con filo, 52 dp. */
@Composable
private fun NxSecundarioAcceso(texto: String, habilitado: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    val forma = RoundedCornerShape(17.dp)
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clip(forma)
            .background(c.fg.copy(alpha = 0.055f))
            .border(1.dp, c.fg.copy(alpha = 0.08f), forma)
            .clickable(enabled = habilitado, role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Text(texto, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AppLockSettingsCard(
    modifier: Modifier = Modifier,
    containerColor: Color = NxColors.Card,
    titleColor: Color = Slate,
    subtitleColor: Color = Sub,
) {
    val context = LocalContext.current
    var enabled by remember { mutableStateOf(AppLock.isEnabled(context)) }
    var timeout by remember { mutableStateOf(AppLock.getTimeout(context)) }
    val lockAvailable = remember(context) { AppLock.canAuthenticate(context) }

    NxCard(modifier = modifier, color = containerColor) {
        Column {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.weight(1f).padding(end = 12.dp)) {
                    Text("Bloqueo de app", style = MaterialTheme.typography.titleSmall, color = titleColor)
                    Text(
                        if (lockAvailable) {
                            "Protege tu sesión con huella, rostro o PIN del dispositivo. " +
                                "Recomendado en dispositivos compartidos de campo."
                        } else {
                            "Activa un método de desbloqueo en los ajustes de tu dispositivo " +
                                "(huella, rostro o PIN) para usar esta función."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = subtitleColor,
                    )
                }
                Switch(
                    checked = enabled,
                    enabled = lockAvailable,
                    onCheckedChange = { on ->
                        enabled = on
                        AppLock.setEnabled(context, on)
                    },
                )
            }

            if (enabled && lockAvailable) {
                Spacer(Modifier.height(14.dp))
                Text(
                    "Bloquear después de",
                    style = MaterialTheme.typography.labelMedium,
                    color = titleColor,
                    fontWeight = FontWeight.Medium,
                )
                Spacer(Modifier.height(8.dp))
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    AppLock.Timeout.entries.forEach { option ->
                        NxFilterChip(
                            selected = timeout == option,
                            onClick = {
                                timeout = option
                                AppLock.setTimeout(context, option)
                            },
                            label = { Text(option.label) },
                        )
                    }
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    timeoutDescription(timeout),
                    style = MaterialTheme.typography.bodySmall,
                    color = subtitleColor,
                )
            }
        }
    }
}

private fun timeoutDescription(timeout: AppLock.Timeout): String = when (timeout) {
    AppLock.Timeout.IMMEDIATE ->
        "La app se bloqueará cada vez que la dejes en segundo plano."
    AppLock.Timeout.ONE_MIN ->
        "La app se bloqueará si permanece en segundo plano más de 1 minuto."
    AppLock.Timeout.FIVE_MIN ->
        "La app se bloqueará si permanece en segundo plano más de 5 minutos."
    AppLock.Timeout.FIFTEEN_MIN ->
        "La app se bloqueará si permanece en segundo plano más de 15 minutos."
    AppLock.Timeout.THIRTY_MIN ->
        "La app se bloqueará si permanece en segundo plano más de 30 minutos."
}
