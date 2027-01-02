package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.OpenInFull
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.ui.console.util.LocalAbrirChat
import mx.nexara.mobile.nativeapp.ui.console.util.NxEscribirIcono
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.console.activities.EquipoEstado
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.dibujoDe
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.tintaEIconoDe
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.LocalNxMapaCentroVacio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionDeslizable
import mx.nexara.mobile.nativeapp.ui.console.more.KpisEquipoRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCentroPuebla
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilaMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxIconoTintado
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaInicio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSeccionMaqueta
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxValorFila
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxPresion
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics

/**
 * Inicio de dirección general en el teléfono (dirección v2, decisión 3). De arriba abajo:
 *  1. Una frase que resume el día («6 aprobaciones esperan · $305,732.50») y «Asignar con IA».
 *  2. Dos cifras con su comparación contra la semana pasada.
 *  3. «Esperan tu aprobación»: una fila por cosa; tocar abre la hoja de detalle; lo rutinario (workflow
 *     con importe conocido bajo $5,000) se aprueba DESLIZANDO, con háptico y 5 s para deshacer. Lo de
 *     dinero grande o sin importe va siempre por la hoja.
 *  4. Equipo por excepción: solo quien necesita algo, con su cara; el resto, juntos y chicos.
 * Lo que no llegue de la API no se pinta.
 */
