package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CreateNewFolder
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.ThumbDown
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.CotizacionSeguimientoRules.Accion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupoLista
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList

private val Accion.icono: ImageVector
    get() = when (this) {
        Accion.PERDER -> Icons.Outlined.ThumbDown
        Accion.PASAR -> Icons.Outlined.Group
        Accion.APOYO -> Icons.Outlined.PersonAdd
        Accion.CREAR_PROYECTO -> Icons.Outlined.CreateNewFolder
        Accion.REVISAR -> Icons.Outlined.Visibility
        Accion.RETOMAR -> Icons.Outlined.Refresh
        Accion.DESCARTAR -> Icons.Outlined.Delete
    }

/** Al pie de la ficha: lo del día a día va en el dock y esto es el resto. */
@Composable
internal fun OtrasAcciones(acciones: List<Accion>, habilitadas: Boolean, onElegir: (Accion) -> Unit) {
    NxGrupoLista(items = acciones, titulo = "Otras acciones") { accion, esUltima ->
        NxFila(
            principal = accion.titulo,
            inicio = {
                Icon(
                    accion.icono,
                    contentDescription = null,
                    tint = if (accion.destructiva) NxColors.DangerText else NxColors.BrandDark,
                    modifier = Modifier.size(24.dp),
                )
            },
            onClick = if (habilitadas) ({ onElegir(accion) }) else null,
            flecha = false,
            separador = !esUltima,
        )
    }
}

/** Una opción de la lista de «elige una»: toda la fila se toca (48 de alto). */
@Composable
private fun OpcionDeHoja(texto: String, elegida: Boolean, habilitada: Boolean, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp)
            .selectable(selected = elegida, enabled = habilitada, role = Role.RadioButton, onClick = onClick),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        RadioButton(selected = elegida, onClick = null, enabled = habilitada, modifier = Modifier.padding(8.dp))
        Text(texto, style = MaterialTheme.typography.bodyLarge, color = NxColors.Slate)
    }
}

@Composable
private fun HojaDeCotizacion(
    titulo: String,
    texto: String,
    accion: String,
    puede: Boolean,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onAccion: () -> Unit,
    contenido: @Composable ColumnScope.() -> Unit = {},
) {
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = titulo,
        abrirCompleta = true,
        etiquetaAccion = accion,
        onAccion = onAccion,
        accionHabilitada = puede && !enviando,
        accionCargando = enviando,
    ) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(texto, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            contenido()
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
}

/** «La ganamos»: cómo aceptó el cliente, y se crea su proyecto. */
@Composable
internal fun HojaGanar(
    texto: String,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (CotizacionesRules.MedioAceptacion) -> Unit,
) {
    var medio by rememberSaveable { mutableStateOf<CotizacionesRules.MedioAceptacion?>(null) }
    HojaDeCotizacion("La ganamos", texto, "Confirmar", medio != null, enviando, error, onCerrar, { medio?.let(onConfirmar) }) {
        Text("¿Cómo aceptó el cliente?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        Column(Modifier.selectableGroup()) {
            CotizacionesRules.MedioAceptacion.entries.forEach { opcion ->
                OpcionDeHoja(opcion.etiqueta, medio == opcion, !enviando) { medio = opcion }
            }
        }
    }
}

/** La hoja de cada fila de «Otras acciones». Si el servidor dice que no, se lee aquí mismo y nada se pierde. */
@Composable
internal fun HojaDeSeguimiento(
    accion: Accion,
    state: CotizacionDetalleUiState,
    onCerrar: () -> Unit,
    onReintentarCompaneros: () -> Unit,
    onPasar: (Long, String) -> Unit,
    onReintentarAsignables: () -> Unit,
    onPedirApoyo: (Long, String) -> Unit,
    onMotivo: (String) -> Unit,
    onConfirmar: () -> Unit,
) {
    val enviando = state.enviandoAccion
    val error = state.errorAccion
    var motivo by rememberSaveable(accion) { mutableStateOf("") }
    when (accion) {
        Accion.PASAR -> HojaPasar(state, onCerrar, onReintentarCompaneros, onPasar)

        Accion.APOYO -> HojaApoyo(state, onCerrar, onReintentarAsignables, onPedirApoyo)

        Accion.PERDER -> HojaDeCotizacion(
            titulo = "La perdimos",
            texto = "Queda como perdida, con su motivo. Se puede retomar después con una versión nueva.",
            accion = "Marcar como perdida",
            puede = CotizacionSeguimientoRules.motivoValido(motivo),
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAccion = { onMotivo(motivo) },
        ) {
            Text("¿Por qué?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Column(Modifier.selectableGroup()) {
                CotizacionSeguimientoRules.MOTIVOS_DE_PERDIDA.forEach { opcion ->
                    OpcionDeHoja(opcion, motivo == opcion, !enviando) { motivo = opcion }
                }
            }
        }

        Accion.DESCARTAR -> HojaDeCotizacion(
            titulo = "Descartar la cotización",
            texto = "Queda descartada y ya no sale al cliente. Se puede retomar después como borrador.",
            accion = "Descartar",
            puede = CotizacionSeguimientoRules.motivoValido(motivo),
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAccion = { onMotivo(motivo) },
        ) {
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(300) },
                label = "Motivo (al menos ${CotizacionSeguimientoRules.MOTIVO_MINIMO} letras)",
                singleLine = false,
                minLines = 2,
                readOnly = enviando,
                imeAction = ImeAction.Default,
            )
        }

        Accion.REVISAR -> HojaDeCotizacion(
            titulo = "Marcar como revisada",
            texto = "Queda registrado que la revisaste. Su estado no cambia.",
            accion = "Marcar como revisada",
            puede = true,
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAccion = onConfirmar,
        )

        Accion.CREAR_PROYECTO -> HojaDeCotizacion(
            titulo = "Crear el proyecto",
            texto = "Se crea con las partidas como alcance, y de él sale la factura.",
            accion = "Crear proyecto",
            puede = true,
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAccion = onConfirmar,
        )

        Accion.RETOMAR -> HojaDeCotizacion(
            titulo = "Retomar como borrador",
            texto = "Vuelve a borrador, para editarla y volver a mandarla. La versión que vio el cliente queda guardada.",
            accion = "Retomar",
            puede = true,
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAccion = onConfirmar,
        )
    }
}

