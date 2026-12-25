package mx.nexara.mobile.nativeapp.ui.console.herramientas

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitEventoDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PersonaParaKitDto
import mx.nexara.mobile.nativeapp.data.api.RevisionKitDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.ui.common.GeoPhoto
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreBotonContorno
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.viaticos.HojaDeEleccion
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSearchField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.bg

/** Kits por persona, para quien administra. Lo que se puede y cómo se dice lo resuelve [KitsDeEmpresa]. */

/** Qué hoja de kits o de la pieza está abierta. */
internal sealed interface HojaDeKits {
    data object Asignar : HojaDeKits
    /** Por id: tras guardar, la hoja enseña la pieza recién leída y no la que se tocó. */
    data class Pieza(val id: Long) : HojaDeKits
    data class Revisar(val asignacion: KitAsignacionDto) : HojaDeKits
    data class Resolver(val asignacion: KitAsignacionDto, val evento: KitEventoDto) : HojaDeKits
    data class Editar(val pieza: KitPiezaDto) : HojaDeKits
    data class Reemplazar(val pieza: KitPiezaDto) : HojaDeKits
}

internal fun LazyListScope.seccionKits(
    kits: List<KitAsignacionDto>,
    /** `false` si la lista no llegó: el aviso de arriba ya lo dice y «nadie tiene kit» sería mentira. */
    leidos: Boolean,
    consulta: String,
    hoy: LocalDate,
    onBuscar: (String) -> Unit,
    onAbrir: (KitAsignacionDto) -> Unit,
) {
    if (!leidos) return
    val personas = KitsDeEmpresa.porPersona(kits, consulta, hoy)
    val porRevisar = if (consulta.isBlank()) KitsDeEmpresa.porRevisar(kits, hoy) else emptyList()

    if (HerramientasRules.kitActivo(kits).size > 6) {
        item(key = "kits-buscar") {
            NxEncabezadoDeModulo(consulta = consulta, onConsulta = onBuscar, placeholderBusqueda = "Persona, herramienta o serie")
        }
    }
    if (personas.isEmpty()) {
        item(key = "kits-vacio") {
            if (consulta.isNotBlank()) {
                NxEmptyState(
                    title = "Sin coincidencias",
                    subtitle = "Nadie trae algo que coincida con «$consulta».",
                    actionLabel = "Limpiar búsqueda",
                    onAction = { onBuscar("") },
                    icon = IconosModulo.Herramientas,
                )
            } else {
                NxEmptyState(
                    title = "Nadie tiene kit todavía",
                    subtitle = "Con el «+» le asignas a cada quien la herramienta que trae siempre.",
                    icon = IconosModulo.Herramientas,
                )
            }
        }
        return
    }
    if (porRevisar.isNotEmpty()) {
        item(key = "kits-revisar-cabecera") {
            MoreCabecera(titulo = "Por revisar", subtitulo = "Lo atrasado y lo de la próxima semana", trailing = "${porRevisar.size}")
        }
        item(key = "kits-revisar") {
            ListaDeHerramientas(porRevisar) { asignacion ->
                FilaDeKit(asignacion, KitsDeEmpresa.cuandoToca(asignacion, hoy), asignacion.user?.nombre, onAbrir)
            }
        }
    }
    personas.forEach { persona ->
        item(key = "kits-cabecera-${persona.personaId}") {
            MoreCabecera(
                titulo = persona.nombre,
                subtitulo = if (persona.piezas.size == 1) "1 herramienta" else "${persona.piezas.size} herramientas",
            )
        }
        item(key = "kits-${persona.personaId}") {
            ListaDeHerramientas(persona.piezas) { asignacion ->
                FilaDeKit(asignacion, KitsDeEmpresa.chip(asignacion, hoy), null, onAbrir)
            }
        }
    }
}

