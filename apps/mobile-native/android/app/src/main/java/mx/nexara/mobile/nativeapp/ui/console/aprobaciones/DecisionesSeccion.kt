package mx.nexara.mobile.nativeapp.ui.console.aprobaciones

import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.clickable
import mx.nexara.mobile.nativeapp.ui.console.viaticos.VisorDeComprobante
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import mx.nexara.mobile.nativeapp.ui.enterprise.NxBotonDeFila
import androidx.compose.ui.Alignment
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.OpenInFull
import androidx.compose.material3.Icon
import androidx.compose.ui.platform.LocalConfiguration
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxEnPanelDerecho
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVentana
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import mx.nexara.mobile.nativeapp.ui.common.ProtectedImage
import mx.nexara.mobile.nativeapp.ui.enterprise.nxRenglonAbierto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import mx.nexara.mobile.nativeapp.ui.console.inicio.RenglonDeDecision
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.inicio.InicioV2Rules
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorBlock
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTinta
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton

/**
 * «Lo que me toca decidir» en la bandeja de Aprobaciones (20-12-2026): viáticos, gastos, multas, permisos, préstamos de
 * vehículo, herramientas, cotizaciones por revisar y lo demás que se aprueba, cada uno con lo necesario para decidir sin salir de aquí. Lo que se enseña y a qué ruta va cada
 * decisión vive en [DecisionesRules] (se prueba sin Android).
 *
 *  · Cada fila dice qué es y «persona · $monto · detalle» antes de los botones.
 *  · **Un toque aprueba** («Autorizar» en gastos, «Aprobar» en vehículos y herramientas); **«Rechazar» abre una hoja** que pide el
 *    motivo (mínimo 5 letras). «Rechazar» va a la izquierda y con contorno: la única llena es la que se vino a hacer.
 *  · Lo que no se aprueba aquí dice por qué (`motivoNo`); las cotizaciones solo se abren con «Revisar».
 *  · Lo que no tiene vuelta (una baja) se confirma antes: `confirmar` lo manda la API.
 *  · Solo en línea: sin señal los botones se apagan y una cinta lo dice. Con una decisión en camino se apagan todos (doble toque).
 */

/** Alto de los botones de decisión: 52 dp, como los del resto de la pantalla (se pulsa caminando). */

