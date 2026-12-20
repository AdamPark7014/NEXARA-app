package mx.nexara.mobile.nativeapp.ui.console.ventas

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Call
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ClienteReconocidoDto
import mx.nexara.mobile.nativeapp.data.api.NuevoProspectoBody
import mx.nexara.mobile.nativeapp.data.api.OportunidadDto
import mx.nexara.mobile.nativeapp.data.api.ProspectoDto
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreFab
import mx.nexara.mobile.nativeapp.ui.console.more.MoreSelectorDeVista
import mx.nexara.mobile.nativeapp.ui.console.more.MorePastilla
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.console.operativo.OperativoRules
import mx.nexara.mobile.nativeapp.ui.console.operativo.hoyMexico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDineroText
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.nxCifrasVisibles
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSnackbarHost
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxSnackbarHostState

/** Qué hoja está abierta. Una a la vez. */
private sealed interface HojaVentas {
    data object Nuevo : HojaVentas
    data class Convertir(val p: ProspectoDto) : HojaVentas
    data class PerderProspecto(val p: ProspectoDto) : HojaVentas
    data class Mandar(val p: ProspectoDto, val c: ClienteReconocidoDto) : HojaVentas
    data class Mover(val o: OportunidadDto, val etapa: String) : HojaVentas
    data class PerderOportunidad(val o: OportunidadDto) : HojaVentas
}

/**
 * Ventas en el teléfono (9.1 y 9.2): los prospectos de quien vende y su embudo. Lo ve quien vende por su puesto o
 * porque le prendieron «También vende» en la web (la API lo suma a su menú). Cada quien ve lo suyo y lo que nadie ha
 * tomado; coordinación y dirección, además, al equipo.
 */
