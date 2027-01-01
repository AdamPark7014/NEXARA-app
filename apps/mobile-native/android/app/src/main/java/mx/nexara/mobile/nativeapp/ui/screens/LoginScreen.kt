package mx.nexara.mobile.nativeapp.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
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
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.QuickProfile
import mx.nexara.mobile.nativeapp.security.ActivaBiometriaReglas
import mx.nexara.mobile.nativeapp.ui.NexaraAppMeta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAppMetaFooter
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxLightStatusBarIcons
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPanelMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxAccesoCorto
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara
import mx.nexara.mobile.nativeapp.ui.util.openExternalUrl

private const val PRIVACY_POLICY_URL = NexaraAppMeta.PRIVACY_URL

/** Ancho máximo del formulario en una pantalla ancha (tableta u horizontal): la hoja no se estira de orilla a orilla. */
private val ANCHO_FORMULARIO = 520.dp

/**
 * Inicio de sesión premium (20-12-2026, maqueta `pantallas-premium/login.html`): un panel de marca arriba (logo real, NEXARA y el
 * lema, con anillos de textura) y, sobre él, la hoja del formulario: acceso rápido con la cara de cada persona, correo, contraseña,
 * «Recordarme», «Entrar» con el botón de marca y «Usar huella o código». La recuperación de contraseña no existe en el API:
 * se dice «Pide una nueva a tu administrador». Toda la lógica (entrar, acceso rápido, huella) sigue en [LoginViewModel].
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
    LoginContenido(
        state = state,
        onEmail = vm::setEmail,
        onPassword = vm::setPassword,
        onRecordarme = vm::setRememberMe,
        onPerfilRapido = vm::selectQuickProfile,
        onOtraCuenta = vm::useAnotherAccount,
        onEntrar = { vm.submit(onLoggedIn) },
        onBiometria = if (state.showBiometricOption && activity != null) {
            { vm.unlockWithBiometric(activity) }
        } else {
            null
        },
        onPrivacidad = { openExternalUrl(context, PRIVACY_POLICY_URL) },
        modifier = Modifier.padding(contentPadding),
    )
}

/** La pantalla sin estado: la comparten la app y las capturas. [insetSuperior] solo se pasa a mano en las pruebas. */
@Composable
fun LoginContenido(
    state: LoginUiState,
    onEmail: (String) -> Unit,
    onPassword: (String) -> Unit,
    onRecordarme: (Boolean) -> Unit,
    onPerfilRapido: (QuickProfile) -> Unit,
    onOtraCuenta: () -> Unit,
    onEntrar: () -> Unit,
    onBiometria: (() -> Unit)?,
    onPrivacidad: () -> Unit,
    modifier: Modifier = Modifier,
    insetSuperior: Dp = NxAcceso.insetSuperior(),
) {
    val c = NxTheme.colors
    val ancha = LocalConfiguration.current.screenWidthDp >= 600
    // Tableta acostada con el teclado arriba: la marca se achica y «Entrar» queda a la vista.
    val conTeclado = WindowInsets.ime.getBottom(LocalDensity.current) > 0
    val corto = nxAccesoCorto() || (ancha && conTeclado)
    val camposActivos = !state.isLoading && !state.isBiometricLoading
    val altoPanel = (if (corto) NxAcceso.AltoPanelCorto else NxAcceso.AltoPanel) + insetSuperior

    // El panel es marino siempre: los iconos de la barra de estado tienen que ser claros mientras se vea.
    NxLightStatusBarIcons()

    BoxWithConstraints(modifier.fillMaxSize().background(c.card).imePadding()) {
        val alturaVisible = maxHeight
        // La marca empieza donde el formulario, como en iPad.
        val margenMarca = if (ancha) ((maxWidth - ANCHO_FORMULARIO) / 2 - 30.dp).coerceAtLeast(0.dp) else 0.dp
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            NxPanelMarca(insetSuperior = insetSuperior, corto = corto, margen = margenMarca)
            // La hoja sube 70 dp sobre el panel (como en la maqueta) sin dejar un hueco abajo.
            Column(
                Modifier
                    .layout { medible, restricciones ->
                        val colocable = medible.measure(restricciones)
                        val solape = NxAcceso.SolapeHoja.roundToPx()
                        layout(colocable.width, (colocable.height - solape).coerceAtLeast(0)) { colocable.place(0, -solape) }
                    }
                    .fillMaxWidth()
                    .heightIn(min = (alturaVisible - altoPanel + NxAcceso.SolapeHoja).coerceAtLeast(0.dp))
                    .clip(RoundedCornerShape(topStart = NxAcceso.RadioHoja, topEnd = NxAcceso.RadioHoja))
                    .background(c.card)
                    .border(1.dp, c.border, RoundedCornerShape(topStart = NxAcceso.RadioHoja, topEnd = NxAcceso.RadioHoja))
                    .padding(horizontal = 22.dp)
                    .padding(top = 22.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(
                    Modifier.then(if (ancha) Modifier.widthIn(max = ANCHO_FORMULARIO) else Modifier).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(0.dp),
                ) {
                    Text(
                        "Iniciar sesión",
                        fontFamily = LetraNexara,
                        fontSize = 30.sp,
                        lineHeight = 32.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-0.75).sp,
                        color = c.fg,
                        modifier = Modifier.semantics { heading() },
                    )
                    Text(
                        "Entra con tu correo de empresa",
                        fontSize = 16.sp,
                        color = c.fg2,
                        modifier = Modifier.padding(top = 4.dp, bottom = 10.dp),
                    )

                    if (state.quickProfiles.isNotEmpty()) {
                        AccesoRapido(
                            perfiles = state.quickProfiles,
                            correoActual = state.email,
                            onPerfil = onPerfilRapido,
                            onOtra = onOtraCuenta,
                            habilitado = camposActivos,
                        )
                    }

                    CampoAcceso(
                        valor = state.email,
                        onValor = onEmail,
                        etiqueta = "Correo de empresa",
                        habilitado = camposActivos,
                        teclado = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Email, imeAction = ImeAction.Next),
                        etiquetaDePrueba = "login_email",
                    )
                    Spacer(Modifier.height(10.dp))
                    var verContrasena by remember { mutableStateOf(false) }
                    CampoAcceso(
                        valor = state.password,
                        onValor = onPassword,
                        etiqueta = "Contraseña",
                        habilitado = camposActivos,
                        teclado = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Go),
                        accion = KeyboardActions(onGo = { if (puedeEntrar(state)) onEntrar() }),
                        transformacion = if (verContrasena) VisualTransformation.None else PasswordVisualTransformation(),
                        etiquetaDePrueba = "login_password",
                        final = {
                            IconButton(onClick = { verContrasena = !verContrasena }) {
                                Icon(
                                    imageVector = if (verContrasena) Icons.Default.VisibilityOff else Icons.Default.Visibility,
                                    contentDescription = if (verContrasena) "Ocultar contraseña" else "Mostrar contraseña",
                                    tint = c.fg2,
                                )
                            }
                        },
                    )
                    // No hay autoservicio para restablecerla (el API solo la restablece un administrador).
                    Text(
                        "¿Olvidaste tu contraseña? Pide una nueva a tu administrador.",
                        fontSize = 13.sp,
                        lineHeight = 17.sp,
                        color = c.fg2,
                        modifier = Modifier.padding(start = 2.dp, top = 6.dp),
                    )

                    Recordarme(activo = state.rememberMe, onCambio = onRecordarme)

                    Spacer(Modifier.height(4.dp))
                    NxBotonMarca(
                        text = if (state.isLoading) "Entrando…" else "Entrar",
                        onClick = onEntrar,
                        enabled = camposActivos && puedeEntrar(state),
                        loading = state.isLoading,
                        modifier = Modifier.fillMaxWidth().testTag("login_submit"),
                    )

                    if (onBiometria != null) {
                        Spacer(Modifier.height(10.dp))
                        BotonBiometria(
                            texto = if (state.isBiometricLoading) "Verificando…" else "Usar huella o código",
                            cargando = state.isBiometricLoading,
                            habilitado = camposActivos,
                            onClick = onBiometria,
                        )
                    }

                    state.infoMessage?.let { info ->
                        Text(
                            text = info,
                            color = c.infoText,
                            fontSize = 15.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
                        )
                    }
                    if (!state.error.isNullOrBlank()) {
                        Text(
                            text = state.error,
                            color = c.dangerText,
                            fontSize = 15.sp,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(top = 14.dp),
                        )
                    }

                    // La única «Política de privacidad» de la pantalla.
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = NxMedidas.Tactil)
                            .clickable(role = Role.Button, onClick = onPrivacidad),
                        horizontalArrangement = Arrangement.Center,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Al entrar, aceptas la ", fontSize = 13.sp, color = c.fg2)
                        Text(
                            "Política de privacidad",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = c.brandText,
                            textDecoration = TextDecoration.Underline,
                        )
                    }
                    NxAppMetaFooter()
                    Spacer(Modifier.navigationBarsPadding().height(16.dp))
                }
            }
        }
        // Con la hoja desplazada hacia arriba, la barra de estado sigue marina (y con iconos claros): sin esto se vería blanca con letra blanca.
        Box(
            Modifier
                .align(Alignment.TopStart)
                .fillMaxWidth()
                .windowInsetsTopHeight(WindowInsets.statusBars)
                .background(NxAcceso.PanelArriba),
        )
    }
}

