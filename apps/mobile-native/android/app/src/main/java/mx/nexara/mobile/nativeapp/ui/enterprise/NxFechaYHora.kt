package mx.nexara.mobile.nativeapp.ui.enterprise

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.time.LocalDate
import java.time.LocalTime
import java.time.YearMonth
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.ui.console.ausencias.CalendarioDeDias

// Fecha y hora de toda la app, gemelo de `NxFechaYHora.swift`: el mismo campo, el mismo calendario y la misma rueda.

/** El día, en un campo que abre el calendario. [valor] es `AAAA-MM-DD` o vacío; [limpiar] pone la «✕» para quitarlo. */
@Composable
fun NxCampoFecha(
    etiqueta: String,
    valor: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    limpiar: Boolean = false,
    error: String? = null,
    habilitado: Boolean = true,
    desde: LocalDate? = null,
    hasta: LocalDate? = null,
) {
    var abierto by remember { mutableStateOf(false) }
    val dia = NxCuandoRules.dia(valor)
    CampoQueAbre(
        etiqueta, dia?.let { NxFormat.fechaCorta(it) }.orEmpty(), Icons.Outlined.CalendarToday, "sin fecha", modifier,
        onLimpiar = if (limpiar && dia != null) ({ onChange("") }) else null,
        error = error, habilitado = habilitado,
    ) { abierto = true }
    if (abierto) {
        NxHojaCuando(etiqueta, dia = valor, hora = null, desde = desde, hasta = hasta, onDismiss = { abierto = false }) { d, _ ->
            abierto = false
            onChange(d)
        }
    }
}

/** La hora, en un campo que abre la rueda de 24 horas. [valor] es `HH:mm` o vacío; [porOmision], dónde abre la rueda sin valor. */
@Composable
fun NxCampoHora(
    etiqueta: String,
    valor: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    limpiar: Boolean = false,
    error: String? = null,
    ayuda: String? = null,
    habilitado: Boolean = true,
    porOmision: String = NxCuandoRules.HORA,
) {
    var abierto by remember { mutableStateOf(false) }
    CampoQueAbre(
        etiqueta, valor, Icons.Outlined.Schedule, "sin hora", modifier,
        onLimpiar = if (limpiar && valor.isNotBlank()) ({ onChange("") }) else null,
        error = error, ayuda = ayuda, habilitado = habilitado,
    ) { abierto = true }
    if (abierto) {
        NxHojaCuando(etiqueta, dia = null, hora = valor.ifBlank { porOmision }, onDismiss = { abierto = false }) { _, h ->
            abierto = false
            onChange(h)
        }
    }
}

/** Día y hora en un solo campo: «25 dic, 10:00». [valor] es `AAAA-MM-DDTHH:mm` o vacío. */
@Composable
fun NxCampoFechaHora(
    etiqueta: String,
    valor: String,
    onChange: (String) -> Unit,
    modifier: Modifier = Modifier,
    limpiar: Boolean = false,
    habilitado: Boolean = true,
) {
    var abierto by remember { mutableStateOf(false) }
    val dia = NxCuandoRules.dia(valor)
    val hora = NxCuandoRules.horaDe(valor)
    CampoQueAbre(
        etiqueta, dia?.let { "${NxFormat.fechaCorta(it)}, $hora" }.orEmpty(), Icons.Outlined.CalendarToday, "sin fecha", modifier,
        onLimpiar = if (limpiar && dia != null) ({ onChange("") }) else null,
        habilitado = habilitado,
    ) { abierto = true }
    if (abierto) {
        NxHojaCuando(etiqueta, dia = valor, hora = hora, onDismiss = { abierto = false }) { d, h ->
            abierto = false
            onChange("${d}T$h")
        }
    }
}

