package mx.nexara.mobile.nativeapp.ui.console.viaticos

import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import mx.nexara.mobile.nativeapp.data.api.ViaticoDto
import mx.nexara.mobile.nativeapp.data.api.ViaticoLiquidacionDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusLabels
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.fg

/**
 * Piezas compartidas de Viáticos: el campo de importe y el vocabulario de
 * estados. Viven aparte porque las usan las cuatro pantallas del módulo.
 */

/** Alto mínimo de cualquier cosa que se toque: guantes y sol de mediodía. */
val AlturaToque = 48.dp

/**
 * Campo de importe: teclado numérico, moneda agrupada mientras se escribe y
 * cifra grande.
 *
 * [valor] es el texto **crudo** —dígitos y a lo sumo un punto—, que es lo que
 * se guarda y lo que [Dinero.parsearCentavos] entiende. El formato con comas
 * solo se pinta; el cursor se mantiene donde la persona lo dejó gracias al
 * mapa de posiciones de [MoneyVisualTransformation].
 *
 * Nunca se guarda el texto ya formateado: eso obligaría a limpiarlo en cada
 * lectura y bastaría un descuido para que una coma acabara en la petición.
 */
@Composable
fun CampoImporte(
    valor: String,
    onValorChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier.fillMaxWidth(),
    error: String? = null,
    ayuda: String? = null,
    enabled: Boolean = true,
    imeAction: ImeAction = ImeAction.Next,
    onImeAction: (() -> Unit)? = null,
) {
    val focusManager = LocalFocusManager.current
    OutlinedTextField(
        value = valor,
        onValueChange = { nuevo -> onValorChange(Dinero.sanitizarEntrada(nuevo)) },
        label = { Text(label) },
        leadingIcon = {
            Text(
                "$",
                style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.SemiBold),
                color = NxColors.Muted,
            )
        },
        modifier = modifier.heightIn(min = 64.dp),
        enabled = enabled,
        singleLine = true,
        isError = error != null,
        textStyle = MaterialTheme.typography.headlineSmall.copy(
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.End,
        ),
        visualTransformation = MoneyVisualTransformation,
        // El foco es el de la marca en todos los campos: con el tema del módulo salía morado.
        colors = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
            focusedBorderColor = NxColors.Brand,
            focusedLabelColor = NxColors.Brand,
            cursorColor = NxColors.Brand,
        ),
        supportingText = when {
            error != null -> {
                { Text(error, color = MaterialTheme.colorScheme.error) }
            }
            !ayuda.isNullOrBlank() -> {
                { Text(ayuda) }
            }
            else -> null
        },
        // Teclado de números con punto: nadie escribe letras en un importe.
        keyboardOptions = KeyboardOptions(
            keyboardType = KeyboardType.Decimal,
            imeAction = imeAction,
        ),
        keyboardActions = KeyboardActions(
            onNext = { onImeAction?.invoke() ?: focusManager.moveFocus(FocusDirection.Down) },
            onDone = { onImeAction?.invoke() ?: focusManager.clearFocus() },
        ),
    )
}

/**
 * Agrupa millares sin mover el cursor.
 *
 * Se construye el texto visible y, a la vez, un mapa posición-original →
 * posición-visible. Calcular las comas «a ojo» con aritmética de offsets es de
 * donde salen los saltos de cursor al editar en medio de la cifra; el mapa no
 * puede equivocarse porque se llena mientras se formatea.
 */
object MoneyVisualTransformation : VisualTransformation {
    override fun filter(text: AnnotatedString): TransformedText {
        val crudo = text.text
        val punto = crudo.indexOf('.')
        val enteros = if (punto < 0) crudo else crudo.substring(0, punto)

        val visible = StringBuilder(crudo.length + 4)
        val mapa = IntArray(crudo.length + 1)

        enteros.forEachIndexed { i, c ->
            if (i > 0 && (enteros.length - i) % 3 == 0) visible.append(',')
            mapa[i] = visible.length
            visible.append(c)
        }
        for (i in enteros.length until crudo.length) {
            mapa[i] = visible.length
            visible.append(crudo[i])
        }
        mapa[crudo.length] = visible.length

        val offsets = object : OffsetMapping {
            override fun originalToTransformed(offset: Int): Int =
                mapa[offset.coerceIn(0, crudo.length)]

            override fun transformedToOriginal(offset: Int): Int {
                // La posición original cuya marca visible queda más cerca; en
                // empate gana la mayor, que es hacia donde avanza al escribir.
                var mejor = 0
                var distancia = Int.MAX_VALUE
                for (i in mapa.indices) {
                    val d = abs(mapa[i] - offset)
                    if (d <= distancia) {
                        distancia = d
                        mejor = i
                    }
                }
                return mejor
            }
        }
        return TransformedText(AnnotatedString(visible.toString()), offsets)
    }
}