private fun puedeEntrar(state: LoginUiState): Boolean =
    state.email.isNotBlank() && state.password.isNotBlank()

// ── Piezas ──────────────────────────────────────────────────────────────────

/** «Acceso rápido»: la cara y el nombre de pila de quienes ya entraron en este teléfono, y «Otra» para escribir otra cuenta. */
@Composable
private fun AccesoRapido(
    perfiles: List<QuickProfile>,
    correoActual: String,
    onPerfil: (QuickProfile) -> Unit,
    onOtra: () -> Unit,
    habilitado: Boolean,
) {
    val c = NxTheme.colors
    Column(Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
        Text(
            "ACCESO RÁPIDO",
            fontSize = 13.sp,
            fontWeight = FontWeight.SemiBold,
            letterSpacing = 0.8.sp,
            color = c.muted,
            modifier = Modifier.padding(bottom = 6.dp),
        )
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(perfiles, key = { it.email }) { perfil ->
                val seleccionado = correoActual.trim().equals(perfil.email, ignoreCase = true)
                val nombre = ActivaBiometriaReglas.primerNombre(perfil.nombre, perfil.email)
                FichaAcceso(
                    seleccionado = seleccionado,
                    habilitado = habilitado,
                    onClick = { onPerfil(perfil) },
                    inicio = { NxAvatar(nombre = perfil.nombre.ifBlank { perfil.email }, lado = 34.dp) },
                    texto = nombre,
                )
            }
            item(key = "otra") {
                FichaAcceso(
                    seleccionado = false,
                    habilitado = habilitado,
                    onClick = onOtra,
                    inicio = {
                        Box(
                            Modifier.size(34.dp).clip(CircleShape).background(c.fg.copy(alpha = 0.08f)),
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Default.Add, contentDescription = null, tint = c.fg2, modifier = Modifier.size(20.dp)) }
                    },
                    texto = "Otra",
                )
            }
        }
    }
}

