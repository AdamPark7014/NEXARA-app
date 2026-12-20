package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta

/**
 * «Lo que me toca decidir» en la bandeja de Aprobaciones (Adam, 20-12-2026): gastos, préstamos de vehículo, herramientas y
 * cotizaciones por revisar, cada uno con lo necesario para decidir sin salir de aquí. Lo que se enseña y a qué ruta va cada
 * decisión vive en [DecisionesRules] (se prueba sin Android).
 *
 *  · Cada fila dice qué es y «persona · $monto · detalle» antes de los botones.
 *  · **Un toque aprueba** («Autorizar» en gastos, «Aprobar» en vehículos y herramientas); **«Rechazar» abre una hoja** que pide el
 *    motivo (mínimo 5 letras). «Rechazar» va a la izquierda y con contorno: la única llena es la que se vino a hacer.
 *  · Lo que no se aprueba aquí dice por qué (`motivoNo`); las cotizaciones solo se abren con «Revisar».
 *  · Solo en línea: sin señal los botones se apagan y una cinta lo dice. Con una decisión en camino se apagan todos (doble toque).
 */

/** Alto de los botones de decisión: 52 dp, como los del resto de la pantalla (se pulsa caminando). */
private val ALTO_BOTON_DECISION = 52.dp

/** Las filas de «Lo que me toca decidir», dentro de la lista de la pantalla. No pinta nada si no hay grupos ni error. */
internal fun LazyListScope.seccionDecisiones(
    grupos: List<DecisionesRules.Grupo>,
    errorDeLectura: String?,
    decidiendo: String?,
    hayDecisionEnCamino: Boolean,
    enLinea: Boolean,
    puedeAbrirCotizacion: Boolean,
    onReintentar: () -> Unit,
    onAprobar: (DecisionesRules.Elemento) -> Unit,
    onRechazar: (DecisionesRules.Elemento) -> Unit,
    onRevisar: (DecisionesRules.Elemento) -> Unit,
) {
    if (grupos.isEmpty() && errorDeLectura == null) return

    item(key = "decisiones-titulo") {
        NxSectionTitle(
            title = DecisionesRules.TITULO_SECCION,
            subtitle = if (grupos.isEmpty()) null else DecisionesRules.resumenSeccion(DecisionesRules.total(grupos)),
        )
    }
    if (errorDeLectura != null) {
        item(key = "decisiones-error") { NxErrorBlock(errorDeLectura, onRetry = onReintentar) }
    }
    // Sin señal los botones de decidir se apagan: se dice por qué, arriba y una sola vez.
    if (!enLinea && grupos.any { it.clave.seDecideAqui }) {
        item(key = "decisiones-sin-senal") { CintaSinSenal() }
    }
    grupos.forEach { grupo ->
        item(key = "decisiones-${grupo.clave.clave}") {
            GrupoDeDecisiones(
                grupo = grupo,
                decidiendo = decidiendo,
                bloqueada = !DecisionesRules.puedeDecidir(enLinea, hayDecisionEnCamino),
                puedeAbrirCotizacion = puedeAbrirCotizacion,
                onAprobar = onAprobar,
                onRechazar = onRechazar,
                onRevisar = onRevisar,
            )
        }
    }
}

@Composable
private fun CintaSinSenal() {
    NxCard(color = NxColors.WarningSoft, borderColor = NxColors.WarningText.copy(alpha = 0.35f)) {
        Text(
            DecisionesRules.SIN_CONEXION,
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Slate,
        )
    }
}

@Composable
private fun GrupoDeDecisiones(
    grupo: DecisionesRules.Grupo,
    decidiendo: String?,
    bloqueada: Boolean,
    puedeAbrirCotizacion: Boolean,
    onAprobar: (DecisionesRules.Elemento) -> Unit,
    onRechazar: (DecisionesRules.Elemento) -> Unit,
    onRevisar: (DecisionesRules.Elemento) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            "${grupo.titulo} · ${grupo.cantidad}",
            style = MaterialTheme.typography.labelLarge,
            color = NxColors.Fg2,
            modifier = Modifier.padding(horizontal = 4.dp),
        )
        NxGrupo(pie = DecisionesRules.resumen(grupo).plus(faltantes(grupo))) {
            grupo.elementos.forEachIndexed { i, elemento ->
                FilaDeDecision(
                    elemento = elemento,
                    separador = i < grupo.elementos.lastIndex,
                    botones = DecisionesRules.botones(elemento, puedeAbrirCotizacion),
                    enCamino = decidiendo == elemento.llave,
                    bloqueada = bloqueada,
                    onAprobar = { onAprobar(elemento) },
                    onRechazar = { onRechazar(elemento) },
                    onRevisar = { onRevisar(elemento) },
                )
            }
        }
    }
}

/** La API manda las 20 más viejas de cada grupo: si hay más, se dice y aparecen al decidir estas. */
private fun faltantes(grupo: DecisionesRules.Grupo): String {
    val faltan = grupo.cantidad - grupo.elementos.size
    return if (faltan > 0) " Se muestran las más viejas; ${if (faltan == 1) "falta 1" else "faltan $faltan"}, y aparecen al decidir estas." else ""
}

