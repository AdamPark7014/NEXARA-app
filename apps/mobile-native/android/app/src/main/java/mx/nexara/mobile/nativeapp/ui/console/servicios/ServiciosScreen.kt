package mx.nexara.mobile.nativeapp.ui.console.servicios

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Login
import androidx.compose.material.icons.automirrored.outlined.Logout
import androidx.compose.material.icons.outlined.PhotoCamera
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewmodel.compose.viewModel
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketDto
import mx.nexara.mobile.nativeapp.data.api.ServicioTicketFilaDto
import mx.nexara.mobile.nativeapp.data.api.resolveProtectedUploadUrl
import mx.nexara.mobile.nativeapp.ui.common.LiveCameraCaptureDialog
import mx.nexara.mobile.nativeapp.ui.common.NxAsyncImage
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.console.more.MoreAvisoDesactualizado
import mx.nexara.mobile.nativeapp.ui.console.more.MoreCabecera
import mx.nexara.mobile.nativeapp.ui.console.more.MoreTarjeta
import mx.nexara.mobile.nativeapp.ui.correcciones.CorregirBoton
import mx.nexara.mobile.nativeapp.ui.correcciones.ModuloCorreccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPastilla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEncabezadoDeModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxModalSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxScreenScaffold
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.nxFriendlyError

/**
 * Servicios en el teléfono (reestructura 14-12): los tickets de los clientes de servicio para quien va al sitio.
 * Lista con lo suyo arriba; un toque abre el ticket con un solo botón grande (entrar o salir), las fotos de antes
 * y después con la cámara, y «dejar resuelto» cuando ya están las dos fotos.
 */
@Composable
fun ServiciosScreen(vm: ServiciosViewModel = viewModel()) {
    val state by vm.state.collectAsState()
    LaunchedEffect(Unit) { vm.arrancar() }

    val lista = when (state.vista) {
        ServiciosRules.Vista.MIOS -> state.mios
        ServiciosRules.Vista.ABIERTOS -> state.abiertos
    }
    val visibles = remember(lista) { ServiciosRules.ordenar(lista.orEmpty()) }

    NxScreenScaffold(isRefreshing = state.refrescando, onRefresh = vm::refrescar) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            if (state.gestion) {
                // Ola 2 (punto 6): «Mis tickets / Abiertos» en la fila compacta de filtros, con su conteo.
                item(key = "vistas") {
                    NxEncabezadoDeModulo(
                        pastillas = ServiciosRules.Vista.entries.map { v ->
                            val n = if (v == ServiciosRules.Vista.MIOS) state.mios?.size else state.abiertos?.size
                            NxPastilla(etiqueta = v.etiqueta, conteo = n?.takeIf { it > 0 }, seleccionada = v == state.vista, onClick = { vm.cambiarVista(v) })
                        },
                    )
                }
            }
            state.aviso?.let { aviso -> item(key = "aviso") { MoreAvisoDesactualizado(aviso, onCerrar = vm::descartarAviso) } }

            when {
                state.cargando && state.mios == null -> item(key = "esqueleto") { NxSkeletonList(itemCount = 5, itemHeight = 84.dp) }
                state.error != null && state.mios == null -> item(key = "error") {
                    NxEmptyState(
                        title = nxFriendlyError(state.error),
                        subtitle = "",
                        actionLabel = "Reintentar",
                        onAction = vm::refrescar,
                        icon = IconosModulo.Servicios,
                    )
                }
                visibles.isEmpty() -> item(key = "vacio") {
                    NxEmptyState(
                        title = if (state.vista == ServiciosRules.Vista.MIOS) "No tienes tickets abiertos" else "Sin tickets abiertos",
                        subtitle = if (state.vista == ServiciosRules.Vista.MIOS) "Cuando te asignen uno, aparece aquí." else "",
                        icon = IconosModulo.Servicios,
                    )
                }
                else -> {
                    item(key = "cabecera") { MoreCabecera(titulo = "Abiertos", trailing = "${visibles.size}") }
                    items(visibles, key = { it.id }) { t -> TarjetaDeTicket(t, onOpen = { vm.abrir(t.id) }) }
                }
            }
        }
    }

    if (state.abiertoId != null) {
        FichaDeTicket(state = state, miId = vm.miId, vm = vm, onCerrar = { vm.abrir(null) })
    }
}