/** Las filas de «Lo que me toca decidir», dentro de la lista de la pantalla. No pinta nada si no hay grupos ni error. */
internal fun LazyListScope.seccionDecisiones(
    grupos: List<DecisionesRules.Grupo>,
    errorDeLectura: String?,
    decidiendo: String?,
    hayDecisionEnCamino: Boolean,
    enLinea: Boolean,
    abre: Set<DecisionesRules.Destino>,
    onReintentar: () -> Unit,
    onAprobar: (DecisionesRules.Elemento) -> Unit,
    onRechazar: (DecisionesRules.Elemento) -> Unit,
    onRevisar: (DecisionesRules.Elemento) -> Unit,
    /** En tableta acostada, abre el detalle a la derecha; `null` = se abre en su renglón. */
    onAbrir: ((DecisionesRules.Elemento) -> Unit)? = null,
) {
    if (grupos.isEmpty() && errorDeLectura == null) return

    if (errorDeLectura != null) {
        item(key = "decisiones-error") { NxErrorBlock(errorDeLectura, onRetry = onReintentar) }
    }
    // Sin señal los botones de decidir se apagan: se dice por qué, arriba y una sola vez.
    if (!enLinea && grupos.any { it.clave.seDecideAqui }) {
        item(key = "decisiones-sin-senal") { CintaSinSenal() }
    }
    grupos.forEach { grupo ->
        item(key = "decisiones-${grupo.claveApi}") {
            GrupoDeDecisiones(
                grupo = grupo,
                decidiendo = decidiendo,
                bloqueada = !DecisionesRules.puedeDecidir(enLinea, hayDecisionEnCamino),
                abre = abre,
                onAprobar = onAprobar,
                onRechazar = onRechazar,
                onRevisar = onRevisar,
                onAbrir = onAbrir,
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
    abre: Set<DecisionesRules.Destino>,
    onAprobar: (DecisionesRules.Elemento) -> Unit,
    onRechazar: (DecisionesRules.Elemento) -> Unit,
    onRevisar: (DecisionesRules.Elemento) -> Unit,
    onAbrir: ((DecisionesRules.Elemento) -> Unit)?,
) {
    // Los mismos renglones de «Te toca decidir» del Inicio: se aprueba de un toque y, al tocar el renglón, se lee completo o se rechaza.
    var elegida by rememberSaveable(grupo.claveApi) { mutableStateOf<String?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        NxSectionTitle(title = DecisionesRules.tituloDeGrupo(grupo), subtitle = DecisionesRules.resumen(grupo))
        NxGrupo(vidrio = true) {
            grupo.elementos.forEachIndexed { i, elemento ->
                key(elemento.llave) {
                    if (i > 0) HorizontalDivider(Modifier.padding(start = 62.dp), thickness = 0.5.dp, color = NxTheme.colors.borderSubtle)
                    val botones = DecisionesRules.botones(elemento, abre)
                    if (onAbrir != null) {
                        // Con el detalle al lado, el renglón solo elige: se decide allá, viendo el comprobante y el motivo.
                        Box(Modifier.nxRenglonAbierto(elemento.idEnPanel)) {
                            RenglonDeDecision(
                                elemento = elemento,
                                abierto = false,
                                botones = DecisionesRules.Botones.NINGUNO,
                                enCamino = decidiendo == elemento.llave,
                                bloqueada = bloqueada,
                                onAprobar = {},
                                onRevisar = {},
                                onTocar = { if (decidiendo == null) onAbrir(elemento) },
                            )
                        }
                    } else {
                    val abierto = elegida == elemento.llave
                    RenglonDeDecision(
                        elemento = elemento,
                        abierto = abierto,
                        botones = botones,
                        enCamino = decidiendo == elemento.llave,
                        bloqueada = bloqueada,
                        linea = if (abierto) DecisionesRules.lineaEnInicio(elemento, conGrupo = false) else DecisionesRules.lineaDeBandeja(elemento),
                        onAprobar = { onAprobar(elemento) },
                        onRevisar = { onRevisar(elemento) },
                        onTocar = { if (decidiendo == null) elegida = if (abierto) null else elemento.llave },
                    )
                    if (abierto) {
                        FilaDeDecision(
                            elemento = elemento,
                            separador = false,
                            botones = botones,
                            enCamino = decidiendo == elemento.llave,
                            bloqueada = bloqueada,
                            soloAcciones = true,
                            onAprobar = { onAprobar(elemento) },
                            onRechazar = { onRechazar(elemento) },
                            onRevisar = { onRevisar(elemento) },
                        )
                    }
                    }
                }
            }
            // La API manda las 20 más viejas de cada grupo.
            val faltan = grupo.cantidad - grupo.elementos.size
            if (faltan > 0) {
                HorizontalDivider(color = NxColors.BorderSubtle, thickness = 0.5.dp)
                Text(
                    "Y $faltan más. Salen aquí cuando decidas estas.",
                    style = MaterialTheme.typography.bodySmall,
                    color = NxColors.Muted,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                )
            }
        }
    }
}

/** Una solicitud con sus botones. La usan la bandeja y «Te toca decidir» del Inicio. */
@Composable
internal fun FilaDeDecision(
    elemento: DecisionesRules.Elemento,
    separador: Boolean,
    botones: DecisionesRules.Botones,
    enCamino: Boolean,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
    onRevisar: () -> Unit,
    /** La línea bajo el título; en Inicio dice además de qué grupo es. */
    linea: String = DecisionesRules.linea(elemento),
    /** El título ya lo pinta el renglón de Inicio: aquí solo el motivo y los botones. */
    soloAcciones: Boolean = false,
) {
    val oscuro = NxTheme.colors.isDark
    // Aprobar algo que no tiene vuelta pregunta antes, con lo que pasa al aprobarlo.
    var confirmando by remember(elemento.llave) { mutableStateOf(false) }
    val (tinta, icono) = remember(elemento.clave, oscuro) { tintaEIconoDeDecision(elemento.clave, oscuro) }
    // La línea de siempre y, si no se puede aprobar aquí, su motivo en texto secundario.
    val secundario = listOfNotNull(
        linea.takeIf { it.isNotBlank() },
        DecisionesRules.motivoNoSeDecide(elemento),
    ).joinToString("\n")
    val acciones: (@Composable () -> Unit)? = if (botones == DecisionesRules.Botones.NINGUNO) {
            null
        } else {
            {
                // Acciones de renglón (maqueta v4): a la derecha y suaves; el par de botones grandes por solicitud llenaba la pantalla.
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    when (botones) {
                        DecisionesRules.Botones.DECIDIR -> {
                            TextButton(
                                onClick = onRechazar,
                                enabled = !bloqueada,
                                modifier = Modifier.semantics { contentDescription = "Rechazar ${elemento.titulo}" },
                            ) { Text("Rechazar", color = if (bloqueada) NxTheme.colors.fg2 else NxTheme.colors.dangerText) }
                            NxBotonDeFila(
                                if (enCamino) "Enviando…" else DecisionesRules.textoAccion(elemento),
                                onClick = { if (elemento.confirmar != null) confirmando = true else onAprobar() },
                                habilitado = !bloqueada && !enCamino,
                                modifier = Modifier.semantics { contentDescription = "${DecisionesRules.textoAccion(elemento)} ${elemento.titulo}" },
                            )
                        }
                        DecisionesRules.Botones.REVISAR -> NxBotonDeFila(
                            DecisionesRules.textoAccion(elemento),
                            onClick = onRevisar,
                            modifier = Modifier.semantics { contentDescription = "Revisar ${elemento.titulo}" },
                        )
                        DecisionesRules.Botones.NINGUNO -> Unit
                    }
                }
            }
        }
    if (soloAcciones) {
        // Al abrirse bajan la foto y los botones: la pantalla se mueve sola hasta ellos, o quedaban fuera al final de la lista.
        Column(Modifier.fillMaxWidth().nxSeVe(elemento.llave).padding(start = 14.dp, end = 14.dp, bottom = 12.dp)) {
            ComprobanteDeDecision(elemento, Modifier.padding(bottom = 8.dp))
            if (elemento.claveApi == "viaticos") VerLoQueSeFirma(elemento.titulo, "VIATIC", elemento.id)
            DecisionesRules.motivoNoSeDecide(elemento)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = NxTheme.colors.fg2) }
            acciones?.invoke()
        }
    } else {
        // Los botones van debajo de la fila, no dentro del texto: así el ícono queda a la altura del título, como en iPhone.
        Column(Modifier.fillMaxWidth()) {
            NxFila(
                principal = elemento.titulo,
                secundario = DecisionesRules.sinPartirFechas(secundario),
                inicio = { NxMosaico(tinta, icono, lado = 40.dp, clave = dibujoDeDecision(elemento.clave)) },
                flecha = false,
                separador = separador && acciones == null,
                maxLineasSecundario = 3,
            )
            if (acciones != null) {
                Box(Modifier.fillMaxWidth().padding(start = NxMedidas.MargenLateral, end = NxMedidas.MargenLateral, bottom = 4.dp)) { acciones() }
                if (separador) HorizontalDivider(Modifier.padding(start = 68.dp), thickness = 0.5.dp, color = NxTheme.colors.borderSubtle)
            }
        }
    }
    if (confirmando) {
        AlertDialog(
            onDismissRequest = { confirmando = false },
            title = { Text("¿${DecisionesRules.textoAccion(elemento)}: ${elemento.titulo}?") },
            text = { Text(elemento.confirmar.orEmpty()) },
            confirmButton = {
                TextButton(onClick = {
                    confirmando = false
                    onAprobar()
                }) { Text(DecisionesRules.textoAccion(elemento), color = NxTheme.colors.brandText) }
            },
            dismissButton = { TextButton(onClick = { confirmando = false }) { Text("Cancelar") } },
        )
    }
}