@Composable
private fun FilaDeDecision(
    elemento: DecisionesRules.Elemento,
    separador: Boolean,
    botones: DecisionesRules.Botones,
    enCamino: Boolean,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
    onRevisar: () -> Unit,
) {
    val oscuro = NxTheme.colors.isDark
    val (tinta, icono) = remember(elemento.clave, oscuro) { tintaEIconoDeDecision(elemento.clave, oscuro) }
    // La línea de siempre y, si no se puede aprobar aquí, su motivo en texto secundario.
    val secundario = listOfNotNull(
        DecisionesRules.linea(elemento).takeIf { it.isNotBlank() },
        DecisionesRules.motivoNoSeDecide(elemento),
    ).joinToString("\n")
    NxFila(
        principal = elemento.titulo,
        secundario = secundario,
        inicio = { NxMosaico(tinta, icono, lado = 40.dp) },
        flecha = false,
        separador = separador,
        maxLineasSecundario = 3,
        extra = if (botones == DecisionesRules.Botones.NINGUNO) {
            null
        } else {
            {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    when (botones) {
                        DecisionesRules.Botones.DECIDIR -> {
                            NxSecondaryButton(
                                text = "Rechazar",
                                onClick = onRechazar,
                                enabled = !bloqueada,
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = ALTO_BOTON_DECISION)
                                    .semantics { contentDescription = "Rechazar ${elemento.titulo}" },
                            )
                            NxPrimaryButton(
                                text = DecisionesRules.textoAccion(elemento.clave),
                                onClick = onAprobar,
                                // La fila en camino conserva su color con el indicador; las demás se apagan.
                                enabled = !bloqueada || enCamino,
                                loading = enCamino,
                                modifier = Modifier
                                    .weight(1f)
                                    .heightIn(min = ALTO_BOTON_DECISION)
                                    .semantics { contentDescription = "${DecisionesRules.textoAccion(elemento.clave)} ${elemento.titulo}" },
                            )
                        }
                        DecisionesRules.Botones.REVISAR -> NxSecondaryButton(
                            text = DecisionesRules.textoAccion(elemento.clave),
                            onClick = onRevisar,
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = ALTO_BOTON_DECISION)
                                .semantics { contentDescription = "Revisar ${elemento.titulo}" },
                        )
                        DecisionesRules.Botones.NINGUNO -> Unit
                    }
                }
            }
        },
    )
}

/** La misma tinta de módulo que el resto de la app: Gastos, Vehículos, Herramientas y Cotizaciones (una cosa, un color). */
private fun tintaEIconoDeDecision(clave: DecisionesRules.Clave, oscuro: Boolean): Pair<NxTinta, ImageVector> = when (clave) {
    DecisionesRules.Clave.GASTOS -> tintaEIconoDe(InicioV2Rules.Clase.GASTO, oscuro)
    DecisionesRules.Clave.VEHICULOS -> ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, oscuro) to IconosModulo.Vehiculos
    DecisionesRules.Clave.HERRAMIENTAS -> ModulosRules.tintaDe(CoreExtraModule.HERRAMIENTAS.key, oscuro) to IconosModulo.Herramientas
    DecisionesRules.Clave.COTIZACIONES -> tintaEIconoDe(InicioV2Rules.Clase.COTIZACION, oscuro)
}

/**
 * «Rechazar» pide el motivo en una hoja (un campo entre los dos botones es lo que hace que se toque el que no era). La hoja se
 * queda abierta mientras el servidor contesta: si dice que no, el motivo escrito no se pierde y se lee su respuesta ahí mismo.
 */
@Composable
internal fun HojaDeRechazoDecision(
    elemento: DecisionesRules.Elemento,
    enviando: Boolean,
    enLinea: Boolean,
    error: String?,
    onConfirmar: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    var motivo by remember(elemento.llave) { mutableStateOf("") }
    val valido = DecisionesRules.motivoValido(motivo)
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Rechazar: ${elemento.titulo}",
        subtitulo = elemento.persona?.let { "$it verá este motivo." } ?: "Quien lo pidió verá este motivo.",
        // Con el teclado abierto, la acción tiene que seguir a la vista.
        abrirCompleta = true,
        etiquetaAccion = "Rechazar",
        onAccion = { onConfirmar(motivo.trim()) },
        accionHabilitada = valido && enLinea && !enviando,
        accionCargando = enviando,
    ) {
        OutlinedTextField(
            value = motivo,
            onValueChange = { motivo = it },
            enabled = !enviando,
            modifier = Modifier.fillMaxWidth(),
            minLines = 2,
            shape = NxShapes.Field,
            label = { Text("Motivo") },
            placeholder = { Text("Ej. falta el comprobante") },
            supportingText = {
                Text(if (valido) "Listo para rechazar." else "Mínimo ${DecisionesRules.MINIMO_MOTIVO} letras.")
            },
        )
        if (!enLinea) {
            Text(DecisionesRules.SIN_CONEXION, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
        }
        error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }
}