@Composable
fun VentasScreen(
    vm: VentasViewModel = viewModel(),
    onAbrirProyecto: (Long) -> Unit = {},
) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }
    val snackbar = rememberNxSnackbarHostState()
    LaunchedEffect(state.aviso) {
        state.aviso?.let {
            vm.avisoVisto()
            snackbar.showSnackbar(it)
        }
    }
    var hoja by remember { mutableStateOf<HojaVentas?>(null) }
    val cerrar = { hoja = null; vm.limpiarErrorHoja() }
    val hoy = remember { hoyMexico() }
    val esEmbudo = state.seccion == VentasRules.Seccion.EMBUDO
    val cargado = if (esEmbudo) state.embudo != null else state.prospectos != null
    val vistas = VentasRules.vistas(state.seccion, state.veEquipo)
    val vistaActual = if (esEmbudo) VentasRules.vistaDelEmbudo(state.vista) else state.vista

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
      Column(Modifier.fillMaxSize()) {
        // QUÉ se ve (Prospectos · Embudo): las pestañas de subrayado del sistema, no otra fila de chips.
        MoreSelectorDeVista(
            VentasRules.Seccion.entries.map { s ->
                val n = if (s == VentasRules.Seccion.PROSPECTOS) state.resumen?.prospectosMios else state.resumen?.oportunidades
                MorePastilla(etiqueta = s.etiqueta, conteo = n?.takeIf { it > 0 }, seleccionada = s == state.seccion) { vm.cambiarSeccion(s) }
            },
        )
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 12.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Ola 1 de UI/UX (punto 4): cifras en una línea y sin ceros, UNA fila de filtros (vista y estado) con la lupa al final.
            val cifras = state.resumen?.let { r ->
                listOf(
                    NxMetric("mios", "Mis prospectos", "${r.prospectosMios ?: 0}"),
                    NxMetric("sin", "Sin dueño", "${r.prospectosSinDueno ?: 0}"),
                    NxMetric("opo", "Oportunidades", "${r.oportunidades ?: 0}"),
                    NxMetric("juego", "En juego", VentasRules.pesos(r.valorAbierto)),
                )
            }.orEmpty()
            val pastillas = buildList {
                if (vistas.size > 1) {
                    vistas.forEach { v -> add(NxPastilla(etiqueta = v.etiqueta, seleccionada = v == vistaActual, onClick = { vm.cambiarVista(v) })) }
                }
                if (!esEmbudo) {
                    VentasRules.Estado.entries.forEachIndexed { i, e ->
                        add(NxPastilla(etiqueta = e.etiqueta, seleccionada = e == state.estado, grupoNuevo = i == 0 && vistas.size > 1, onClick = { vm.cambiarEstado(e) }))
                    }
                }
            }
            if (nxCifrasVisibles(cifras).isNotEmpty() || pastillas.isNotEmpty() || !esEmbudo) {
                item(key = "encabezado") {
                    NxEncabezadoDeModulo(
                        cifras = cifras,
                        pastillas = pastillas,
                        consulta = state.buscar.takeIf { !esEmbudo },
                        onConsulta = vm::buscar,
                        placeholderBusqueda = "Nombre, empresa, correo o teléfono",
                    )
                }
            }
            when {
                !cargado && state.error != null -> item(key = "error") {
                    NxEmptyState(title = nxFriendlyError(state.error), subtitle = "", actionLabel = "Reintentar", onAction = vm::refrescar)
                }
                !cargado -> item(key = "esqueleto") { NxSkeletonList(itemCount = 4, itemHeight = 96.dp) }
                esEmbudo -> embudo(state, hoy, onMover = { o, etapa -> hoja = HojaVentas.Mover(o, etapa) })
                else -> {
                    val filas = state.prospectos?.filas.orEmpty()
                    if (filas.isEmpty()) {
                        item(key = "vacio") {
                            val v = VentasRules.vacio(state.seccion, state.estado, state.vista, state.buscar.isNotBlank())
                            NxEmptyState(title = v.titulo, subtitle = v.texto)
                        }
                    } else {
                        items(filas, key = { "p${it.id}" }) { p ->
                            val a = VentasRules.acciones(p, state.veEquipo, state.prospectos?.puedes)
                            TarjetaProspecto(p, conEstado = true) {
                                AccionesProspecto(
                                    a = a,
                                    espera = state.ocupado == p.id,
                                    onTomar = { vm.tomar(p) },
                                    onConvertir = { hoja = HojaVentas.Convertir(p) },
                                    onMandar = { c -> hoja = HojaVentas.Mandar(p, c) },
                                    onPerder = { hoja = HojaVentas.PerderProspecto(p) },
                                    onReabrir = { vm.reabrir(p) },
                                )
                            }
                        }
                    }
                }
            }
        }
      }
        MoreFab(text = "Nuevo prospecto", icon = Icons.Outlined.PersonAdd, onClick = { hoja = HojaVentas.Nuevo })
        NxSnackbarHost(snackbar, modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 72.dp))
    }

    when (val h = hoja) {
        null -> Unit
        HojaVentas.Nuevo -> HojaNuevoProspecto(state.guardando, state.errorHoja, onGuardar = { vm.crearProspecto(it) { hoja = null } }, onCerrar = cerrar)
        is HojaVentas.Convertir -> HojaConvertir(h.p, state.guardando, state.errorHoja, onGuardar = { t, v, c -> vm.convertir(h.p, t, v, c) { hoja = null } }, onCerrar = cerrar)
        is HojaVentas.PerderProspecto -> HojaMotivo(
            titulo = "Prospecto perdido",
            nombre = VentasRules.quienEs(h.p),
            boton = "Marcar como perdido",
            guardando = state.guardando,
            error = state.errorHoja,
            onGuardar = { vm.perderProspecto(h.p, it) { hoja = null } },
            onCerrar = cerrar,
        )
        is HojaVentas.Mandar -> HojaMandarProspecto(h.p, h.c, state.guardando, state.errorHoja, onMandar = { t ->
            vm.mandar(h.p, h.c, t) { r ->
                hoja = null
                if (r.destino == "proyecto") r.id?.let(onAbrirProyecto)
            }
        }, onCerrar = cerrar)
        is HojaVentas.Mover -> HojaMover(h.o, h.etapa, onElegir = { etapa ->
            if (etapa == "LOST") {
                hoja = HojaVentas.PerderOportunidad(h.o)
            } else {
                hoja = null
                if (etapa != h.etapa) vm.moverOportunidad(h.o.id, h.o.titulo, etapa)
            }
        }, onCerrar = cerrar)
        is HojaVentas.PerderOportunidad -> HojaMotivo(
            titulo = "Oportunidad perdida",
            nombre = h.o.titulo.orEmpty(),
            boton = "Marcar como perdida",
            guardando = state.guardando,
            error = state.errorHoja,
            onGuardar = { vm.perderOportunidad(h.o.id, it) { hoja = null } },
            onCerrar = cerrar,
        )
    }
}