/** La foto del ticket, completa: quien aprueba la mira antes. */
@Composable
private fun ComprobanteDeDecision(elemento: DecisionesRules.Elemento, modifier: Modifier = Modifier, alto: Int = 200) {
    val url = elemento.comprobante ?: return
    var abierto by remember(url) { mutableStateOf(false) }
    if (abierto) VisorDeComprobante(url = url, titulo = "Comprobante", onClose = { abierto = false })
    Box(
        modifier.fillMaxWidth().height(alto.dp).clip(RoundedCornerShape(12.dp)).background(NxTheme.colors.sunken)
            .clickable(role = Role.Button, onClickLabel = "Ver en grande") { abierto = true },
    ) {
        ProtectedImage(
            url = url,
            contentDescription = "Comprobante de ${elemento.titulo}",
            contentScale = ContentScale.Fit,
            modifier = Modifier.fillMaxSize(),
        )
        // Dice que se abre grande, igual que el mapa del Inicio: sin la marca parecía una foto fija.
        Box(
            Modifier.align(Alignment.TopEnd).padding(10.dp).size(30.dp).clip(RoundedCornerShape(10.dp)).background(NxTheme.colors.surface.copy(alpha = 0.92f)),
            contentAlignment = Alignment.Center,
        ) { Icon(Icons.Outlined.OpenInFull, contentDescription = null, tint = NxTheme.colors.fg, modifier = Modifier.size(15.dp)) }
    }
}