@Composable
internal fun InicioCeoContenido(
    ceo: CeoInicio,
    onPizarra: () -> Unit,
    onPendiente: (String) -> Unit,
    onDesempeno: (() -> Unit)?,
    onPersona: (Long) -> Unit,
    onAsignarConIa: (() -> Unit)? = null,
    /** Una aprobación se decidió: Inicio recarga el tablero. */
    onDecidida: () -> Unit = {},
    /** Quien consulta: no se pinta a sí mismo en el mapa del equipo. */
    miId: Long? = null,
    /** Viáticos, gastos y lo demás de `me/decisiones`, con sus botones y el título de la sección; null = nada que decidir ahí. */
    teTocaDecidir: (@Composable () -> Unit)? = null,
) {
    val context = LocalContext.current
    val c = NxTheme.colors
    val haptics = rememberNxHaptics()
    val scope = rememberCoroutineScope()
    val repo = remember(context) { AprobacionesRepository(context.applicationContext) }
    var ocultas by remember { mutableStateOf(setOf<Long>()) }
    var hoja by remember { mutableStateOf<InicioV2Rules.Espera?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    val todas = remember(ceo.aprobaciones, ceo.revisiones, ceo.pagos) {
        InicioV2Rules.esperas(ceo.aprobaciones, ceo.revisiones, ceo.pagos)
    }
    val esperas = todas.filter { it.aprobacionId == null || it.aprobacionId !in ocultas }
    val equipo = remember(ceo.equipo) { InicioV2Rules.equipoPorExcepcion(ceo.equipo.orEmpty(), NxReloj.ahora()) }

    /** Aprobar deslizando: nada sale hasta pasar los 5 s; «Deshacer» lo cancela. */
    val aprobarDeslizando: (InicioV2Rules.Espera) -> Unit = { e ->
        val id = e.aprobacionId
        if (id != null) {
            haptics.exito()
            ocultas = ocultas + id
            Deshacer.ofrecerLocal(
                mensaje = "Aprobaste ${e.titulo}",
                detalle = e.importeCentavos?.let { Dinero.pesos(it) },
                alDeshacer = { ocultas = ocultas - id },
                alVencer = {
                    scope.launch {
                        try {
                            repo.decidir(id, aprobar = true)
                            onDecidida()
                        } catch (t: Throwable) {
                            ocultas = ocultas - id
                            error = t.toUserMessage("No se pudo aprobar ${e.titulo}")
                        }
                    }
                },
            )
        }
    }

    // Cada bloque aparte: en vertical van uno bajo otro; con el teléfono acostado se reparten en dos columnas
    // (lo que resume el día a la izquierda, lo que hay que decidir a la derecha) para que no se pierda bajo el pliegue.
    val horizontal = mx.nexara.mobile.nativeapp.ui.enterprise.nxDosColumnas()
    // «Asignar con IA» vivía en la frase del día (que ya no se pinta): dirección no puede quedarse sin él. Fila de lista como iOS.
    val bloqueAsignar: @Composable () -> Unit = {
        if (onAsignarConIa != null) {
            NxTarjetaVidrio(onClick = onAsignarConIa, contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
                NxFilaMaqueta(
                    titulo = "Asignar con IA",
                    subtitulo = "Dilo o escríbelo y se arma la actividad",
                    izquierda = { NxIconoTintado("actividades") },
                    // La cápsula suave de iOS (`AsignarConIaBoton`); el toque es de toda la fila.
                    derecha = {
                        Row(
                            Modifier.clip(RoundedCornerShape(50)).background(c.brandSoft).padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = c.brandText, modifier = Modifier.size(16.dp))
                            Text("Asignar", color = c.brandText, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.SemiBold))
                        }
                    },
                )
            }
        }
    }
    val bloqueFrase: @Composable () -> Unit = {
        // 1 · La frase del día.
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            // El importe va en su propio renglón: partido por el ancho, «· $105,773.70» empezaba la segunda línea con un punto huérfano.
            val frase = InicioV2Rules.resumenDelDia(esperas)
            val titular = frase.substringBefore(" · ")
            val importe = frase.substringAfter(" · ", "").takeIf { it.isNotBlank() }
            Column(
                modifier = Modifier.weight(1f).padding(top = 6.dp).semantics(mergeDescendants = true) {},
                verticalArrangement = Arrangement.spacedBy(2.dp),
            ) {
                Text(titular, style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold), color = c.fg)
                importe?.let { Text("por $it", style = MaterialTheme.typography.titleMedium, color = c.fg2) }
            }
            if (onAsignarConIa != null) {
                TextButton(
                    onClick = onAsignarConIa,
                    modifier = Modifier.heightIn(min = NxMedidas.Tactil).offset(x = 8.dp),
                ) {
                    Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = c.brandText, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Asignar", color = c.brandText, style = MaterialTheme.typography.labelLarge)
                }
            }
        }

    }
    // A1 «Obra»: el equipo en campo sobre un mapa real (`GET gps/team`). Sin ubicaciones (sin permiso, sin señal o nadie con jornada abierta) no sale.
    val bloqueMapa: @Composable () -> Unit = {
        EquipoEnCampoMapa(ubicaciones = ceo.ubicaciones, excepciones = equipo.excepciones.takeIf { ceo.equipo != null }, miId = miId, onPizarra = onPizarra, onPersona = onPersona)
    }
    val bloqueCifras: @Composable () -> Unit = {
        // 2 · Dos cifras con comparación. Sin caja, por cobrar ni por pagar (Adam, 11-12-2026: el Inicio va sin dinero).
        Cifras(ceo, onPizarra, onDesempeno)

        error?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText, modifier = Modifier.semantics { contentDescription = it })
        }

    }
    val bloqueEspera: @Composable () -> Unit = {
        // 3 · Esperan tu aprobación.
        teTocaDecidir?.invoke()
        if (esperas.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                // Un solo «Te toca decidir»: si ya lo puso la sección de arriba, aquí se dice lo que queda.
                NxSectionTitle(title = if (teTocaDecidir == null) "Te toca decidir" else "También te esperan")
                NxGrupo {
                    esperas.forEachIndexed { i, e ->
                        FilaEspera(
                            e = e,
                            separador = i < esperas.lastIndex,
                            onAbrir = { if (e.origen == InicioV2Rules.Origen.WORKFLOW) hoja = e else onPendiente(claveDe(e)) },
                            onAprobar = { aprobarDeslizando(e) },
                        )
                    }
                }
            }
        }

    }
    val bloqueEquipo: @Composable () -> Unit = {
        // 4 · Equipo por excepción.
        if (equipo.total > 0) EquipoExcepcionSeccion(equipo, miId, onPersona, onPizarra, cifras = { CifrasFilas(ceo, onPizarra, onDesempeno) })
    }
    // Maqueta aprobada 21-12 («Exacto de eso hablo»): «Cómo va cada puesto», el ranking de la semana por rango.
    val bloqueRanking: @Composable () -> Unit = {
        InicioRankingPuestos(recarga = ceo.hashCode(), onAbrir = onDesempeno, onPersona = onPersona)
    }
    if (horizontal) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(0.42f), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) { bloqueMapa(); bloqueAsignar(); bloqueEquipo() }
            Column(Modifier.weight(0.58f), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) { bloqueEspera(); bloqueRanking() }
        }
    } else {
        // Como la maqueta y iOS: mapa de todos, lo que le toca decidir, cómo va cada puesto y el equipo de hoy. La frase del día y las
        // dos celdas de cifras salieron (Adam no quería «Hoy en NEXARA»); las cifras van como filas del equipo.
        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) { bloqueMapa(); bloqueEspera(); bloqueAsignar(); bloqueRanking(); bloqueEquipo() }
    }
    error?.let {
        Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText, modifier = Modifier.semantics { contentDescription = it })
    }

    hoja?.let { e ->
        AprobacionHoja(
            espera = e,
            onCerrar = { hoja = null },
            onDecidida = { hoja = null; onDecidida() },
        )
    }
}