/** El embudo: lo que está en juego arriba y una sección por etapa. */
private fun androidx.compose.foundation.lazy.LazyListScope.embudo(
    state: VentasUiState,
    hoy: String,
    onMover: (OportunidadDto, String) -> Unit,
) {
    val e = state.embudo ?: return
    val abierto = e.abierto
    if ((abierto?.cuantas ?: 0) == 0) {
        item(key = "vacio-embudo") {
            val v = VentasRules.vacio(VentasRules.Seccion.EMBUDO, state.estado, state.vista, false)
            NxEmptyState(title = v.titulo, subtitle = v.texto)
        }
        return
    }
    item(key = "suma") {
        MoreTarjeta {
            Text(VentasRules.oportunidades(abierto?.cuantas ?: 0), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
            Text(
                "En juego ${VentasRules.pesos(abierto?.total)} · Esperado ${VentasRules.pesos(abierto?.esperado)}",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Slate,
            )
            Text("El esperado cuenta cada oportunidad según la etapa en la que va.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
        }
    }
    e.columnas.orEmpty().forEach { c ->
        val etapa = c.etapa.orEmpty()
        item(key = "cab-$etapa") {
            MoreCabecera(
                titulo = c.etiqueta ?: VentasRules.etiquetaEtapa(etapa),
                trailing = if ((c.cuantas ?: 0) > 0) "${c.cuantas} · ${VentasRules.pesos(c.total)}" else "0",
            )
        }
        val ops = c.oportunidades.orEmpty()
        if (ops.isEmpty()) {
            item(key = "nada-$etapa") { LineaSecundaria("Nada en esta etapa.") }
        } else {
            items(ops, key = { "o${it.id}" }) { o ->
                TarjetaOportunidad(o, hoy, espera = state.ocupado == o.id, onMover = { onMover(o, etapa) })
            }
        }
    }
}

@Composable
private fun TarjetaOportunidad(o: OportunidadDto, hoy: String, espera: Boolean, onMover: () -> Unit) {
    val contexto = LocalContext.current
    MoreTarjeta {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(o.titulo.orEmpty(), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
                o.quien?.trim()?.ifEmpty { null }?.let { LineaSecundaria(it) }
            }
            NxDineroText(VentasRules.pesos(o.valor), style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
        }
        val (cierre, vencida) = VentasRules.textoCierre(o.cierre, hoy)
        NxStatusChip(cierre, if (vencida) NxTone.Danger else NxTone.Neutral)
        if (o.mia != true) o.lleva?.nombre?.trim()?.ifEmpty { null }?.let { LineaSecundaria("La lleva $it") }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxSecondaryButton(text = "Mover de etapa", onClick = onMover, enabled = !espera, loading = espera, modifier = Modifier.weight(1f))
            OperativoRules.marcar(o.telefono)?.let { tel ->
                NxSecondaryButton(
                    text = "Llamar",
                    icon = Icons.Outlined.Call,
                    onClick = { runCatching { contexto.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse(tel))) } },
                )
            }
        }
    }
}

