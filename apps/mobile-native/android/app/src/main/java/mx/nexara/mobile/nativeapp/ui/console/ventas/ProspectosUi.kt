package mx.nexara.mobile.nativeapp.ui.console.ventas

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.data.api.PuedesMandarDto
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet

// Lo que comparten Ventas y los prospectos de Operativo (5.4): cómo se busca a la persona, lo que dejó y mandarla a un
// cliente que ya existe. Espejo de `VentasHojas.swift` de iPhone.

/** Alto fijo: el contenido cambia de tamaño al elegir. */
internal const val ALTO_DE_HOJA = 0.88f

@Composable
internal fun NotaDeVentas(texto: String) {
    Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
}

/** Llamar, WhatsApp o correo de un toque: solo lo que la persona dejó. */
@Composable
internal fun ContactoDeVentas(telefono: String?, correo: String?) {
    val contexto = LocalContext.current
    fun abrir(accion: String, uri: String) {
        runCatching { contexto.startActivity(Intent(accion, Uri.parse(uri))) }
    }
    val llamar = OperativoRules.marcar(telefono)
    val whatsapp = OperativoRules.whatsapp(telefono)
    val escribir = correo?.trim()?.ifEmpty { null }?.let { "mailto:$it" }
    if (llamar == null && whatsapp == null && escribir == null) {
        NotaDeVentas("No dejó teléfono ni correo.")
        return
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        llamar?.let {
            NxSecondaryButton(text = "Llamar", icon = Icons.Outlined.Call, onClick = { abrir(Intent.ACTION_DIAL, it) }, modifier = Modifier.weight(1f))
        }
        whatsapp?.let {
            NxSecondaryButton(text = "WhatsApp", icon = Icons.AutoMirrored.Outlined.Chat, onClick = { abrir(Intent.ACTION_VIEW, it) }, modifier = Modifier.weight(1f))
        }
        if (whatsapp == null && escribir != null) {
            NxSecondaryButton(text = "Correo", icon = Icons.Outlined.Email, onClick = { abrir(Intent.ACTION_SENDTO, escribir) }, modifier = Modifier.weight(1f))
        }
    }
}

@Composable
internal fun LoQueDejo(p: ProspectoDto) {
    val datos = listOf(
        "Lo que escribió" to (p.mensaje?.trim()?.ifEmpty { null } ?: "No dejó mensaje."),
        "Teléfono" to p.telefono?.trim().orEmpty(),
        "Correo" to p.correo?.trim().orEmpty(),
        "Cómo llegó" to listOfNotNull(VentasRules.etiquetaOrigen(p.origen), VentasRules.diaCorto(p.creado)).joinToString(", "),
    ).filter { it.second.isNotEmpty() }
    NxGrupo(color = NxColors.Surface) {
        datos.forEachIndexed { i, (que, valor) ->
            NxFila(principal = valor, secundario = que, negrita = false, maxLineasPrincipal = 12, separador = i < datos.lastIndex)
        }
    }
}

/**
 * Mandar a un cliente que ya existe (punto 5.4): abre un proyecto o levanta un ticket de servicio con lo que escribió.
 * El título parte de la primera frase de su mensaje.
 */
@Composable
internal fun HojaMandarProspecto(
    prospecto: ProspectoDto,
    cliente: ClienteReconocidoDto,
    guardando: Boolean,
    error: String?,
    onMandar: (String) -> Unit,
    onVolver: () -> Unit,
) {
    val aProyecto = cliente.vertiente == "proyecto"
    var titulo by rememberSaveable(prospecto.id) { mutableStateOf(VentasRules.tituloSugerido(prospecto.mensaje)) }
    val falta = VentasRules.faltaEnMandar(cliente.vertiente, titulo)
    NxSheet(
        onDismiss = onVolver,
        titulo = if (aProyecto) "Abrir proyecto" else "Levantar ticket",
        fraccionDeAlto = ALTO_DE_HOJA,
        etiquetaAccion = if (aProyecto) "Abrir" else "Levantar",
        accionHabilitada = falta == null && !guardando,
        accionCargando = guardando,
        onAccion = { onMandar(titulo) },
        etiquetaCancelar = "Volver",
    ) {
        NotaDeVentas(
            "${VentasRules.quienEs(prospecto)} ya es cliente: ${cliente.nombre.orEmpty()} (${VentasRules.razonEnPalabras(cliente.por)}). " +
                "No hace falta tratarlo como prospecto nuevo.",
        )
        NxFormTextField(
            value = titulo,
            onValueChange = { titulo = it.take(200) },
            label = if (aProyecto) "Nombre del proyecto" else "Qué pide",
            singleLine = false,
            error = error,
            imeAction = ImeAction.Default,
        )
        NotaDeVentas(if (aProyecto) "Queda planeado y a tu nombre; lo completas en su ficha." else "Queda abierto en los tickets de este cliente.")
        LoQueDejo(prospecto)
        falta?.let { NotaDeVentas(it) }
    }
}

/** La ficha de un prospecto en Operativo: buscarlo y, si ya es cliente, mandarlo directo. Lo demás se trabaja en Ventas. */
@Composable
internal fun HojaProspectoDeOperativo(p: ProspectoDto, puedes: PuedesMandarDto?, onMandar: (ClienteReconocidoDto) -> Unit, onCerrar: () -> Unit) {
    NxSheet(onDismiss = onCerrar, titulo = VentasRules.quienEs(p), fraccionDeAlto = ALTO_DE_HOJA, etiquetaCancelar = "Cerrar") {
        ContactoDeVentas(p.telefono, p.correo)
        LoQueDejo(p)
        p.tomadoPor?.nombre?.trim()?.ifEmpty { null }?.let { NotaDeVentas("Lo lleva $it.") }
        p.yaEsCliente.orEmpty().forEach { c ->
            if (VentasRules.puede(puedes, c)) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    NxPrimaryButton(text = VentasRules.textoMandar(c), onClick = { onMandar(c) })
                    NotaDeVentas("Lo reconocimos por: ${VentasRules.razonEnPalabras(c.por)}.")
                }
            } else {
                NotaDeVentas("Pide a tu jefe mandarlo a ${c.vertiente.orEmpty()} de ${c.nombre.orEmpty()}.")
            }
        }
    }
}
