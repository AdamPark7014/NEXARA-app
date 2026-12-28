package mx.nexara.mobile.nativeapp.ui.console.activities

import android.content.Context
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.R
import mx.nexara.mobile.nativeapp.data.api.CelebracionesHoyDto
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxShapes
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTactil

private const val CELEBRACIONES_PREFS = "nexara_celebraciones"

/** Fecha (AAAA-MM-DD) en que se cerró el aviso: ese día ya no vuelve a salir. */
private const val CERRADA_KEY = "cerrada_fecha"

/**
 * Cumpleaños y aniversarios de hoy, arriba de Actividades: UNA línea sobre un tinte suave de
 * marca, con un ícono de línea (nada de emojis ni degradados rosa) y la X de 48 dp para cerrarlo
 * por ese día. Con varias personas la línea dice «Hoy celebramos en el equipo» y se despliega al
 * tocarla. Sin celebraciones (o sin red) no ocupa lugar.
 */
@Composable
fun CelebracionesBanner(
    repo: CoreActivitiesRepository,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val prefs = remember(context) { context.getSharedPreferences(CELEBRACIONES_PREFS, Context.MODE_PRIVATE) }
    var hoy by remember { mutableStateOf<CelebracionesHoyDto?>(null) }
    var cerrada by remember { mutableStateOf(runCatching { prefs.getString(CERRADA_KEY, null) }.getOrNull()) }

    LaunchedEffect(repo) {
        // Un aviso opcional: si falla, simplemente no aparece.
        hoy = withContext(Dispatchers.IO) { runCatching { repo.celebracionesHoy() }.getOrNull() }
    }

    val datos = hoy ?: return
    val lista = datos.celebraciones.orEmpty()
    val titulo = Celebraciones.titulo(lista) ?: return
    if (Celebraciones.cerradoHoy(cerrada, datos.fecha)) return

    CelebracionesAviso(
        titulo = titulo,
        fila = Celebraciones.enFila(lista),
        pastel = Celebraciones.soloCumpleanos(lista),
        modifier = modifier,
        onCerrar = {
            cerrada = datos.fecha
            runCatching { prefs.edit().putString(CERRADA_KEY, datos.fecha).apply() }
        },
    )
}

/** Solo la vista del aviso (sin red ni preferencias): una línea de tinte suave con ícono de línea. */
@Composable
internal fun CelebracionesAviso(
    titulo: String,
    fila: List<mx.nexara.mobile.nativeapp.data.api.CelebracionDto>,
    pastel: Boolean,
    onCerrar: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var abierta by remember { mutableStateOf(false) }

    NxCard(
        modifier = modifier,
        color = NxColors.BrandSoft,
        borderColor = NxColors.Brand.copy(alpha = 0.25f),
        contentPadding = PaddingValues(start = 16.dp, end = 0.dp, top = 0.dp, bottom = 0.dp),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = NxMedidas.Tactil)
                .then(if (fila.isNotEmpty()) Modifier.clickable { abierta = !abierta } else Modifier),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(
                painter = painterResource(if (pastel) R.drawable.ic_nx_cake else R.drawable.ic_nx_celebration),
                contentDescription = null,
                tint = NxColors.BrandDark,
                modifier = Modifier.size(20.dp),
            )
            Text(
                titulo,
                modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            if (fila.isNotEmpty()) {
                Icon(
                    if (abierta) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore,
                    contentDescription = if (abierta) "Ocultar quiénes" else "Ver quiénes",
                    tint = NxColors.BrandDark,
                    modifier = Modifier.size(20.dp),
                )
            }
            NxTactil(
                onClick = onCerrar,
                descripcion = "Cerrar aviso de celebraciones",
            ) {
                Icon(Icons.Default.Close, contentDescription = null, tint = NxColors.Fg2, modifier = Modifier.size(20.dp))
            }
        }
        if (abierta && fila.isNotEmpty()) {
            LazyRow(
                modifier = Modifier.padding(end = 16.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                items(fila) { c ->
                    Row(
                        modifier = Modifier
                            .clip(NxShapes.Pill)
                            .background(NxColors.Card)
                            .border(1.dp, NxColors.Border, NxShapes.Pill)
                            .padding(start = 4.dp, end = 12.dp, top = 4.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        PersonAvatar(nombre = c.nombre, url = c.avatarUrl, size = 24.dp, userId = c.userId)
                        Text(
                            Celebraciones.etiqueta(c),
                            style = MaterialTheme.typography.labelSmall,
                            color = NxColors.Slate,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}