private fun claveDe(e: InicioV2Rules.Espera): String = when (e.origen) {
    InicioV2Rules.Origen.EVIDENCIAS -> InicioCeoRules.CLAVE_REVISION
    InicioV2Rules.Origen.PAGOS -> InicioCeoRules.CLAVE_PAGOS
    InicioV2Rules.Origen.WORKFLOW -> InicioCeoRules.CLAVE_APROBACIONES
}

// ── Cifras ──────────────────────────────────────────────────────────────────

@Composable
private fun Cifras(ceo: CeoInicio, onPizarra: () -> Unit, onDesempeno: (() -> Unit)?) {
    val desempeno = InicioCeoRules.desempeno(ceo.kpis)
    val anterior = InicioCeoRules.desempeno(ceo.kpisAnterior)
    val equipo = InicioCeoRules.equipoHoy(ceo.equipo.orEmpty())
    // Con casi nada medido no es la nota del equipo («85 de 100» junto a «aún nadie junta 3 medidas»): no se enseña.
    val indice = desempeno?.takeUnless { it.provisional }?.indicePct
    val deltaIndice = InicioV2Rules.comparar(indice, anterior?.indicePct)
    if (indice == null && equipo == null) return
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth().height(IntrinsicSize.Min)) {
        if (equipo != null) {
            CeldaCifra(
                etiqueta = "En jornada",
                valor = "${equipo.enJornada}",
                pie = "de ${equipo.total} del equipo",
                delta = null,
                progreso = if (equipo.total > 0) equipo.enJornada.toFloat() / equipo.total else null,
                modifier = Modifier.weight(1f),
                onClick = onPizarra,
            )
        }
        if (indice != null) {
            CeldaCifra(
                etiqueta = "Índice del equipo",
                valor = "$indice",
                pie = "de 100 · 7 días",
                delta = deltaIndice,
                modifier = Modifier.weight(1f),
                onClick = onDesempeno,
            )
        }
    }
}

@Composable
private fun CeldaCifra(
    etiqueta: String,
    valor: String,
    pie: String,
    delta: InicioV2Rules.Comparacion?,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    /** Fracción (0…1) que se dibuja como barra al pie: «En jornada» enseña de un vistazo cuántos del equipo ya entraron. */
    progreso: Float? = null,
) {
    val c = NxTheme.colors
    val descripcion = "$etiqueta: $valor, $pie" + (delta?.let { ", ${it.texto}" } ?: "")
    val fuente = remember { MutableInteractionSource() }
    Column(
        modifier
            .fillMaxHeight()
            .then(if (onClick != null) Modifier.nxPresion(fuente) else Modifier)
            // Fase 0 del Inicio premium: la celda de cifra es de vidrio.
            .nxVidrio(NxFormaGrupo)
            .then(if (onClick != null) Modifier.clickable(interactionSource = fuente, indication = androidx.compose.material3.ripple(), onClick = onClick) else Modifier)
            .padding(16.dp)
            .semantics(mergeDescendants = true) { contentDescription = descripcion },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2, modifier = Modifier.weight(1f))
            // La flecha dice que la cifra se toca (lleva a la lista o al desempeño).
            if (onClick != null) Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(18.dp))
        }
        Text(
            valor,
            style = MaterialTheme.typography.headlineMedium.copy(fontFeatureSettings = "tnum"),
            color = c.fg,
        )
        Text(pie, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2)
        if (delta != null) {
            Text(
                delta.texto,
                style = MaterialTheme.typography.labelMedium,
                color = when (delta.sube) {
                    true -> c.successText
                    false -> c.dangerText
                    null -> c.muted
                },
            )
        }
        if (progreso != null) {
            // Al pie de la tarjeta (ocupa el renglón que en «Índice» lleva la comparación): las dos tarjetas quedan llenas y parejas.
            Spacer(Modifier.weight(1f))
            Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.border)) {
                Box(Modifier.fillMaxWidth(progreso.coerceIn(0f, 1f)).height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.brand))
            }
        }
    }
}

