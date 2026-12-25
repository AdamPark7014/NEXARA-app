package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.outlined.Gavel
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material.icons.outlined.PictureAsPdf
import androidx.compose.material.icons.outlined.Tag
import androidx.compose.material.icons.outlined.TrendingUp
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.io.File
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.PaqueteCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.PlanoCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CotizacionesRepository
import mx.nexara.mobile.nativeapp.ui.common.CampoDeComprobante
import mx.nexara.mobile.nativeapp.ui.common.ComprobanteAdjunto
import mx.nexara.mobile.nativeapp.ui.common.DocumentoDialog
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.usuarios.recordarEnvio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.util.downloadAuthedToCache
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.PlanosCotizacionRules as Reglas

@Composable
private fun MosaicoDePlano(icono: ImageVector) =
    NxMosaico(ModulosRules.tintaDe(CoreExtraModule.COTIZACIONES.key, NxTheme.colors.isDark), icono, lado = 40.dp)

/**
 * Los planos y anexos que salen en el PDF, «Agregar un paquete», los términos, lo que hoy cuesta distinto y «Asignar folio» a un borrador viejo. iOS:
 * `PlanosCotizacionView.swift`. Lo que cambia algo solo sale en un borrador; ver los anexos se puede siempre.
 */
@Composable
internal fun PlanosYPaquetes(cotizacion: CotizacionDetalleDto, onHecho: (String) -> Unit) {
    val id = cotizacion.id ?: return
    val contexto = LocalContext.current
    val repo = remember { CotizacionesRepository(contexto) }
    val envio = recordarEnvio()
    val editable = Reglas.editable(cotizacion)
    val planos = Reglas.lista(cotizacion)
    var agregando by rememberSaveable { mutableStateOf(false) }
    var eligiendoPaquete by rememberSaveable { mutableStateOf(false) }
    var editando by remember { mutableStateOf<PlanoCotizacionDto?>(null) }
    var terminos by rememberSaveable { mutableStateOf(false) }
    var abierto by remember { mutableStateOf<Pair<String, File>?>(null) }
    // Es un aviso: si no llega, no se enseña nada (como la web).
    var costos by remember(id) { mutableStateOf<List<Double>>(emptyList()) }
    LaunchedEffect(id, cotizacion.updatedAt) {
        try {
            costos = repo.costosDeHoy(id)
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
        }
    }

    fun abrir(p: PlanoCotizacionDto) = envio.enviar("No se pudo abrir el archivo") {
        val archivo = withContext(Dispatchers.IO) { downloadAuthedToCache(contexto, p.url.orEmpty(), Reglas.nombreDeArchivo(p)) }
        abierto = Reglas.titulo(p) to archivo
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (cotizacion.necesitaRefolio == true) {
            NxGrupo {
                NxFila(
                    principal = "Asignar folio",
                    secundario = Reglas.textoRefolio(cotizacion.folio),
                    maxLineasSecundario = 4,
                    inicio = { MosaicoDePlano(Icons.Outlined.Tag) },
                    onClick = {
                        envio.enviar("No se pudo asignar el folio") {
                            repo.refoliar(id)
                            onHecho(Reglas.AVISO_FOLIO)
                        }
                    }.takeIf { !envio.ocupado },
                    flecha = false,
                    separador = false,
                )
            }
        }
        TerminosCotizacionRules.avisoDeCostos(costos)?.let { (titulo, detalle) ->
            NxGrupo { NxFila(principal = titulo, secundario = detalle, inicio = { MosaicoDePlano(Icons.Outlined.TrendingUp) }, separador = false) }
        }
        if (planos.isNotEmpty() || editable) {
            NxGrupo(titulo = "Planos y anexos") {
                planos.forEachIndexed { i, p ->
                    NxFila(
                        principal = Reglas.titulo(p),
                        secundario = Reglas.detalle(p),
                        inicio = { MosaicoDePlano(if (Reglas.esPdf(p)) Icons.Outlined.PictureAsPdf else Icons.Outlined.Image) },
                        onClick = { if (editable && Reglas.esPropio(p)) editando = p else abrir(p) }.takeIf { !envio.ocupado },
                        separador = editable || i < planos.lastIndex,
                    )
                }
                if (editable) {
                    NxFila(
                        principal = "Agregar un plano o anexo",
                        secundario = "Foto, imagen o PDF. Sale en el PDF de la propuesta",
                        inicio = { MosaicoDePlano(Icons.Filled.Add) },
                        onClick = { agregando = true },
                        flecha = false,
                        separador = false,
                    )
                }
            }
        }
        if (editable) {
            NxGrupo {
                if (Reglas.admitePaquetes(cotizacion)) {
                    NxFila(
                        principal = "Agregar un paquete",
                        secundario = "Partidas ya armadas, como «Cámara bala instalada»",
                        inicio = { MosaicoDePlano(Icons.Outlined.Inventory2) },
                        onClick = { eligiendoPaquete = true },
                        flecha = false,
                    )
                }
                NxFila(
                    principal = "Editar los términos",
                    secundario = "Forma de pago, alcance, entrega, garantía y vigencia",
                    inicio = { MosaicoDePlano(Icons.Outlined.Gavel) },
                    onClick = { terminos = true },
                    flecha = false,
                    separador = false,
                )
            }
        }
        envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
    }

    if (agregando) {
        HojaAgregarPlano(
            onSubir = { archivo, nombre -> repo.subirPlano(id, archivo, Reglas.nombreAlSubir(nombre, archivo.nombre, planos.size)) },
            onHecha = { agregando = false; onHecho(Reglas.AVISO_SUBIDO) },
            onCerrar = { agregando = false },
        )
    }
    editando?.let { p ->
        HojaDePlano(
            plano = p,
            propios = Reglas.propios(cotizacion),
            repo = repo,
            cotizacionId = id,
            onAbrir = { editando = null; abrir(p) },
            onHecha = { aviso -> editando = null; onHecho(aviso) },
            onCerrar = { editando = null },
        )
    }
    if (eligiendoPaquete) {
        HojaPaquete(
            cotizacion = cotizacion,
            repo = repo,
            onHecha = { eligiendoPaquete = false; onHecho(Reglas.AVISO_PAQUETE) },
            onCerrar = { eligiendoPaquete = false },
        )
    }
    if (terminos) {
        HojaTerminos(cotizacion, repo, onHecha = { aviso -> terminos = false; onHecho(aviso) }, onCerrar = { terminos = false })
    }
    abierto?.let { (titulo, archivo) -> DocumentoDialog(archivo = archivo, titulo = titulo, onClose = { abierto = null }) }
}