@Composable
private fun FilaDeKit(
    asignacion: KitAsignacionDto,
    chip: Pair<String, HerramientasRules.Tono>?,
    persona: String?,
    onAbrir: (KitAsignacionDto) -> Unit,
) {
    FilaDeHerramienta(Modifier.clickable(role = Role.Button, onClickLabel = "Abrir") { onAbrir(asignacion) }) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                HerramientasRules.tituloPieza(asignacion),
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            chip?.let { NxStatusChip(it.first, it.second.nx()) }
        }
        persona?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, maxLines = 1) }
        Text(
            HerramientasRules.identificacionPieza(asignacion),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
internal fun HojasDeKits(
    hoja: HojaDeKits,
    vm: HerramientasViewModel,
    state: HerramientasUiState,
    hoy: LocalDate,
    onCambiar: (HojaDeKits?) -> Unit,
) {
    val cerrar = { onCambiar(null) }
    when (hoja) {
        HojaDeKits.Asignar -> HojaAsignarKit(
            enviando = state.enviando,
            error = state.accionError,
            buscar = vm::buscarInventario,
            cargarPersonas = vm::personasParaKit,
            onAsignar = { pieza, persona, tipo, dias -> vm.asignarKit(pieza, persona, tipo, dias, cerrar) },
            onCerrar = cerrar,
        )
        is HojaDeKits.Pieza -> {
            val asignacion = HerramientasRules.kitActivo(state.kitsEmpresa).firstOrNull { it.id == hoja.id }
            if (asignacion == null) {
                // Ya no está en su kit (la regresaron desde otro lado): no hay nada que enseñar.
                LaunchedEffect(hoja.id) { cerrar() }
            } else {
                HojaPiezaDeKit(
                    asignacion = asignacion,
                    hoy = hoy,
                    enviando = state.enviando,
                    error = state.accionError,
                    cargarRevisiones = { vm.revisionesDeKit(asignacion.id) },
                    onCadencia = { dias -> vm.programarRevision(asignacion, dias) {} },
                    onRevisar = { onCambiar(HojaDeKits.Revisar(asignacion)) },
                    onResolver = { evento -> onCambiar(HojaDeKits.Resolver(asignacion, evento)) },
                    onEditar = {
                        // El kit no dice de quién es la pieza dentro de la pieza misma: el inventario sí.
                        val pieza = state.inventario.firstOrNull { it.id == asignacion.inventoryItem?.id } ?: asignacion.inventoryItem
                        pieza?.let { onCambiar(HojaDeKits.Editar(it)) }
                    },
                    onRegresar = { vm.regresarKit(asignacion, cerrar) },
                    onCorregido = { vm.refrescar() },
                    onCerrar = cerrar,
                )
            }
        }
        is HojaDeKits.Revisar -> HojaRevisarKit(
            asignacion = hoja.asignacion,
            enviando = state.enviando,
            error = state.accionError,
            onGuardar = { estado, notas, fotos -> vm.revisarKit(hoja.asignacion, estado, notas, fotos, cerrar) },
            onCerrar = cerrar,
        )
        is HojaDeKits.Resolver -> HojaResolverDanio(
            asignacion = hoja.asignacion,
            evento = hoja.evento,
            enviando = state.enviando,
            error = state.accionError,
            onGuardar = { causa, notas, multa -> hoja.evento.id?.let { vm.resolverDanio(it, causa, notas, multa, cerrar) } },
            onCerrar = cerrar,
        )
        is HojaDeKits.Editar -> HojaEditarHerramienta(
            pieza = hoja.pieza,
            enviando = state.enviando,
            error = state.accionError,
            onGuardar = { nombre, modelo, serie, estado ->
                hoja.pieza.id?.let { vm.editarHerramienta(it, nombre, modelo, serie, estado, cerrar) }
            },
            onReemplazar = { onCambiar(HojaDeKits.Reemplazar(hoja.pieza)) },
            onCerrar = cerrar,
        )
        is HojaDeKits.Reemplazar -> HojaNuevaHerramienta(
            enviando = state.enviando,
            error = state.accionError,
            onGuardar = { nombre, modelo, serie, panoramica, fotoSerie, motivo ->
                hoja.pieza.id?.let { vm.reemplazarHerramienta(it, nombre, modelo, serie, motivo, panoramica, fotoSerie, cerrar) }
            },
            onCerrar = cerrar,
            reemplaza = hoja.pieza,
        )
    }
}

/** La pieza del kit de alguien: lo que reportó, cada cuánto se revisa y lo que se puede hacer con ella. */
@Composable
private fun HojaPiezaDeKit(
    asignacion: KitAsignacionDto,
    hoy: LocalDate,
    enviando: Boolean,
    error: String?,
    cargarRevisiones: suspend () -> List<RevisionKitDto>,
    onCadencia: (Int) -> Unit,
    onRevisar: () -> Unit,
    onResolver: (KitEventoDto) -> Unit,
    onEditar: () -> Unit,
    onRegresar: () -> Unit,
    onCorregido: () -> Unit,
    onCerrar: () -> Unit,
) {
    var corregidas by remember(asignacion.id) { mutableIntStateOf(0) }
    var revisiones by remember(asignacion.id) { mutableStateOf<List<RevisionKitDto>>(emptyList()) }
    var confirmando by remember(asignacion.id) { mutableStateOf(false) }
    LaunchedEffect(asignacion.id, corregidas) { revisiones = cargarRevisiones() }
    val reportes = KitsDeEmpresa.reportesPendientes(asignacion)
    val nombre = asignacion.user?.nombre?.trim()?.ifEmpty { null } ?: "la persona"

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = HerramientasRules.tituloPieza(asignacion),
        etiquetaAccion = if (enviando) "Guardando…" else "Revisar",
        onAccion = onRevisar,
        accionHabilitada = !enviando,
        accionCargando = enviando,
        etiquetaCancelar = "Cerrar",
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("En el kit de $nombre", style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                Text(HerramientasRules.identificacionPieza(asignacion), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                HerramientasRules.fechaCorta(asignacion.assignedAt, hoy).takeIf { it.isNotEmpty() }?.let {
                    Text("Asignada desde el $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                }
            }

            reportes.forEach { evento ->
                Column(
                    Modifier
                        .fillMaxWidth()
                        .background(NxTone.Warning.bg(), RoundedCornerShape(12.dp))
                        .padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        listOf("Reportó un daño", HerramientasRules.fechaCorta(evento.reportedAt, hoy)).filter { it.isNotEmpty() }.joinToString(" · "),
                        style = MaterialTheme.typography.labelMedium,
                        color = NxColors.WarningText,
                    )
                    Text(evento.description.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                    TextButton(onClick = { onResolver(evento) }, enabled = !enviando, modifier = Modifier.heightIn(min = AlturaToque)) {
                        Text("Resolver", fontWeight = FontWeight.SemiBold)
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("¿Cada cuánto se revisa?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                KitsDeEmpresa.cuandoToca(asignacion, hoy)?.let { (texto, _) ->
                    Text(
                        "Próxima revisión: ${HerramientasRules.fechaCorta(asignacion.proximaInspeccion, hoy)} · ${texto.lowercase()}",
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
                ChipsDeCadencia(asignacion.inspeccionCadaDias ?: 0, enabled = !enviando, onElegir = onCadencia)
            }

            if (revisiones.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Revisiones anteriores", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                    revisiones.take(5).forEach { revision ->
                        val estado = KitsDeEmpresa.Estado.de(revision.estado)
                        Column {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(
                                    listOfNotNull(
                                        HerramientasRules.fechaCorta(revision.fecha, hoy).ifEmpty { null },
                                        revision.inspector?.nombre,
                                    ).joinToString(" · "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = NxColors.Muted,
                                    modifier = Modifier.weight(1f),
                                )
                                NxStatusChip(estado.etiqueta, estado.tono.nx())
                            }
                            revision.notas?.trim()?.takeIf { it.isNotEmpty() }?.let {
                                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.Slate)
                            }
                        }
                    }
                }
            }

            CorregirBoton(
                modulo = ModuloCorreccion.KIT,
                registro = asignacion.id.toString(),
                version = reportes.size,
                onHecho = {
                    corregidas++
                    onCorregido()
                },
            )

            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }

            if (confirmando) {
                Text(
                    "Sale del kit de $nombre y queda disponible para alguien más.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Slate,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    MoreBotonContorno(
                        onClick = onRegresar,
                        enabled = !enviando,
                        modifier = Modifier.weight(1f).heightIn(min = AlturaToque),
                    ) { Text("Sí, regresarla", fontWeight = FontWeight.SemiBold) }
                    TextButton(onClick = { confirmando = false }, enabled = !enviando, modifier = Modifier.heightIn(min = AlturaToque)) {
                        Text("No")
                    }
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = onEditar, enabled = !enviando, modifier = Modifier.heightIn(min = AlturaToque)) {
                        Text("Editar", fontWeight = FontWeight.SemiBold)
                    }
                    if (KitsDeEmpresa.puedeRegresar(asignacion)) {
                        TextButton(onClick = { confirmando = true }, enabled = !enviando, modifier = Modifier.heightIn(min = AlturaToque)) {
                            Text("Regresar al almacén", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ChipsDeCadencia(elegida: Int, enabled: Boolean, onElegir: (Int) -> Unit) {
    // Una cadencia puesta en otro lado (45 días) también se ve elegida.
    val opciones = (KitsDeEmpresa.CADENCIAS + elegida).distinct().sorted()
    FilaDeChips {
        opciones.forEach { dias ->
            ChipDeOpcion(KitsDeEmpresa.etiquetaCadencia(dias), dias == elegida, enabled) { if (dias != elegida) onElegir(dias) }
        }
    }
}

@Composable
private fun ChipDeOpcion(texto: String, elegida: Boolean, enabled: Boolean, onClick: () -> Unit) {
    NxFilterChip(
        selected = elegida,
        onClick = onClick,
        enabled = enabled,
        label = { Text(texto) },
        modifier = Modifier.heightIn(min = AlturaToque),
    )
}

@Composable
private fun HojaRevisarKit(
    asignacion: KitAsignacionDto,
    enviando: Boolean,
    error: String?,
    onGuardar: (KitsDeEmpresa.Estado, String, List<GeoPhoto>) -> Unit,
    onCerrar: () -> Unit,
) {
    var estado by remember { mutableStateOf(KitsDeEmpresa.Estado.OK) }
    var notas by remember { mutableStateOf("") }
    var fotos by remember { mutableStateOf<List<GeoPhoto>>(emptyList()) }
    var camara by remember { mutableStateOf(false) }
    val falta = KitsDeEmpresa.faltaParaRevision(estado, notas)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Revisar",
        etiquetaAccion = if (enviando) "Guardando…" else "Registrar revisión",
        onAccion = { onGuardar(estado, notas, fotos) },
        accionHabilitada = !enviando && falta == null,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            EncabezadoDePieza(HerramientasRules.tituloPieza(asignacion), asignacion.user?.nombre)
            Column {
                Text("¿Cómo está?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                FilaDeChips {
                    KitsDeEmpresa.Estado.entries.forEach { opcion ->
                        ChipDeOpcion(opcion.etiqueta, opcion == estado, !enviando) { estado = opcion }
                    }
                }
            }
            NxFormTextField(
                value = notas,
                onValueChange = { notas = it.take(2000) },
                label = if (estado == KitsDeEmpresa.Estado.OK) "Notas (opcional)" else "¿Qué observaste?",
                singleLine = false,
                minLines = 3,
                imeAction = ImeAction.Done,
            )
            FotosDeEvidencia(
                titulo = "Fotos (opcional)",
                fotos = fotos,
                maximo = KitsDeEmpresa.MAX_FOTOS_REVISION,
                enabled = !enviando,
                onTomar = { camara = true },
                onQuitar = { quitada -> fotos = fotos.filter { it !== quitada } },
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }

    if (camara) {
        LiveCameraCaptureDialog(
            title = "Cómo está",
            requireLocation = false,
            captureLocation = false,
            subtitle = "Encuadra la herramienta; si hay daño, acércate.",
            onCaptured = { foto ->
                fotos = (fotos + foto).take(KitsDeEmpresa.MAX_FOTOS_REVISION)
                camara = false
            },
            onDismiss = { camara = false },
        )
    }
}

@Composable
private fun HojaResolverDanio(
    asignacion: KitAsignacionDto,
    evento: KitEventoDto,
    enviando: Boolean,
    error: String?,
    onGuardar: (KitsDeEmpresa.Causa, String, Double?) -> Unit,
    onCerrar: () -> Unit,
) {
    var causa by remember { mutableStateOf<KitsDeEmpresa.Causa?>(null) }
    var notas by remember { mutableStateOf("") }
    var monto by remember { mutableStateOf("") }
    val falta = KitsDeEmpresa.faltaParaResolver(causa, monto)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Resolver daño",
        etiquetaAccion = if (enviando) "Guardando…" else "Guardar",
        onAccion = {
            causa?.let { onGuardar(it, notas, KitsDeEmpresa.monto(monto).takeIf { _ -> causa == KitsDeEmpresa.Causa.MAL_USO }) }
        },
        accionHabilitada = !enviando && falta == null,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            EncabezadoDePieza(HerramientasRules.tituloPieza(asignacion), asignacion.user?.nombre)
            Text(evento.description.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("¿Qué pasó?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                FilaDeChips {
                    KitsDeEmpresa.Causa.entries.forEach { opcion ->
                        ChipDeOpcion(opcion.etiqueta, opcion == causa, !enviando) { causa = opcion }
                    }
                }
                causa?.let { Text(it.queSigue, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted) }
            }
            if (causa == KitsDeEmpresa.Causa.MAL_USO) {
                NxFormTextField(
                    value = monto,
                    onValueChange = { monto = it.take(12) },
                    label = "Monto de la multa",
                    keyboardType = KeyboardType.Decimal,
                )
            }
            NxFormTextField(
                value = notas,
                onValueChange = { notas = it.take(500) },
                label = "Notas (opcional)",
                singleLine = false,
                minLines = 2,
                imeAction = ImeAction.Done,
            )
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }
}

@Composable
private fun EncabezadoDePieza(titulo: String, persona: String?) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(titulo, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        persona?.trim()?.takeIf { it.isNotEmpty() }?.let {
            Text("En el kit de $it", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
}

@Composable
private fun HojaEditarHerramienta(
    pieza: KitPiezaDto,
    enviando: Boolean,
    error: String?,
    onGuardar: (nombre: String, modelo: String, serie: String, estado: String?) -> Unit,
    onReemplazar: () -> Unit,
    onCerrar: () -> Unit,
) {
    var nombre by remember { mutableStateOf(pieza.toolName.orEmpty()) }
    var modelo by remember { mutableStateOf(pieza.model.orEmpty()) }
    var serie by remember { mutableStateOf(pieza.serialNumber.orEmpty()) }
    var estado by remember { mutableStateOf(pieza.status) }
    val estados = remember(pieza) { KitsDeEmpresa.estadosEditables(pieza) }
    val falta = KitsDeEmpresa.faltaParaEditar(nombre, modelo, serie)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Editar herramienta",
        etiquetaAccion = if (enviando) "Guardando…" else "Guardar",
        onAccion = { onGuardar(nombre, modelo, serie, estado.takeIf { it != pieza.status }) },
        accionHabilitada = !enviando && falta == null,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            NxFormTextField(value = nombre, onValueChange = { nombre = it.take(120) }, label = "Nombre")
            NxFormTextField(value = modelo, onValueChange = { modelo = it.take(120) }, label = "Modelo")
            NxFormTextField(value = serie, onValueChange = { serie = it.take(120) }, label = "Número de serie", imeAction = ImeAction.Done)
            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("¿Dónde está?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                if (estados.isNotEmpty()) {
                    FilaDeChips {
                        estados.forEach { (valor, etiqueta) -> ChipDeOpcion(etiqueta, valor == estado, !enviando) { estado = valor } }
                    }
                }
                Text(KitsDeEmpresa.ayudaDeEstado(pieza), style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            }
            if (pieza.status != "RETIRED" && pieza.poseedor?.tipo != "PRESTAMO" && pieza.poseedor?.tipo != "APARTADA") {
                TextButton(onClick = onReemplazar, enabled = !enviando, modifier = Modifier.heightIn(min = AlturaToque)) {
                    Text("Reemplazar por otra…", fontWeight = FontWeight.SemiBold)
                }
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }
}

/** «Asignar herramienta»: qué pieza, a quién y cada cuánto se revisa. */
@Composable
private fun HojaAsignarKit(
    enviando: Boolean,
    error: String?,
    buscar: suspend (String) -> List<KitPiezaDto>,
    cargarPersonas: suspend () -> List<PersonaParaKitDto>,
    onAsignar: (KitPiezaDto, PersonaParaKitDto, String, Int) -> Unit,
    onCerrar: () -> Unit,
) {
    var consulta by remember { mutableStateOf("") }
    var resultados by remember { mutableStateOf<List<KitPiezaDto>?>(null) }
    var fallo by remember { mutableStateOf<String?>(null) }
    var pieza by remember { mutableStateOf<KitPiezaDto?>(null) }
    var personas by remember { mutableStateOf<List<PersonaParaKitDto>?>(null) }
    var persona by remember { mutableStateOf<PersonaParaKitDto?>(null) }
    var eligiendo by remember { mutableStateOf(false) }
    var tipo by remember { mutableStateOf("KIT") }
    var cadaDias by remember { mutableStateOf(0) }
    var intento by remember { mutableStateOf(0) }

    LaunchedEffect(intento) {
        fallo = null
        try {
            personas = cargarPersonas()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            fallo = e.toUserMessage("No se pudo cargar la lista de personas")
        }
    }
    // Cambiar la consulta cancela la búsqueda en curso: siempre gana la última letra.
    LaunchedEffect(consulta) {
        val texto = consulta.trim()
        if (texto.isEmpty()) {
            resultados = null
            return@LaunchedEffect
        }
        delay(350)
        try {
            resultados = buscar(texto)
            fallo = null
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            resultados = null
            fallo = e.toUserMessage("No se pudo buscar en el inventario")
        }
    }
    val falta = KitsDeEmpresa.faltaParaAsignar(pieza?.id, persona?.id)

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Asignar herramienta",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = if (enviando) "Asignando…" else "Asignar",
        onAccion = {
            val cual = pieza
            val quien = persona
            if (cual != null && quien != null) onAsignar(cual, quien, tipo, cadaDias)
        },
        accionHabilitada = !enviando && falta == null,
        accionCargando = enviando,
        motivoDeshabilitada = falta,
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text("¿Qué herramienta?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            val elegida = pieza
            if (elegida != null) {
                ChipDeOpcion(
                    (listOf(HerramientasRules.tituloPieza(elegida)) + HerramientasRules.renglonesPieza(elegida)).joinToString(" · "),
                    elegida = true,
                    enabled = !enviando,
                ) { pieza = null }
            } else {
                NxSearchField(value = consulta, onValueChange = { consulta = it }, placeholder = "Buscar herramienta")
                resultados?.let { lista ->
                    if (lista.isEmpty()) {
                        Text(HerramientasRules.vacioDeBusqueda(consulta).titulo, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                    }
                    lista.forEach { opcion ->
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .clickable(role = Role.Button) { pieza = opcion }
                                .heightIn(min = AlturaToque)
                                .padding(vertical = 8.dp),
                        ) {
                            Text(HerramientasRules.tituloPieza(opcion), style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate)
                            Text(
                                HerramientasRules.renglonesPieza(opcion).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall,
                                color = NxColors.Muted,
                            )
                            if (opcion.yaPedida == true) {
                                Text("Alguien ya la pidió prestada", style = MaterialTheme.typography.labelMedium, color = NxColors.WarningText)
                            }
                        }
                    }
                }
            }

            Text("¿A quién?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            MoreBotonContorno(
                onClick = { eligiendo = true },
                enabled = !enviando,
                modifier = Modifier.fillMaxWidth().heightIn(min = AlturaToque),
            ) { Text(persona?.nombre ?: "Elegir a la persona") }

            Column {
                Text("¿Cómo se la queda?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                FilaDeChips {
                    ChipDeOpcion("La trae siempre", tipo == "KIT", !enviando) { tipo = "KIT" }
                    ChipDeOpcion("Préstamo", tipo == "LOAN", !enviando) { tipo = "LOAN" }
                }
            }
            Column {
                Text("¿Cada cuánto se revisa?", style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                ChipsDeCadencia(cadaDias, enabled = !enviando) { cadaDias = it }
            }
            fallo?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText)
                if (personas == null) {
                    TextButton(onClick = { intento++ }, modifier = Modifier.heightIn(min = AlturaToque)) { Text("Reintentar") }
                }
            }
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
        }
    }

    if (eligiendo) {
        HojaDeEleccion(
            titulo = "¿A quién?",
            opciones = personas?.mapNotNull { p ->
                p.id?.let { it to listOfNotNull(p.nombre, p.puesto?.trim()?.ifEmpty { null }).joinToString(" · ") }
            },
            vacio = "No hay personal de campo activo.",
            onElegir = { (id, _) ->
                persona = personas?.firstOrNull { it.id == id }
                eligiendo = false
            },
            onCerrar = { eligiendo = false },
        )
    }
}