// ── Esperan tu aprobación ───────────────────────────────────────────────────

@Composable
private fun FilaEspera(
    e: InicioV2Rules.Espera,
    separador: Boolean,
    onAbrir: () -> Unit,
    onAprobar: () -> Unit,
) {
    val c = NxTheme.colors
    val oscuro = c.isDark
    // Cada cosa que se autoriza lleva su glifo y su tinta (Gasto y Viático = Dinero; compra = Recursos;
    // cotización = Clientes y obra): tres filas iguales de verde no dicen qué es cada una.
    val clase = remember(e.tipo) { InicioV2Rules.claseDe(e.tipo) }
    val (tinta, icono) = remember(e.origen, clase, oscuro) {
        when (e.origen) {
            InicioV2Rules.Origen.EVIDENCIAS -> ModulosRules.tintaDe(CoreExtraModule.PROYECTOS.key, oscuro) to Icons.Outlined.PhotoLibrary
            InicioV2Rules.Origen.PAGOS -> ModulosRules.tintaDe(CoreExtraModule.PAGOS_EMPLEADOS.key, oscuro) to Icons.Outlined.AccountBalanceWallet
            InicioV2Rules.Origen.WORKFLOW -> tintaEIconoDe(clase, oscuro)
        }
    }
    NxDeslizable(
        accionesInicio = if (e.sePuedeDeslizar) {
            listOf(NxAccionDeslizable("Aprobar", Icons.Filled.Check, c.brand, onAprobar))
        } else {
            emptyList()
        },
        completarConGesto = e.sePuedeDeslizar,
    ) {
        NxFila(
            principal = e.titulo,
            maxLineasPrincipal = 1,
            // La persona va sola en su línea (y, si cubres a alguien, «Cubres a Sofía» en la siguiente); lo que lleva esperando, a la derecha bajo el importe.
            secundario = listOfNotNull(e.solicita, e.cubresANombre?.let { "Cubres a $it" }).joinToString("\n").ifBlank { e.detalle },
            inicio = {
                NxMosaico(
                    tinta,
                    icono,
                    lado = 40.dp,
                    clave = when (e.origen) {
                        InicioV2Rules.Origen.EVIDENCIAS -> "actividades"
                        InicioV2Rules.Origen.PAGOS -> "pagos"
                        InicioV2Rules.Origen.WORKFLOW -> dibujoDe(clase)
                    },
                )
            },
            fin = if (e.importeCentavos != null || e.espera != null || e.origen == InicioV2Rules.Origen.WORKFLOW || e.sePuedeDeslizar) {
                {
                  Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(horizontalAlignment = Alignment.End) {
                        if (e.importeCentavos != null) {
                            Text(
                                Dinero.pesos(e.importeCentavos),
                                style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                                color = NxColors.Slate,
                                maxLines = 1,
                            )
                        } else if (e.origen == InicioV2Rules.Origen.WORKFLOW) {
                            // Sin importe en el flujo: no se desliza y se abre para decidir; la fila lo dice en vez de callar.
                            Text("Ver detalle", style = MaterialTheme.typography.labelLarge, color = c.brandText, maxLines = 1)
                        }
                        e.espera?.let {
                            Text(
                                it,
                                style = MaterialTheme.typography.bodySmall,
                                color = if (e.atrasada) c.warningText else c.muted,
                                maxLines = 1,
                            )
                        }
                    }
                    // Capataz 13-12: aprobar era un gesto escondido. La palomita va a la vista, con el mismo «Deshacer».
                    if (e.sePuedeDeslizar) {
                        IconButton(onClick = onAprobar, modifier = Modifier.size(NxMedidas.Tactil)) {
                            Box(
                                Modifier.size(36.dp).clip(CircleShape).background(c.brand),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(Icons.Filled.Check, contentDescription = "Aprobar ${e.titulo}", tint = Color.White)
                            }
                        }
                    }
                  }
                }
            } else {
                null
            },
            flecha = !e.sePuedeDeslizar,
            separador = separador,
            onClick = onAbrir,
            maxLineasSecundario = 2,
        )
    }
}