/** El campo de solo lectura que abre su selector con un toque en cualquier parte. */
@Composable
internal fun CampoQueAbre(
    etiqueta: String,
    mostrado: String,
    icono: ImageVector,
    vacio: String,
    modifier: Modifier = Modifier,
    onLimpiar: (() -> Unit)? = null,
    error: String? = null,
    ayuda: String? = null,
    habilitado: Boolean = true,
    onAbrir: () -> Unit,
) {
    Box(modifier.fillMaxWidth()) {
        OutlinedTextField(
            value = mostrado,
            onValueChange = {},
            readOnly = true,
            enabled = habilitado,
            singleLine = true,
            label = { Text(etiqueta, maxLines = 1) },
            trailingIcon = {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (onLimpiar != null) {
                        IconButton(onClick = onLimpiar, enabled = habilitado) {
                            Icon(Icons.Outlined.Close, contentDescription = "Limpiar", tint = NxColors.Muted)
                        }
                    }
                    // Con «✕» la capa de encima no llega hasta aquí: el ícono abre por su cuenta.
                    if (onLimpiar != null) {
                        IconButton(onClick = onAbrir, enabled = habilitado) {
                            Icon(icono, contentDescription = "Seleccionar ${vacio.removePrefix("sin ")}", tint = NxColors.Muted)
                        }
                    } else {
                        Icon(icono, contentDescription = null, tint = NxColors.Muted, modifier = Modifier.padding(end = 14.dp))
                    }
                }
            },
            isError = error != null,
            supportingText = (error ?: ayuda)?.let { { Text(it, color = if (error != null) NxColors.DangerText else NxColors.Muted) } },
            modifier = Modifier.fillMaxWidth(),
        )
        // El campo se traga el toque: una capa encima abre el selector y deja libre la «✕».
        Box(
            Modifier
                .matchParentSize()
                .padding(end = if (onLimpiar != null) 96.dp else 0.dp)
                .semantics { contentDescription = "$etiqueta: ${mostrado.ifBlank { vacio }}" }
                .clickable(enabled = habilitado, role = Role.Button, onClickLabel = "Elegir", onClick = onAbrir),
        )
    }
}

/**
 * La hoja para elegir cuándo: el calendario si [dia] no es nulo y la rueda si [hora] no es nula. Tocar el mes abre las
 * ruedas de mes y año, para no pasar mes por mes hasta una fecha de nacimiento.
 */
@Composable
fun NxHojaCuando(
    titulo: String,
    dia: String?,
    hora: String?,
    onDismiss: () -> Unit,
    desde: LocalDate? = null,
    hasta: LocalDate? = null,
    /** Por qué no se puede aceptar lo elegido; `null` si se puede. */
    motivo: (dia: String, hora: String) -> String? = { _, _ -> null },
    onListo: (dia: String, hora: String) -> Unit,
) {
    val hoy = NxFormat.hoyMexico()
    val inicial = remember { NxCuandoRules.acotar(NxCuandoRules.dia(dia.orEmpty()) ?: hoy, desde, hasta) }
    var elegido by remember { mutableStateOf(inicial) }
    var mes by remember { mutableStateOf(YearMonth.from(inicial)) }
    var eligeMes by remember { mutableStateOf(false) }
    var reloj by remember { mutableStateOf(NxCuandoRules.hora(hora)) }
    val falta = motivo(elegido.toString(), NxCuandoRules.texto(reloj))
    NxSheet(
        onDismiss = onDismiss,
        titulo = titulo,
        etiquetaAccion = "Aceptar",
        accionHabilitada = falta == null,
        motivoDeshabilitada = falta,
        onAccion = { onListo(elegido.toString(), NxCuandoRules.texto(reloj)) },
    ) {
        if (dia != null) {
            CalendarioDeDias(
                mes = mes,
                onMes = { mes = it },
                elegidos = setOf(elegido),
                onTocar = { elegido = it },
                minimo = desde,
                maximo = hasta,
                hoy = hoy,
                eligeMes = eligeMes,
                onElegirMes = { eligeMes = !eligeMes },
            )
        }
        if (hora != null && !eligeMes) NxRuedaDeHora(reloj) { reloj = it }
    }
}

/** Horas y minutos en dos ruedas, 24 horas. */
@Composable
fun NxRuedaDeHora(hora: LocalTime, onHora: (LocalTime) -> Unit) {
    val actual by rememberUpdatedState(hora)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
        NxRueda(NxCuandoRules.HORAS, hora.hour, "Hora", Modifier.widthIn(max = 120.dp).weight(1f, fill = false)) { onHora(actual.withHour(it)) }
        Text(":", style = MaterialTheme.typography.titleLarge, color = NxColors.Slate, modifier = Modifier.padding(horizontal = 4.dp))
        NxRueda(NxCuandoRules.MINUTOS, hora.minute, "Minutos", Modifier.widthIn(max = 120.dp).weight(1f, fill = false)) { onHora(actual.withMinute(it)) }
    }
}

