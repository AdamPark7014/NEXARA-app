package mx.nexara.mobile.nativeapp.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.ui.NexaraAppMeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAdaptable
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTopeLegible
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl

private const val PRIVACY_POLICY_URL = NexaraAppMeta.PRIVACY_URL

/**
 * Inicio de sesión. La marca aparece UNA vez (el logotipo ya lleva la palabra), hay UNA sola
 * «Política de privacidad», el botón deshabilitado se lee (gris sobre gris, AA) y todo color sale
 * de los tokens del tema. La recuperación de contraseña no existe en el API todavía: cuando lo
 * ofrezca, «¿Olvidaste tu contraseña?» va aquí, debajo de la contraseña.
 */
@Composable
fun LoginScreen(
    onLoggedIn: () -> Unit,
    contentPadding: PaddingValues = PaddingValues(0.dp),
) {
    val vm: LoginViewModel = viewModel()
    val state by vm.state.collectAsState()
    val context = LocalContext.current
    val activity = context as? FragmentActivity
    var showPassword by remember { mutableStateOf(false) }
    val camposEnabled = !state.isLoading && !state.isBiometricLoading

    val colorCampo = OutlinedTextFieldDefaults.colors(
        focusedBorderColor = NxColors.Brand,
        unfocusedBorderColor = NxColors.BorderStrong,
        focusedContainerColor = NxColors.Card,
        unfocusedContainerColor = NxColors.Sunken,
        focusedTextColor = NxColors.Slate,
        unfocusedTextColor = NxColors.Slate,
        cursorColor = NxColors.Brand,
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(NxColors.Surface)
            .padding(contentPadding),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                // Pantalla ancha u horizontal: la tarjeta de entrar no se estira, va centrada.
                .nxTopeLegible(NxAdaptable.TOPE_FORMULARIO)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = NxMedidas.MargenLateral),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center,
        ) {
            Spacer(Modifier.height(24.dp))

            NxCard(contentPadding = PaddingValues(horizontal = 24.dp, vertical = 32.dp)) {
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

                    Spacer(Modifier.height(16.dp))

                    Text(
                        "Iniciar sesión",
                        style = MaterialTheme.typography.headlineSmall,
                        color = NxColors.Slate,
                    )
                    Text(
                        "Ingresa a tu cuenta",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxColors.Fg2,
                        modifier = Modifier.padding(top = 4.dp),
                    )

                    if (state.quickProfiles.isNotEmpty()) {
                        Spacer(Modifier.height(20.dp))
                        Text(
                            "Acceso rápido",
                            style = MaterialTheme.typography.labelMedium,
                            color = NxColors.Fg2,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        LazyRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(state.quickProfiles, key = { it.email }) { profile ->
                                NxCard(
                                    onClick = { vm.selectQuickProfile(profile) },
                                    color = NxColors.BrandSoft,
                                    borderColor = NxColors.BrandSoft2,
                                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                                    modifier = Modifier.heightIn(min = NxMedidas.Tactil),
                                ) {
                                    Text(
                                        profile.nombre.ifBlank { profile.email },
                                        style = MaterialTheme.typography.titleSmall,
                                        color = NxColors.BrandDark,
                                    )
                                    Text(
                                        profile.email,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = NxColors.Fg2,
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(24.dp))

                    Text(
                        "Correo de empresa",
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Fg2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = state.email,
                        onValueChange = vm::setEmail,
                        singleLine = true,
                        enabled = camposEnabled,
                        textStyle = MaterialTheme.typography.bodyMedium,
                        placeholder = { Text("nombre@nexara.com.mx", color = NxColors.Muted) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .testTag("login_email"),
                        shape = NxShapes.Field,
                        colors = colorCampo,
                    )

                    Spacer(Modifier.height(16.dp))

                    Text(
                        "Contraseña",
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.Fg2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = state.password,
                        onValueChange = vm::setPassword,
                        singleLine = true,
                        enabled = camposEnabled,
                        textStyle = MaterialTheme.typography.bodyMedium,
                        placeholder = { Text("••••••••••••", color = NxColors.Muted) },
                        visualTransformation = if (showPassword) {
                            VisualTransformation.None
                        } else {
                            PasswordVisualTransformation()
                        },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        trailingIcon = {
                            IconButton(onClick = { showPassword = !showPassword }) {
                                Icon(
                                    imageVector = if (showPassword) {
                                        Icons.Default.VisibilityOff
                                    } else {
                                        Icons.Default.Visibility
                                    },
                                    contentDescription = if (showPassword) {
                                        "Ocultar contraseña"
                                    } else {
                                        "Mostrar contraseña"
                                    },
                                    tint = NxColors.Fg2,
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 52.dp)
                            .testTag("login_password"),
                        shape = NxShapes.Field,
                        colors = colorCampo,
                    )

                    Spacer(Modifier.height(8.dp))

                    // «Recordarme»: la sesión se queda abierta en este teléfono y la app entra directo.
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .clip(NxShapes.Field)
                            .clickable { vm.setRememberMe(!state.rememberMe) }
                            .testTag("login_remember"),
                    ) {
                        Checkbox(
                            checked = state.rememberMe,
                            onCheckedChange = { vm.setRememberMe(it) },
                            colors = CheckboxDefaults.colors(
                                checkedColor = NxColors.Brand,
                                uncheckedColor = NxColors.BorderStrong,
                                checkmarkColor = androidx.compose.ui.graphics.Color.White,
                            ),
                        )
                        Column(Modifier.weight(1f)) {
                            Text(
                                "Recordarme",
                                style = MaterialTheme.typography.titleSmall,
                                color = NxColors.Slate,
                            )
                            Text(
                                if (state.rememberMe) {
                                    "Entrarás directo sin escribir tu contraseña"
                                } else {
                                    "Se cerrará la sesión al cerrar la app"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Fg2,
                            )
                        }
                    }

                    Spacer(Modifier.height(16.dp))

                    // Deshabilitado legible: el gris sobre gris del sistema (no verde pálido con letra blanca).
                    NxPrimaryButton(
                        text = if (state.isLoading) "Entrando…" else "Entrar",
                        onClick = { vm.submit(onLoggedIn) },
                        enabled = camposEnabled && state.email.isNotBlank() && state.password.isNotBlank(),
                        loading = state.isLoading,
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("login_submit"),
                    )

                    if (state.showBiometricOption && activity != null) {
                        Spacer(Modifier.height(12.dp))
                        NxSecondaryButton(
                            text = if (state.isBiometricLoading) "Verificando…" else "Usar huella o PIN",
                            onClick = { vm.unlockWithBiometric(activity) },
                            enabled = camposEnabled,
                            loading = state.isBiometricLoading,
                            icon = Icons.Default.Fingerprint,
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }

                    state.infoMessage?.let { info ->
                        Spacer(Modifier.height(14.dp))
                        Text(
                            text = info,
                            color = NxColors.BrandDark,
                            style = MaterialTheme.typography.bodyMedium,
                            textAlign = TextAlign.Center,
                        )
                    }

                    if (!state.error.isNullOrBlank()) {
                        Spacer(Modifier.height(14.dp))
                        Text(
                            text = state.error!!,
                            color = NxColors.DangerText,
                            style = MaterialTheme.typography.bodyMedium,
                            textAlign = TextAlign.Center,
                        )
                    }

                    Spacer(Modifier.height(12.dp))

                    // La única «Política de privacidad» de la pantalla.
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .clickable { openExternalUrl(context, PRIVACY_POLICY_URL) },
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "Al entrar, aceptas la ",
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Fg2,
                        )
                        Text(
                            "Política de privacidad",
                            style = MaterialTheme.typography.bodySmall.copy(
                                color = NxColors.BrandDark,
                                fontWeight = FontWeight.SemiBold,
                                textDecoration = TextDecoration.Underline,
                            ),
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            // Solo la versión: la marca ya está en el logotipo.
            NxAppMetaFooter()

            Spacer(Modifier.height(24.dp))
        }
    }
}
