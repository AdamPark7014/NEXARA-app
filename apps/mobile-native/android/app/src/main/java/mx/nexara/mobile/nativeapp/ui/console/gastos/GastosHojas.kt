package mx.nexara.mobile.nativeapp.ui.console.gastos

import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.console.viaticos.VisorDeComprobante
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.console.viaticos.RegresarDecisionRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxTonoDeColor
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.console.historial.HISTORIAL_TIPO_GASTO
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialEntrada
import mx.nexara.mobile.nativeapp.ui.console.historial.HistorialScreen
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material3.ExperimentalMaterial3Api
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.GastoDto
import mx.nexara.mobile.nativeapp.data.api.PagoGastoBody
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.console.util.NxAccionesSolicitudPropia
import mx.nexara.mobile.nativeapp.ui.console.viaticos.AlturaToque
import mx.nexara.mobile.nativeapp.ui.console.viaticos.CampoImporte
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDenseSectionHeader
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxRowDivider
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusDot
import mx.nexara.mobile.nativeapp.ui.enterprise.NxUi
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaInterruptor

/**
 * Las dos hojas de Gastos: la ficha de uno y el alta de otro nuevo.
 *
 * Van en hojas y no en pantallas propias porque ninguna de las dos es un sitio
 * donde uno se quede: se abren, se resuelve una cosa y se cierran volviendo a
 * la lista, que es donde está el contexto. Además así el módulo entero entra
 * por una sola ruta y el botón de atrás del teléfono hace lo obvio.
 *
 * Ninguna dibuja tarjetas por dentro: la hoja ya es una superficie, y meterle
 * recuadros sería la caja dentro de la caja que prohíbe la regla 9.
 */

