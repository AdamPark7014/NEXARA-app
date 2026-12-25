package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.ui.console.more.PreguntaSalir
import mx.nexara.mobile.nativeapp.ui.console.usuarios.recordarEnvio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.TerminosCotizacionRules as Reglas

/** «Términos y condiciones»: cada uno con su texto, y «Restablecer» en los reescritos. iOS: `TerminosCotizacionView.swift`. */
@Composable
internal fun HojaTerminos(cotizacion: CotizacionDetalleDto, repo: CotizacionesRepository, onHecha: (String) -> Unit, onCerrar: () -> Unit) {
    val envio = recordarEnvio()
    val haptics = rememberNxHaptics()
    val iniciales = remember(cotizacion) { Reglas.terminos(cotizacion) }
    var textos by rememberSaveable { mutableStateOf(ArrayList(iniciales.map { it.texto })) }
    var incluidos by rememberSaveable { mutableStateOf(Reglas.incluidos(cotizacion)) }
    var saliendo by remember { mutableStateOf(false) }
    val lista = iniciales.mapIndexed { i, t -> t.copy(texto = textos.getOrNull(i) ?: t.texto) }
    val cuerpo = Reglas.cuerpo(cotizacion, lista, incluidos)
    fun poner(clave: String, texto: String) {
        textos = ArrayList(lista.map { if (it.clave == clave) texto else it.texto })
    }
    NxSheet(
        onDismiss = { if (!envio.ocupado) { if (cuerpo == null) onCerrar() else saliendo = true } },
        protegida = cuerpo != null,
        titulo = "Términos y condiciones",
        abrirCompleta = true,
        etiquetaAccion = "Guardar",
        onAccion = {
            cuerpo?.let { c ->
                envio.enviar("No se pudieron guardar los términos") {
                    repo.editar(cotizacion.id ?: return@enviar, c)
                    haptics.exito()
                    onHecha(Reglas.AVISO_GUARDADO)
                }
            }
        },
        accionHabilitada = cuerpo != null && !envio.ocupado,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (cuerpo == null) "Todavía no cambias nada" else null,
    ) {
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Incluir los términos en el PDF", style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
                    Text("La forma de pago, la entrega, la garantía y la vigencia salen siempre", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
                Switch(checked = incluidos, onCheckedChange = { incluidos = it }, enabled = !envio.ocupado)
            }
            Reglas.visibles(lista, incluidos).forEach { t ->
                Column {
                    NxFormTextField(t.texto, { poner(t.clave, it) }, t.titulo, singleLine = false, minLines = 2, readOnly = envio.ocupado)
                    if (Reglas.mencionaAnticipo(cotizacion, t)) {
                        Text(Reglas.AVISO_ANTICIPO, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
                    }
                    if (t.editado) NxTextButton("Restablecer", { poner(t.clave, t.base) }, enabled = !envio.ocupado)
                }
            }
            Text("Un término vacío no se imprime.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
    if (saliendo) PreguntaSalir(onSalir = onCerrar, onSeguir = { saliendo = false })
}
