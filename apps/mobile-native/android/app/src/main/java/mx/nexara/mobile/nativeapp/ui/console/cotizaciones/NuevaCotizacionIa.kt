package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PersonSearch
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.RadioButton
import mx.nexara.mobile.nativeapp.ui.enterprise.Switch
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.common.abrirAjustesDeLaApp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/**
 * Piezas de «Nueva cotización» que el teléfono hace mejor que la computadora: dictar lo que pide el cliente y que la IA arme las partidas con los
 * precios de lo ya cotizado (`cotizaciones/interpretar`), y las condiciones (margen, anticipo, vigencia, IVA) a la mano. Todo sin estado propio: lo
 * pintan igual la app y las capturas de la JVM.
 */

@Composable
private fun tinta(clave: String) = ModulosRules.tintaDe(clave, NxTheme.colors.isDark)

/**
 * «Cotizar con IA»: un campo para escribir o dictar y un botón. El micrófono graba con un toque y se detiene con otro (manos libres: en sitio se usa
 * con una mano); al detener se transcribe y se cotiza solo. Mientras trabaja se dice en qué va; el campo y los botones se apagan.
 */
@Composable
internal fun SeccionCotizarIa(
    ia: CotizarIaState,
    habilitada: Boolean,
    hayPartidas: Boolean,
    onTexto: (String) -> Unit,
    onMicrofono: () -> Unit,
    onCancelarGrabacion: () -> Unit,
    onCotizar: () -> Unit,
    onReintentarAudio: () -> Unit = {},
) {
    val c = NxTheme.colors
    val context = LocalContext.current
    val grabando = ia.fase == FaseIa.GRABANDO
    val trabajando = ia.fase == FaseIa.TRANSCRIBIENDO || ia.fase == FaseIa.PENSANDO
    NxGrupo(
        titulo = "Dime qué cotizar",
        pie = if (hayPartidas) "Lo que agregue se suma a las partidas que ya tienes." else "Toma los precios de lo que tu empresa ya cotizó. Nada se guarda hasta que tú lo decidas.",
    ) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (grabando) {
                Grabando(ms = ia.msGrabados, onTerminar = onMicrofono, onCancelar = onCancelarGrabacion)
            } else {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = ia.texto,
                        onValueChange = onTexto,
                        enabled = habilitada && !trabajando,
                        modifier = Modifier.weight(1f).heightIn(min = 96.dp),
                        placeholder = { Text("Ej.: 6 cámaras bala 4 MP, NVR de 8 canales y 300 m de cable para Bodega Norte", color = c.muted) },
                        textStyle = MaterialTheme.typography.bodyLarge,
                        shape = NxShapes.Field,
                        keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                        colors = OutlinedTextFieldDefaults.colors(
                            focusedBorderColor = c.brand,
                            unfocusedBorderColor = c.border,
                            focusedContainerColor = c.card,
                            unfocusedContainerColor = c.card,
                        ),
                    )
                    BotonMicrofono(habilitado = habilitada && !trabajando, onClick = onMicrofono)
                }
            }
            if (trabajando) {
                Row(
                    Modifier.fillMaxWidth().semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite },
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = c.brand)
                    Text(
                        if (ia.fase == FaseIa.TRANSCRIBIENDO) "Pasando tu voz a texto…" else "Armando la propuesta con tus precios…",
                        style = MaterialTheme.typography.bodyMedium,
                        color = c.fg2,
                    )
                }
            }
            ia.error?.let {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
                when {
                    ia.sinMicrofono -> TextButton(onClick = { abrirAjustesDeLaApp(context) }, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Abrir Ajustes") }
                    ia.audioPendiente -> TextButton(onClick = onReintentarAudio, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Mandar el audio otra vez") }
                }
            }
            if (!grabando) {
                NxPrimaryButton(
                    text = "Cotizar con IA",
                    onClick = onCotizar,
                    enabled = habilitada && !trabajando && NuevaCotizacionRules.textoParaCotizar(ia.texto) != null,
                    loading = ia.fase == FaseIa.PENSANDO,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                )
            }
        }
    }
}

/** El micrófono: 56 de lado, relleno de marca, para encontrarlo sin buscar. */
@Composable
private fun BotonMicrofono(habilitado: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    Box(
        Modifier.size(56.dp).clip(CircleShape).background(if (habilitado) c.brand else c.sunken),
        contentAlignment = Alignment.Center,
    ) {
        IconButton(onClick = onClick, enabled = habilitado, modifier = Modifier.size(56.dp)) {
            Icon(Icons.Filled.Mic, contentDescription = "Dictar la cotización", tint = if (habilitado) Color.White else c.muted)
        }
    }
}

