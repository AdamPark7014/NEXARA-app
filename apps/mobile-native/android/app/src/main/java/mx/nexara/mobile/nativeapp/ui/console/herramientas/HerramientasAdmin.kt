package mx.nexara.mobile.nativeapp.ui.console.herramientas

import mx.nexara.mobile.nativeapp.ui.console.viaticos.VisorDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.console.util.con
import mx.nexara.mobile.nativeapp.ui.console.util.NxRenglonFicha
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirFicha
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.RenovacionPendienteDto
import mx.nexara.mobile.nativeapp.data.api.ResumenHerramientasDto
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.bg

/**
 * Lo que dirección e Iván ven de toda la empresa: por aprobar, préstamos e inventario, y los diálogos
 * de Iván. Aquí no se decide nada: lo resuelve [HerramientasRules].
 */

/** Lo que espera la firma de quien administra, hasta arriba de «Préstamos»: quién, qué y hasta cuándo. Decidir es en la hoja «Revisar». */
internal fun LazyListScope.bloquePorAprobar(
    prestamos: List<PrestamoHerramientaDto>,
    renovaciones: List<RenovacionPendienteDto>,
    resumen: ResumenHerramientasDto?,
    miId: Long?,
    opera: Boolean,
    enviando: Boolean,
    onRevisar: (DialogoDeAlmacen) -> Unit,
) {
    if (prestamos.isEmpty() && renovaciones.isEmpty()) return
    item(key = "aprobar-cabecera") {
        MoreCabecera(
            titulo = "Por aprobar",
            subtitulo = "${HerramientasRules.composicionPorAprobar(prestamos.size, renovaciones.size)}." + (if (prestamos.size + renovaciones.size > 1) " Primero el que lleva más tiempo esperando." else ""),
            trailing = "${prestamos.size + renovaciones.size}",
        )
    }
    if (prestamos.isNotEmpty()) {
        item(key = "aprobar-prestamos") {
            ListaDeHerramientas(prestamos) { prestamo ->
                val detalles = resumen?.porAprobar?.firstOrNull { it.id == prestamo.id }
                FilaPorAprobar(
                    titulo = HerramientasRules.tituloPrestamo(prestamo),
                    chip = POR_APROBAR,
                    persona = HerramientasRules.personaDe(prestamo),
                    detalle = HerramientasRules.datosDeRevision(prestamo) +
                        listOfNotNull(SeguimientoHerramientas.paraQue(detalles?.para)),
                    motivo = prestamo.reason,
                    estorbo = detalles?.estorbo,
                    esMio = SeguimientoHerramientas.esMio(prestamo, miId),
                    opera = opera,
                    enviando = enviando,
                    onRevisar = { onRevisar(DialogoDeAlmacen.RevisarPrestamo(prestamo)) },
                    onOtraFecha = { onRevisar(DialogoDeAlmacen.OtraFecha(prestamo)) },
                )
            }
        }
    }
    if (renovaciones.isNotEmpty()) {
        item(key = "aprobar-renovaciones") {
            ListaDeHerramientas(renovaciones) { renovacion ->
                FilaPorAprobar(
                    titulo = HerramientasRules.nombreRenovacion(renovacion),
                    chip = "Prórroga por aprobar",
                    persona = HerramientasRules.quienPideRenovacion(renovacion),
                    detalle = HerramientasRules.datosDeRevision(renovacion),
                    motivo = renovacion.renewalReason,
                    esMio = renovacion.toolRequest?.let { SeguimientoHerramientas.esMio(it, miId) } ?: false,
                    opera = opera,
                    enviando = enviando,
                    onRevisar = { onRevisar(DialogoDeAlmacen.RevisarRenovacion(renovacion)) },
                )
            }
        }
    }
}