/**
 * La ficha de un gasto y lo que se puede decidir sobre él.
 *
 * Contesta en este orden: **qué se compró y cuánto**, **en qué va**, **dónde
 * está el papel** y **qué puedo hacer**. El comprobante se enseña aquí mismo,
 * no como un enlace: quien autoriza necesita mirar el ticket antes de decir que
 * sí, y mandarlo al visor del sistema le hace perder la hoja.
 *
 * Los botones de decidir solo aparecen cuando el estado los permite —un gasto
 * ya pagado no se vuelve a autorizar— y cuando la sesión dice que la persona
 * administra contabilidad. Esa comprobación es para no ofrecer lo que va a
 * fallar; la autoridad sigue siendo el 403 del servidor.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaDeGasto(
    gasto: GastoDto,
    puedeDecidir: Boolean,
    enviando: Boolean,
    onAutorizar: (Long) -> Unit,
    onRechazar: (Long, String) -> Unit,
    onMarcarPagado: (Long, PagoGastoBody, ComprobanteAdjunto?) -> Unit,
    onCerrar: () -> Unit,
    /** Solo administradores de la consola leen el historial de un gasto (regla del API). */
    veHistorial: Boolean = false,
    /** Por qué esta persona no puede aprobar ESTE gasto (suyo o de más de $5,000): se esconde «Aprobar». */
    motivoNoAutorizar: String? = null,
    /** Lo capturé yo y sigue pendiente: se ofrece «Editar» y «Cancelar solicitud» (tanda 2 de «funciones que faltan»). */
    puedeCancelarOEditar: Boolean = false,
    onEditar: () -> Unit = {},
    onCancelarSolicitud: () -> Unit = {},
    /** Corrección de contabilidad o dirección (20-12-2026): solo si la API dice `puedeRegresar.regresar`. */
    onRegresar: () -> Unit = {},
    /** Contabilidad quita uno mal capturado y sin pagar. */
    onBorrar: (Long) -> Unit = {},
    /** El «no» del servidor a borrar. */
    errorPropio: String? = null,
) {
    val id = gasto.id
    val estado = GastosRules.estadoDe(gasto)
    val faltaTicket = GastosRules.sinComprobante(gasto)

    // El rechazo pide motivo, y el motivo se teclea aquí mismo: mandar a otra
    // hoja a escribir dos palabras es perder de vista el gasto que se rechaza.
    var pidiendoMotivo by remember { mutableStateOf(false) }
    var motivo by remember { mutableStateOf("") }

    // Opcional: con el comprobante del pago (foto, PDF o imagen) queda en la póliza y en el gasto.
    var comprobante by remember(id) { mutableStateOf<ComprobanteAdjunto?>(null) }

    // Pagar abre su paso: con un solo toque quedaba pagado sin decir cuándo ni con qué.
    var pagando by remember(id) { mutableStateOf(false) }
    var formaPago by remember(id) { mutableStateOf<GastosRules.FormaDePago?>(null) }
    var diaPago by remember(id) { mutableStateOf(GastosRules.diaPermitido("")) }
    var referenciaPago by remember(id) { mutableStateOf("") }

    // Una sola acción fija abajo, la que el estado permite ahora mismo: enseñar una que el servidor va a rechazar es prometer lo que no se puede.
    val decide = puedeDecidir && id != null
    val rechaza = decide && pidiendoMotivo
    val paga = decide && pagando && !pidiendoMotivo && GastosRules.puedePagar(gasto)
    // Mientras se escribe el motivo o el pago, lo demás de la ficha se quita.
    val enPaso = rechaza || paga
    val (etiqueta, accion) = when {
        !decide || id == null -> null to null
        pidiendoMotivo -> "Rechazar" to { onRechazar(id, motivo) }
        GastosRules.puedeAutorizar(gasto) -> if (motivoNoAutorizar == null) "Aprobar" to { onAutorizar(id) } else null to null
        paga -> "Confirmar pago" to {
            formaPago?.let { forma ->
                onMarcarPagado(id, PagoGastoBody(diaPago, forma.name, referenciaPago.trim().ifEmpty { null }), comprobante)
            }
            Unit
        }
        GastosRules.puedePagar(gasto) -> "Marcar pagado" to { pagando = true }
        else -> null to null
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        idEnPanel = id,
        titulo = when {
            rechaza -> "Rechazar gasto"
            paga -> "Registrar el pago"
            else -> "Gasto"
        },
        // «Cancelar» junto a «Aprobar» se leía como cancelar el gasto; solo se cancela lo que se está escribiendo.
        etiquetaCancelar = if (pidiendoMotivo) "Cancelar" else "Cerrar",
        etiquetaAccion = etiqueta,
        onAccion = accion,
        accionHabilitada = (!rechaza || motivo.isNotBlank()) && (!paga || formaPago != null),
        accionCargando = enviando,
        motivoDeshabilitada = if (paga) "Elige con qué se pagó" else "Escribe por qué se rechaza",
        // Fijo abajo: dentro de la ficha quedaba escondido bajo el comprobante.
        etiquetaDestructiva = if (decide && !pidiendoMotivo && GastosRules.puedeAutorizar(gasto)) "Rechazar" else null,
        onDestructiva = { if (!enviando) pidiendoMotivo = true },
        // Lo mío sin revisar se corrige o se retira desde aquí. Fijo abajo: tras el comprobante, «Editar» salía cortado.
        pie = if (puedeCancelarOEditar && id != null && etiqueta == null) {
            {
                NxAccionesSolicitudPropia(
                    puedeEditar = true,
                    puedeCancelar = true,
                    enviando = enviando,
                    onEditar = onEditar,
                    onCancelar = onCancelarSolicitud,
                )
            }
        } else {
            null
        },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                GastosRules.conceptoTexto(gasto),
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    GastosRules.montoTexto(gasto),
                    style = CIFRAS_TABULARES,
                    fontSize = 28.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                )
                NxStatusChip(GastosRules.etiquetaEstado(gasto), nxTonoDeColor(GastosRules.colorEstado(estado)))
            }
        }

        // Al rechazar, el motivo sube junto al importe: el comprobante ya se vio.
        if (!enPaso) Column(Modifier.fillMaxWidth()) {
            DatoDeGasto("Fecha del gasto", GastosRules.fechaLarga(gasto.fechaGasto ?: gasto.fechaSolicitud))
            DatoDeGasto("Categoría", GastosRules.categoriaSiAporta(gasto))
            DatoDeGasto("De quién", GastosRules.solicitanteTexto(gasto))
            gasto.actividad?.takeUnless { GastosRules.esInterna(it.anNumber) }?.let { a ->
                val nombre = listOfNotNull(a.anNumber, a.titulo).filter { it.isNotBlank() }.joinToString(" · ")
                if (nombre.isNotEmpty()) NxRenglonFicha("Actividad", nombre, onClick = LocalAbrirFicha.current.actividad.con(a.id))
            }
            DatoDeGasto("Se repite cada mes", if (gasto.esRecurrente == true) "Sí" else null)
            DatoDeGasto("Se pagó", GastosRules.pagoTexto(gasto))
            DatoDeGasto("Referencia del pago", gasto.referenciaPago)
            DatoDeGasto("Lo pagó", gasto.pagadoPor?.nombre)
            DatoDeGasto(GastosRules.etiquetaDeFolio(gasto), gasto.contabilidadRef?.trim()?.ifEmpty { null })
        }

        if (!enPaso) Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxDenseSectionHeader(
                title = "Comprobante",
                hint = if (faltaTicket) "Para deducirlo hace falta también su factura" else null,
            )
            if (faltaTicket) {
                NxStatusDot(
                    "Este gasto no tiene comprobante",
                    color = GastosRules.colorEstado(GastosRules.Estado.RECHAZADO),
                    fontSize = 13.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 2,
                )
            } else {
                var abierto by remember(gasto.id) { mutableStateOf(false) }
                val ticket = gasto.ticketEvidenciaUrl
                if (abierto && ticket != null) VisorDeComprobante(url = ticket, titulo = "Comprobante", onClose = { abierto = false })
                ProtectedImage(
                    url = gasto.ticketEvidenciaUrl,
                    contentDescription = "Comprobante del gasto",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(240.dp)
                        .clip(RoundedCornerShape(NxUi.RadiusLg))
                        .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Ver en grande") { abierto = true },
                )
            }
        }

        if (paga) {
            PagoDeGasto(
                enviando = enviando,
                forma = formaPago,
                onForma = { formaPago = it },
                dia = diaPago,
                onDia = { diaPago = it },
                referencia = referenciaPago,
                onReferencia = { referenciaPago = it.take(GastosRules.REFERENCIA_MAX) },
                comprobante = comprobante,
                onComprobante = { comprobante = it },
                onVolver = { pagando = false },
            )
        } else if (puedeDecidir && id != null) {
            AccionesDeGasto(
                gasto = gasto,
                enviando = enviando,
                pidiendoMotivo = pidiendoMotivo,
                motivo = motivo,
                onMotivoChange = { motivo = it },
                onCancelarMotivo = {
                    pidiendoMotivo = false
                    motivo = ""
                },
                motivoNoAutorizar = motivoNoAutorizar,
            )
        } else if (id != null) {
            GastosRules.quienSigue(gasto)?.let { Text(it, fontSize = 13.sp, color = NxColors.Muted) }
        }

        // Quién lo pidió, lo aprobó y lo pagó, y cuándo.
        if (veHistorial && id != null && !enPaso) {
            var historial by remember(id) { mutableStateOf(false) }
            HistorialEntrada(onAbrir = { historial = true })
            if (historial) {
                NxSheet(onDismiss = { historial = false }, titulo = "Historial", desplazable = false) {
                    HistorialScreen(tipo = HISTORIAL_TIPO_GASTO, registroId = id, referencia = GastosRules.conceptoTexto(gasto), sujeto = "este gasto")
                }
            }
        }

        if (RegresarDecisionRules.puede(gasto.puedeRegresar) && id != null && !paga) {
            MoreBotonContorno(
                onClick = onRegresar,
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) { Text(RegresarDecisionRules.boton(RegresarDecisionRules.esReabrirPago(gasto.puedeRegresar))) }
        }

        if (id != null && !paga && !puedeCancelarOEditar && GastosRules.puedeBorrar(gasto, puedeDecidir)) {
            var confirmar by remember(id) { mutableStateOf(false) }
            TextButton(
                onClick = { if (confirmar) onBorrar(id) else confirmar = true },
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) { Text(if (confirmar) "Confirmar: eliminar gasto" else "Eliminar gasto", color = NxColors.DangerText) }
            if (confirmar) Text("Sale de la lista y no se puede deshacer.", fontSize = 13.sp, color = NxColors.Muted)
            errorPropio?.let { Text(it, modifier = Modifier.nxSeVe(it), fontSize = 13.sp, color = NxColors.DangerText) }
        }

        if (puedeCancelarOEditar && id != null && etiqueta != null) {
            NxAccionesSolicitudPropia(
                puedeEditar = true,
                puedeCancelar = true,
                enviando = enviando,
                onEditar = onEditar,
                onCancelar = onCancelarSolicitud,
            )
        }
    }
}