/** Grabando: punto que late, el tiempo, «Terminar» (cotiza) y «Cancelar» (tira el audio). */
@Composable
private fun Grabando(ms: Long, onTerminar: () -> Unit, onCancelar: () -> Unit) {
    val c = NxTheme.colors
    val latido = rememberInfiniteTransition(label = "latido")
    val a by latido.animateFloat(initialValue = 1f, targetValue = 0.35f, animationSpec = infiniteRepeatable(tween(700), RepeatMode.Reverse), label = "a")
    val seg = (ms / 1000L).coerceAtLeast(0L)
    val tiempo = "%d:%02d".format(seg / 60, seg % 60)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(
            Modifier.fillMaxWidth().semantics(mergeDescendants = true) { contentDescription = "Escuchando, $tiempo" },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Box(Modifier.size(12.dp).alpha(a).clip(CircleShape).background(c.danger))
            Text("Escuchando… di cantidades, equipos y para quién es", style = MaterialTheme.typography.bodyMedium, color = c.fg, modifier = Modifier.weight(1f))
            Text(tiempo, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = c.fg)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            TextButton(onClick = onCancelar, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) { Text("Cancelar", color = c.fg2) }
            Spacer(Modifier.weight(1f))
            NxPrimaryButton(
                text = "Terminar y cotizar",
                onClick = onTerminar,
                modifier = Modifier.heightIn(min = 52.dp),
                icon = Icons.Filled.Stop,
            )
        }
    }
}

/**
 * Lo que dejó la última propuesta, en un solo bloque: cuántas partidas entraron, si el cliente hay que confirmarlo o darlo de alta, lo que suele ir con
 * eso (se agrega con un toque) y los avisos de la API. Se cierra con «Entendido».
 */
@Composable
internal fun ResultadoIa(
    ia: CotizarIaState,
    porRevisar: Int,
    onConfirmarCliente: (Cliente?) -> Unit,
    onDarDeAlta: ((String) -> Unit)?,
    onComplemento: (PartidaPropuestaDto) -> Unit,
    onCerrar: () -> Unit,
) {
    val hay = ia.agregadas > 0 || ia.confirmarCliente != null || ia.clienteNuevo != null || ia.complementos.isNotEmpty() || ia.avisos.isNotEmpty() || ia.parecida != null
    if (!hay) return
    val c = NxTheme.colors
    NxGrupo(color = c.brandSoft) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = c.brandText, modifier = Modifier.size(20.dp))
                Text(
                    when {
                        ia.agregadas == 1 -> "Se agregó 1 partida"
                        ia.agregadas > 1 -> "Se agregaron ${ia.agregadas} partidas"
                        else -> "Propuesta lista"
                    } + if (porRevisar > 0) " · revisa ${if (porRevisar == 1) "la marcada" else "las $porRevisar marcadas"}" else "",
                    style = MaterialTheme.typography.titleSmall,
                    color = c.fg,
                    modifier = Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                )
            }
            ia.confirmarCliente?.let { p ->
                Text("¿Para cuál cliente es${if (p.dicho.isNotBlank()) " «${p.dicho}»" else ""}?", style = MaterialTheme.typography.bodyMedium, color = c.fg2)
                NxGrupo(color = c.card) {
                    Column(Modifier.selectableGroup()) {
                        p.opciones.forEachIndexed { i, op ->
                            NxFila(
                                principal = op.nombre,
                                inicio = { NxMosaico(tinta(ModulosRules.CLAVE_CLIENTES), Icons.Outlined.PersonSearch, lado = 36.dp) },
                                onClick = { onConfirmarCliente(op) },
                                separador = true,
                            )
                        }
                        if (p.dicho.length >= 2) {
                            NxFila(
                                principal = "Ninguno: usar «${p.dicho}»",
                                secundario = "Sin dar de alta; se liga a un cliente antes de enviarla",
                                onClick = { onConfirmarCliente(null) },
                                separador = false,
                            )
                        }
                    }
                }
            }
            ia.clienteNuevo?.let { nombre ->
                if (onDarDeAlta != null) {
                    NxGrupo(color = c.card) {
                        NxFila(
                            principal = "«$nombre» no está en tu padrón",
                            secundario = "Dalo de alta para poder enviarle la cotización",
                            inicio = { NxMosaico(tinta(ModulosRules.CLAVE_CLIENTES), Icons.Outlined.PersonAdd, lado = 36.dp) },
                            fin = { Text("Dar de alta", style = MaterialTheme.typography.labelLarge, color = c.brandText) },
                            flecha = false,
                            onClick = { onDarDeAlta(nombre) },
                            separador = false,
                        )
                    }
                }
            }
            if (ia.complementos.isNotEmpty()) {
                Text("Suele ir con esto", style = MaterialTheme.typography.labelLarge, color = c.fg2)
                NxGrupo(color = c.card) {
                    ia.complementos.forEachIndexed { i, p ->
                        val precio = NuevaCotizacionRules.centavosDe(p.unitPrice)
                        NxFila(
                            principal = (p.name ?: p.pedido).orEmpty(),
                            secundario = listOfNotNull(p.brand, p.model).joinToString(" ").ifBlank { null },
                            inicio = { NxMosaico(tinta(CoreExtraModule.COTIZACIONES.key), Icons.Filled.Add, lado = 36.dp) },
                            fin = { if (precio != null && precio > 0) Text(Dinero.pesos(precio), style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), color = c.fg) },
                            flecha = false,
                            onClick = { onComplemento(p) },
                            separador = i < ia.complementos.lastIndex,
                            maxLineasSecundario = 1,
                        )
                    }
                }
            }
            ia.parecida?.let {
                Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(Icons.Outlined.History, contentDescription = null, tint = c.fg2, modifier = Modifier.size(18.dp).padding(top = 2.dp))
                    Text(it, style = MaterialTheme.typography.bodySmall, color = c.fg2)
                }
            }
            ia.avisos.forEach { Text("• $it", style = MaterialTheme.typography.bodySmall, color = c.fg2) }
            if (ia.confirmarCliente == null) {
                TextButton(onClick = onCerrar, modifier = Modifier.align(Alignment.End).heightIn(min = NxMedidas.Tactil)) {
                    Text("Entendido", color = c.brandText)
                }
            }
        }
    }
}

