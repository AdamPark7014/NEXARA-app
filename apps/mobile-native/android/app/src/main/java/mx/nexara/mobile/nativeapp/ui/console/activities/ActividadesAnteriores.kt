package mx.nexara.mobile.nativeapp.ui.console.activities

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.CoreActivitiesRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxCard
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMedidas
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSectionTitle
import mx.nexara.mobile.nativeapp.ui.enterprise.NxStatusChip
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.console.util.NxAvisoDeAccion

/**
 * Lo que ya terminó, por rango y de 20 en 20 («Anteriores», tanda 2 de «funciones que faltan»). Solo en línea: es una consulta, no una
 * captura, y la lista cambia sola (nada de cola sin señal). Nace cerrada y no pide nada hasta que se abre; el rango por omisión son 30 días.
 *
 * Es un estado aparte de la cola de hoy: la respuesta con `anteriores` NO se asigna a `data` (traería las demás listas vacías y borraría
 * la cola que se está viendo).
 */
@Stable
class AnterioresEstado(
    private val repo: CoreActivitiesRepository,
    private val scope: CoroutineScope,
    private val hoy: () -> java.time.LocalDate = { NxFormat.hoyMexico() },
) {
    var abierto by mutableStateOf(false)
        private set
    var rango by mutableStateOf(AnterioresRules.POR_OMISION)
        private set
    var pagina by mutableStateOf(AnterioresRules.Pagina())
        private set
    var cargando by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    private var trabajo: Job? = null
    private var cargada = false

    /** Mostrar u ocultar. La primera vez que se abre trae la primera página; después conserva lo ya traído. */
    fun alternar() {
        abierto = !abierto
        if (abierto && !cargada) cargar(reemplazar = true)
    }

    fun elegir(nuevo: AnterioresRules.Rango) {
        if (nuevo == rango && cargada) return
        rango = nuevo
        cargar(reemplazar = true)
    }

    fun verMas() {
        if (cargando || !pagina.hayMas) return
        cargar(reemplazar = false)
    }

    fun reintentar() = cargar(reemplazar = pagina.pagina == 0)

    /** Jalar para actualizar: si está abierta se vuelve a pedir desde la primera. */
    fun refrescar() {
        if (abierto && cargada) cargar(reemplazar = true)
    }

    private fun cargar(reemplazar: Boolean) {
        trabajo?.cancel()
        val pedido = if (reemplazar) 1 else pagina.siguiente
        val (desde, hasta) = AnterioresRules.fechas(hoy(), rango)
        cargando = true
        error = null
        if (reemplazar) pagina = AnterioresRules.Pagina()
        trabajo = scope.launch {
            try {
                val llegada = withContext(Dispatchers.IO) {
                    repo.myActivitiesAnteriores(desde, hasta, pedido, AnterioresRules.POR_PAGINA)
                }
                pagina = AnterioresRules.sumar(if (reemplazar) AnterioresRules.Pagina() else pagina, llegada)
                cargada = true
            } catch (e: CancellationException) {
                throw e
            } catch (e: IOException) {
                error = "Sin conexión. Las anteriores se consultan en línea."
            } catch (e: Exception) {
                error = e.toUserMessage(AnterioresRules.ERROR_FALLBACK)
            } finally {
                cargando = false
            }
        }
    }
}

@Composable
fun rememberAnteriores(repo: CoreActivitiesRepository): AnterioresEstado {
    val scope = rememberCoroutineScope()
    return remember(repo) { AnterioresEstado(repo, scope) }
}

/**
 * La sección al final de Mis actividades: encabezado con «Ver/Ocultar», atajos de rango (7 · 30 · 90 días), la lista y «Ver más».
 * Se pinta aunque la cola esté vacía: justo ahí es cuando se busca lo de antes.
 */
fun LazyListScope.seccionAnteriores(
    estado: AnterioresEstado,
    onOpen: (Long) -> Unit,
) {
    item(key = "anteriores-titulo") {
        val hoy = NxFormat.hoyMexico()
        NxSectionTitle(
            title = AnterioresRules.titulo(estado.pagina),
            subtitle = if (estado.abierto) {
                AnterioresRules.etiquetaRango(AnterioresRules.desde(hoy, estado.rango).toString(), hoy.toString(), hoy)
            } else {
                "Lo que ya terminaste, por fecha."
            },
            modifier = Modifier.padding(top = NxMedidas.EntreSecciones - NxMedidas.EntreTarjetas),
            trailing = {
                NxTextButton(
                    text = if (estado.abierto) "Ocultar" else "Ver",
                    onClick = { estado.alternar() },
                )
            },
        )
    }
    if (!estado.abierto) return

    item(key = "anteriores-rango") {
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            AnterioresRules.Rango.entries.forEach { r ->
                NxFilterChip(
                    selected = estado.rango == r,
                    onClick = { estado.elegir(r) },
                    label = { Text(r.etiqueta) },
                )
            }
        }
    }

    val pagina = estado.pagina
    if (pagina.items.isNotEmpty()) {
        item(key = "anteriores-lista") {
            NxCard(contentPadding = PaddingValues(0.dp)) {
                pagina.items.forEachIndexed { i, a ->
                    if (i > 0) HorizontalDivider(color = NxColors.BorderSubtle)
                    FilaAnterior(a = a, onOpen = { onOpen(a.id) })
                }
            }
        }
    }

    if (estado.cargando) {
        item(key = "anteriores-cargando") {
            Text(
                if (pagina.items.isEmpty()) "Buscando…" else "Trayendo más…",
                style = MaterialTheme.typography.bodySmall,
                color = NxColors.Muted,
                modifier = Modifier.padding(vertical = 8.dp),
            )
        }
    }

    estado.error?.let { mensaje ->
        item(key = "anteriores-error") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                NxAvisoDeAccion(mensaje)
                NxSecondaryButton(text = "Reintentar", onClick = { estado.reintentar() }, enabled = !estado.cargando, compacto = true)
            }
        }
    }

    if (!estado.cargando && estado.error == null && pagina.vacia) {
        item(key = "anteriores-vacio") {
            Text(
                AnterioresRules.textoVacio(estado.rango),
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
                modifier = Modifier.padding(vertical = 8.dp),
            )
        }
    }

    if (pagina.hayMas && !estado.cargando) {
        item(key = "anteriores-mas") {
            NxSecondaryButton(
                text = AnterioresRules.VER_MAS,
                onClick = { estado.verMas() },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

/** Una anterior: título, de quién (cliente o proyecto), cuándo cerró, y cómo quedó. */
@Composable
private fun FilaAnterior(a: mx.nexara.mobile.nativeapp.data.api.MyActivityItemDto, onOpen: () -> Unit) {
    val estatus = CoreActivityRules.estatusUi(a.estatus)
    val cuando = AnterioresRules.fechaDeCierre(a)?.let { NxFormat.date(it) }
    val de = listOfNotNull(a.cliente?.takeIf { it.isNotBlank() }, a.proyecto?.takeIf { it.isNotBlank() }).firstOrNull()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = NxMedidas.Tactil)
            .clickable(onClick = onOpen)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                a.titulo.orEmpty().ifBlank { a.anNumber ?: "Actividad ${a.id}" },
                style = MaterialTheme.typography.titleSmall,
                color = NxColors.Slate,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            val linea = listOfNotNull(de, cuando).joinToString(" · ")
            if (linea.isNotBlank()) {
                Text(linea, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
        NxStatusChip(estatus.label, ActividadesUx.tonoDeEstatus(estatus))
    }
}