@Composable
private fun FichaAcceso(
    seleccionado: Boolean,
    habilitado: Boolean,
    onClick: () -> Unit,
    inicio: @Composable () -> Unit,
    texto: String,
) {
    val c = NxTheme.colors
    val forma = RoundedCornerShape(24.dp)
    Row(
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(forma)
            .background(if (seleccionado) c.brandSoft else c.fg.copy(alpha = 0.05f))
            .border(if (seleccionado) 1.5.dp else 1.dp, if (seleccionado) c.brand else c.fg.copy(alpha = 0.08f), forma)
            .selectable(selected = seleccionado, enabled = habilitado, role = Role.RadioButton, onClick = onClick)
            .padding(start = 6.dp, end = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        inicio()
        Text(
            texto,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = if (seleccionado) c.brandText else c.fg,
            maxLines = 1,
        )
    }
}

/** Campo del acceso: 60 dp, radio 18, etiqueta que sube al escribir y borde de marca de 2 dp con foco. */
@Composable
private fun CampoAcceso(
    valor: String,
    onValor: (String) -> Unit,
    etiqueta: String,
    habilitado: Boolean,
    teclado: KeyboardOptions,
    etiquetaDePrueba: String,
    modifier: Modifier = Modifier,
    accion: KeyboardActions = KeyboardActions.Default,
    transformacion: VisualTransformation = VisualTransformation.None,
    final: (@Composable () -> Unit)? = null,
) {
    val c = NxTheme.colors
    OutlinedTextField(
        value = valor,
        onValueChange = onValor,
        singleLine = true,
        enabled = habilitado,
        label = { Text(etiqueta) },
        textStyle = TextStyle(fontSize = 17.sp, fontWeight = FontWeight.Medium),
        visualTransformation = transformacion,
        keyboardOptions = teclado,
        keyboardActions = accion,
        trailingIcon = final,
        shape = RoundedCornerShape(18.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = c.brand,
            unfocusedBorderColor = c.borderStrong,
            disabledBorderColor = c.border,
            focusedContainerColor = c.card,
            unfocusedContainerColor = c.sunken,
            disabledContainerColor = c.sunken,
            focusedTextColor = c.fg,
            unfocusedTextColor = c.fg,
            disabledTextColor = c.fg2,
            focusedLabelColor = c.brandText,
            unfocusedLabelColor = c.muted,
            disabledLabelColor = c.muted,
            cursorColor = c.brand,
        ),
        modifier = modifier.fillMaxWidth().heightIn(min = 60.dp).testTag(etiquetaDePrueba),
    )
}

/** «Recordarme»: un interruptor (la sesión se queda abierta en este teléfono y la app entra directo). */
@Composable
private fun Recordarme(activo: Boolean, onCambio: (Boolean) -> Unit) {
    val c = NxTheme.colors
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clip(RoundedCornerShape(12.dp))
            .toggleable(value = activo, role = Role.Switch, onValueChange = onCambio)
            .testTag("login_remember"),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Switch(
            checked = activo,
            onCheckedChange = null,
        )
        Text("Recordarme", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
    }
}

/** «Usar huella o código»: el secundario tintado de marca (el relleno suave del verde con su filo), 52 dp. */
@Composable
private fun BotonBiometria(texto: String, cargando: Boolean, habilitado: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    val forma = RoundedCornerShape(17.dp)
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp)
            .clip(forma)
            .background(c.brandSoft)
            .border(1.dp, c.brand.copy(alpha = 0.25f), forma)
            .clickable(enabled = habilitado, role = Role.Button, onClick = onClick),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (cargando) {
            CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = c.brandText)
        } else {
            Icon(Icons.Default.Fingerprint, contentDescription = null, tint = c.brandText, modifier = Modifier.size(22.dp))
        }
        Spacer(Modifier.size(8.dp))
        Text(texto, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = c.brandText)
    }
}