@Composable
private fun TarjetaDeTicket(t: ServicioTicketFilaDto, onOpen: () -> Unit) {
    MoreTarjeta(onClick = onOpen) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Top) {
            Text(
                t.titulo?.trim().orEmpty().ifEmpty { "Sin título" },
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            // Ya pasó su tiempo límite: «Va tarde» dice más que la prioridad (y no caben tres chips en el renglón).
            if (t.vencido == true) NxStatusChip("Va tarde", NxTone.Danger)
            else ServiciosRules.marcaPrioridad(t.prioridad)?.let { (texto, tono) -> NxStatusChip(texto, tono) }
            NxStatusChip(ServiciosRules.etiquetaEstado(t.estado), ServiciosRules.tonoEstado(t.estado))
        }
        val lugar = ServiciosRules.lugar(t)
        Text(
            listOfNotNull(t.folio, lugar.ifEmpty { null }).joinToString(" · "),
            style = MaterialTheme.typography.bodySmall,
            color = NxColors.Muted,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FichaDeTicket(state: ServiciosUiState, miId: Long?, vm: ServiciosViewModel, onCerrar: () -> Unit) {
    val contexto = LocalContext.current
    var camara by remember { mutableStateOf<String?>(null) }
    // «Salir» y «Dejar resuelto» comparten el renglón de nota; null = cerrado.
    var formulario by rememberSaveable { mutableStateOf<String?>(null) }
    var nota by rememberSaveable { mutableStateOf("") }

    NxModalSheet(onDismissRequest = onCerrar) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            val t = state.ticket
            when {
                t == null && state.errorTicket != null -> NxErrorBlock(state.errorTicket, onRetry = vm::reintentarTicket)
                t == null -> NxSkeletonList(itemCount = 3, itemHeight = 72.dp)
                else -> {
                    Cabecera(t)
                    state.errorAccion?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
                    val ocupado = state.ocupado != null
                    when (ServiciosRules.accion(t, miId)) {
                        ServiciosRules.Accion.ENTRADA -> NxPrimaryButton(
                            text = "Registrar entrada",
                            icon = Icons.AutoMirrored.Outlined.Login,
                            loading = state.ocupado == "entrada",
                            enabled = !ocupado,
                            onClick = vm::entrada,
                        )
                        ServiciosRules.Accion.SALIDA -> if (formulario == null) {
                            NxPrimaryButton(
                                text = "Registrar salida",
                                icon = Icons.AutoMirrored.Outlined.Logout,
                                enabled = !ocupado,
                                onClick = { formulario = "salida" },
                            )
                        }
                        ServiciosRules.Accion.NINGUNA -> Unit
                    }
                    CorregirBoton(
                        modulo = ModuloCorreccion.TICKET,
                        registro = t.id.toString(),
                        version = "${t.estado}-${t.visitas.orEmpty().count { it.salida == null }}-${t.visitas?.size}",
                        onHecho = {
                            formulario = null
                            vm.reintentarTicket()
                            vm.refrescar()
                        },
                    )

                    val fotos = ServiciosRules.fotos(t)
                    if (ServiciosRules.puedeSubirFotos(t)) {
                        NxGrupo(titulo = "Fotos") {
                            FilaDeFotos(t, "ANTES", "Antes", fotos.antes, state.ocupado == "foto-ANTES", !ocupado) { camara = "ANTES" }
                            FilaDeFotos(t, "DESPUES", "Después", fotos.despues, state.ocupado == "foto-DESPUES", !ocupado, separador = false) {
                                camara = "DESPUES"
                            }
                        }
                    }

                    if (formulario != null) {
                        FormularioDeCierre(
                            salida = formulario == "salida",
                            nota = nota,
                            onNota = { nota = it },
                            falta = ServiciosRules.faltaParaResolver(fotos),
                            ocupado = state.ocupado,
                            onSalir = { vm.salida(nota, resuelto = false); formulario = null },
                            onResolver = {
                                if (formulario == "salida") vm.salida(nota, resuelto = true) else vm.resolver(nota)
                                formulario = null
                            },
                            onCancelar = { formulario = null },
                        )
                    } else if (ServiciosRules.puedeResolver(t) && ServiciosRules.accion(t, miId) != ServiciosRules.Accion.SALIDA &&
                        (t.atiende?.id == miId || t.puedeGestionar == true)
                    ) {
                        NxSecondaryButton(text = "Dejar resuelto", enabled = !ocupado, onClick = { formulario = "resolver" }, modifier = Modifier.fillMaxWidth())
                    }

                    t.descripcion?.trim()?.takeIf { it.isNotEmpty() }?.let {
                        NxGrupo(titulo = "Qué reportaron") {
                            Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.Slate, modifier = Modifier.padding(16.dp))
                        }
                    }
                    t.sucursal?.direccion?.trim()?.takeIf { it.isNotEmpty() }?.let { dir ->
                        NxGrupo(titulo = "Dónde") {
                            NxFila(
                                principal = dir,
                                secundario = t.sucursal.ciudad,
                                negrita = false,
                                separador = false,
                                onClick = {
                                    val q = Uri.encode(listOfNotNull(dir, t.sucursal.ciudad).joinToString(", "))
                                    runCatching { contexto.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=$q"))) }
                                },
                            )
                        }
                    }
                    CajaDelTicket(state, vm)
                    val visitas = t.visitas.orEmpty()
                    if (visitas.isNotEmpty()) {
                        NxGrupo(titulo = "Visitas", pie = ServiciosRules.duracion(t.minutosEnSitio)?.let { "$it en sitio" }) {
                            visitas.forEachIndexed { i, v ->
                                NxFila(
                                    principal = v.persona?.ifBlank { null } ?: "Visita",
                                    secundario = listOfNotNull(
                                        if (v.salida == null) "En sitio ahora" else ServiciosRules.duracion(v.minutos),
                                        v.nota?.trim()?.ifEmpty { null },
                                    ).joinToString(" · "),
                                    negrita = false,
                                    separador = i < visitas.lastIndex,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    camara?.let { momento ->
        LiveCameraCaptureDialog(
            title = if (momento == "ANTES") "Foto de antes" else "Foto de después",
            requireLocation = false,
            subtitle = "Encuadra el equipo o el área de trabajo.",
            onCaptured = { foto ->
                camara = null
                vm.foto(momento, foto)
            },
            onDismiss = { camara = null },
        )
    }
}

@Composable
private fun Cabecera(t: ServicioTicketDto) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(t.titulo?.trim().orEmpty().ifEmpty { "Sin título" }, style = MaterialTheme.typography.titleLarge, color = NxColors.Slate)
        val lugar = ServiciosRules.lugar(t.cliente?.nombre, t.sucursal?.nombre, t.sucursal?.clave)
        Text(
            listOfNotNull(t.folio, lugar.ifEmpty { null }).joinToString(" · "),
            style = MaterialTheme.typography.bodyMedium,
            color = NxColors.Muted,
        )
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            NxStatusChip(ServiciosRules.etiquetaEstado(t.estado), ServiciosRules.tonoEstado(t.estado))
            ServiciosRules.marcaPrioridad(t.prioridad)?.let { (texto, tono) -> NxStatusChip(texto, tono) }
            if (t.vencido == true) NxStatusChip("Va tarde", NxTone.Danger)
        }
    }
}

@Composable
private fun FilaDeFotos(
    t: ServicioTicketDto,
    momento: String,
    etiqueta: String,
    cuantas: Int,
    subiendo: Boolean,
    habilitado: Boolean,
    separador: Boolean = true,
    onTomar: () -> Unit,
) {
    val urls = t.evidencias.orEmpty().filter { it.momento == momento }.mapNotNull { it.url }
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.weight(1f)) {
                Text(etiqueta, style = MaterialTheme.typography.titleSmall, color = NxColors.Slate)
                Text(
                    when (cuantas) {
                        0 -> "Sin foto"
                        1 -> "1 foto"
                        else -> "$cuantas fotos"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (cuantas == 0) NxColors.WarningText else NxColors.Muted,
                )
            }
            NxSecondaryButton(
                text = if (cuantas == 0) "Tomar foto" else "Otra",
                icon = Icons.Outlined.PhotoCamera,
                loading = subiendo,
                enabled = habilitado,
                onClick = onTomar,
            )
        }
        if (urls.isNotEmpty()) {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                urls.forEach { u ->
                    NxAsyncImage(
                        model = resolveProtectedUploadUrl(u),
                        contentDescription = "Foto de ${etiqueta.lowercase()}",
                        modifier = Modifier.size(72.dp).clip(RoundedCornerShape(8.dp)),
                    )
                }
            }
        }
    }
    if (separador) androidx.compose.material3.HorizontalDivider(color = NxColors.Border, modifier = Modifier.padding(start = 16.dp))
}

@Composable
private fun FormularioDeCierre(
    salida: Boolean,
    nota: String,
    onNota: (String) -> Unit,
    falta: String?,
    ocupado: String?,
    onSalir: () -> Unit,
    onResolver: () -> Unit,
    onCancelar: () -> Unit,
) {
    NxGrupo(titulo = if (salida) "Registrar salida" else "Dejar resuelto") {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxFormTextField(
                value = nota,
                onValueChange = { onNota(it.take(600)) },
                label = "Qué se hizo",
                singleLine = false,
                minLines = 3,
            )
            if (falta != null) Text(falta, style = MaterialTheme.typography.bodySmall, color = NxColors.WarningText)
            NxPrimaryButton(
                text = if (salida) "Salir y dejar resuelto" else "Dejar resuelto",
                enabled = ocupado == null && falta == null && nota.isNotBlank(),
                onClick = onResolver,
            )
            if (salida) {
                NxSecondaryButton(
                    text = "Salir, sigue pendiente",
                    enabled = ocupado == null,
                    onClick = onSalir,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            NxSecondaryButton(text = "Cancelar", enabled = ocupado == null, onClick = onCancelar, modifier = Modifier.fillMaxWidth())
        }
    }
}