/** Lo secundario de decidir (el motivo del rechazo, el comprobante del pago) y las explicaciones; la acción va fija abajo en la hoja. */
@Composable
private fun AccionesDeGasto(
    gasto: GastoDto,
    enviando: Boolean,
    pidiendoMotivo: Boolean,
    motivo: String,
    onMotivoChange: (String) -> Unit,
    onCancelarMotivo: () -> Unit,
    motivoNoAutorizar: String?,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        when {
            pidiendoMotivo -> {
                NxFormTextField(
                    value = motivo,
                    onValueChange = onMotivoChange,
                    label = "¿Por qué se rechaza?",
                    singleLine = false,
                    minLines = 2,
                    imeAction = ImeAction.Done,
                )
                Text("Sin motivo, quien lo pidió tendrá que preguntarlo.", fontSize = 13.sp, color = NxColors.Muted)
                TextButton(
                    onClick = onCancelarMotivo,
                    enabled = !enviando,
                    modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
                ) { Text("Mejor no") }
            }

            GastosRules.puedeAutorizar(gasto) -> {
                // El servidor negaría esta aprobación (FIN-08): se dice por qué en vez de ofrecer un botón que falla.
                motivoNoAutorizar?.let { Text(it, fontSize = 13.sp, color = NxColors.WarningText) }
            }

            GastosRules.puedePagar(gasto) -> {
                Text("Falta pagarlo. Al marcarlo dices cuándo y con qué, y queda en contabilidad con su folio.", fontSize = 13.sp, color = NxColors.Muted)
            }

            else -> Text("Este gasto ya está cerrado; no queda nada por decidir.", fontSize = 13.sp, color = NxColors.Muted)
        }
    }
}