// ── Equipo por excepción ────────────────────────────────────────────────────

@Composable
private fun EquipoExcepcionSeccion(
    e: InicioV2Rules.EquipoExcepcion,
    miId: Long?,
    onPersona: (Long) -> Unit,
    onPizarra: () -> Unit,
    cifras: (@Composable () -> Unit)? = null,
) {
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            NxSectionTitle(title = "Hoy en el equipo", subtitle = InicioV2Rules.encabezadoEquipo(e), modifier = Modifier.weight(1f))
            TextButton(onClick = onPizarra, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text("Ver a todos", color = c.brandText, style = MaterialTheme.typography.labelMedium)
            }
        }
        cifras?.invoke()
        val filas = InicioV2Rules.filasIndividuales(e)
        val sinEntrada = InicioV2Rules.sinEntrada(e)
        if (e.excepciones.isEmpty() && e.vanBien.isEmpty()) return@Column
        val hayChat = LocalAbrirChat.current != null
        // Un solo grupo, igual que iOS: una fila por quien va atrasado o sin nada (a lo más 4); quien no ha checado, los demás y los que van
        // bien, cada uno en su fila de caras (Adam 21-12: 17 filas «Sin entrada» era ruido).
        NxGrupo(vidrio = true) {
            val visibles = filas.take(4)
            visibles.forEachIndexed { i, x ->
                if (i > 0) DivisorDeEquipo()
                NxFilaMaqueta(
                    titulo = InicioV2Rules.nombreCorto(x.persona.nombre),
                    subtitulo = InicioV2Rules.detalleExcepcion(x.motivo, x.detalle),
                    colorSubtitulo = when (x.motivo) {
                        InicioV2Rules.MotivoExcepcion.ATRASADA -> c.dangerText
                        InicioV2Rules.MotivoExcepcion.SIN_ACTIVIDAD -> c.warningText
                        InicioV2Rules.MotivoExcepcion.SIN_ENTRADA -> c.muted
                    },
                    modifier = Modifier.clickable { onPersona(x.persona.id) },
                    izquierda = {
                        NxAvatar(
                            x.persona.nombre,
                            fotoUrl = x.persona.avatarUrl?.let { toAbsoluteAssetUrl(it) },
                            lado = 40.dp,
                            presencia = InicioV2Rules.presenciaDe(x.motivo),
                            semilla = x.persona.id.toString(),
                        )
                    },
                    derecha = {
                        if (hayChat && x.persona.id != miId) NxEscribirIcono(x.persona.id, miId, x.persona.nombre) else FlechaDeFila()
                    },
                )
            }
            val resto = filas.drop(visibles.size)
            if (resto.isNotEmpty()) {
                DivisorDeEquipo()
                FilaCaras(resto.map { it.persona }, "${resto.size} más necesitan atención", onPizarra)
            }
            if (sinEntrada.isNotEmpty()) {
                if (visibles.isNotEmpty()) DivisorDeEquipo()
                FilaCaras(sinEntrada, InicioV2Rules.textoSinEntrada(sinEntrada.size), onPizarra)
            }
            if (e.vanBien.isNotEmpty()) {
                if (e.excepciones.isNotEmpty()) DivisorDeEquipo()
                FilaCaras(e.vanBien, InicioV2Rules.textoVanBien(e.vanBien.size), onPizarra)
            }
        }
    }
}

@Composable
private fun DivisorDeEquipo() {
    HorizontalDivider(Modifier.padding(start = 16.dp), color = NxTheme.colors.borderSubtle, thickness = 0.5.dp)
}

@Composable
private fun FlechaDeFila() {
    Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = NxTheme.colors.muted, modifier = Modifier.size(20.dp))
}