/** Tableta acostada: la solicitud completa a la derecha de la bandeja, con su comprobante y las dos decisiones fijas abajo. */
@Composable
internal fun DetalleDeDecision(
    elemento: DecisionesRules.Elemento,
    botones: DecisionesRules.Botones,
    enCamino: Boolean,
    bloqueada: Boolean,
    onAprobar: () -> Unit,
    onRechazar: () -> Unit,
    onRevisar: () -> Unit,
    onCerrar: () -> Unit,
) {
    var confirmando by remember(elemento.llave) { mutableStateOf(false) }
    val decide = botones == DecisionesRules.Botones.DECIDIR
    NxSheet(
        onDismiss = onCerrar,
        idEnPanel = elemento.idEnPanel,
        titulo = elemento.titulo,
        subtitulo = DecisionesRules.grupoCorto(elemento.grupo),
        etiquetaAccion = if (botones == DecisionesRules.Botones.NINGUNO) null else DecisionesRules.textoAccion(elemento),
        onAccion = when {
            botones == DecisionesRules.Botones.NINGUNO -> null
            !decide -> onRevisar
            elemento.confirmar != null -> ({ confirmando = true })
            else -> onAprobar
        },
        accionHabilitada = !decide || !bloqueada,
        accionCargando = enCamino,
        etiquetaDestructiva = if (decide) "Rechazar" else null,
        onDestructiva = if (decide) ({ if (!bloqueada) onRechazar() }) else null,
        etiquetaCancelar = "Cerrar",
    ) {
        // En el panel ancho de la tableta la foto va junto a los datos: debajo, los botones la tapaban y parecía una franja recortada.
        val alLado = DecisionesRules.fotoAlLado(elemento.comprobante != null, LocalNxEnPanelDerecho.current, LocalConfiguration.current.screenWidthDp)
        val altoAlLado = DecisionesRules.altoDeFotoAlLado(nxVentana().screenHeightDp)
        val cuerpo: @Composable () -> Unit = {
        elemento.montoCentavos?.let {
            Text(Dinero.pesos(it), style = MaterialTheme.typography.headlineMedium, color = NxTheme.colors.fg)
        }
        elemento.alerta?.let { Text(it, style = MaterialTheme.typography.titleSmall, color = NxTheme.colors.warningText) }
        NxGrupo {
            val datos = listOfNotNull(elemento.persona?.let { DecisionesRules.rotuloDePersona(elemento.clave) to it }) + elemento.datos.ifEmpty {
                // Cada dato en su renglón: en uno solo no se distinguía la fecha del motivo ni de quién más falta.
                listOfNotNull(elemento.detalle.takeIf { it.isNotBlank() }?.let { "Detalle" to it.replace(" · ", "\n") })
            }
            datos.forEachIndexed { i, (nombre, valor) ->
                // El nombre del dato va antes que el dato, como en la hoja de un gasto.
                Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(nombre, style = MaterialTheme.typography.bodySmall, color = NxTheme.colors.fg2)
                    Text(valor, style = MaterialTheme.typography.bodyLarge, color = NxTheme.colors.fg)
                }
                if (i < datos.lastIndex) androidx.compose.material3.HorizontalDivider(color = NxTheme.colors.borderSubtle)
            }
        }
        if (elemento.claveApi == "viaticos") VerLoQueSeFirma(elemento.titulo, "VIATIC", elemento.id)
        }
        // Sin margen propio: el de la hoja ya lo alinea con el título.
        Column(Modifier.padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            if (alLado) {
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(16.dp)) { cuerpo() }
                    ComprobanteDeDecision(elemento, Modifier.weight(1f), alto = altoAlLado)
                }
            } else {
                cuerpo()
                ComprobanteDeDecision(elemento, alto = 320)
            }
            listOfNotNull(DecisionesRules.motivoNoSeDecide(elemento), elemento.confirmar.takeIf { decide }).forEach {
                Text(it, style = MaterialTheme.typography.bodyMedium, color = NxTheme.colors.fg2)
            }
        }
    }
    if (confirmando) {
        AlertDialog(
            onDismissRequest = { confirmando = false },
            title = { Text("¿${DecisionesRules.textoAccion(elemento)}: ${elemento.titulo}?") },
            text = { Text(elemento.confirmar.orEmpty()) },
            confirmButton = {
                TextButton(onClick = {
                    confirmando = false
                    onAprobar()
                }) { Text(DecisionesRules.textoAccion(elemento), color = NxTheme.colors.brandText) }
            },
            dismissButton = { TextButton(onClick = { confirmando = false }) { Text("Cancelar") } },
        )
    }
}