@Composable
private fun HojaAgregarPlano(onSubir: suspend (ComprobanteAdjunto, String) -> Unit, onHecha: () -> Unit, onCerrar: () -> Unit) {
    val envio = recordarEnvio()
    val haptics = rememberNxHaptics()
    var archivo by remember { mutableStateOf<ComprobanteAdjunto?>(null) }
    var nombre by rememberSaveable { mutableStateOf("") }
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Agregar un plano o anexo",
        etiquetaAccion = "Agregar",
        onAccion = {
            archivo?.let { a ->
                envio.enviar("No se pudo subir el archivo") {
                    onSubir(a, nombre)
                    haptics.exito()
                    onHecha()
                }
            }
        },
        accionHabilitada = archivo != null && !envio.ocupado,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (archivo == null) "Elige el archivo" else null,
    ) {
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            CampoDeComprobante(
                comprobante = archivo,
                enabled = !envio.ocupado,
                onCambio = { archivo = it },
                titulo = "Archivo",
                hint = "Hasta 10 MB",
                tituloCamara = "Plano o anexo",
                ayudaCamara = "Encuadra la hoja completa y que se lea.",
                quitar = "Quitar el archivo",
            )
            NxFormTextField(nombre, { nombre = it.take(Reglas.MAX_NOMBRE) }, "Nombre en el PDF (opcional)")
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
}

