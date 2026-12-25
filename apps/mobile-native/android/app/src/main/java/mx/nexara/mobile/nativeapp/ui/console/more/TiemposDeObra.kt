package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.ObraPorSitioDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoResumenDto
import mx.nexara.mobile.nativeapp.data.api.TiemposDeObraDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ObraRepository
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxEmptyState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxErrorState
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSkeletonList
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTheme

/** «Obra» en Proyectos: lo que de verdad tomó cada trabajo contra lo calculado, y ligar a un proyecto lo que quedó suelto. */
@Composable
internal fun TiemposDeObra(proyectos: List<ProyectoResumenDto>, refrescando: Boolean) {
    val context = LocalContext.current
    val repo = remember(context) { ObraRepository(context) }
    var datos by remember { mutableStateOf<TiemposDeObraDto?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    var vuelta by remember { mutableIntStateOf(0) }
    var ligando by remember { mutableStateOf<ObraPorSitioDto?>(null) }

    // Jalar para refrescar también recarga esto; va en su propio efecto para que terminar el refresco no corte la carga.
    LaunchedEffect(refrescando) { if (refrescando) vuelta++ }
    LaunchedEffect(vuelta) {
        error = null
        try {
            datos = repo.obra()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            error = e.toUserMessage("No se pudieron cargar los tiempos de obra")
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        val d = datos
        val fallo = error
        if (d == null) {
            if (fallo != null) NxErrorState(message = fallo, onRetry = { vuelta++ }) else NxSkeletonList(itemCount = 4, itemHeight = 56.dp)
            return@Column
        }
        fallo?.let { MoreAvisoHecho(it, fallo = true, onCerrar = { error = null }) }
        aviso?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxTheme.colors.fg) }
        if ((d.actividades ?: 0) == 0) {
            NxEmptyState(title = "Sin obra terminada", subtitle = "Al terminar actividades de obra, aquí ves cuánto tomó cada trabajo.")
            return@Column
        }
        Text(ObraRules.resumen(d), style = MaterialTheme.typography.bodyMedium, color = NxColors.Muted)
        val tipos = d.porTipo.orEmpty()
        if (tipos.isNotEmpty()) {
            NxGrupo(titulo = "Lo que de verdad toma") {
                tipos.forEachIndexed { i, t ->
                    NxFila(
                        principal = t.tipo.orEmpty(),
                        secundario = ObraRules.detalleDeTipo(t),
                        separador = i < tipos.lastIndex,
                        fin = {
                            Text(
                                ObraRules.real(t),
                                style = MaterialTheme.typography.titleSmall,
                                color = if (ObraRules.sePaso(t)) NxColors.DangerText else NxTheme.colors.fg,
                            )
                        },
                    )
                }
            }
        }
        val sitios = d.porSitio.orEmpty()
        if (sitios.isNotEmpty()) {
            NxGrupo(titulo = "Por sitio") {
                sitios.forEachIndexed { i, s ->
                    val sueltas = ObraRules.porLigar(s).size
                    NxFila(
                        principal = s.sitio.orEmpty(),
                        secundario = ObraRules.detalleDeSitio(s),
                        separador = i < sitios.lastIndex,
                        fin = {
                            if (sueltas > 0) {
                                NxTextButton("Ligar $sueltas", onClick = { ligando = s })
                            } else {
                                Text("Ligadas", style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)
                            }
                        },
                    )
                }
            }
        }
    }

    ligando?.let { sitio ->
        HojaLigarObra(
            sitio = sitio,
            proyectos = proyectos,
            repo = repo,
            onListo = { texto ->
                aviso = texto
                ligando = null
                vuelta++
            },
            onCerrar = { ligando = null },
        )
    }
}

@Composable
private fun HojaLigarObra(
    sitio: ObraPorSitioDto,
    proyectos: List<ProyectoResumenDto>,
    repo: ObraRepository,
    onListo: (String) -> Unit,
    onCerrar: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val ids = ObraRules.porLigar(sitio)
    var elegido by remember { mutableStateOf<Long?>(null) }
    var busca by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    var enviando by remember { mutableStateOf(false) }
    val visibles = remember(proyectos, busca) { ProyectosRules.aplicar(proyectos, ProyectosRules.Filtro.TODOS, busca, null).filter { it.id != null } }

    fun ligar() {
        val proyecto = elegido ?: return
        if (enviando) return
        enviando = true
        error = null
        scope.launch {
            try {
                onListo(ObraRules.quedo(repo.ligar(ids, proyecto)))
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                error = e.toUserMessage("No se pudieron ligar")
            } finally {
                enviando = false
            }
        }
    }

    NxSheet(
        onDismiss = { if (!enviando) onCerrar() },
        titulo = "Ligar a un proyecto",
        subtitulo = if (ids.size == 1) "1 actividad de ${sitio.sitio.orEmpty()}" else "${ids.size} actividades de ${sitio.sitio.orEmpty()}",
        fraccionDeAlto = 0.88f,
        etiquetaAccion = "Ligar",
        accionHabilitada = elegido != null,
        accionCargando = enviando,
        onAccion = { ligar() },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            error?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
            Text(
                "Solo se ligan: no cambian de estatus ni se avisa a nadie. Si una no iba ahí, se cambia en su detalle.",
                style = MaterialTheme.typography.bodyMedium,
                color = NxColors.Muted,
            )
            if (proyectos.size > 6) {
                NxFormTextField(value = busca, onValueChange = { busca = it }, label = "Buscar proyecto o cliente")
            }
            if (visibles.isEmpty()) {
                Text(
                    if (proyectos.isEmpty()) "Todavía no hay proyectos a los que ligarlas." else "Ningún proyecto coincide.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = NxColors.Muted,
                )
            } else {
                NxGrupo {
                    visibles.forEachIndexed { i, p ->
                        NxFila(
                            principal = p.title?.trim()?.ifEmpty { null } ?: "Proyecto sin título",
                            secundario = ProyectosRules.contextoTexto(p),
                            separador = i < visibles.lastIndex,
                            onClick = if (enviando) null else ({ elegido = p.id }),
                            flecha = false,
                            fin = {
                                if (elegido == p.id) Icon(Icons.Default.Check, contentDescription = "Elegido", tint = NxTheme.colors.brandText)
                            },
                        )
                    }
                }
            }
        }
    }
}