/** Color del estado del viático, igual que en la web. */
fun tonoEstatus(estatus: String?): NxTone = when (estatus?.trim()?.lowercase()) {
    "aprobado" -> NxTone.Success
    "pagado" -> NxTone.Brand
    "rechazado" -> NxTone.Danger
    "pendiente" -> NxTone.Warning
    else -> NxTone.Neutral
}

/** Categorías que acepta el servidor (`VIATIC_CATEGORIES`), con su nombre en pantalla. */
val CATEGORIAS_VIATICO: List<Pair<String, String>> = listOf(
    "COMBUSTIBLE" to "Gasolina",
    "CASETA" to "Casetas",
    "ALIMENTACION" to "Comidas",
    "HOSPEDAJE" to "Hospedaje",
    "TRANSPORTE" to "Transporte",
    "HERRAMIENTA" to "Herramienta y material",
    "OTROS" to "Otro",
)

fun etiquetaCategoria(categoria: String?): String {
    val clave = categoria?.trim()?.uppercase().orEmpty()
    return CATEGORIAS_VIATICO.firstOrNull { it.first == clave }?.second
        ?: clave.lowercase().replaceFirstChar { it.uppercase() }.ifBlank { "Viático" }
}

/**
 * Lo que aún falta comprobar sin contar los tickets en revisión (centavos), y cuánto hay en revisión.
 * Antonio (21-12-2026) subió sus tickets y el saldo no bajaba: bajan hasta que la gestora los aprueba, así que lo
 * subido se enseña aparte para que no parezca un adeudo.
 */
internal fun faltaYEnRevision(liquidacion: ViaticoLiquidacionDto): Pair<Long, Long> {
    val estado = liquidacion.estado?.trim()?.uppercase()
    val falta = when (estado) {
        "SIN_COMPROBAR" -> Dinero.deApi(liquidacion.entregado)
        "POR_DEVOLVER" -> abs(Dinero.deApi(liquidacion.saldo))
        else -> 0L
    }
    return falta to Dinero.deApi(liquidacion.enRevision).coerceAtLeast(0L)
}

/** Un viático de antes: su foto suelta espera que administración la revise. No hay nada más que subir. */
internal fun fotoEnRevision(liquidacion: ViaticoLiquidacionDto?): Boolean =
    liquidacion?.comprobacion == "EN_REVISION" && (liquidacion.ticketsEnRevision ?: 0) == 0

/** Qué falta por hacer con este viático, en una línea. */
fun resumenLiquidacion(liquidacion: ViaticoLiquidacionDto?): Pair<String, NxTone>? {
    val estado = liquidacion?.estado?.trim()?.uppercase() ?: return null
    val saldo = Dinero.deApi(liquidacion.saldo)
    val (falta, enRevision) = faltaYEnRevision(liquidacion)
    if (fotoEnRevision(liquidacion)) return "Foto en revisión" to NxTone.Info
    if (falta > 0 && enRevision > 0) {
        return if (enRevision >= falta) {
            "Tickets en revisión" to NxTone.Info
        } else {
            "Falta comprobar ${Dinero.pesos(falta - enRevision)}" to NxTone.Warning
        }
    }
    return when (estado) {
        "SIN_COMPROBAR" -> "Falta comprobar" to NxTone.Warning
        "CUADRADO" -> "Cuadrado" to NxTone.Success
        "POR_DEVOLVER" -> "Falta comprobar ${Dinero.pesos(abs(saldo))}" to NxTone.Warning
        "POR_REEMBOLSAR" -> "Te deben ${Dinero.pesos(abs(saldo))}" to NxTone.Brand
        else -> null
    }
}

