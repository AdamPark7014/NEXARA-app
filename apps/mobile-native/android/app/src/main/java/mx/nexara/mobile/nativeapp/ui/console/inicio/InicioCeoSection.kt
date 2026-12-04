package mx.nexara.mobile.nativeapp.ui.console.inicio

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.PhotoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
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
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAccionDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvatar
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxDeslizable
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFamiliaModulo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormaGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMosaico
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPresencia
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTintas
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
    val equipo = remember(ceo.equipo) { InicioV2Rules.equipoPorExcepcion(ceo.equipo.orEmpty(), Instant.now()) }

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

    Column(verticalArrangement = Arrangement.spacedBy(NxMedidas.EntreSecciones)) {
        // 1 · La frase del día.
        Row(verticalAlignment = Alignment.Top, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(
                InicioV2Rules.resumenDelDia(todas),
                style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                color = c.fg,
                modifier = Modifier.weight(1f).padding(top = 6.dp),
            )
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

        // 2 · Dos cifras con comparación.
        Cifras(ceo, onPizarra, onDesempeno)

        error?.let {
            Text(it, style = MaterialTheme.typography.bodyMedium, color = c.dangerText, modifier = Modifier.semantics { contentDescription = it })
        }

        // 3 · Esperan tu aprobación.
        if (esperas.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxSectionTitle(title = "Esperan tu aprobación", subtitle = if (esperas.any { it.sePuedeDeslizar }) "Desliza para aprobar lo rutinario" else null)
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

        // 4 · Equipo por excepción.
        if (equipo.total > 0) EquipoExcepcionSeccion(equipo, onPersona, onPizarra)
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
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
        if (equipo != null) {
            CeldaCifra(
                etiqueta = "En jornada",
                valor = "${equipo.enJornada}",
                pie = "de ${equipo.total} del equipo",
                delta = null,
                modifier = Modifier.weight(1f),
                onClick = onPizarra,
            )
        }
        if (indice != null) {
            CeldaCifra(
                etiqueta = "Índice del equipo · 7 días",
                valor = "$indice",
                pie = if (desempeno.provisional) "provisional, pocas entregas" else "de 100",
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
) {
    val c = NxTheme.colors
    val descripcion = "$etiqueta: $valor, $pie" + (delta?.let { ", ${it.texto}" } ?: "")
    Column(
        modifier
            .background(c.card, NxFormaGrupo)
            .then(if (onClick != null) Modifier.clickableSuave(onClick) else Modifier)
            .padding(16.dp)
            .semantics(mergeDescendants = true) { contentDescription = descripcion },
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(etiqueta, style = MaterialTheme.typography.bodySmall, color = c.muted, maxLines = 2)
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
    }
}

private fun Modifier.clickableSuave(onClick: () -> Unit): Modifier =
    this.then(Modifier.clip(NxFormaGrupo)).then(Modifier.clickable(onClick = onClick))

// ── Esperan tu aprobación ───────────────────────────────────────────────────

@Composable
private fun FilaEspera(
    e: InicioV2Rules.Espera,
    separador: Boolean,
    onAbrir: () -> Unit,
    onAprobar: () -> Unit,
) {
    val oscuro = NxTheme.colors.isDark
    val tinta = remember(e.origen, oscuro) {
        when (e.origen) {
            InicioV2Rules.Origen.WORKFLOW -> NxTintas.deModulo(NxFamiliaModulo.EQUIPO, -8.0, oscuro)
            InicioV2Rules.Origen.EVIDENCIAS -> NxTintas.deModulo(NxFamiliaModulo.CLIENTES_OBRA, 12.0, oscuro)
            InicioV2Rules.Origen.PAGOS -> NxTintas.deModulo(NxFamiliaModulo.DINERO, 0.0, oscuro)
        }
    }
    val icono = when (e.origen) {
        InicioV2Rules.Origen.WORKFLOW -> Icons.AutoMirrored.Outlined.FactCheck
        InicioV2Rules.Origen.EVIDENCIAS -> Icons.Outlined.PhotoLibrary
        InicioV2Rules.Origen.PAGOS -> Icons.Outlined.AccountBalanceWallet
    }
    NxDeslizable(
        accionesInicio = if (e.sePuedeDeslizar) {
            listOf(NxAccionDeslizable("Aprobar", Icons.Filled.Check, NxTheme.colors.success.copy(alpha = 1f), onAprobar))
        } else {
            emptyList()
        },
        completarConGesto = e.sePuedeDeslizar,
    ) {
        NxFila(
            principal = e.titulo,
            secundario = e.detalle,
            inicio = { NxMosaico(tinta, icono, lado = 40.dp) },
            fin = e.importeCentavos?.let { cent ->
                {
                    Text(
                        Dinero.pesos(cent),
                        style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"),
                        color = NxColors.Slate,
                        maxLines = 1,
                    )
                }
            },
            flecha = true,
            separador = separador,
            onClick = onAbrir,
            maxLineasSecundario = 1,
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
            NxGrupo {
                e.excepciones.forEachIndexed { i, x ->
                    NxFila(
                        principal = InicioV2Rules.nombreCorto(x.persona.nombre),
                        secundario = listOfNotNull(x.motivo.etiqueta, x.detalle?.takeIf { it.isNotBlank() }).joinToString(" · "),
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
                        maxLineasSecundario = 1,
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
            .background(c.card, NxFormaGrupo)
            .clickableSuave(onPizarra)
            .padding(horizontal = 16.dp, vertical = 12.dp)
            .heightIn(min = 40.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.width((28 + (visibles.size - 1).coerceAtLeast(0) * 18).dp)) {
            visibles.forEachIndexed { i, u ->
                Box(Modifier.offset(x = (i * 18).dp)) {
                    NxAvatar(u.nombre, fotoUrl = u.avatarUrl?.let { toAbsoluteAssetUrl(it) }, lado = 28.dp, semilla = u.id.toString())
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

    fun renglones(users: List<TeamBoardUserDto>, max: Int = 4, ahora: Instant = Instant.now()): List<Renglon> =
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