private val AltoDeRenglon = 40.dp

/** Una rueda como la de iPhone: se gira o se toca un renglón, y el de en medio es el elegido. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
fun NxRueda(opciones: List<String>, elegida: Int, nombre: String, modifier: Modifier = Modifier, onElegir: (Int) -> Unit) {
    val lista = rememberLazyListState(initialFirstVisibleItemIndex = elegida.coerceIn(0, opciones.lastIndex))
    val alcance = rememberCoroutineScope()
    val avisar by rememberUpdatedState(onElegir)
    val medio = with(LocalDensity.current) { AltoDeRenglon.toPx() / 2 }
    val enMedio by remember(lista, medio) {
        androidx.compose.runtime.derivedStateOf { lista.firstVisibleItemIndex + if (lista.firstVisibleItemScrollOffset > medio) 1 else 0 }
    }
    LaunchedEffect(lista) { snapshotFlow { enMedio }.distinctUntilChanged().collect { avisar(it.coerceIn(0, opciones.lastIndex)) } }
    // Al llegar al tope, el giro no arrastra la hoja.
    val freno = remember {
        object : NestedScrollConnection {
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource) = available
            override suspend fun onPostFling(consumed: Velocity, available: Velocity) = available
        }
    }
    Box(modifier.height(AltoDeRenglon * 5), contentAlignment = Alignment.Center) {
        Box(Modifier.fillMaxWidth().height(AltoDeRenglon).clip(RoundedCornerShape(10.dp)).background(NxColors.Slate.copy(alpha = 0.07f)))
        LazyColumn(
            modifier = Modifier.fillMaxSize().nestedScroll(freno).semantics { contentDescription = nombre },
            state = lista,
            flingBehavior = rememberSnapFlingBehavior(lista),
            contentPadding = PaddingValues(vertical = AltoDeRenglon * 2),
        ) {
            itemsIndexed(opciones) { i, texto ->
                val lejos = kotlin.math.abs(i - enMedio)
                Box(
                    Modifier
                        .fillMaxWidth()
                        .height(AltoDeRenglon)
                        .semantics { selected = lejos == 0 }
                        .clickable { alcance.launch { lista.animateScrollToItem(i) } },
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        texto,
                        fontSize = 21.sp,
                        fontWeight = if (lejos == 0) FontWeight.SemiBold else FontWeight.Normal,
                        color = NxColors.Slate.copy(alpha = when (lejos) { 0 -> 1f; 1 -> 0.45f; else -> 0.22f }),
                        maxLines = 1,
                    )
                }
            }
        }
    }
}

/** Reglas puras de la fecha y la hora elegidas (JVM: `NxCuandoRulesTest`; iOS: `NxCuandoReglas`). */
object NxCuandoRules {
    /** Dónde abre la rueda cuando no hay hora. */
    const val HORA = "09:00"
    val HORAS: List<String> = (0..23).map { "%02d".format(it) }
    val MINUTOS: List<String> = (0..59).map { "%02d".format(it) }

    /** Los años de la rueda: un siglo atrás y diez adelante, sin salir de lo que se puede elegir. */
    fun anios(hoy: LocalDate, desde: LocalDate?, hasta: LocalDate?): List<Int> =
        ((desde?.year ?: (hoy.year - 100))..(hasta?.year ?: (hoy.year + 10))).toList()

    fun dia(texto: String): LocalDate? = runCatching { LocalDate.parse(texto.trim().take(10)) }.getOrNull()

    fun acotar(dia: LocalDate, desde: LocalDate?, hasta: LocalDate?): LocalDate = when {
        desde != null && dia.isBefore(desde) -> desde
        hasta != null && dia.isAfter(hasta) -> hasta
        else -> dia
    }

    fun hora(texto: String?): LocalTime {
        val p = texto.orEmpty().split(":").mapNotNull { it.trim().take(2).toIntOrNull() }
        if (p.size < 2) return LocalTime.of(9, 0)
        return LocalTime.of(p[0].coerceIn(0, 23), p[1].coerceIn(0, 59))
    }

    /** «10:30» de `2026-12-25T10:30`; sin hora, la de por omisión. */
    fun horaDe(fechaYHora: String): String = texto(hora(fechaYHora.substringAfter('T', HORA)))

    fun texto(hora: LocalTime): String = "%02d:%02d".format(hora.hour, hora.minute)
}
