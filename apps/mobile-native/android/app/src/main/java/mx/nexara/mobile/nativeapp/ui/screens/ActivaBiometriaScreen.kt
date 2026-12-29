package mx.nexara.mobile.nativeapp.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.security.ActivaBiometriaReglas
import mx.nexara.mobile.nativeapp.security.AppLock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonMarca
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEnlaceAcceso
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGlifoBiometrico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.nxAccesoCorto
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFondoProfundo
import mx.nexara.mobile.nativeapp.ui.theme.LetraNexara

/**
 * «Activa huella o rostro» (20-12-2026): aparece UNA sola vez, justo después del primer inicio de sesión con éxito, si el teléfono
 * tiene huella o rostro dados de alta (regla en [ActivaBiometriaReglas.debeOfrecer], que decide quien navega). «Activar» pide la
 * huella o el rostro al sistema (BiometricPrompt) para comprobar que funciona y deja encendido el «Bloqueo de app»; «Ahora no» lo
 * apaga. Las dos elecciones se anotan y no se vuelve a preguntar; se cambian después en Mi perfil › Bloqueo de app (el mismo interruptor).
 * «Atrás» equivale a «Ahora no».
 */
@Composable
fun ActivaBiometriaScreen(onTerminar: () -> Unit) {
    val context = LocalContext.current
    val activity = context as? FragmentActivity
    val scope = rememberCoroutineScope()
    var verificando by remember { mutableStateOf(false) }
    var aviso by remember { mutableStateOf<String?>(null) }

    fun terminar(activar: Boolean) {
        AppLock.setEnabled(context, ActivaBiometriaReglas.bloqueoTrasElegir(activar))
        AppLock.markBiometricOffered(context)
        onTerminar()
    }

    BackHandler(enabled = !verificando) { terminar(false) }

    ActivaBiometriaContenido(
        verificando = verificando,
        aviso = aviso,
        onActivar = {
            if (activity == null || verificando) return@ActivaBiometriaContenido
            verificando = true
            aviso = null
            scope.launch {
                val confirmado = try {
                    AppLock.authenticate(
                        activity = activity,
                        title = ActivaBiometriaReglas.TITULO_ACTIVAR,
                        subtitle = ActivaBiometriaReglas.SUBTITULO_ACTIVAR,
                    )
                } finally {
                    verificando = false
                }
                if (confirmado) terminar(true) else aviso = ActivaBiometriaReglas.AVISO_NO_CONFIRMADO
            }
        },
        onAhoraNo = { terminar(false) },
    )
}

/** La pantalla sin estado: la comparten la app y las capturas. [insetSuperior] solo se pasa a mano en las pruebas. */
@Composable
fun ActivaBiometriaContenido(
    verificando: Boolean,
    aviso: String?,
    onActivar: () -> Unit,
    onAhoraNo: () -> Unit,
    modifier: Modifier = Modifier,
    insetSuperior: Dp = NxAcceso.insetSuperior(),
) {
    val c = NxTheme.colors
    val corto = nxAccesoCorto()
    BoxWithConstraints(modifier.fillMaxSize().nxFondoProfundo()) {
        val alto = maxHeight
        // El glifo se achica en teléfonos bajos para que la pantalla no necesite desplazarse.
        val glifo = when {
            corto -> 120.dp
            alto < 640.dp -> 180.dp
            alto < 740.dp -> 220.dp
            else -> 260.dp
        }
        Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = alto)
                    .padding(horizontal = 24.dp)
                    .padding(top = insetSuperior + 20.dp)
                    .navigationBarsPadding()
                    .padding(bottom = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Pasos()

                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(vertical = 12.dp)) {
                    NxGlifoBiometrico(icono = Icons.Default.Fingerprint, tamano = glifo)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Activa huella o rostro",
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
                        "Entra a NEXARA con tu huella o tu rostro, sin escribir tu contraseña.",
                        fontSize = 17.sp,
                        lineHeight = 24.sp,
                        color = c.fg2,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(start = 8.dp, end = 8.dp, top = 10.dp),
                    )
                    Row(
                        modifier = Modifier.padding(top = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Default.VerifiedUser, contentDescription = null, tint = c.success, modifier = Modifier.size(18.dp))
                        Text(
                            "Tu huella y tu rostro nunca salen de tu teléfono.",
                            fontSize = 14.sp,
                            lineHeight = 19.sp,
                            color = c.fg2,
                        )
                    }
                }

                Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (aviso != null) {
                        Text(
                            aviso,
                            fontSize = 14.sp,
                            lineHeight = 19.sp,
                            color = c.dangerText,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth().padding(bottom = 4.dp),
                        )
                    }
                    NxBotonMarca(
                        text = "Activar huella o rostro",
                        onClick = onActivar,
                        loading = verificando,
                        icon = Icons.Default.Fingerprint,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    NxEnlaceAcceso(texto = "Ahora no", onClick = onAhoraNo, enabled = !verificando)
                    Text(
                        "Puedes cambiarlo en Mi perfil › Bloqueo de app.",
                        fontSize = 13.sp,
                        color = c.fg2,
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
    }
}

/** «Paso 2 de 2»: las dos barras llenas (el primer paso fue entrar) y el texto. */
@Composable
private fun Pasos() {
    val c = NxTheme.colors
    val g1 = NxAcceso.g1(c.isDark)
    val g2 = NxAcceso.g2(c.isDark)
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            repeat(2) {
                Spacer(
                    Modifier
                        .width(28.dp)
                        .height(5.dp)
                        .clip(RoundedCornerShape(3.dp))
                        .background(androidx.compose.ui.graphics.Brush.horizontalGradient(listOf(g1, g2))),
                )
            }
        }
        Text("Paso 2 de 2", fontSize = 13.sp, fontWeight = FontWeight.SemiBold, color = c.fg2)
    }
}
