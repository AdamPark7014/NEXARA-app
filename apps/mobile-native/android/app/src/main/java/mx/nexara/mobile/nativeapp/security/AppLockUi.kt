package mx.nexara.mobile.nativeapp.security

import androidx.compose.foundation.Image
import androidx.compose.runtime.ReadOnlyComposable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Lock
import mx.nexara.mobile.nativeapp.ui.enterprise.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.R

private val Slate: Color
    @Composable @ReadOnlyComposable get() = NxColors.Slate
private val Sub: Color
    @Composable @ReadOnlyComposable get() = NxColors.Muted

@Composable
fun AppLockScreen(
    isUnlocking: Boolean,
    onUnlock: () -> Unit,
    modifier: Modifier = Modifier,
) {
    // Mismo estilo que el login: un solo verde de marca, tarjeta plana, nada de azul propio.
    Box(
        modifier = modifier
            .fillMaxSize()
            .background(NxColors.Surface),
        contentAlignment = Alignment.Center,
    ) {
        NxCard(
            modifier = Modifier.padding(horizontal = 16.dp),
            contentPadding = PaddingValues(horizontal = 24.dp, vertical = 32.dp),
        ) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .size(96.dp)
                        .clip(NxShapes.Card)
                        // Fondo marino del logotipo (token oscuro): el logo lleva «NEXARA» en blanco.
                        .background(NxTokens.Dark.Bg),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(
                        painter = painterResource(R.drawable.logo_nexara),
                        contentDescription = "NEXARA",
                        modifier = Modifier.size(84.dp),
                        contentScale = ContentScale.Fit,
                    )
                }

                Spacer(Modifier.height(20.dp))

                Box(
                    modifier = Modifier
                        .size(56.dp)
                        .clip(CircleShape)
                        .background(NxColors.BrandSoft),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        imageVector = Icons.Default.Lock,
                        contentDescription = null,
                        tint = NxColors.BrandDark,
                        modifier = Modifier.size(28.dp),
                    )
                }

                Spacer(Modifier.height(16.dp))

                Text(
                    "App bloqueada",
                    style = MaterialTheme.typography.headlineSmall,
                    color = Slate,
                )
                Text(
                    "Confirma tu identidad con huella, rostro o PIN del dispositivo para continuar.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Fg2,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(top = 8.dp),
                )

                Spacer(Modifier.height(24.dp))

                NxPrimaryButton(
                    text = "Desbloquear",
                    onClick = onUnlock,
                    enabled = !isUnlocking,
                    loading = isUnlocking,
                    icon = Icons.Default.Fingerprint,
                )
            }
        }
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