/** Un anexo propio: verlo, cambiarle el nombre, moverlo un lugar o quitarlo. */
@Composable
private fun HojaDePlano(
    plano: PlanoCotizacionDto,
    propios: List<PlanoCotizacionDto>,
    repo: CotizacionesRepository,
    cotizacionId: Long,
    onAbrir: () -> Unit,
    onHecha: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val envio = recordarEnvio()
    val url = plano.url.orEmpty()
    var nombre by rememberSaveable(url) { mutableStateOf(Reglas.titulo(plano)) }
    var quitando by remember { mutableStateOf(false) }
    val lugar = propios.indexOfFirst { it.url == url }
    fun guardar(pasos: Int) {
        val lista = Reglas.ordenados(propios, url, nombre, pasos) ?: return onCerrar()
        envio.enviar("No se pudo guardar el anexo") {
            repo.ordenarPlanos(cotizacionId, lista)
            onHecha(Reglas.AVISO_ORDEN)
        }
    }
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Plano o anexo",
        etiquetaAccion = "Guardar",
        onAccion = { guardar(0) },
        accionHabilitada = Reglas.limpio(nombre).isNotEmpty() && !envio.ocupado,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (Reglas.limpio(nombre).isEmpty()) "Ponle nombre" else null,
    ) {
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            NxSecondaryButton("Ver el archivo", onAbrir, Modifier.fillMaxWidth(), enabled = !envio.ocupado)
            NxFormTextField(nombre, { nombre = it.take(Reglas.MAX_NOMBRE) }, "Nombre en el PDF")
            if (lugar > 0) NxSecondaryButton("Mover antes", { guardar(-1) }, Modifier.fillMaxWidth(), enabled = !envio.ocupado)
            if (lugar in 0 until propios.lastIndex) {
                NxSecondaryButton("Mover después", { guardar(1) }, Modifier.fillMaxWidth(), enabled = !envio.ocupado)
            }
            NxTextButton("Quitar de la propuesta", { quitando = true }, Modifier.fillMaxWidth(), enabled = !envio.ocupado, contentColor = NxColors.DangerText)
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
    if (quitando) {
        AlertDialog(
            onDismissRequest = { quitando = false },
            title = { Text("¿Quitar este anexo?") },
            text = { Text("Deja de salir en el PDF. Para volver a ponerlo hay que subirlo otra vez.") },
            confirmButton = {
                NxTextButton("Quitar", {
                    quitando = false
                    envio.enviar("No se pudo quitar el anexo") {
                        repo.quitarPlano(cotizacionId, url)
                        onHecha(Reglas.AVISO_QUITADO)
                    }
                }, contentColor = NxColors.DangerText)
            },
            dismissButton = { NxTextButton("Volver", { quitando = false }) },
        )
    }
}

@Composable
private fun HojaPaquete(cotizacion: CotizacionDetalleDto, repo: CotizacionesRepository, onHecha: () -> Unit, onCerrar: () -> Unit) {
    val envio = recordarEnvio()
    val haptics = rememberNxHaptics()
    var paquetes by remember { mutableStateOf<List<PaqueteCotizacionDto>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableIntStateOf(0) }
    var clave by rememberSaveable { mutableStateOf<String?>(null) }
    var cantidad by rememberSaveable { mutableStateOf("1") }
    LaunchedEffect(intento) {
        error = null
        try {
            paquetes = repo.paquetes().filter { !it.clave.isNullOrBlank() }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar los paquetes")
        }
    }
    val elegido = paquetes?.firstOrNull { it.clave == clave }
    val n = Reglas.cantidad(cantidad)
    NxSheet(
        onDismiss = { if (!envio.ocupado) onCerrar() },
        titulo = "Agregar un paquete",
        etiquetaAccion = "Agregar",
        onAccion = {
            val c = elegido?.clave
            if (c != null && n != null) {
                envio.enviar("No se pudo agregar el paquete") {
                    repo.agregarPaquete(cotizacion.id ?: return@enviar, c, n)
                    haptics.exito()
                    onHecha()
                }
            }
        },
        accionHabilitada = elegido != null && n != null && !envio.ocupado,
        accionCargando = envio.ocupado,
        motivoDeshabilitada = if (elegido == null) "Elige un paquete" else if (n == null) "Escribe cuántos" else null,
    ) {
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val lista = paquetes
            when {
                error != null -> NxErrorBlock(error.orEmpty(), onRetry = { intento++ })
                lista == null -> NxSkeletonList(itemCount = 3)
                lista.isEmpty() -> Text("Todavía no hay paquetes armados.", style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
                elegido == null -> NxGrupo {
                    lista.forEachIndexed { i, p ->
                        NxFila(
                            principal = p.titulo.orEmpty(),
                            secundario = p.descripcion,
                            maxLineasSecundario = 4,
                            onClick = { clave = p.clave },
                            separador = i < lista.lastIndex,
                        )
                    }
                }
                else -> {
                    NxGrupo {
                        NxFila(
                            principal = elegido.titulo.orEmpty(),
                            secundario = elegido.partidas.orEmpty().mapNotNull { it.name }.joinToString("\n").ifEmpty { elegido.descripcion },
                            maxLineasSecundario = 20,
                            separador = false,
                        )
                    }
                    NxTextButton("Elegir otro", { clave = null }, enabled = !envio.ocupado)
                    NxFormTextField(cantidad, { cantidad = it.filter(Char::isDigit).take(4) }, "Cuántos", keyboardType = KeyboardType.Number)
                    Text(
                        if (Reglas.yaTiene(cotizacion, elegido.clave)) {
                            "Ya está en esta cotización: sus partidas se cambian por esta cantidad y se pierden los precios que hayas ajustado."
                        } else {
                            "Los precios son de referencia. Ajústalos con «Editar»."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = NxColors.Muted,
                    )
                }
            }
            envio.error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
        }
    }
}
