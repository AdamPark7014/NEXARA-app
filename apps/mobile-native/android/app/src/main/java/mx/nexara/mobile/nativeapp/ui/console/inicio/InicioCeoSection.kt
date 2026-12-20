package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.ui.graphics.Color
import androidx.compose.material3.IconButton
import mx.nexara.mobile.nativeapp.ui.enterprise.nxPresion
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.CircleShape
import mx.nexara.mobile.nativeapp.ui.console.more.IconosModulo
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.FactCheck
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import mx.nexara.mobile.nativeapp.ui.enterprise.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.Instant
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.TeamBoardUserDto
import mx.nexara.mobile.nativeapp.data.api.toAbsoluteAssetUrl
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.AprobacionesRepository
import mx.nexara.mobile.nativeapp.data.deshacer.Deshacer
import mx.nexara.mobile.nativeapp.ui.console.activities.EquipoEstado
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.console.modulos.ModulosRules
import mx.nexara.mobile.nativeapp.ui.console.aprobaciones.tintaEIconoDe
import mx.nexara.mobile.nativeapp.ui.console.CoreExtraModule
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMapaInicio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinMapa
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPinTipo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTarjetaVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPresencia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
import mx.nexara.mobile.nativeapp.ui.enterprise.nxVidrio
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberNxHaptics
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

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
        EquipoEnCampoMapa(ubicaciones = ceo.ubicaciones, excepciones = equipo.excepciones, miId = miId, onPizarra = onPizarra)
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
        if (esperas.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSectionTitle(title = "Esperan tu aprobación")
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
        if (equipo.total > 0) EquipoExcepcionSeccion(equipo, onPersona, onPizarra)
    }
    if (horizontal) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(0.42f), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) { bloqueFrase(); bloqueMapa(); bloqueCifras(); bloqueEquipo() }
            Column(Modifier.weight(0.58f), verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) { bloqueEspera() }
        }
    } else {
        Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) { bloqueFrase(); bloqueMapa(); bloqueCifras(); bloqueEspera(); bloqueEquipo() }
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
    val indice = desempeno?.indicePct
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
                pie = if (desempeno.provisional) "de 100 · pocas entregas" else "de 100 · 7 días",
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
            // Dos renglones (capataz 13-12): en uno se cortaba justo el proveedor de la orden de compra.
            maxLineasPrincipal = 2,
            // La persona va sola en su línea (y, si cubres a alguien, «Cubres a Sofía» en la siguiente); lo que lleva esperando, a la derecha bajo el importe.
            secundario = listOfNotNull(e.solicita, e.cubresANombre?.let { "Cubres a $it" }).joinToString("\n").ifBlank { e.detalle },
            inicio = { NxMosaico(tinta, icono, lado = 40.dp) },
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
private fun EquipoExcepcionSeccion(e: InicioV2Rules.EquipoExcepcion, onPersona: (Long) -> Unit, onPizarra: () -> Unit) {
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            NxSectionTitle(title = "Equipo", subtitle = InicioV2Rules.encabezadoEquipo(e), modifier = Modifier.weight(1f))
            TextButton(onClick = onPizarra, modifier = Modifier.heightIn(min = NxMedidas.Tactil)) {
                Text("Ver a todos", color = c.brandText, style = MaterialTheme.typography.labelLarge)
            }
        }
        if (e.excepciones.isNotEmpty()) {
            NxGrupo(vidrio = true) {
                e.excepciones.forEachIndexed { i, x ->
                    NxFila(
                        principal = InicioV2Rules.nombreCorto(x.persona.nombre),
                        secundario = InicioV2Rules.detalleExcepcion(x.motivo, x.detalle),
                        inicio = {
                            NxAvatar(
                                x.persona.nombre,
                                fotoUrl = x.persona.avatarUrl?.let { toAbsoluteAssetUrl(it) },
                                lado = 40.dp,
                                presencia = InicioV2Rules.presenciaDe(x.motivo),
                                semilla = x.persona.id.toString(),
                            )
                        },
                        separador = i < e.excepciones.lastIndex,
                        onClick = { onPersona(x.persona.id) },
                        maxLineasSecundario = 2,
                    )
                }
            }
        }
        if (e.vanBien.isNotEmpty()) VanBien(e.vanBien, onPizarra)
    }
}