/** «Índice del equipo» y «En jornada» como filas del grupo «Hoy en el equipo» (antes, dos celdas grandes). */
@Composable
private fun CifrasFilas(ceo: CeoInicio, onEquipo: () -> Unit, onDesempeno: (() -> Unit)?) {
    val c = NxTheme.colors
    val desempeno = InicioCeoRules.desempeno(ceo.kpis)
    val anterior = InicioCeoRules.desempeno(ceo.kpisAnterior)
    val equipo = InicioCeoRules.equipoHoy(ceo.equipo.orEmpty())
    // Con casi nada medido no es la nota del equipo («85 de 100» junto a «aún nadie junta 3 medidas»): no se enseña.
    val indice = desempeno?.takeUnless { it.provisional }?.indicePct
    val entregas = ceo.kpis?.equipo?.totales?.entregas
    val aTiempo = KpisEquipoRules.pctATiempo(entregas)
    if (indice == null && equipo == null && aTiempo == null) return
    val aDesempeno = if (onDesempeno != null) Modifier.clickable(role = Role.Button, onClickLabel = "Ver el desempeño", onClick = onDesempeno) else Modifier
    val delta = InicioV2Rules.comparar(indice, anterior?.indicePct)
    NxGrupo(vidrio = true) {
        if (equipo != null) {
            NxFilaMaqueta(
                titulo = "En jornada",
                modifier = Modifier.clickable(role = Role.Button, onClickLabel = "Ver a tu equipo", onClick = onEquipo),
                subtitulo = "Checaron entrada y siguen dentro",
                izquierda = { NxIconoTintado("asistencia") },
                derecha = { NxValorFila("${equipo.enJornada}", nota = "de ${equipo.total}") },
            )
        }
        if (indice != null) {
            if (equipo != null) HorizontalDivider(Modifier.padding(start = 16.dp), color = c.borderSubtle, thickness = 0.5.dp)
            NxFilaMaqueta(
                titulo = "Índice del equipo",
                modifier = aDesempeno,
                subtitulo = delta?.texto ?: "Últimos 7 días",
                colorSubtitulo = when (delta?.sube) { true -> c.successText; false -> c.dangerText; null -> c.muted },
                izquierda = { NxIconoTintado("desempeno") },
                derecha = { NxValorFila("$indice", nota = "de 100") },
            )
        }
        if (aTiempo != null && entregas != null) {
            if (equipo != null || indice != null) HorizontalDivider(Modifier.padding(start = 16.dp), color = c.borderSubtle, thickness = 0.5.dp)
            val pocas = (entregas.medidas ?: 0) < InicioV2Rules.MEDIDAS_PARA_PORCENTAJE
            NxFilaMaqueta(
                titulo = "Actividades a tiempo",
                modifier = aDesempeno,
                subtitulo = if (pocas) "Aún son pocas para sacar porcentaje" else "${entregas.aTiempo ?: 0} de ${entregas.medidas ?: 0} a tiempo",
                izquierda = { NxIconoTintado("actividades") },
                derecha = {
                    val pct = aTiempo.roundToInt()
                    // Verde solo si va bien: un 33 % en verde decía lo contrario. Y con una o dos medidas, la cuenta: «1 de 1» no es un «100 %».
                    if (pocas) NxValorFila("${entregas.aTiempo ?: 0} de ${entregas.medidas ?: 0}", nota = "a tiempo")
                    else NxValorFila("$pct %", color = if (pct >= 90) c.successText else if (pct >= 70) c.fg else c.dangerText)
                },
            )
        }
    }
}

/** Varias personas en una fila: caras de 28 encimadas, «+2» si no caben y una línea («Los 8 que van bien»). Tocar abre la pizarra. */
@Composable
private fun FilaCaras(personas: List<TeamBoardUserDto>, texto: String, onPizarra: () -> Unit) {
    val c = NxTheme.colors
    val visibles = personas.take(6)
    val sobran = personas.size - visibles.size
    val piezas = visibles.size + if (sobran > 0) 1 else 0
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onPizarra)
            .heightIn(min = 56.dp)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.width((28 + (piezas - 1).coerceAtLeast(0) * 22).dp).clearAndSetSemantics {}) {
            visibles.forEachIndexed { i, u ->
                Box(Modifier.offset(x = (i * 22).dp).border(2.dp, c.card, CircleShape)) {
                    NxAvatar(u.nombre, fotoUrl = u.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 28.dp, semilla = u.id.toString())
                }
            }
            if (sobran > 0) {
                Box(
                    Modifier.offset(x = (visibles.size * 22).dp).size(28.dp).clip(CircleShape).background(c.sunken).border(2.dp, c.card, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("+$sobran", fontSize = 11.sp, fontWeight = FontWeight.SemiBold, color = c.fg2, maxLines = 1)
                }
            }
        }
        Text(texto, style = MaterialTheme.typography.bodyMedium, color = c.fg2, modifier = Modifier.weight(1f))
        FlechaDeFila()
    }
}

