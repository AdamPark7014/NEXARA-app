package mx.nexara.mobile.nativeapp.ui.console.historial

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import mx.nexara.mobile.nativeapp.data.api.parseServerErrorBody
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme
import retrofit2.HttpException
import java.io.IOException

/*
 * «Deshacer» desde el Historial (`POST expediente/:tipo/:id/entradas/:entradaId/deshacer`), igual que la web:
 * botón en cada cambio de una persona, hoja de abajo que enseña qué vuelve a como estaba, y el mensaje de la API tal
 * cual junto a la entrada. La regla vive en la API (quién puede, si el valor sigue igual); aquí solo se ofrece y se
 * enseña. Nunca pasa por la cola sin conexión: sin señal se dice, no se guarda para después.
 */

/** Tono del mensaje junto a la entrada: en prueba (información), ya cambió o venció (aviso) o lo demás (error). */
enum class TonoDeshacer { INFO, AVISO, ERROR }

data class AvisoDeshacer(val tono: TonoDeshacer, val texto: String)

data class DeshacerUi(
    /** La API dijo que el interruptor está apagado (404): no se ofrece el botón en ninguna entrada. */
    val apagado: Boolean = false,
    /** La entrada que se está deshaciendo ahora (botón ocupado). */
    val ocupadoId: Long? = null,
    /** La entrada cuya hoja de confirmación está abierta. */
    val confirmando: EntradaHistorial? = null,
    val avisos: Map<Long, AvisoDeshacer> = emptyMap(),
    /** Sube cada vez que algo se deshizo: la pantalla avisa y vuelve a leer la lista. */
    val deshechos: Int = 0,
)

/** Un fallo ya traducido. `apagado` = esconder el botón. */
data class FalloDeshacer(val aviso: AvisoDeshacer, val apagado: Boolean = false, val codigo: String? = null)

object DeshacerReglas {
    /** Los tipos que la API sabe devolver (`deshacer-historial-tipos.ts`). */
    val TIPOS = setOf("Activity", "OperationalProject", "VehicleAsset")

    private const val MENSAJE_APAGADO = "todavía no está disponible"
    const val SIN_CONEXION = "Sin conexión: no se deshizo nada. Revisa tu red e intenta de nuevo."
    const val GENERICO = "No se pudo deshacer este cambio. Intenta de nuevo."
    const val LISTO = "Cambio deshecho. Quedó en el historial quién lo deshizo."

    /** Solo cambios de datos hechos por una persona, en un tipo que la API sabe devolver y que nadie ha deshecho. */
    fun puedeOfrecer(tipo: String, e: EntradaHistorial): Boolean =
        tipo in TIPOS &&
            e.clase == ClaseEntrada.CAMBIO &&
            e.hayAutor &&
            (e.origen == OrigenEntrada.WEB || e.origen == OrigenEntrada.APP) &&
            e.campos.isNotEmpty() &&
            e.deshechaPorId == null &&
            e.id > 0

    /** «Deshecho por Ana a las 4:12 p. m.» o, si la que deshizo no está en la lista, una frase sin nombre. */
    fun textoDeshecha(e: EntradaHistorial, todas: List<EntradaHistorial>): String? {
        val id = e.deshechaPorId ?: return null
        val quien = todas.firstOrNull { it.id == id } ?: return "Este cambio ya se deshizo."
        val nombre = quien.autorNombre ?: "Nexara"
        val hora = HistorialRules.vista(quien).hora
        return if (hora.isBlank()) "Deshecho por $nombre." else "Deshecho por $nombre a las $hora."
    }

    /** Código HTTP + cuerpo → lo que se le dice a la persona. Puro, para probarlo sin red. */
    fun traducir(estado: Int, cuerpo: String): FalloDeshacer {
        val mensaje = parseServerErrorBody(cuerpo)
        val codigo = Regex("\"code\"\\s*:\\s*\"([A-Z_]{3,40})\"").find(cuerpo)?.groupValues?.get(1)
        return when {
            estado == 401 -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.ERROR, "Tu sesión venció. Vuelve a entrar."), codigo = codigo)
            estado == 404 && mensaje?.contains(MENSAJE_APAGADO) == true ->
                FalloDeshacer(AvisoDeshacer(TonoDeshacer.INFO, mensaje), apagado = true, codigo = codigo)
            estado == 429 -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.ERROR, "Hiciste muchos cambios seguidos. Espera un minuto."), codigo = codigo)
            estado >= 500 -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.ERROR, "El servidor tuvo un problema. Intenta en un momento."), codigo = codigo)
            codigo == "DESHACER_EN_OBSERVAR" -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.INFO, mensaje ?: GENERICO), codigo = codigo)
            estado == 409 || estado == 410 -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.AVISO, mensaje ?: GENERICO), codigo = codigo)
            else -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.ERROR, mensaje ?: GENERICO), codigo = codigo)
        }
    }

    fun traducir(e: Throwable): FalloDeshacer = when (e) {
        is HttpException -> traducir(e.code(), runCatching { e.response()?.errorBody()?.string() }.getOrNull().orEmpty())
        is IOException -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.ERROR, SIN_CONEXION))
        else -> FalloDeshacer(AvisoDeshacer(TonoDeshacer.ERROR, GENERICO))
    }
}

