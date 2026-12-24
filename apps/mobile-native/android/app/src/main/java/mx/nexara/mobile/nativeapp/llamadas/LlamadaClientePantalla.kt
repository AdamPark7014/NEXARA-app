package mx.nexara.mobile.nativeapp.llamadas

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CallEnd
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.livekit.android.room.Room
import kotlinx.coroutines.delay
import mx.nexara.mobile.nativeapp.ui.chat.EstadoPresencia
import mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente

/** Lo que la pantalla del cliente puede pedir (aparte, para pintarla en las capturas sin sesión ni red). */
internal class AccionesCliente(
    val hablar: () -> Unit = {},
    val escribir: (String) -> Unit = {},
    val elegir: (String) -> Unit = {},
    val microfono: () -> Unit = {},
    val camara: () -> Unit = {},
    val voltear: () -> Unit = {},
    val colgar: () -> Unit = {},
)

/** La llamada del cliente: el asistente que contesta, «le estamos comunicando», y la plática con quien lo atiende. */
@Composable
internal fun LlamadaClientePantalla(sesion: SesionCliente, sala: Room?, acciones: AccionesCliente) {
    val acostada = acostada()
    val fase = sesion.fase
    val controles: @Composable (Boolean) -> Unit = { vertical ->
        if (fase == FaseCliente.COMUNICANDO || fase == FaseCliente.HABLANDO) ControlesSala(sesion, vertical, acciones) else ControlesAsistente(sesion, vertical, acciones)
    }
    val centro: @Composable (Modifier) -> Unit = { m ->
        when (fase) {
            FaseCliente.HABLANDO -> Mosaico(sesion.sala.mosaico, sala, m.widthIn(max = if (acostada) Dp.Unspecified else 720.dp))
            FaseCliente.COMUNICANDO -> Orbe(m, EstadoPresencia.PENSANDO, if (sesion.reunion != null) "Entrando a la videollamada…" else LlamadaClienteRules.comunicando(sesion.llamada?.area), sesion.error)
            else -> Asistente(m, sesion, acciones)
        }
    }
    if (acostada) {
        Row(Modifier.fillMaxSize().imePadding().padding(horizontal = 20.dp, vertical = 12.dp)) {
            Column(Modifier.weight(1f).fillMaxHeight()) {
                Cabecera(sesion)
                centro(Modifier.weight(1f).fillMaxWidth())
            }
            Spacer(Modifier.width(16.dp))
            controles(true)
        }
    } else {
        Column(Modifier.fillMaxSize().imePadding().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Cabecera(sesion)
            centro(Modifier.weight(1f).fillMaxWidth())
            controles(false)
        }
    }
}

/** Aire entre el encabezado y lo que va debajo. */
private val AIRE_CABECERA = 14.dp

/** Teléfono acostado o chico de pie (360×640): el asistente se encoge para que las opciones y el campo quepan sin desplazar. */
@Composable
private fun pantallaBaja(): Boolean = LocalConfiguration.current.screenHeightDp < 700

