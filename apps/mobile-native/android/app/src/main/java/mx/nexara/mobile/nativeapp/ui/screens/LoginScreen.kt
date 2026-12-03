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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.ui.NexaraAppMeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.theme.NxTokens
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl

private val NexaraBrand = NxTokens.Light.Brand
// Fondo marino del logo (el del menú y del panel izquierdo del login web): el logo lleva «NEXARA» en blanco.
private val NexaraBrandDark = NxTokens.Dark.Bg
private val FieldGray = NxTokens.Light.Surface2
private const val PRIVACY_POLICY_URL = "https://nexara.com.mx/legal/privacidad"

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

    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(contentPadding)
            .background(
                Brush.linearGradient(
                    colors = listOf(NxTokens.Light.BrandSoft, NxTokens.Light.Bg),
                ),
            ),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 24.dp)
                .verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Spacer(Modifier.height(32.dp))

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = Color.White),
                elevation = CardDefaults.cardElevation(defaultElevation = 6.dp),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 28.dp, vertical = 36.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Box(
                        modifier = Modifier
                            .size(90.dp)
                            .clip(RoundedCornerShape(22.dp))
                            // Fondo marino: el logo lleva «NEXARA» en blanco y sobre un fondo claro no se lee.
                            .background(NexaraBrandDark),
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(
                            painter = painterResource(R.drawable.logo_nexara),
                            contentDescription = "Nexara",
                            modifier = Modifier.size(80.dp),
                            contentScale = ContentScale.Fit,
                        )
                    }

                    Spacer(Modifier.height(12.dp))

                    Text(
                        "NEXARA",
                        style = MaterialTheme.typography.labelLarge.copy(
                            letterSpacing = 3.sp,
                            color = NexaraBrand,
                            fontWeight = FontWeight.SemiBold,
                        ),
                    )

                    Spacer(Modifier.height(6.dp))

                    Text(
                        "Iniciar sesión",
                        style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                        color = NxTokens.Light.Fg,
                    )
                    Text(
                        "Ingresa a tu cuenta de Nexara",
                        style = MaterialTheme.typography.bodyMedium,
                        color = NxTokens.Light.Fg3,
                        modifier = Modifier.padding(top = 4.dp),
                    )

                    if (state.quickProfiles.isNotEmpty()) {
                        Spacer(Modifier.height(20.dp))
                        Text(
                            "Acceso rápido",
                            style = MaterialTheme.typography.labelMedium,
                            color = NxTokens.Light.Fg3,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        LazyRow(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(state.quickProfiles, key = { it.email }) { profile ->
                                Card(
                                    onClick = { vm.selectQuickProfile(profile) },
                                    shape = RoundedCornerShape(12.dp),
                                    colors = CardDefaults.cardColors(containerColor = NxTokens.Light.BrandSoft),
                                    elevation = CardDefaults.cardElevation(0.dp),
                                ) {
                                    Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                                        Text(
                                            profile.nombre.ifBlank { profile.email },
                                            style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold),
                                            color = NexaraBrandDark,
                                        )
                                        Text(
                                            profile.email,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = NxTokens.Light.Fg3,
                                        )
                                    }
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(24.dp))

                    Text(
                        "Correo de empresa",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = NxTokens.Light.Fg2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = state.email,
                        onValueChange = vm::setEmail,
                        singleLine = true,
                        enabled = !state.isLoading && !state.isBiometricLoading,
                        placeholder = { Text("nombre@nexara.com.mx", color = Color(0xFFA3ADBA)) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("login_email"),
                        shape = RoundedCornerShape(12.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = NexaraBrand,
                            unfocusedBorderColor = NxTokens.Light.BorderStrong,
                            focusedContainerColor = Color.White,
                            unfocusedContainerColor = FieldGray,
                        ),
                    )

                    Spacer(Modifier.height(16.dp))

                    Text(
                        "Contraseña",
                        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                        color = NxTokens.Light.Fg2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = state.password,
                        onValueChange = vm::setPassword,
                        singleLine = true,
                        enabled = !state.isLoading && !state.isBiometricLoading,
                        placeholder = { Text("••••••••••••", color = Color(0xFFA3ADBA)) },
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
                                    tint = NxTokens.Light.Fg3,
                                )
                            }
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("login_password"),
                        shape = RoundedCornerShape(12.dp),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = NexaraBrand,
                            unfocusedBorderColor = NxTokens.Light.BorderStrong,
                            focusedContainerColor = Color.White,
                            unfocusedContainerColor = FieldGray,
                        ),
                    )

                    Spacer(Modifier.height(12.dp))

                    // «Recordarme»: la sesión se queda abierta en este teléfono y la app entra directo.
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { vm.setRememberMe(!state.rememberMe) }
                            .testTag("login_remember"),
                    ) {
                        Checkbox(
                            checked = state.rememberMe,
                            onCheckedChange = { vm.setRememberMe(it) },
                            colors = CheckboxDefaults.colors(checkedColor = NexaraBrand),
                        )
                        Column(Modifier.weight(1f)) {
                            Text(
                                "Recordarme",
                                style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
                                color = NxTokens.Light.Fg,
                            )
                            Text(
                                if (state.rememberMe) {
                                    "Entrarás directo sin volver a escribir tu contraseña"
                                } else {
                                    "Se cerrará la sesión al cerrar la app"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = NxTokens.Light.Fg3,
                            )
                        }
                    }

                    Spacer(Modifier.height(16.dp))

                    Button(
                        onClick = { vm.submit(onLoggedIn) },
                        enabled = !state.isLoading &&
                            !state.isBiometricLoading &&
                            state.email.isNotBlank() &&
                            state.password.isNotBlank(),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(52.dp)
                            .testTag("login_submit"),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = NexaraBrand,
                            disabledContainerColor = NxTokens.Light.BrandSoft2,
                        ),
                    ) {
                        Row(
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            if (state.isLoading) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(20.dp),
                                    color = Color.White,
                                    strokeWidth = 2.dp,
                                )
                                Spacer(Modifier.width(10.dp))
                            }
                            Text(
                                if (state.isLoading) "Entrando..." else "Entrar",
                                style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                                color = Color.White,
                            )
                        }
                    }

                    if (state.showBiometricOption && activity != null) {
                        Spacer(Modifier.height(12.dp))
                        OutlinedButton(
                            onClick = { vm.unlockWithBiometric(activity) },
                            enabled = !state.isLoading && !state.isBiometricLoading,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(48.dp),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            if (state.isBiometricLoading) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(18.dp),
                                    strokeWidth = 2.dp,
                                )
                                Spacer(Modifier.width(8.dp))
                            } else {
                                Icon(
                                    imageVector = Icons.Default.Fingerprint,
                                    contentDescription = null,
                                    tint = NexaraBrand,
                                )
                                Spacer(Modifier.width(8.dp))
                            }
                            Text(
                                if (state.isBiometricLoading) {
                                    "Verificando..."
                                } else {
                                    "Usar huella o PIN"
                                },
                                color = NexaraBrand,
                            )
                        }
                    }

                    state.infoMessage?.let { info ->
                        Spacer(Modifier.height(14.dp))
                        Text(
                            text = info,
                            color = NexaraBrandDark,
                            style = MaterialTheme.typography.bodyMedium,
                            textAlign = TextAlign.Center,
                        )
                    }

                    if (!state.error.isNullOrBlank()) {
                        Spacer(Modifier.height(14.dp))
                        Text(
                            text = state.error!!,
                            color = MaterialTheme.colorScheme.error,
                            style = MaterialTheme.typography.bodyMedium,
                            textAlign = TextAlign.Center,
                        )
                    }

                    Spacer(Modifier.height(20.dp))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        Text(
                            "Al entrar, aceptas la ",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color(0xFF94A3B8),
                        )
                        Text(
                            "Política de privacidad",
                            style = MaterialTheme.typography.bodySmall.copy(
                                color = NexaraBrand,
                                fontWeight = FontWeight.SemiBold,
                                textDecoration = TextDecoration.Underline,
                            ),
                            modifier = Modifier.clickable {
                                openExternalUrl(context, PRIVACY_POLICY_URL)
                            },
                        )
                    }
                }
            }

            Spacer(Modifier.height(16.dp))

            NxAppMetaFooter(
                onOpenPrivacy = { openExternalUrl(context, NexaraAppMeta.PRIVACY_URL) },
            )

            Spacer(Modifier.height(24.dp))
        }
    }
}
