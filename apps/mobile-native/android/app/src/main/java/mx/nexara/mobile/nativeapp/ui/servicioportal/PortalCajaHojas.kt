package mx.nexara.mobile.nativeapp.ui.servicioportal

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

/**
 * La caja fuerte se prepara y se llena desde el teléfono, sin mandar a la computadora (Adam, 25-12-2026).
 * Espejo de `ServicioPortalCajaHojas.swift` y de `Configurar` y `NuevoEquipo` en la web (`CajaFuerte.tsx`).
 * Las contraseñas escritas viven solo en memoria: nunca en el estado guardado de la pantalla.
 */
@Composable
internal fun HojaConfigurarCaja(state: ServicioPortalUiState, vm: PortalAcciones, onCerrar: () -> Unit) {
    var entrada by remember { mutableStateOf("") }
    var nueva by remember { mutableStateOf("") }
    var repetir by remember { mutableStateOf("") }
    var correo by rememberSaveable { mutableStateOf("") }
    val falta = ServicioPortalRules.faltaParaConfigurar(entrada, nueva, repetir, correo)
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Contraseña de tu caja",
        etiquetaAccion = "Guardar",
        onAccion = { vm.configurarCaja(entrada, nueva, correo, onCerrar) },
        accionHabilitada = falta == null,
        accionCargando = state.cajaOcupado,
        motivoDeshabilitada = falta.takeIf { (entrada + nueva + repetir + correo).isNotEmpty() },
        protegida = (entrada + nueva + repetir + correo).isNotEmpty(),
    ) {
        Text(
            "Es distinta a la de entrar al portal y se pide cada vez que alguien quiera ver una contraseña. Si la olvidas, te mandamos un enlace a tu correo.",
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
        )
        CampoSecreto("Tu contraseña de entrada", entrada, "caja-entrada") { entrada = it }
        CampoSecreto("Contraseña de la caja", nueva, "caja-nueva") { nueva = it }
        CampoSecreto("Repítela", repetir, "caja-repetir") { repetir = it }
        OutlinedTextField(
            value = correo,
            onValueChange = { correo = it.take(200) },
            label = { Text("Correo para recuperarla") },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
            modifier = Modifier.fillMaxWidth().testTag("caja-correo"),
        )
        state.errorCaja?.let { Text(it, color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaEquipoCaja(state: ServicioPortalUiState, vm: PortalAcciones, onCerrar: () -> Unit) {
    var etiqueta by rememberSaveable { mutableStateOf("") }
    var usuario by rememberSaveable { mutableStateOf("") }
    var contrasena by remember { mutableStateOf("") }
    var sucursalId by rememberSaveable { mutableStateOf<Long?>(null) }
    var abierto by remember { mutableStateOf(false) }
    val sucursales = if (state.esSucursal) emptyList() else state.yo?.sucursales.orEmpty().filter { it.id != null }
    NxSheet(
        onDismiss = onCerrar,
        titulo = "Agregar un equipo",
        etiquetaAccion = "Guardar",
        onAccion = { vm.guardarEquipo(sucursalId, etiqueta, usuario, contrasena, onCerrar) },
        accionHabilitada = etiqueta.isNotBlank(),
        accionCargando = state.cajaOcupado,
        motivoDeshabilitada = "Escribe de qué equipo es.",
        protegida = (etiqueta + usuario + contrasena).isNotEmpty(),
    ) {
        OutlinedTextField(
            value = etiqueta,
            onValueChange = { etiqueta = it.take(120) },
            label = { Text("Equipo o sistema") },
            placeholder = { Text("NVR planta baja, wifi, correo…") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth().testTag("equipo-etiqueta"),
        )
        if (sucursales.isNotEmpty()) {
            ExposedDropdownMenuBox(expanded = abierto, onExpandedChange = { abierto = it }) {
                OutlinedTextField(
                    value = sucursales.firstOrNull { it.id == sucursalId }?.let(ServicioPortalRules::sucursalLarga) ?: ServicioPortalRules.TODA_LA_CUENTA,
                    onValueChange = {},
                    readOnly = true,
                    label = { Text("Dónde está") },
                    trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = abierto) },
                    modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable),
                )
                ExposedDropdownMenu(expanded = abierto, onDismissRequest = { abierto = false }) {
                    DropdownMenuItem(text = { Text(ServicioPortalRules.TODA_LA_CUENTA) }, onClick = { sucursalId = null; abierto = false })
                    sucursales.forEach { s ->
                        DropdownMenuItem(text = { Text(ServicioPortalRules.sucursalLarga(s)) }, onClick = { sucursalId = s.id; abierto = false })
                    }
                }
            }
        }
        OutlinedTextField(
            value = usuario,
            onValueChange = { usuario = it.take(200) },
            label = { Text("Usuario (opcional)") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        CampoSecreto("Contraseña", contrasena, "equipo-contrasena") { contrasena = it }
        Text("Si la dejas vacía, Nexara genera una segura.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        state.errorCaja?.let { Text(it, color = NxColors.DangerText, style = MaterialTheme.typography.bodyMedium) }
    }
}

@Composable
private fun CampoSecreto(etiqueta: String, valor: String, marca: String, onCambio: (String) -> Unit) {
    OutlinedTextField(
        value = valor,
        onValueChange = { onCambio(it.take(120)) },
        label = { Text(etiqueta) },
        singleLine = true,
        visualTransformation = PasswordVisualTransformation(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
        modifier = Modifier.fillMaxWidth().testTag(marca),
    )
}