// ── Pantalla ────────────────────────────────────────────────────────────────

/** Lo que va debajo de una entrada: «Deshecho por…», el botón y el mensaje de la API. Fuera del bloque que lee el lector de pantalla. */
@Composable
internal fun PieDeshacer(
    deshechaTexto: String?,
    ofrecer: Boolean,
    ocupado: Boolean,
    aviso: AvisoDeshacer?,
    onDeshacer: () -> Unit,
) {
    if (deshechaTexto == null && !ofrecer && aviso == null) return
    val c = NxTheme.colors
    Column(
        Modifier
            .fillMaxWidth()
            .background(c.card)
            // Alineado con el texto de la entrada (16 dp de margen + 32 del sello + 12 de hueco).
            .padding(start = 60.dp, end = 16.dp, bottom = 14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        deshechaTexto?.let { Text(it, fontSize = 12.sp, lineHeight = 17.sp, color = c.muted) }
        if (ofrecer) {
            NxSecondaryButton(
                text = "Deshacer",
                onClick = onDeshacer,
                loading = ocupado,
                enabled = !ocupado,
                icon = Icons.AutoMirrored.Filled.Undo,
            )
        }
        aviso?.let { a ->
            val (fondo, tinta) = when (a.tono) {
                TonoDeshacer.INFO -> c.infoSoft to c.infoText
                TonoDeshacer.AVISO -> c.warningSoft to c.warningText
                TonoDeshacer.ERROR -> c.dangerSoft to c.dangerText
            }
            Text(
                a.texto,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(fondo, RoundedCornerShape(12.dp))
                    .padding(horizontal = 12.dp, vertical = 10.dp)
                    .semantics { liveRegion = LiveRegionMode.Polite },
                fontSize = 13.sp,
                lineHeight = 18.sp,
                color = tinta,
            )
        }
    }
}

/** Hoja de abajo: qué datos vuelven a como estaban (lo de hoy tachado → lo de antes) y la confirmación, a una mano. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun HojaDeshacer(entrada: EntradaHistorial, ocupado: Boolean, onConfirmar: () -> Unit, onCancelar: () -> Unit) {
    val c = NxTheme.colors
    val estado = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val vista = HistorialRules.vista(entrada)
    ModalBottomSheet(onDismissRequest = { if (!ocupado) onCancelar() }, sheetState = estado, containerColor = mx.nexara.mobile.nativeapp.ui.enterprise.nxColorDeHoja()) {
        Column(
            Modifier
                .verticalScroll(rememberScrollState())
                .navigationBarsPadding()
                .padding(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                "¿Deshacer este cambio de ${entrada.autorNombre ?: "Nexara"}?",
                modifier = Modifier.semantics { heading() },
                fontSize = 20.sp,
                lineHeight = 26.sp,
                fontWeight = FontWeight.SemiBold,
                color = c.fg,
            )
            Text(
                if (vista.hora.isBlank()) "Estos datos vuelven a como estaban." else "Estos datos vuelven a como estaban antes de las ${vista.hora}.",
                fontSize = 15.sp,
                lineHeight = 21.sp,
                color = c.fg2,
            )
            Column(
                Modifier
                    .fillMaxWidth()
                    .border(1.dp, c.borderSubtle, RoundedCornerShape(12.dp))
                    .padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                entrada.campos.forEachIndexed { i, campo ->
                    if (i > 0) HorizontalDivider(color = c.borderSubtle)
                    // Al revés que en la lista: lo de hoy se va (tachado) y lo de antes vuelve.
                    CampoQueVuelve(etiqueta = campo.etiqueta, hoy = campo.despues, vuelve = campo.antes)
                }
            }
            Text("Queda en el historial que tú lo deshiciste.", fontSize = 13.sp, lineHeight = 18.sp, color = c.muted)
            NxPrimaryButton(text = "Deshacer cambio", onClick = onConfirmar, loading = ocupado, enabled = !ocupado)
            NxSecondaryButton(text = "Cancelar", onClick = onCancelar, enabled = !ocupado, modifier = Modifier.fillMaxWidth())
        }
    }
}

@Composable
private fun CampoQueVuelve(etiqueta: String, hoy: String?, vuelve: String?) {
    val c = NxTheme.colors
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(etiqueta, fontSize = 12.sp, color = c.muted)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                hoy ?: "Sin dato",
                fontSize = 15.sp,
                color = c.muted,
                textDecoration = if (hoy != null) androidx.compose.ui.text.style.TextDecoration.LineThrough else null,
            )
            Text("→", fontSize = 15.sp, color = c.muted)
            Text(vuelve ?: "Sin dato", fontSize = 15.sp, fontWeight = FontWeight.SemiBold, color = c.fg)
        }
    }
}