/** El texto largo de qué significa el saldo, para el detalle, con los tickets que no suman por repetir el importe de otro. */
fun explicacionLiquidacion(liquidacion: ViaticoLiquidacionDto?): String? {
    val base = explicacionDelSaldo(liquidacion) ?: return null
    val n = liquidacion?.ticketsSinConfirmar ?: 0
    return base + when {
        n <= 0 -> ""
        n == 1 -> " Hay otro ticket que parece repetido y no se suma hasta confirmar si es otro gasto."
        else -> " Hay otros $n tickets que parecen repetidos y no se suman hasta confirmar si son otros gastos."
    }
}

private fun explicacionDelSaldo(liquidacion: ViaticoLiquidacionDto?): String? {
    val estado = liquidacion?.estado?.trim()?.uppercase() ?: return null
    val saldo = abs(Dinero.deApi(liquidacion.saldo))
    val (falta, enRevision) = faltaYEnRevision(liquidacion)
    if (fotoEnRevision(liquidacion)) return "La foto del gasto espera la revisión de administración."
    if (falta > 0 && enRevision > 0) {
        val n = liquidacion.ticketsEnRevision ?: 0
        val cuales = if (n == 1) "1 ticket" else if (n > 1) "$n tickets" else "Tus tickets"
        val espera = if (n == 1) "espera" else "esperan"
        val inicio = "$cuales por ${Dinero.pesos(enRevision)} $espera la revisión de administración. "
        return if (enRevision >= falta) {
            val deMas = enRevision - falta
            // Lo que pasa de lo entregado se dice aquí: antes solo lo veía quien subía los tickets.
            val aviso = when {
                deMas <= 0 -> ""
                n > 1 -> " Suman ${Dinero.pesos(deMas)} más que lo entregado: revisa que ninguno esté repetido."
                else -> " Suman ${Dinero.pesos(deMas)} más que lo entregado."
            }
            inicio + "Con ellos el anticipo queda comprobado: el saldo se actualiza en cuanto se aprueben." + aviso
        } else {
            inicio + "Aun con ellos faltarían ${Dinero.pesos(falta - enRevision)} por comprobar: sube los que te falten con «Comprobar con tickets»."
        }
    }
    return when (estado) {
        "SIN_COMPROBAR" -> "Todavía no hay tickets de este anticipo."
        "CUADRADO" -> "Los tickets cuadran con lo entregado y no hay nada pendiente."
        "POR_DEVOLVER" -> "Quedan ${Dinero.pesos(saldo)} sin comprobar: sube más tickets con «Comprobar con tickets» o, si ya no vas a gastar, devuélvelos."
        "POR_REEMBOLSAR" -> "Gastaste ${Dinero.pesos(saldo)} de más: la empresa te los debe."
        else -> null
    }
}

/** Un importe por renglón en el teléfono; donde cabe (el panel de la tableta), los dos lado a lado. */
@Composable
fun ParDeImportes(
    izquierdaLabel: String,
    izquierdaCentavos: Long,
    derechaLabel: String,
    derechaCentavos: Long?,
    derechaTono: NxTone = NxTone.Neutral,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.fillMaxWidth()) {
        // Como en iPhone, a dos columnas; una sobre otra solo con la letra muy grande.
        if (maxWidth >= 280.dp * androidx.compose.ui.platform.LocalDensity.current.fontScale) {
            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Importe(izquierdaLabel, izquierdaCentavos, NxTone.Neutral, Modifier.weight(1f))
                Importe(derechaLabel, derechaCentavos, derechaTono, Modifier.weight(1f))
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Importe(izquierdaLabel, izquierdaCentavos, NxTone.Neutral, Modifier.fillMaxWidth())
                Importe(derechaLabel, derechaCentavos, derechaTono, Modifier.fillMaxWidth())
            }
        }
    }
}

/** Un importe con su etiqueta. `null` se lee «—»: no es cero, es que no lo hay. */
@Composable
fun Importe(
    label: String,
    centavos: Long?,
    tono: NxTone = NxTone.Neutral,
    modifier: Modifier = Modifier,
) {
    val texto = centavos?.let { Dinero.pesos(it) } ?: "—"
    Column(
        modifier = modifier.clearAndSetSemantics {
            contentDescription = if (centavos == null) "$label: sin dato" else "$label: $texto"
        },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = NxColors.Muted)
        Text(
            texto,
            style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.SemiBold),
            color = if (centavos == null) NxColors.Muted else if (tono == NxTone.Neutral) NxColors.Slate else tono.fg(),
        )
    }
}