/** Qué condición se está editando en la hoja corta. */
internal enum class Condicion(val titulo: String, val etiqueta: String) {
    MARGEN("Margen general", "Margen (%)"),
    ANTICIPO("Anticipo", "Anticipo (%)"),
    VIGENCIA("Vigencia", "Días de vigencia"),
    TIPO_CAMBIO("Tipo de cambio", "Nota para el cliente"),
}

/**
 * Condiciones de la cotización: margen, anticipo, vigencia e IVA, con las de la empresa por omisión y editables aquí (antes había que ir a la computadora).
 * Abajo, dónde se aplica el margen. El total lo sigue calculando el servidor con lo que se elija.
 */
@Composable
internal fun SeccionCondiciones(
    s: NuevaCotizacionUiState,
    onEditar: (Condicion) -> Unit,
    onIva: (Boolean) -> Unit,
    onDolares: (Boolean) -> Unit,
    onModo: (MargenModo) -> Unit,
    onRestablecer: () -> Unit,
) {
    val c = NxTheme.colors
    val cond = NuevaCotizacionRules.condiciones(s.borrador, s.valores)
    val habilitado = !s.guardando && s.creadaId == null
    val cambiadas = NuevaCotizacionRules.condicionesCambiadas(s.borrador, s.valores)
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxGrupo(
            titulo = "Condiciones",
            pie = if (cambiadas || s.editando) null else "Las de tu empresa. Tócalas para cambiarlas solo en esta cotización.",
        ) {
            FilaCondicion("Margen general", "${NuevaCotizacionRules.porcentaje(cond.margenPct)} %", s.borrador.margenPct != null, habilitado) { onEditar(Condicion.MARGEN) }
            FilaCondicion("Anticipo", "${cond.anticipoPct} %", s.borrador.anticipoPct != null, habilitado) { onEditar(Condicion.ANTICIPO) }
            FilaCondicion("Vigencia", NuevaCotizacionRules.textoDias(cond.vigenciaDias), s.borrador.vigenciaDias != null, habilitado) { onEditar(Condicion.VIGENCIA) }
            NxFila(
                principal = "Precios con IVA (${cond.ivaPct} %)",
                secundario = if (cond.conIva) "El total incluye el IVA" else "Sin IVA: el total va sin impuesto",
                fin = { Switch(checked = cond.conIva, onCheckedChange = null, enabled = habilitado) },
                flecha = false,
                modifier = Modifier.toggleable(value = cond.conIva, enabled = habilitado, role = Role.Switch, onValueChange = onIva),
            )
            val dolares = cond.moneda == NuevaCotizacionRules.DOLARES
            NxFila(
                principal = "Cotizar en dólares (USD)",
                secundario = NuevaCotizacionRules.textoDolares(s.borrador, s.valores),
                fin = { Switch(checked = dolares, onCheckedChange = null, enabled = habilitado) },
                flecha = false,
                separador = dolares,
                modifier = Modifier.toggleable(value = dolares, enabled = habilitado, role = Role.Switch, onValueChange = onDolares),
            )
            if (dolares) {
                NxFila(
                    principal = Condicion.TIPO_CAMBIO.titulo,
                    secundario = NuevaCotizacionRules.tipoCambio(s.borrador).ifEmpty { "Anota cuál aplica al pagar" },
                    flecha = habilitado,
                    onClick = if (habilitado) ({ onEditar(Condicion.TIPO_CAMBIO) }) else null,
                    separador = false,
                )
            }
        }
        if (cambiadas && habilitado) {
            TextButton(onClick = onRestablecer, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text(if (s.editando) "Volver a las que tenía" else "Volver a las condiciones de la empresa", color = c.brandText)
            }
        }
        SeccionMargenModo(s, onModo)
    }
}