/** La misma tinta de módulo que el resto de la app (una cosa, un color). */
internal fun dibujoDeDecision(clave: DecisionesRules.Clave): String = when (clave) {
    DecisionesRules.Clave.GASTOS -> "gastos"
    DecisionesRules.Clave.VEHICULOS -> "vehiculos"
    DecisionesRules.Clave.HERRAMIENTAS, DecisionesRules.Clave.RENOVACIONES, DecisionesRules.Clave.CARGOS -> "herramientas"
    DecisionesRules.Clave.COTIZACIONES -> "cotizaciones"
    DecisionesRules.Clave.VIATICOS -> "viaticos"
    DecisionesRules.Clave.REQUISICIONES, DecisionesRules.Clave.MATERIALES -> "almacen"
    DecisionesRules.Clave.MULTAS -> "pagos"
    DecisionesRules.Clave.RH_SOLICITUDES, DecisionesRules.Clave.BAJAS, DecisionesRules.Clave.MOTIVOS, DecisionesRules.Clave.INCIDENCIAS -> "usuarios"
    DecisionesRules.Clave.SOLICITUDES, DecisionesRules.Clave.EVIDENCIAS -> "actividades"
    DecisionesRules.Clave.FIRMAS, DecisionesRules.Clave.OTRA -> "aprobaciones"
}

private fun tintaEIconoDeDecision(clave: DecisionesRules.Clave, oscuro: Boolean): Pair<NxTinta, ImageVector> = when (clave) {
    DecisionesRules.Clave.GASTOS -> tintaEIconoDe(InicioV2Rules.Clase.GASTO, oscuro)
    DecisionesRules.Clave.VEHICULOS -> ModulosRules.tintaDe(CoreExtraModule.VEHICULOS.key, oscuro) to IconosModulo.Vehiculos
    DecisionesRules.Clave.HERRAMIENTAS -> ModulosRules.tintaDe(CoreExtraModule.HERRAMIENTAS.key, oscuro) to IconosModulo.Herramientas
    DecisionesRules.Clave.MATERIALES -> ModulosRules.tintaDe(CoreExtraModule.ALMACEN.key, oscuro) to IconosModulo.Almacen
    DecisionesRules.Clave.COTIZACIONES -> tintaEIconoDe(InicioV2Rules.Clase.COTIZACION, oscuro)
    DecisionesRules.Clave.VIATICOS -> tintaEIconoDe(InicioV2Rules.Clase.VIATICO, oscuro)
    DecisionesRules.Clave.REQUISICIONES -> tintaEIconoDe(InicioV2Rules.Clase.COMPRA, oscuro)
    DecisionesRules.Clave.RENOVACIONES, DecisionesRules.Clave.CARGOS ->
        ModulosRules.tintaDe(CoreExtraModule.HERRAMIENTAS.key, oscuro) to IconosModulo.Herramientas
    DecisionesRules.Clave.MULTAS -> ModulosRules.tintaDe(CoreExtraModule.PAGOS_EMPLEADOS.key, oscuro) to IconosModulo.Nomina
    DecisionesRules.Clave.RH_SOLICITUDES, DecisionesRules.Clave.BAJAS, DecisionesRules.Clave.MOTIVOS, DecisionesRules.Clave.INCIDENCIAS ->
        ModulosRules.tintaDe(CoreExtraModule.USUARIOS.key, oscuro) to IconosModulo.Usuarios
    DecisionesRules.Clave.SOLICITUDES, DecisionesRules.Clave.EVIDENCIAS ->
        ModulosRules.tintaDe(CoreExtraModule.PROYECTOS.key, oscuro) to IconosModulo.Operativo
    DecisionesRules.Clave.FIRMAS, DecisionesRules.Clave.OTRA -> tintaEIconoDe(InicioV2Rules.Clase.GENERAL, oscuro)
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
        error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodySmall, color = NxColors.DangerText) }
    }
}