@Composable
private fun HojaPasar(
    state: CotizacionDetalleUiState,
    onCerrar: () -> Unit,
    onReintentar: () -> Unit,
    onPasar: (Long, String) -> Unit,
) {
    var elegido by rememberSaveable { mutableStateOf<Long?>(null) }
    var nota by rememberSaveable { mutableStateOf("") }
    val lista = state.companeros
    val enviando = state.enviandoAccion
    HojaDeCotizacion(
        titulo = "Pasar a un compañero",
        texto = "Solo salen quienes pueden cotizar. La cotización sigue siendo de quien la hizo: el folio no cambia.",
        accion = "Pasar",
        puede = elegido != null,
        enviando = enviando,
        error = state.errorAccion,
        onCerrar = onCerrar,
        onAccion = { elegido?.let { onPasar(it, nota) } },
    ) {
        val errorLista = state.errorCompaneros
        when {
            errorLista != null -> NxErrorBlock(errorLista, onRetry = onReintentar)
            lista == null -> NxSkeletonList(itemCount = 3, itemHeight = 48.dp)
            lista.isEmpty() -> Text(
                "No hay nadie más que pueda cotizar ahora mismo.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            else -> Column(Modifier.selectableGroup()) {
                lista.forEach { c ->
                    OpcionDeHoja(CotizacionSeguimientoRules.lineaDeCompanero(c), elegido == c.id, !enviando) { elegido = c.id }
                }
            }
        }
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(CotizacionSeguimientoRules.NOTA_MAXIMA) },
            label = "Nota (opcional)",
            singleLine = false,
            minLines = 2,
            readOnly = enviando,
            imeAction = ImeAction.Default,
        )
    }
}

/** «Pedirle apoyo solo en esta cotización»: para quien no tiene Cotizaciones. Le llega como actividad. */
@Composable
private fun HojaApoyo(
    state: CotizacionDetalleUiState,
    onCerrar: () -> Unit,
    onReintentar: () -> Unit,
    onPedir: (Long, String) -> Unit,
) {
    var elegido by rememberSaveable { mutableStateOf<Long?>(null) }
    var nota by rememberSaveable { mutableStateOf("") }
    val lista = state.asignables
    val enviando = state.enviandoAccion
    HojaDeCotizacion(
        titulo = "Pedirle apoyo solo en esta cotización",
        texto = "Le llega como actividad. Trabaja partidas y precios de esta cotización, sin ver costo ni margen, hasta que la termine.",
        accion = "Pedir apoyo",
        puede = elegido != null,
        enviando = enviando,
        error = state.errorAccion,
        onCerrar = onCerrar,
        onAccion = { elegido?.let { onPedir(it, nota) } },
    ) {
        NxFormTextField(
            value = nota,
            onValueChange = { nota = it.take(CotizacionSeguimientoRules.NOTA_DE_APOYO_MAXIMA) },
            label = "Qué necesitas",
            singleLine = false,
            minLines = 2,
            readOnly = enviando,
            imeAction = ImeAction.Default,
        )
        Text("A quién", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        val errorLista = state.errorAsignables
        when {
            errorLista != null -> NxErrorBlock(errorLista, onRetry = onReintentar)
            lista == null -> NxSkeletonList(itemCount = 3, itemHeight = 48.dp)
            lista.isEmpty() -> Text(
                "No hay nadie a quien le puedas asignar.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            else -> Column(Modifier.selectableGroup()) {
                lista.forEach { p -> OpcionDeHoja(p.nombre.ifBlank { "Sin nombre" }, elegido == p.id, !enviando) { elegido = p.id } }
            }
        }
    }
}