@Composable
private fun Cabecera(sesion: SesionCliente) {
    var ahora by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(1_000)
            ahora = System.currentTimeMillis()
        }
    }
    val fase = sesion.fase
    val reloj = when {
        fase == FaseCliente.HABLANDO && sesion.sala.reconectando -> "Reconectando…"
        fase == FaseCliente.HABLANDO -> sesion.desdeMs?.let { LlamadaTextos.cronometro((ahora - it) / 1000) }
        sesion.llamada?.estado == "SONANDO" -> "Llamando…"
        else -> null
    }
    // Con el teléfono acostado ese aire lo pone el orbe: así sus ondas pueden ocuparlo sin cortarse.
    val aire = if (acostada() && fase != FaseCliente.HABLANDO) 0.dp else AIRE_CABECERA
    Column(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = aire), horizontalAlignment = Alignment.CenterHorizontally) {
        Etiqueta(if (sesion.reunion != null) "Videollamada" else LlamadaTextos.carril(sesion.llamada?.carril) ?: "NEXARA")
        Spacer(Modifier.height(10.dp))
        Text(
            sesion.reunion ?: LlamadaClienteRules.nombre(sesion.llamada),
            color = Texto,
            fontSize = 24.sp,
            letterSpacing = (-0.6).sp,
            fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.semantics { heading() },
        )
        reloj?.let {
            Spacer(Modifier.height(4.dp))
            Text(it, color = Tenue, fontSize = 13.sp, fontFamily = FontFamily.Monospace, style = Cifras)
        }
        if (fase == FaseCliente.HABLANDO) sesion.error?.let {
            Spacer(Modifier.height(6.dp))
            Text(it, color = CoralTexto, fontSize = 13.sp, textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun Orbe(modifier: Modifier, estado: EstadoPresencia, texto: String, error: String?, debajo: @Composable () -> Unit = {}) {
    val baja = pantallaBaja()
    val talla = if (baja) 76.dp else 160.dp
    // Centrado si cabe; con letra grande o el teclado abierto se desplaza y nada queda fuera. Lo que se desplaza ocupa
    // todo el alto: así las ondas de cuando habla tienen el aire libre de arriba y no se cortan en línea recta.
    val abajo = if (baja) 0.dp else 12.dp
    val arriba = if (acostada()) AIRE_CABECERA else abajo
    BoxWithConstraints(modifier) {
        Column(
            Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = maxHeight).padding(top = arriba, bottom = abajo),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(if (baja) 12.dp else 20.dp, Alignment.CenterVertically),
        ) {
            // El halo se dibuja fuera de la esfera, hasta un cuarto de su talla: este margen lo deja completo.
            PresenciaAsistente(Modifier.padding(talla * 0.26f), estado = estado, talla = talla)
            Text(
                texto,
                color = Texto,
                fontSize = if (baja) 19.sp else 21.sp,
                lineHeight = if (baja) 25.sp else 29.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(max = 560.dp).padding(horizontal = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
            )
            error?.let { Text(it, color = CoralTexto, fontSize = 14.sp, textAlign = TextAlign.Center) }
            debajo()
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Asistente(modifier: Modifier, sesion: SesionCliente, acciones: AccionesCliente) {
    val estado = when {
        sesion.pensando -> EstadoPresencia.PENSANDO
        sesion.hablando -> EstadoPresencia.HABLANDO
        sesion.escuchando -> EstadoPresencia.ATENTO
        else -> EstadoPresencia.REPOSO
    }
    Orbe(modifier, estado, sesion.fin ?: LlamadaClienteRules.texto(sesion.llamada, if (sesion.error != null && sesion.dice.isBlank()) sesion.error else sesion.dice), sesion.error.takeIf { sesion.dice.isNotBlank() }) {
        if (sesion.llamada?.estado != "RECEPCION") return@Orbe
        if (sesion.botones) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                LlamadaClienteRules.AREAS.forEach { (carril, texto) ->
                    Pastilla(texto, Vidrio, Texto, Linea2, habilitado = !sesion.pensando) { acciones.elegir(carril) }
                }
            }
        }
        var escrito by rememberSaveable { mutableStateOf("") }
        val puede = escrito.isNotBlank() && !sesion.pensando
        val mandar = {
            if (puede) {
                acciones.escribir(escrito)
                escrito = ""
            }
        }
        Row(Modifier.widthIn(max = 520.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            OutlinedTextField(
                value = escrito,
                onValueChange = { escrito = it.take(LlamadaClienteRules.TEXTO_MAX) },
                modifier = Modifier.weight(1f),
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                colors = coloresCampo(),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { mandar() }),
                placeholder = { Text("O escríbalo aquí") },
            )
            Pastilla("Enviar", Claro, Tinta, habilitado = puede) { mandar() }
        }
    }
}

@Composable
private fun ControlesAsistente(sesion: SesionCliente, vertical: Boolean, acciones: AccionesCliente) {
    val baja = pantallaBaja()
    val tam = if (baja) 64 else 72
    val seAcabo = sesion.fase == FaseCliente.FIN || (sesion.llamada == null && sesion.error != null)
    val botones = @Composable {
        if (sesion.llamada?.estado == "RECEPCION") {
            BotonRedondo(
                Icons.Filled.Mic,
                if (sesion.escuchando) "Toque al terminar" else "Toque para hablar",
                if (sesion.escuchando) Accion else Vidrio,
                tam,
                !sesion.pensando,
                tinta = if (sesion.escuchando) Color.White else Texto,
                onClick = acciones.hablar,
            )
        }
        BotonRedondo(Icons.Filled.CallEnd, if (seAcabo) "Cerrar" else "Colgar", Coral, tam, tinta = Color.White, onClick = acciones.colgar)
    }
    if (vertical) {
        Column(Modifier.fillMaxHeight().width(120.dp), verticalArrangement = Arrangement.spacedBy(24.dp, Alignment.CenterVertically), horizontalAlignment = Alignment.CenterHorizontally) { botones() }
    } else {
        Row(Modifier.fillMaxWidth().padding(top = if (baja) 8.dp else 16.dp, bottom = if (baja) 0.dp else 16.dp), horizontalArrangement = Arrangement.spacedBy(40.dp, Alignment.CenterHorizontally)) { botones() }
    }
}

@Composable
private fun ControlesSala(sesion: SesionCliente, vertical: Boolean, acciones: AccionesCliente) {
    val baja = LocalConfiguration.current.screenHeightDp < 600
    val conEtiqueta = !(vertical && baja)
    val tam = if (vertical && baja) 46 else 54
    val alternarCamara = camaraConPermiso(sesion.sala.camara, acciones.camara)
    TarjetaControles(vertical) {
        BotonesMicrofonoYCamara(
            sesion.sala.microfono,
            sesion.sala.camara,
            sesion.sala.conectado,
            tam,
            conEtiqueta,
            alMicrofono = acciones.microfono,
            alCamara = alternarCamara,
            alVoltear = acciones.voltear,
        )
        BotonRedondo(Icons.Filled.CallEnd, "Colgar", Coral, tam, tinta = Color.White, conEtiqueta = conEtiqueta, onClick = acciones.colgar)
    }
}