/** Los primeros renglones de «Para atender» de la pizarra (`EquipoEstado.gruposAtencion`). */
internal object ParaAtender {
    data class Renglon(val personaId: Long, val titulo: String, val detalle: String?, val color: Long?)

    fun renglones(users: List<TeamBoardUserDto>, max: Int = 4, ahora: Instant = NxReloj.ahora()): List<Renglon> =
        EquipoEstado.gruposAtencion(users, ahora).flatMap { g ->
            g.renglones.map { r ->
                Renglon(
                    personaId = r.persona.id,
                    titulo = "${r.persona.nombre?.trim()?.split(Regex("\\s+"))?.take(2)?.joinToString(" ").orEmpty()} · ${motivo(g)}",
                    detalle = r.principal,
                    color = g.color,
                )
            }
        }.take(max)

    /** El motivo en singular, para el renglón de una persona. */
    private fun motivo(g: EquipoEstado.GrupoAtencion): String = when (g.clave) {
        "atrasados" -> "actividad atrasada"
        "sin-nada" -> "sin actividad"
        "sin-entrada" -> "sin entrada hoy"
        else -> g.titulo.lowercase()
    }
}


// ── Equipo en campo sobre un mapa (A1 «Obra») ───────────────────────────────

/**
 * El equipo en campo (Adam, 20-12: «me gusta mucho por el tema de la geolocalización del mapa embebido»): un mapa real de Google en modo
 * lite con una cara por persona (sus iniciales; roja si lleva una actividad atrasada, ámbar si no tiene ninguna) y «6 en campo · 1
 * atrasada». Toda la tarjeta abre el mapa grande ([MapaEquipoPantalla]); «Ver actividades», la pizarra. Los datos son los de `GET gps/team` (solo dirección; el API niega al resto):
 * la última posición de quien tiene la jornada abierta y dio su consentimiento. Sin ubicaciones válidas no se pinta nada.
 */