@Composable
private fun FilaPorAprobar(
    titulo: String,
    chip: String,
    persona: String,
    detalle: List<String>,
    motivo: String?,
    enviando: Boolean,
    onRevisar: () -> Unit,
    estorbo: String? = null,
    esMio: Boolean = false,
    opera: Boolean = true,
    onOtraFecha: (() -> Unit)? = null,
) {
    FilaDeHerramienta {
        // Lo que decide, en tres líneas: la pieza, quién la pide y para cuándo; el resto sale en la hoja de «Aprobar».
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                titulo,
                fontSize = 15.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.Slate,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                if (chip == POR_APROBAR) persona else "$persona · $chip",
                fontSize = 13.sp,
                color = NxColors.Slate,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            detalle.joinToString(" · ").takeIf { it.isNotEmpty() }?.let {
                Text(it, fontSize = 13.sp, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            motivo?.trim()?.takeIf { it.isNotEmpty() }?.let {
                Text("«$it»", fontSize = 13.sp, color = NxColors.Muted, maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            // Por qué no se podría entregar hoy: se dice antes de aprobar, no en la ventanilla.
            estorbo?.trim()?.takeIf { it.isNotEmpty() }?.let {
                Text("$it.", fontSize = 13.sp, color = NxColors.WarningText)
            }
        }
        when {
            esMio -> Text("La pediste tú: la aprueba dirección.", fontSize = 13.sp, color = NxColors.Muted)
            opera -> Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                onOtraFecha?.let {
                    TextButton(onClick = it, enabled = !enviando) { Text("Otra fecha", fontWeight = FontWeight.SemiBold) }
                }
                // Abre la misma hoja: ahí se escribe el motivo.
                TextButton(onClick = onRevisar, enabled = !enviando, modifier = Modifier.semantics { contentDescription = "Rechazar $titulo" }) {
                    Text("Rechazar", fontWeight = FontWeight.SemiBold, color = if (enviando) NxColors.Muted else NxColors.DangerText)
                }
                // El mismo verbo que en Aprobaciones, Gastos y Vehículos; abre la hoja, donde se confirma o se rechaza.
                NxBotonDeFila(
                    titulo = "Aprobar",
                    onClick = onRevisar,
                    modifier = Modifier.semantics { contentDescription = "Aprobar o rechazar $titulo" },
                    habilitado = !enviando,
                )
            }
        }
    }
}

private const val POR_APROBAR = "Por aprobar"

/** Decidir una solicitud: los datos, «Aprobar» abajo y «Rechazar…», que pide el motivo en la misma hoja (iOS `HojaRevisarSolicitud`). */
@Composable
private fun HojaRevisarSolicitud(
    titulo: String,
    pieza: String,
    persona: String,
    datos: List<String>,
    motivo: String?,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onAprobar: () -> Unit,
    onRechazar: (String) -> Unit,
) {
    var rechazando by remember { mutableStateOf(false) }
    var texto by remember { mutableStateOf("") }
    NxSheet(
        onDismiss = {
            when {
                enviando -> Unit
                rechazando -> rechazando = false
                else -> onCerrar()
            }
        },
        titulo = if (rechazando) "Rechazar" else titulo,
        etiquetaCancelar = if (rechazando) "Atrás" else "Cerrar",
        etiquetaAccion = if (enviando) "Enviando…" else if (rechazando) "Rechazar" else "Aprobar",
        onAccion = { if (rechazando) onRechazar(texto) else onAprobar() },
        accionHabilitada = !enviando && (!rechazando || HerramientasRules.motivoValido(texto)),
        accionCargando = enviando,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(pieza, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Text(persona, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                datos.forEach { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
                motivo?.trim()?.takeIf { it.isNotEmpty() }?.let {
                    Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, modifier = Modifier.padding(top = 2.dp))
                }
            }
            if (rechazando) {
                OutlinedTextField(
                    value = texto,
                    onValueChange = { texto = it.take(500) },
                    label = { Text("¿Por qué no?") },
                    supportingText = { Text("$persona verá este motivo.") },
                    enabled = !enviando,
                    minLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            } else {
                TextButton(onClick = { rechazando = true }, enabled = !enviando, modifier = Modifier.heightIn(min = AlturaToque)) {
                    Text("Rechazar…", color = NxColors.DangerText, fontWeight = FontWeight.SemiBold)
                }
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }
}

/** Los préstamos abiertos de la empresa. Dirección los lee; Iván, además, entrega y recibe. */
internal fun LazyListScope.seccionEmpresa(
    prestamos: List<PrestamoHerramientaDto>,
    perfil: HerramientasRules.Perfil,
    opera: Boolean,
    detalles: ResumenHerramientasDto?,
    miId: Long?,
    filtro: HerramientasRules.FiltroEmpresa,
    total: Int,
    consulta: String,
    hoy: LocalDate,
    ahora: Instant,
    enviando: Boolean,
    onFiltro: (HerramientasRules.FiltroEmpresa) -> Unit,
    onBuscar: (String) -> Unit,
    onEntregar: (PrestamoHerramientaDto) -> Unit,
    onRecibir: (PrestamoHerramientaDto) -> Unit,
    onOtroCodigo: (PrestamoHerramientaDto) -> Unit,
    onOtraFecha: (PrestamoHerramientaDto) -> Unit,
    onAvisar: (PrestamoHerramientaDto) -> Unit,
    /** «5 abiertos · 1 vencido» y si hay alguno vencido (en rojo). */
    resumen: String?,
    hayVencidos: Boolean,
    /** Arriba ya sale «Por aprobar»: con la lista de abajo vacía no hace falta decir que no hay nada. */
    hayPorAprobar: Boolean,
    onCorregido: (() -> Unit)? = null,
) {
    // Solo si algo se pasó de fecha: «1 abierto» sin nada debajo (lo abierto estaba en «Por aprobar») confundía.
    if (resumen != null && hayVencidos) {
        item(key = "empresa-resumen") {
            Text(
                resumen,
                fontSize = 13.sp,
                fontWeight = FontWeight.SemiBold,
                color = NxColors.DangerText,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
        }
    }
    item(key = "empresa-encabezado") {
        NxEncabezadoDeModulo(
            pastillas = HerramientasRules.FiltroEmpresa.entries.map { opcion ->
                NxPastilla(etiqueta = opcion.etiqueta, seleccionada = opcion == filtro, onClick = { onFiltro(opcion) })
            },
            consulta = consulta.takeIf { total > 6 },
            onConsulta = onBuscar,
            placeholderBusqueda = "Herramienta, serie o persona",
            comoMenu = true,
        )
    }
    if (prestamos.isEmpty()) {
        if (hayPorAprobar) return
        item(key = "empresa-vacio") {
            if (consulta.isNotBlank()) {
                NxEmptyState(
                    title = "Sin coincidencias",
                    subtitle = "Ningún préstamo coincide con «$consulta».",
                    actionLabel = "Limpiar búsqueda",
                    onAction = { onBuscar("") },
                    icon = IconosModulo.Herramientas,
                )
            } else {
                val vacio = HerramientasRules.vacioPrestamosEmpresa(perfil, filtro, total)
                NxEmptyState(
                    title = vacio.titulo,
                    subtitle = vacio.texto,
                    actionLabel = "Ver el historial".takeIf { total > 0 },
                    onAction = { onFiltro(HerramientasRules.FiltroEmpresa.HISTORIAL) }.takeIf { total > 0 },
                    icon = IconosModulo.Herramientas,
                )
            }
        }
        return
    }
    item(key = "empresa-lista") {
      ListaDeHerramientas(prestamos) { prestamo ->
        val tarde = detalles?.tarde?.firstOrNull { it.id == prestamo.id }
        TarjetaPrestamoEmpresa(
            prestamo = prestamo,
            hoy = hoy,
            accion = HerramientasRules.accionAlmacen(prestamo, ahora)
                .takeIf { opera },
            enviando = enviando,
            onEntregar = { onEntregar(prestamo) },
            onRecibir = { onRecibir(prestamo) },
            onOtroCodigo = { onOtroCodigo(prestamo) },
            para = SeguimientoHerramientas.paraQue(tarde?.para),
            esMio = opera && HerramientasRules.estaAbierto(prestamo) && SeguimientoHerramientas.esMio(prestamo, miId),
            avisado = SeguimientoHerramientas.yaSeLeAviso(tarde?.avisadoEl, ahora),
            onAvisar = { onAvisar(prestamo) }.takeIf { opera && SeguimientoHerramientas.puedeAvisar(prestamo, miId, hoy) },
            onOtraFecha = { onOtraFecha(prestamo) }.takeIf { opera && SeguimientoHerramientas.puedeMoverFecha(prestamo, miId) },
            onCorregido = onCorregido.takeIf { opera },
        )
      }
    }
}

/**
 * Un préstamo visto desde fuera: qué, quién y hasta cuándo. El código de recolección no sale aquí:
 * lo enseña quien la recoge, y es lo único que separa a cualquiera de llevarse la herramienta.
 */
@Composable
private fun TarjetaPrestamoEmpresa(
    prestamo: PrestamoHerramientaDto,
    hoy: LocalDate,
    accion: HerramientasRules.AccionAlmacen?,
    enviando: Boolean,
    onEntregar: () -> Unit,
    onRecibir: () -> Unit,
    onOtroCodigo: () -> Unit,
    para: String? = null,
    esMio: Boolean = false,
    avisado: Boolean = false,
    onAvisar: (() -> Unit)? = null,
    onOtraFecha: (() -> Unit)? = null,
    onCorregido: (() -> Unit)? = null,
) {
    val plazo = HerramientasRules.textoPlazo(prestamo.expectedReturnDate, hoy)?.takeIf { HerramientasRules.correPlazo(prestamo) }
    FilaDeHerramienta {
        // Dos líneas, igual que en iPhone: la pieza con su plazo a la derecha, y quién la trae con su identificación.
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    HerramientasRules.tituloPrestamo(prestamo),
                    fontSize = 15.sp,
                    fontWeight = FontWeight.SemiBold,
                    color = NxColors.Slate,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (plazo != null) {
                    NxStatusChip(plazo, HerramientasRules.tonoPlazo(prestamo.expectedReturnDate, hoy).nx())
                } else {
                    NxStatusChip(HerramientasRules.etiquetaEstadoEmpresa(prestamo.status), HerramientasRules.tonoEstado(prestamo.status).nx())
                }
            }
            Text(
                "${HerramientasRules.personaDe(prestamo)} · ${HerramientasRules.identificacionPrestamo(prestamo)}",
                fontSize = 13.sp,
                color = NxColors.Muted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // Con plazo a la derecha, el estado se dice aquí junto al proyecto.
            // Ventas y finanzas solo abren sus actividades: en la de otro el toque acababa en «Esta actividad no es tuya».
            val contexto = androidx.compose.ui.platform.LocalContext.current
            val soloLasSuyas = androidx.compose.runtime.remember(contexto) {
                mx.nexara.mobile.nativeapp.ui.console.PorRol.soloSusTareas(mx.nexara.mobile.nativeapp.data.AuthRepository(contexto).loadSession())
            }
            val abrirActividad = LocalAbrirFicha.current.actividad.con(prestamo.activityId).takeUnless { soloLasSuyas }
            if (abrirActividad != null) NxRenglonFicha("Para", para ?: prestamo.activity?.titulo?.takeIf { it.isNotBlank() } ?: "Ver la actividad", onClick = abrirActividad)
            listOfNotNull(HerramientasRules.etiquetaEstadoEmpresa(prestamo.status).takeIf { plazo != null }, para.takeIf { abrirActividad == null }).joinToString(" · ").ifEmpty { null }?.let {
                Text(it, fontSize = 13.sp, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            listOfNotNull(
                prestamo.damageDescription?.trim()?.takeIf { it.isNotEmpty() },
                prestamo.adminNotes?.trim()?.takeIf { it.isNotEmpty() },
            ).forEach { nota ->
                Text(
                    nota,
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Slate,
                    modifier = Modifier
                        .fillMaxWidth()
                        .background(NxTone.Neutral.bg(), RoundedCornerShape(8.dp))
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                )
            }
        }
        EvidenciaDelPrestamo(prestamo)
        accion?.let { hecha ->
            if (hecha == HerramientasRules.AccionAlmacen.NUEVO_CODIGO) {
                Text(
                    "El código para recogerla ya venció.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.DangerText,
                )
            }
        }
        if (accion != null || onAvisar != null || onOtraFecha != null) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.End), verticalAlignment = Alignment.CenterVertically) {
                onOtraFecha?.let {
                    TextButton(onClick = it, enabled = !enviando) { Text("Otra fecha", fontWeight = FontWeight.SemiBold) }
                }
                onAvisar?.let {
                    TextButton(onClick = it, enabled = !enviando && !avisado) {
                        Text(if (avisado) "Ya se le avisó" else "Avisarle", fontWeight = FontWeight.SemiBold)
                    }
                }
                accion?.let { hecha ->
                    NxBotonDeFila(
                        hecha.etiqueta,
                        onClick = when (hecha) {
                            HerramientasRules.AccionAlmacen.ENTREGAR -> onEntregar
                            HerramientasRules.AccionAlmacen.RECIBIR -> onRecibir
                            HerramientasRules.AccionAlmacen.NUEVO_CODIGO -> onOtroCodigo
                        },
                        habilitado = !enviando,
                    )
                }
            }
        }
        if (esMio) {
            Text("Es tuya: la fecha te la mueve dirección.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
        if (onCorregido != null && prestamo.status in ESTADOS_CORREGIBLES) {
            CorregirBoton(
                modulo = ModuloCorreccion.HERRAMIENTA,
                registro = prestamo.id.toString(),
                version = prestamo.status,
                alAbrir = true,
                onHecho = onCorregido,
            )
        }
    }
}

/** El inventario con quién trae cada pieza. El alta es el botón principal de la pantalla. */
internal fun LazyListScope.seccionInventario(
    piezas: List<KitPiezaDto>,
    total: Int,
    perfil: HerramientasRules.Perfil,
    prestamos: List<PrestamoHerramientaDto>,
    kits: List<KitAsignacionDto>,
    consulta: String,
    hoy: LocalDate,
    onBuscar: (String) -> Unit,
    onBorrar: ((KitPiezaDto) -> Unit)? = null,
    onEditar: ((KitPiezaDto) -> Unit)? = null,
    onPedir: ((KitPiezaDto) -> Unit)? = null,
) {
    if (total > 6) {
        item(key = "inventario-buscar") {
            NxEncabezadoDeModulo(consulta = consulta, onConsulta = onBuscar, placeholderBusqueda = "Nombre, modelo, serie o código")
        }
    }
    if (piezas.isEmpty()) {
        item(key = "inventario-vacio") {
            if (total > 0) {
                NxEmptyState(
                    title = "Sin coincidencias",
                    subtitle = "Ninguna herramienta coincide con «$consulta».",
                    actionLabel = "Limpiar búsqueda",
                    onAction = { onBuscar("") },
                    icon = IconosModulo.Herramientas,
                )
            } else {
                val vacio = HerramientasRules.vacioInventario(perfil)
                NxEmptyState(title = vacio.titulo, subtitle = vacio.texto, icon = IconosModulo.Herramientas)
            }
        }
        return
    }
    item(key = "inventario-cabecera") {
        MoreCabecera(
            titulo = if (piezas.size == 1) "1 herramienta" else "${piezas.size} herramientas",
            subtitulo = "Cada pieza y quién la trae",
        )
    }
    item(key = "inventario-lista") {
        ListaDeHerramientas(piezas) { pieza ->
            val quien = HerramientasRules.quienLaTrae(pieza, prestamos, kits, hoy)
            val (chip, tono) = HerramientasRules.chipDePieza(pieza, quien)
            var abierta by remember(pieza.id) { mutableStateOf(false) }
            if (abierta) {
                HojaDeHerramienta(
                    pieza,
                    quien,
                    onPedir = onPedir?.takeIf { HerramientasRules.sePuedePedir(pieza, quien, perfil) }?.let { pedir -> { abierta = false; pedir(pieza) } },
                    onCerrar = { abierta = false },
                )
            }
            FilaDeHerramienta(Modifier.clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Ver la herramienta") { abierta = true }) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            HerramientasRules.tituloPieza(pieza),
                            style = MaterialTheme.typography.titleSmall,
                            color = NxColors.Slate,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                        NxStatusChip(chip, tono.nx())
                    }
                    HerramientasRules.renglonesPieza(pieza).takeIf { it.isNotEmpty() }?.let { renglones ->
                        Text(
                            renglones.joinToString(" · "),
                            style = MaterialTheme.typography.bodySmall,
                            color = NxColors.Muted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (quien != null) Text(quien, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    SeguimientoHerramientas.paraQue(pieza.poseedor?.para)?.let {
                        Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    if (pieza.id != null) Row(verticalAlignment = Alignment.CenterVertically) {
                        if (onEditar != null) {
                            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = { onEditar(pieza) }) {
                                Text("Editar", fontWeight = FontWeight.SemiBold)
                            }
                        }
                        if (onBorrar != null) {
                            mx.nexara.mobile.nativeapp.ui.enterprise.NxMasDeFila("esta herramienta", "Borrar para siempre") { onBorrar(pieza) }
                        }
                    }
                }
            }
        }
    }
}

/** La herramienta por dentro: sus fotos (se ven en grande), con qué se identifica, quién la trae y para qué. */
@Composable
private fun HojaDeHerramienta(pieza: KitPiezaDto, quien: String?, onPedir: (() -> Unit)?, onCerrar: () -> Unit) {
    val (chip, tono) = HerramientasRules.chipDePieza(pieza, quien)
    val fotos = listOf("La herramienta" to pieza.panoramicPhotoUrl, "Número de serie" to pieza.serialPhotoUrl)
        .mapNotNull { (nombre, url) -> url?.takeIf { it.isNotBlank() }?.let { nombre to it } }
    val datos = listOf(
        "Código" to pieza.codigoInterno,
        "Modelo" to pieza.model,
        "Serie" to pieza.serialNumber,
        (HerramientasRules.datoDeQuien(quien) ?: ("La trae" to null)),
        "Para" to SeguimientoHerramientas.paraQue(pieza.poseedor?.para),
    ).mapNotNull { (nombre, valor) -> valor?.trim()?.takeIf { it.isNotEmpty() }?.let { nombre to it } }
    var enGrande by remember { mutableStateOf<Pair<String, String>?>(null) }
    enGrande?.let { (nombre, url) -> VisorDeComprobante(url = url, titulo = nombre, onClose = { enGrande = null }) }
    NxSheet(onDismiss = onCerrar, titulo = HerramientasRules.tituloPieza(pieza)) {
        Column(Modifier.padding(horizontal = 16.dp).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxStatusChip(chip, tono.nx())
            if (fotos.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    fotos.forEach { (nombre, url) ->
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            ProtectedImage(
                                url = url,
                                contentDescription = nombre,
                                contentScale = androidx.compose.ui.layout.ContentScale.Crop,
                                modifier = Modifier.fillMaxWidth().height(150.dp).clip(androidx.compose.foundation.shape.RoundedCornerShape(12.dp))
                                    .clickable(role = androidx.compose.ui.semantics.Role.Button, onClickLabel = "Ver en grande") { enGrande = nombre to url },
                            )
                            Text(nombre, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                        }
                    }
                }
            }
            datos.forEach { (nombre, valor) -> NxRenglonFicha(nombre, valor, onClick = null) }
            if (onPedir != null) NxPrimaryButton("Pedir esta herramienta", onClick = onPedir, modifier = Modifier.fillMaxWidth())
        }
    }
}

/** Confirmación de «Borrar para siempre» (solo nivel alto). */
@Composable
internal fun DialogoBorrarHerramienta(pieza: KitPiezaDto, onCerrar: () -> Unit, onBorrar: () -> Unit) {
    AlertDialog(
        onDismissRequest = onCerrar,
        title = { Text("¿Borrar para siempre?") },
        text = {
            Text(
                "«${HerramientasRules.tituloPieza(pieza)}» desaparece del inventario y de los kits. " +
                    "Los préstamos viejos se quedan sin herramienta. No se puede deshacer.",
            )
        },
        confirmButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onBorrar) {
                Text("Borrar", color = NxColors.DangerText, fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(modifier = Modifier.heightIn(min = 48.dp), onClick = onCerrar) { Text("Cancelar") }
        },
    )
}

/** Qué diálogo de almacén está abierto. */
internal sealed interface DialogoDeAlmacen {
    data class Entregar(val prestamo: PrestamoHerramientaDto) : DialogoDeAlmacen
    data class Recibir(val prestamo: PrestamoHerramientaDto) : DialogoDeAlmacen
    data class RevisarPrestamo(val prestamo: PrestamoHerramientaDto) : DialogoDeAlmacen
    data class OtraFecha(val prestamo: PrestamoHerramientaDto) : DialogoDeAlmacen
    data class RevisarRenovacion(val renovacion: RenovacionPendienteDto) : DialogoDeAlmacen
}

@Composable
internal fun DialogoAlmacen(
    dialogo: DialogoDeAlmacen,
    hoy: LocalDate,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onEntregar: (PrestamoHerramientaDto, String?, List<GeoPhoto>) -> Unit,
    onRecibir: (PrestamoHerramientaDto, EvidenciaPrestamoRules.Condicion, String?, List<GeoPhoto>) -> Unit,
    onMoverFecha: (PrestamoHerramientaDto, LocalDate) -> Unit,
    onAprobarPrestamo: (PrestamoHerramientaDto) -> Unit,
    onRechazarPrestamo: (PrestamoHerramientaDto, String) -> Unit,
    onAprobarRenovacion: (RenovacionPendienteDto) -> Unit,
    onRechazarRenovacion: (RenovacionPendienteDto, String) -> Unit,
) {
    when (dialogo) {
        // Entregar y recibir llevan evidencia (21-11-2026): fotos de cómo sale y de cómo vuelve.
        is DialogoDeAlmacen.Entregar -> HojaEntregarHerramienta(
            titulo = HerramientasRules.tituloPrestamo(dialogo.prestamo),
            persona = HerramientasRules.personaDe(dialogo.prestamo),
            pideCodigo = HerramientasRules.pideCodigo(dialogo.prestamo),
            enviando = enviando,
            error = error,
            onEntregar = { codigo, fotos -> onEntregar(dialogo.prestamo, codigo, fotos) },
            onCerrar = onCerrar,
        )
        is DialogoDeAlmacen.Recibir -> HojaRecibirHerramienta(
            titulo = HerramientasRules.tituloPrestamo(dialogo.prestamo),
            persona = HerramientasRules.personaDe(dialogo.prestamo),
            fotosDeSalida = EvidenciaPrestamoRules.urls(dialogo.prestamo.deliveryPhotos),
            enviando = enviando,
            error = error,
            onRecibir = { condicion, descripcion, fotos -> onRecibir(dialogo.prestamo, condicion, descripcion, fotos) },
            onCerrar = onCerrar,
        )
        is DialogoDeAlmacen.OtraFecha -> HojaOtraFecha(
            prestamo = dialogo.prestamo,
            hoy = hoy,
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onGuardar = { dia -> onMoverFecha(dialogo.prestamo, dia) },
        )
        is DialogoDeAlmacen.RevisarPrestamo -> HojaRevisarSolicitud(
            titulo = "Revisar préstamo",
            pieza = HerramientasRules.tituloPrestamo(dialogo.prestamo),
            persona = HerramientasRules.personaDe(dialogo.prestamo),
            datos = HerramientasRules.datosDeRevision(dialogo.prestamo),
            motivo = dialogo.prestamo.reason,
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAprobar = { onAprobarPrestamo(dialogo.prestamo) },
            onRechazar = { texto -> onRechazarPrestamo(dialogo.prestamo, texto) },
        )
        is DialogoDeAlmacen.RevisarRenovacion -> HojaRevisarSolicitud(
            titulo = "Revisar prórroga",
            pieza = HerramientasRules.nombreRenovacion(dialogo.renovacion),
            persona = HerramientasRules.quienPideRenovacion(dialogo.renovacion),
            datos = HerramientasRules.datosDeRevision(dialogo.renovacion),
            motivo = dialogo.renovacion.renewalReason,
            enviando = enviando,
            error = error,
            onCerrar = onCerrar,
            onAprobar = { onAprobarRenovacion(dialogo.renovacion) },
            onRechazar = { texto -> onRechazarRenovacion(dialogo.renovacion, texto) },
        )
    }
}

@Composable
internal fun DialogoReportarDanio(
    pieza: String,
    enviando: Boolean,
    error: String?,
    onCerrar: () -> Unit,
    onConfirmar: (String) -> Unit,
) {
    var texto by remember { mutableStateOf("") }
    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Reportar daño",
        etiquetaAccion = if (enviando) "Enviando…" else "Reportar",
        onAccion = { onConfirmar(texto) },
        accionHabilitada = !enviando && HerramientasRules.motivoValido(texto),
        accionCargando = enviando,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(pieza, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Text("Almacén lo revisa y decide si se repara o se cambia.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            OutlinedTextField(
                value = texto,
                onValueChange = { texto = it.take(500) },
                label = { Text("¿Qué le pasó?") },
                enabled = !enviando,
                minLines = 3,
                modifier = Modifier.fillMaxWidth(),
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }
}