/** Los que van bien: avatares de 28 encimados y una línea; no piden nada. */
@Composable
private fun VanBien(usuarios: List<TeamBoardUserDto>, onPizarra: () -> Unit) {
    val c = NxTheme.colors
    val visibles = usuarios.take(6)
    Row(
        Modifier
            .fillMaxWidth()
            .nxVidrio(NxFormaGrupo)
            .clickable(onClick = onPizarra)
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .heightIn(min = 40.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Caras de 32 encimadas con un anillo del color de la tarjeta: se leen las iniciales de cada una.
        Box(Modifier.width((32 + (visibles.size - 1).coerceAtLeast(0) * 26).dp)) {
            visibles.forEachIndexed { i, u ->
                Box(Modifier.offset(x = (i * 26).dp).border(2.dp, c.card, CircleShape)) {
                    NxAvatar(u.nombre, fotoUrl = u.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 32.dp, semilla = u.id.toString())
                }
            }
        }
        Text(
            if (usuarios.size == 1) "1 va bien" else "${usuarios.size} van bien",
            style = MaterialTheme.typography.bodyMedium,
            color = c.fg2,
            modifier = Modifier.weight(1f),
        )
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
 * atrasada». Toda la tarjeta abre la pizarra del equipo. Los datos son los de `GET gps/team` (solo dirección; el API niega al resto):
 * la última posición de quien tiene la jornada abierta y dio su consentimiento. Sin ubicaciones válidas no se pinta nada.
 */
@Composable
private fun EquipoEnCampoMapa(
    ubicaciones: List<mx.nexara.mobile.nativeapp.data.api.GpsLocationDto>?,
    excepciones: List<InicioV2Rules.Excepcion>,
    miId: Long?,
    onPizarra: () -> Unit,
) {
    val personas = remember(ubicaciones, miId) { InicioMapaRules.equipoEnCampo(ubicaciones, miId) }
    if (personas.isEmpty()) return
    val c = NxTheme.colors
    val atencion = remember(excepciones) { InicioMapaRules.atencion(excepciones) }
    val pines = remember(personas, atencion) {
        personas.map { p ->
            NxPinMapa(
                punto = p.punto,
                tipo = when (atencion[p.id]) {
                    InicioMapaRules.Atencion.ATRASADA -> NxPinTipo.PERSONA_ATRASADA
                    InicioMapaRules.Atencion.SIN_ACTIVIDAD -> NxPinTipo.PERSONA_SIN_ACTIVIDAD
                    else -> NxPinTipo.PERSONA
                },
                titulo = p.nombre,
                iniciales = InicioMapaRules.iniciales(p.nombre),
            )
        }
    }
    val atrasadas = personas.count { atencion[it.id] == InicioMapaRules.Atencion.ATRASADA }
    val resumen = InicioMapaRules.resumenEquipo(personas.size, atrasadas)
    // Tarjeta de vidrio: arriba el título y el resumen («6 en campo · 1 atrasada»), debajo el mapa de borde a borde y sin nada encima (todo el
    // mapa es de los pines y el logo de Google queda a la vista). Toda la tarjeta abre la pizarra del equipo.
    NxTarjetaVidrio(onClick = onPizarra, contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
        Row(
            Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, top = 10.dp, bottom = 10.dp).semantics(mergeDescendants = true) {
                contentDescription = InicioMapaRules.etiquetaMapaEquipo(personas.size)
            },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text("Equipo en campo", style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold), color = c.fg, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(if (atrasadas > 0) c.danger else c.success))
                    Text(resumen, style = MaterialTheme.typography.labelLarge, color = c.fg2, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
            Icon(Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = c.muted, modifier = Modifier.size(20.dp))
        }
        NxMapaInicio(
            pines = pines,
            modifier = Modifier.fillMaxWidth().height(150.dp).clearAndSetSemantics { },
        )
    }
}