@Composable
private fun FilaCondicion(nombre: String, valor: String, cambiada: Boolean, habilitado: Boolean, onClick: () -> Unit) {
    val c = NxTheme.colors
    NxFila(
        principal = nombre,
        secundario = if (cambiada) "Cambiado en esta cotización" else null,
        fin = {
            Text(
                valor,
                style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                color = if (cambiada) c.brandText else c.fg,
                maxLines = 1,
            )
        },
        flecha = habilitado,
        onClick = if (habilitado) onClick else null,
        maxLineasSecundario = 1,
    )
}

/**
 * Dónde se aplica el margen: las dos opciones a la vista, una sola elegida. Es una lista de radios y no un segmentado: los textos son largos. El total es el
 * mismo en las dos; cambia el desglose. Ya guardada, no se cambia.
 */
@Composable
private fun SeccionMargenModo(s: NuevaCotizacionUiState, onElegir: (MargenModo) -> Unit) {
    val actual = NuevaCotizacionRules.modoDe(s.borrador, s.valores)
    val habilitado = !s.guardando && s.creadaId == null
    NxGrupo(pie = "El total es el mismo en las dos opciones; cambia cómo se desglosa.") {
        Column(Modifier.selectableGroup()) {
            MargenModo.entries.forEachIndexed { i, modo ->
                val elegida = modo == actual
                NxFila(
                    principal = modo.etiqueta,
                    secundario = modo.explicacion,
                    inicio = { RadioButton(selected = elegida, onClick = null, enabled = habilitado) },
                    flecha = false,
                    separador = i < MargenModo.entries.lastIndex,
                    sangriaSeparador = 56.dp,
                    modifier = Modifier.selectable(selected = elegida, enabled = habilitado, role = Role.RadioButton, onClick = { onElegir(modo) }),
                )
            }
        }
    }
}

/** El campo de una condición, con su validación en palabras. */
@Composable
internal fun CondicionContenido(cual: Condicion, texto: String, onTexto: (String) -> Unit, intentado: Boolean, empresa: String, editando: Boolean = false) {
    val valido = when (cual) {
        Condicion.MARGEN -> NuevaCotizacionRules.margenDe(texto) != null
        Condicion.ANTICIPO -> NuevaCotizacionRules.anticipoDe(texto) != null
        Condicion.VIGENCIA -> NuevaCotizacionRules.vigenciaDe(texto) != null
        Condicion.TIPO_CAMBIO -> true
    }
    Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (cual == Condicion.TIPO_CAMBIO) {
            NxFormTextField(value = texto, onValueChange = { onTexto(it.take(NuevaCotizacionRules.MAX_TIPO_CAMBIO)) }, label = cual.etiqueta, imeAction = ImeAction.Done)
            Text("Sale en el PDF. Por ejemplo: tipo de cambio DOF del día de pago.", style = MaterialTheme.typography.bodySmall, color = NxTheme.colors.muted)
            return@Column
        }
        NxFormTextField(
            value = texto,
            onValueChange = { nuevo -> onTexto(nuevo.filter { it.isDigit() || it == '.' || it == ',' || (cual == Condicion.MARGEN && it == '-') }.take(7)) },
            label = cual.etiqueta,
            error = if (intentado && !valido) when (cual) {
                Condicion.MARGEN -> "Entre −50 y 300 %"
                Condicion.ANTICIPO -> "Entre 0 y 100 %"
                Condicion.VIGENCIA -> "Entre 1 y 365 días"
                Condicion.TIPO_CAMBIO -> null
            } else null,
            keyboardType = if (cual == Condicion.MARGEN) KeyboardType.Decimal else KeyboardType.Number,
            imeAction = ImeAction.Done,
        )
        Text(if (editando) "La que tiene ahora: $empresa" else "La de tu empresa: $empresa", style = MaterialTheme.typography.bodySmall, color = NxTheme.colors.muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}