@Composable
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
internal fun EquipoEnCampoMapa(
    ubicaciones: List<mx.nexara.mobile.nativeapp.data.api.GpsLocationDto>?,
    /** `null` = no se sabe cómo van: el mapa sale sin leyenda en vez de decir que nadie va atrasado. */
    excepciones: List<InicioV2Rules.Excepcion>?,
    miId: Long?,
    /** «Ver a todos»; `null` = solo el mapa, sin título de sección (Asistencia del equipo). */
    onPizarra: (() -> Unit)?,
    alcance: String = "todos",
    onPersona: (Long) -> Unit = {},
) {
    // Sin `gps/team` (sin permiso o sin respuesta) no sale; con la lista vacía (domingo, nadie en campo) sale centrado en Puebla.
    if (ubicaciones == null) return
    val personas = remember(ubicaciones, miId) { InicioMapaRules.equipoEnCampo(ubicaciones, miId) }
    val c = NxTheme.colors
    val atencion = remember(excepciones) { InicioMapaRules.atencion(excepciones.orEmpty()) }
    val pines = remember(personas, atencion, c.isDark) { InicioMapaRules.grupos(personas).map { pinDeGrupo(it, atencion, c.isDark) } }
    var mapaAbierto by remember { mutableStateOf(false) }
    if (mapaAbierto) {
        MapaEquipoPantalla(
            inicial = ubicaciones,
            atencion = atencion,
            miId = miId,
            alcance = alcance,
            onCerrar = { mapaAbierto = false },
            onPersona = { id ->
                mapaAbierto = false
                onPersona(id)
            },
        )
    }
    val leyenda = remember(personas, atencion, excepciones == null) { if (excepciones == null) emptyList() else InicioMapaRules.leyenda(personas, atencion) }
    // Como la maqueta: título de sección con su liga, el mapa de borde a borde con su chip arriba y la leyenda abajo.
    val mapa: @Composable () -> Unit = {
        NxTarjetaVidrio(onClick = { mapaAbierto = true }, contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
            // Sin nadie, una línea: un mapa vacío ocupaba media pantalla para no decir nada.
            if (personas.isEmpty()) NxFilaMaqueta(
                titulo = InicioMapaRules.chipMapa(0, alcance),
                subtitulo = "Aparecen aquí al registrar su entrada",
                izquierda = { NxIconoTintado("operativo") },
                derecha = { Icon(Icons.Outlined.OpenInFull, contentDescription = null, tint = c.muted, modifier = Modifier.size(15.dp)) },
            ) else Box(
                Modifier.fillMaxWidth().height(178.dp).semantics(mergeDescendants = true) {
                    contentDescription = InicioMapaRules.etiquetaMapaEquipo(personas.size)
                },
            ) {
                CompositionLocalProvider(LocalNxMapaCentroVacio provides NxCentroPuebla) {
                    NxMapaInicio(
                        pines = pines,
                        modifier = Modifier.fillMaxSize().clearAndSetSemantics { },
                        // El chip de arriba tapaba a quien andaba más al norte.
                        relleno = androidx.compose.foundation.layout.PaddingValues(start = 8.dp, top = 40.dp, end = 8.dp, bottom = 6.dp),
                    )
                }
                Row(
                    Modifier.align(Alignment.TopStart).padding(10.dp).clip(RoundedCornerShape(50)).background(c.surface.copy(alpha = 0.92f))
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(if (personas.isEmpty()) c.muted else c.success))
                    Text(InicioMapaRules.chipMapa(personas.size, alcance), style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold), color = c.fg, maxLines = 1)
                }
                // Dice que se abre grande, igual que en iOS.
                Box(
                    Modifier.align(Alignment.TopEnd).padding(10.dp).size(30.dp).clip(RoundedCornerShape(10.dp)).background(c.surface.copy(alpha = 0.92f)),
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Outlined.OpenInFull, contentDescription = null, tint = c.fg, modifier = Modifier.size(15.dp)) }
            }
            if (leyenda.isNotEmpty()) {
                androidx.compose.foundation.layout.FlowRow(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    leyenda.forEach { l ->
                        val color = when (l.clave) { "tarde" -> c.danger; "sin" -> c.warning; else -> c.success }
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Box(Modifier.size(8.dp).clip(CircleShape).background(color))
                            Text("${l.cantidad}", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = c.fg, maxLines = 1)
                            Text(l.texto, fontSize = 12.sp, fontWeight = FontWeight.Medium, color = c.muted, maxLines = 1)
                        }
                    }
                }
            }
        }
    }
    if (onPizarra == null) mapa()
    else NxSeccionMaqueta(titulo = "Tu equipo en el mapa", accion = "Ver actividades", onAccion = onPizarra) { mapa() }
}

/**
 * «Tu equipo en el mapa» para quien no es dirección (maqueta 21-12, igual que iOS `InicioMapaDelEquipo`): supervisión ve a su
 * equipo y Tere a todos. Lo pide aquí mismo (`gps/team`); a un técnico el API le contesta 403 y no sale (su mapa es el de «Ahora»).
 */
@Composable
internal fun InicioMapaDelEquipo(miId: Long?, alcance: String, onAbrir: () -> Unit, onPersona: (Long) -> Unit = {}) {
    val context = LocalContext.current
    val repo = remember(context) { mx.nexara.mobile.nativeapp.data.console.ConsoleRepository(context.applicationContext) }
    var ubicaciones by remember { mutableStateOf<List<mx.nexara.mobile.nativeapp.data.api.GpsLocationDto>?>(null) }
    androidx.compose.runtime.LaunchedEffect(Unit) {
        ubicaciones = try {
            repo.gpsTeam()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Throwable) {
            null
        }
    }
    // Quién va atrasado o sin actividad sale de la pizarra, como en dirección: sin ella decía que todos iban bien.
    var excepciones by remember { mutableStateOf<List<InicioV2Rules.Excepcion>?>(null) }
    androidx.compose.runtime.LaunchedEffect(ubicaciones != null) {
        if (ubicaciones == null) return@LaunchedEffect
        excepciones = try {
            val pizarra = mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository(context.applicationContext)
            val equipo = pizarra.board().users.orEmpty()
            if (equipo.isEmpty()) null else InicioV2Rules.equipoPorExcepcion(equipo, NxReloj.ahora()).excepciones
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Throwable) {
            null
        }
    }
    EquipoEnCampoMapa(ubicaciones = ubicaciones, excepciones = excepciones, miId = miId, onPizarra = onAbrir, alcance = alcance, onPersona = onPersona)
}