/** El paso de pagar: con qué, cuándo, la referencia y el papel. Solo la forma es obligatoria; el día ya viene en hoy. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PagoDeGasto(
    enviando: Boolean,
    forma: GastosRules.FormaDePago?,
    onForma: (GastosRules.FormaDePago) -> Unit,
    dia: String,
    onDia: (String) -> Unit,
    referencia: String,
    onReferencia: (String) -> Unit,
    comprobante: ComprobanteAdjunto?,
    onComprobante: (ComprobanteAdjunto?) -> Unit,
    onVolver: () -> Unit,
) {
    val dias = remember { GastosRules.opcionesDeFecha(NxReloj.hoy()) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxDenseSectionHeader(title = "¿Con qué se pagó?")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GastosRules.FormaDePago.entries.forEach { opcion ->
                NxFilterChip(
                    selected = forma == opcion,
                    onClick = { onForma(opcion) },
                    enabled = !enviando,
                    label = { Text(opcion.etiqueta) },
                    modifier = Modifier.heightIn(min = AlturaToque),
                )
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxDenseSectionHeader(title = "¿Cuándo salió el dinero?")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            dias.forEach { opcion ->
                NxFilterChip(
                    selected = dia == opcion.valorApi,
                    onClick = { onDia(opcion.valorApi) },
                    enabled = !enviando,
                    label = { Text(opcion.etiqueta) },
                    modifier = Modifier.heightIn(min = AlturaToque),
                )
            }
        }
        DatePickerField(
            label = "Otra fecha",
            value = dia.takeIf { d -> dias.none { it.valorApi == d } }.orEmpty(),
            onValueChange = { if (!enviando) onDia(GastosRules.diaPermitido(it)) },
        )
    }
    NxFormTextField(
        value = referencia,
        onValueChange = onReferencia,
        label = "Referencia o folio (opcional)",
        singleLine = true,
        imeAction = ImeAction.Done,
    )
    CampoDeComprobante(comprobante = comprobante, enabled = !enviando, onCambio = onComprobante, titulo = "Comprobante del pago (opcional)")
    Text("Queda en contabilidad con su folio. Después, solo el dueño puede reabrirlo.", fontSize = 13.sp, color = NxColors.Muted)
    TextButton(
        onClick = onVolver,
        enabled = !enviando,
        modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
    ) { Text("Volver al gasto") }
}

/**
 * Una línea de la ficha: etiqueta a la izquierda, dato a la derecha.
 *
 * Con [valor] nulo **no se dibuja nada**. Una ficha llena de «—» hace creer que
 * faltan datos que en realidad no aplican: un gasto que no se repite cada mes
 * no tiene por qué decirlo.
 */
@Composable
private fun DatoDeGasto(etiqueta: String, valor: String?) {
    val texto = valor?.trim()?.ifEmpty { null } ?: return
    Column(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 9.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.Top,
        ) {
            Text(etiqueta, fontSize = 13.sp, color = NxUi.Fg2, modifier = Modifier.weight(1f))
            Text(
                texto,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
                textAlign = TextAlign.End,
                modifier = Modifier.weight(1.4f),
            )
        }
        NxRowDivider()
    }
}

