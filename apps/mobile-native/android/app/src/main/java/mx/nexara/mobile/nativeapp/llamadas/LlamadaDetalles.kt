package mx.nexara.mobile.nativeapp.llamadas

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.ParticipanteDto
import mx.nexara.mobile.nativeapp.ui.chat.EstadoPresencia
import mx.nexara.mobile.nativeapp.ui.chat.PresenciaAsistente

/**
 * «Detalles» de la llamada, lo mismo que la columna derecha de la web: quién pide entrar, lo que el cliente le dijo a
 * la IA, quién está y las notas de la minuta mientras hablan. En el teléfono va en una hoja para no tapar a la gente.
 */
@Composable
internal fun DetallesLlamada(
    sesion: SesionLlamada,
    yoId: Long,
    /** Participante cuya entrada se está contestando (los dos botones quedan quietos mientras tanto). */
    admitiendo: Long?,
    alAdmitir: (ParticipanteDto, Boolean) -> Unit,
    cerrar: () -> Unit,
) {
    val l = sesion.llamada ?: return
    val gente = l.participantes.orEmpty().filter { it.estado == "DENTRO" || it.estado == "SONANDO" }
    Column(
        Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .navigationBarsPadding()
            .padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Detalles", color = Texto, fontSize = 20.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.4).sp, modifier = Modifier.weight(1f).semantics { heading() })
            Pastilla("Listo", Vidrio, Texto) { cerrar() }
        }
        LlamadaMinuta.esperando(l).forEach { p -> TarjetaEspera(p, ocupado = admitiendo != null) { alAdmitir(p, it) } }
        val dicho = l.recepcion.orEmpty().filter { !it.texto.isNullOrBlank() }.takeLast(6)
        if (l.origen == "CLIENTE" && dicho.isNotEmpty()) {
            Bloque("Lo que dijo a la IA", conPresencia = EstadoPresencia.REPOSO, quieta = true) {
                dicho.forEach { t -> Dicho(if (t.rol == "cliente") "Cliente" else "IA", t.texto.orEmpty()) }
            }
        }
        Bloque("En la llamada", derecha = gente.size.toString()) {
            gente.forEach { p -> Persona(p, soyYo = p.userId == yoId) }
        }
        if (sesion.minuta) {
            Bloque("Notas en vivo", derecha = "cada 30 s", conPresencia = if (sesion.notas.isEmpty()) EstadoPresencia.REPOSO else EstadoPresencia.ATENTO) {
                if (sesion.notas.isEmpty()) {
                    Text("Las notas aparecen aquí mientras hablan. La minuta sale al colgar.", color = Tenue, fontSize = 14.sp, lineHeight = 20.sp)
                } else {
                    sesion.notas.forEach { Dicho(null, it) }
                }
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Filled.Lock, contentDescription = null, tint = Tenue2, modifier = Modifier.size(15.dp))
            Spacer(Modifier.width(8.dp))
            Text(LlamadaTextos.privacidad(sesion.minuta), color = Tenue2, fontSize = 12.5.sp, lineHeight = 17.sp)
        }
    }
}

/** «NEXARA toma la minuta»: se avisa a todos que la llamada se graba, grabe este teléfono o el de otra persona. */
@Composable
internal fun ChipMinuta(grabando: Boolean, modifier: Modifier = Modifier) {
    Row(
        modifier
            .clip(CircleShape)
            .background(Superficie)
            .border(1.dp, Linea2, CircleShape)
            .padding(start = 6.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        PresenciaAsistente(talla = 22.dp, estado = if (grabando) EstadoPresencia.ATENTO else EstadoPresencia.REPOSO)
        Spacer(Modifier.width(6.dp))
        Text(if (grabando) "NEXARA toma la minuta" else "Con minuta", color = Texto, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, maxLines = 1)
    }
}

/** Un invitado del enlace pide entrar: se ve sobre la llamada, sin tener que abrir los detalles. */
@Composable
internal fun TarjetaEspera(p: ParticipanteDto, ocupado: Boolean, modifier: Modifier = Modifier, alAdmitir: (Boolean) -> Unit) {
    val forma = RoundedCornerShape(20.dp)
    Column(
        modifier.fillMaxWidth().clip(forma).background(CuadroFondo).border(1.dp, Linea2, forma).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Avatar(p.nombre.orEmpty(), 36, foto = p.foto)
            Spacer(Modifier.width(12.dp))
            Text(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = Texto, fontWeight = FontWeight.SemiBold)) { append(p.nombre?.takeIf { it.isNotBlank() } ?: "Invitado") }
                    append(" ")
                    append(LlamadaMinuta.pideEntrar(p))
                },
                color = Tenue,
                fontSize = 14.sp,
                lineHeight = 19.sp,
                maxLines = 3,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Pastilla("Rechazar", Vidrio, Texto, habilitado = !ocupado, modifier = Modifier.weight(1f)) { alAdmitir(false) }
            Pastilla("Admitir", Claro, Tinta, habilitado = !ocupado, modifier = Modifier.weight(1f)) { alAdmitir(true) }
        }
    }
}

@Composable
private fun Bloque(
    titulo: String,
    derecha: String? = null,
    conPresencia: EstadoPresencia? = null,
    quieta: Boolean = false,
    contenido: @Composable () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            conPresencia?.let {
                PresenciaAsistente(talla = 22.dp, estado = it, quieta = quieta)
                Spacer(Modifier.width(8.dp))
            }
            Box(Modifier.weight(1f).semantics { heading() }) { Etiqueta(titulo) }
            derecha?.let { Text(it, color = Tenue2, fontSize = 12.5.sp, style = Cifras) }
        }
        contenido()
    }
}

@Composable
private fun Dicho(quien: String?, texto: String) {
    Text(
        buildAnnotatedString {
            quien?.let { withStyle(SpanStyle(color = Texto, fontWeight = FontWeight.SemiBold)) { append("$it  ") } }
            append(texto)
        },
        color = if (quien == null) Texto else Tenue,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CuadroFondo).padding(horizontal = 12.dp, vertical = 9.dp),
    )
}

@Composable
private fun Persona(p: ParticipanteDto, soyYo: Boolean) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Avatar(p.nombre.orEmpty(), 38, foto = p.foto)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(if (soyYo) "${p.nombre.orEmpty()} (tú)" else p.nombre.orEmpty(), color = Texto, fontSize = 15.sp, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            LlamadaTextos.detalleParticipante(p)?.let { Text(it, color = Tenue, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        Spacer(Modifier.width(8.dp))
        val dentro = p.estado == "DENTRO"
        val tinta = if (dentro) Habla else Ocupado
        Text(
            if (dentro) "Dentro" else "Sonando",
            color = tinta,
            fontSize = 12.sp,
            fontWeight = FontWeight.SemiBold,
            modifier = Modifier.clip(CircleShape).background(tinta.copy(alpha = 0.14f)).padding(horizontal = 10.dp, vertical = 4.dp),
        )
    }
}