@Composable
private fun AccionesProspecto(
    a: VentasRules.Acciones,
    espera: Boolean,
    onTomar: () -> Unit,
    onConvertir: () -> Unit,
    onMandar: (ClienteReconocidoDto) -> Unit,
    onPerder: () -> Unit,
    onReabrir: () -> Unit,
) {
    a.loLleva?.let { LineaSecundaria("Lo lleva $it") }
    if (!a.alguna) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (a.tomar) {
            NxPrimaryButton(text = "Tomar", onClick = onTomar, loading = espera, enabled = !espera)
            LineaSecundaria("Nadie lo lleva todavía. Si lo tomas queda a tu nombre.")
        }
        if (a.convertir) NxPrimaryButton(text = "Convertir en oportunidad", onClick = onConvertir, enabled = !espera)
        a.mandar.forEach { c ->
            NxSecondaryButton(text = VentasRules.textoMandar(c), onClick = { onMandar(c) }, enabled = !espera, modifier = Modifier.fillMaxWidth())
        }
        if (a.perder) NxSecondaryButton(text = "Se perdió", onClick = onPerder, enabled = !espera, modifier = Modifier.fillMaxWidth())
        if (a.reabrir) NxSecondaryButton(text = "Reabrir", onClick = onReabrir, enabled = !espera, loading = espera, modifier = Modifier.fillMaxWidth())
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun HojaNuevoProspecto(guardando: Boolean, error: String?, onGuardar: (NuevoProspectoBody) -> Unit, onCerrar: () -> Unit) {
    var nombre by rememberSaveable { mutableStateOf("") }
    var empresa by rememberSaveable { mutableStateOf("") }
    var telefono by rememberSaveable { mutableStateOf("") }
    var correo by rememberSaveable { mutableStateOf("") }
    var origen by rememberSaveable { mutableStateOf("recomendacion") }
    var notas by rememberSaveable { mutableStateOf("") }
    val datos = { NuevoProspectoBody(nombre, empresa, telefono, correo, origen, notas) }
    NxModalSheet(onDismissRequest = { if (!guardando) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Nuevo prospecto", style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
            Text("Queda a tu nombre. Con un teléfono o un correo basta para encontrarlo.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            NxFormTextField(value = nombre, onValueChange = { nombre = it.take(180) }, label = "Nombre de la persona")
            NxFormTextField(value = empresa, onValueChange = { empresa = it.take(200) }, label = "Empresa")
            NxFormTextField(value = telefono, onValueChange = { telefono = it.take(60) }, label = "Teléfono", keyboardType = KeyboardType.Phone)
            NxFormTextField(value = correo, onValueChange = { correo = it.take(200) }, label = "Correo", keyboardType = KeyboardType.Email)
            Text("¿Cómo llegó?", style = MaterialTheme.typography.labelLarge, color = NxColors.Slate)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                VentasRules.ORIGENES.forEach { (id, etiqueta) ->
                    NxFilterChip(selected = id == origen, onClick = { origen = id }, label = { Text(etiqueta) })
                }
            }
            NxFormTextField(
                value = notas,
                onValueChange = { notas = it.take(4000) },
                label = "Lo que busca (opcional)",
                singleLine = false,
                minLines = 3,
                error = error,
                imeAction = ImeAction.Default,
            )
            NxPrimaryButton(text = "Guardar prospecto", loading = guardando, enabled = !guardando, onClick = { onGuardar(datos()) })
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaConvertir(p: ProspectoDto, guardando: Boolean, error: String?, onGuardar: (String, String, String) -> Unit, onCerrar: () -> Unit) {
    var titulo by rememberSaveable(p.id) { mutableStateOf(VentasRules.tituloSugerido(p.mensaje)) }
    var valor by rememberSaveable(p.id) { mutableStateOf("") }
    var cierre by rememberSaveable(p.id) { mutableStateOf("") }
    NxModalSheet(onDismissRequest = { if (!guardando) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text("Convertir en oportunidad", style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
            Text("${VentasRules.quienEs(p)} pasa al embudo, en «Primer contacto».", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            NxFormTextField(value = titulo, onValueChange = { titulo = it.take(220) }, label = "De qué es")
            NxFormTextField(value = valor, onValueChange = { valor = it.take(16) }, label = "Monto estimado, en pesos sin IVA (opcional)", keyboardType = KeyboardType.Decimal)
            DatePickerField(label = "Cierre esperado (opcional)", value = cierre, onValueChange = { cierre = it })
            p.mensaje?.trim()?.ifEmpty { null }?.let { m ->
                NxGrupo(titulo = "Lo que busca") { NxFila(principal = m, separador = false, negrita = false, maxLineasPrincipal = 6) }
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
            NxPrimaryButton(text = "Crear oportunidad", loading = guardando, enabled = !guardando && titulo.isNotBlank(), onClick = { onGuardar(titulo, valor, cierre) })
        }
    }
}

/** Perder un prospecto o una oportunidad siempre pide el motivo: sirve para vender mejor. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaMotivo(
    titulo: String,
    nombre: String,
    boton: String,
    guardando: Boolean,
    error: String?,
    onGuardar: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    var motivo by rememberSaveable { mutableStateOf("") }
    NxModalSheet(onDismissRequest = { if (!guardando) onCerrar() }) {
        Column(
            Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(titulo, style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
            Text(nombre, style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
            NxFormTextField(
                value = motivo,
                onValueChange = { motivo = it.take(300) },
                label = "Por qué se perdió",
                singleLine = false,
                minLines = 3,
                error = error,
                imeAction = ImeAction.Default,
            )
            Text("Precio, tiempo, ya compró con otro… Lo ve dirección para vender mejor.", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
            NxPrimaryButton(text = boton, loading = guardando, enabled = !guardando && motivo.isNotBlank(), onClick = { onGuardar(motivo) })
        }
    }
}

/** A dónde va la oportunidad: las cinco etapas, ganarla o perderla (perderla pide el motivo). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun HojaMover(o: OportunidadDto, actual: String, onElegir: (String) -> Unit, onCerrar: () -> Unit) {
    NxModalSheet(onDismissRequest = onCerrar) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Mover «${o.titulo.orEmpty()}»", style = MaterialTheme.typography.titleLarge, color = NxColors.Slate, maxLines = 2, overflow = TextOverflow.Ellipsis)
            NxGrupo {
                VentasRules.ETAPAS.forEachIndexed { i, (id, etiqueta) ->
                    NxFila(
                        principal = etiqueta,
                        secundario = when {
                            id == actual -> "Aquí está ahora"
                            id == "WON" -> "La cierra y sale del embudo"
                            id == "LOST" -> "Pide el motivo y sale del embudo"
                            else -> null
                        },
                        onClick = { onElegir(id) },
                        separador = i < VentasRules.ETAPAS.lastIndex,
                        negrita = id == actual,
                    )
                }
            }
        }
    }
}