/**
 * El alta: cuánto, en qué, de cuándo y la foto del ticket.
 *
 * Es la razón de que este módulo tenga pantalla en el teléfono. La foto se toma
 * con la **misma cámara en vivo de las evidencias** ([LiveCameraCaptureDialog]);
 * no hay galería, porque el servidor exige comprobante y una captura de pantalla
 * de una captura de pantalla no lo es.
 *
 * El botón dice qué falta en vez de quedarse gris y callado: un botón
 * deshabilitado sin explicación es la forma más rápida de que alguien cierre la
 * app pensando que está rota.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun HojaDeAltaDeGasto(
    enviando: Boolean,
    onRegistrar: (
        concepto: String,
        importe: String,
        categoria: String,
        esRecurrente: Boolean,
        fecha: String,
        ticket: GeoPhoto,
    ) -> Unit,
    onCerrar: () -> Unit,
) {
    var importe by remember { mutableStateOf("") }
    var concepto by remember { mutableStateOf("") }
    var categoria by remember { mutableStateOf("") }
    var recurrente by remember { mutableStateOf(false) }
    var ticket by remember { mutableStateOf<GeoPhoto?>(null) }
    var camaraAbierta by remember { mutableStateOf(false) }

    // Los días se fijan una vez por composición: si alguien deja la hoja
    // abierta a medianoche, «Hoy» no puede cambiar de significado a media
    // captura y mandar el gasto al día equivocado.
    val dias = remember { GastosRules.opcionesDeFecha(NxReloj.hoy()) }
    var dia by remember { mutableStateOf(dias.first().valorApi) }

    val falta = GastosRules.faltaParaRegistrar(
        concepto = concepto,
        importe = importe,
        tieneTicket = ticket != null,
    ) ?: "Elige la categoría".takeIf { categoria.isEmpty() }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Registrar un gasto",
        fraccionDeAlto = 0.92f,
        etiquetaAccion = "Registrar gasto",
        accionHabilitada = falta == null && !enviando,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
        onAccion = {
            val foto = ticket
            if (falta == null && foto != null) {
                onRegistrar(concepto, importe, categoria, recurrente, dia, foto)
            }
        },
    ) {
        // Va primero: es obligatoria y al final quedaba escondida bajo el botón.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            NxDenseSectionHeader(
                title = "Foto del comprobante",
                hint = "Obligatoria: el ticket, el recibo o la transferencia. Para deducirlo hace falta, además, su factura.",
            )
            ticket?.let { foto ->
                Image(
                    bitmap = foto.preview.asImageBitmap(),
                    contentDescription = "Comprobante fotografiado",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(180.dp)
                        .clip(RoundedCornerShape(NxUi.RadiusLg)),
                )
            }
            MoreBotonContorno(
                onClick = { camaraAbierta = true },
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) {
                Icon(Icons.Default.PhotoCamera, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.size(8.dp))
                Text(if (ticket == null) "Tomar foto del comprobante" else "Tomar otra")
            }
        }

        CampoImporte(
            valor = importe,
            onValorChange = { importe = it },
            label = "¿Cuánto?",
            ayuda = "Pesos, con IVA incluido.",
            enabled = !enviando,
            imeAction = ImeAction.Next,
        )

        NxFormTextField(
            value = concepto,
            onValueChange = { concepto = it },
            label = "¿En qué se gastó?",
            singleLine = false,
            minLines = 2,
            imeAction = ImeAction.Done,
        )

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxDenseSectionHeader(title = "Categoría")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GastosRules.CATEGORIAS.forEach { opcion ->
                    NxFilterChip(
                        selected = categoria == opcion,
                        onClick = { categoria = opcion },
                        enabled = !enviando,
                        label = { Text(opcion) },
                        modifier = Modifier.heightIn(min = AlturaToque),
                    )
                }
            }
        }

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            NxDenseSectionHeader(
                title = "¿Cuándo?",
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                dias.forEach { opcion ->
                    NxFilterChip(
                        selected = dia == opcion.valorApi,
                        onClick = { dia = opcion.valorApi },
                        enabled = !enviando,
                        label = { Text(opcion.etiqueta) },
                        modifier = Modifier.heightIn(min = AlturaToque),
                    )
                }
            }
            DatePickerField(
                label = "Otra fecha",
                value = dia.takeIf { d -> dias.none { it.valorApi == d } }.orEmpty(),
                onValueChange = { if (!enviando) dia = GastosRules.diaPermitido(it) },
            )
        }

        NxFilaInterruptor("Se repite cada mes", recurrente, { recurrente = it }, habilitado = !enviando)

        Text("Sin señal se guarda en la cola con su foto y sale solo al volver la red.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
    }

    if (camaraAbierta) {
        LiveCameraCaptureDialog(
            title = "Foto del comprobante",
            // Un ticket se fotografía donde caiga —oficina, tienda, sótano—: la
            // ubicación viaja si la hay, pero no bloquea el gasto.
            requireLocation = false,
            subtitle = "Encuadra el ticket completo y que se lea el total.",
            onCaptured = { foto ->
                ticket = foto
                camaraAbierta = false
            },
            onDismiss = { camaraAbierta = false },
        )
    }
}