/**
 * El único chip de la tarjeta, con las mismas palabras que iPhone: en la lista del equipo, el estado de la bandeja de la web
 * («Te toca a ti», «Lo aprueba Dirección»…); en lo propio, en qué va su dinero.
 */
fun estadoDeTarjeta(v: ViaticoDto, enEquipo: Boolean, puedeAutorizar: Boolean): Pair<String, NxTone> {
    if (v.estaRechazado()) return "Rechazado" to NxTone.Danger
    if (enEquipo) {
        if (v.puedeDecidir?.aprobar == true) return "Te toca a ti" to NxTone.Warning
        if (v.estatus == "Pendiente") {
            if (v.puedeDecidir == null && puedeAutorizar) return "Te toca a ti" to NxTone.Warning
            return ViaticoCadenaRules.conQuien(v) to NxTone.Info
        }
        if (v.estatus == "Aprobado_Coordinador") return "Lo aprueba Dirección" to NxTone.Info
        return when (ViaticosBandejaRules.comprobacion(v)) {
            "COMPLETA" -> "Comprobado" to NxTone.Success
            // Quien gastó ya subió todo: falta que administración lo abra y lo apruebe.
            "EN_REVISION" -> "Por revisar" to NxTone.Warning
            // Sin depositar todavía no hay nada que comprobar.
            else -> if (v.estaPagado()) "Falta comprobar" to NxTone.Warning else if (v.estaAprobado()) "Por depositar" to NxTone.Info else (v.estatus?.let { NxStatusLabels.label(it) } ?: "—") to NxTone.Neutral
        }
    }
    if (v.estatus == "Pendiente") return ViaticoCadenaRules.conQuienElMio(v) to NxTone.Warning
    if (!v.estaAprobado() && !v.estaPagado()) return (v.estatus?.let { NxStatusLabels.label(it) } ?: "—") to tonoEstatus(v.estatus)
    val base = if (v.estaPagado()) "Pagado" else "Aprobado"
    val saldo = Dinero.pesos(abs(Dinero.deApi(v.liquidacion?.saldo)))
    // Ya subió todo: no le falta comprobar, falta que administración lo revise (22-12-2026).
    if (v.liquidacion?.estado != null && v.liquidacion.comprobacion == "EN_REVISION") return "$base · en revisión" to NxTone.Info
    return when (v.liquidacion?.estado?.trim()?.uppercase()) {
        "SIN_COMPROBAR" -> if (v.estaPagado()) "$base · falta comprobar" to NxTone.Warning else "$base · por depositar" to NxTone.Info
        "CUADRADO" -> "Comprobado" to NxTone.Success
        "POR_DEVOLVER" -> "Falta comprobar $saldo" to NxTone.Warning
        "POR_REEMBOLSAR" -> "Por reembolsar $saldo" to NxTone.Brand
        else -> base to if (v.estaPagado()) NxTone.Brand else NxTone.Success
    }
}

/** Lo que el renglón «en qué va» no dice ya: «Por aprobar» con «Pendiente» abajo, o «Por comprobar» con «Falta comprobar», era lo mismo dos veces. */
@Composable
fun ChipsDeViatico(viatico: ViaticoDto) {
    val cerrado = PasosViaticosRules.de(viatico).first() == PasosViaticosRules.Paso.CERRADO
    val liquidacion = resumenLiquidacion(viatico.liquidacion)
        ?.takeIf { it.first !in PasosViaticosRules.YA_LO_DICE_EL_PASO }
        ?.takeIf { viatico.estaPagado() || viatico.liquidacion?.estado?.trim()?.uppercase() != "SIN_COMPROBAR" }
    if (!cerrado && liquidacion == null && viatico.repartos.isNullOrEmpty()) return
    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (cerrado) NxStatusChip(viatico.estatus?.let { NxStatusLabels.label(it) } ?: "—", tonoEstatus(viatico.estatus))
        liquidacion?.let { (texto, tono) ->
            NxStatusChip(texto, tono)
        }
        if (!viatico.repartos.isNullOrEmpty()) {
            NxStatusChip("Repartido en ${viatico.repartos.size}", NxTone.Info)
        }
    }
}
