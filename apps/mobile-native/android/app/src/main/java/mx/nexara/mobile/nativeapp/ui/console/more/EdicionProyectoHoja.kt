package mx.nexara.mobile.nativeapp.ui.console.more

import mx.nexara.mobile.nativeapp.ui.enterprise.ListaDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxAvisoDeApoyo
import mx.nexara.mobile.nativeapp.ui.enterprise.nxSeVe
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Checkbox
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import kotlinx.coroutines.launch
import mx.nexara.mobile.nativeapp.data.api.EtapaPropuestaDto
import mx.nexara.mobile.nativeapp.data.api.OcupacionDePersonaDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaProgramacionDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoActividadDto
import mx.nexara.mobile.nativeapp.data.api.ProyectoDetalleDto
import mx.nexara.mobile.nativeapp.data.api.VisibleUserDto
import mx.nexara.mobile.nativeapp.data.api.toUserMessage
import mx.nexara.mobile.nativeapp.data.console.ArchivoPorSubir
import mx.nexara.mobile.nativeapp.data.console.ConsoleRepository
import mx.nexara.mobile.nativeapp.data.console.EdicionProyectoRepository
import mx.nexara.mobile.nativeapp.ui.console.activities.DatePickerField
import mx.nexara.mobile.nativeapp.ui.console.activities.PickerField
import mx.nexara.mobile.nativeapp.ui.console.more.EdicionProyectoRules.Seccion
import mx.nexara.mobile.nativeapp.ui.enterprise.NxColors
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFila
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFilterPill
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormTextField
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxGrupo
import mx.nexara.mobile.nativeapp.ui.enterprise.NxPrimaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSecondaryButton
import mx.nexara.mobile.nativeapp.ui.enterprise.NxSheet
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTextButton
import mx.nexara.mobile.nativeapp.ui.enterprise.rememberListaDeApoyo
import retrofit2.HttpException

private const val ALTO = 0.92f

private sealed interface PasoEdicion {
    data object Lista : PasoEdicion
    data object Ficha : PasoEdicion
    data object Documentos : PasoEdicion
    data object Ligar : PasoEdicion
    data object Programar : PasoEdicion
    data class Renglon(val antes: EdicionProyectoRules.Forma) : PasoEdicion
}

/** Lo que comparten los pasos de la hoja: quién guarda, si está guardando y el error que se dice dentro. */
private class Guardado(
    val guardando: Boolean,
    val error: String?,
    /** Lo que pasó con lo último que se hizo; se lee arriba de la lista. */
    val aviso: String?,
    val avisar: (String) -> Unit,
    /** Corre la llamada; si sale bien el proyecto queda al día y se regresa a la lista. */
    val correr: (suspend (EdicionProyectoRepository) -> ProyectoDetalleDto) -> Unit,
    /** A quién se le puede encargar algo: si no se pudo leer, cada hoja lo dice. */
    val gente: ListaDeApoyo<VisibleUserDto>,
)

/**
 * «Editar el plan» del proyecto en una sola hoja: la ficha, las etapas, los requerimientos, el alcance, el equipo y los documentos.
 * Se toca un renglón para corregirlo o quitarlo, y cada grupo tiene su «Agregar». Con [seccion] abre solo ese grupo.
 * Solo para quien lleva el proyecto (`ProyectoDetalleRules.gestiona`). Espejo: `EdicionProyectoView.swift`.
 */
@Composable
fun EdicionProyectoHoja(
    proyecto: ProyectoDetalleDto,
    onCambio: (ProyectoDetalleDto) -> Unit,
    onCerrar: () -> Unit,
    seccion: Seccion? = null,
) {
    val id = proyecto.id ?: return
    val context = LocalContext.current
    val repo = remember(context) { EdicionProyectoRepository(context) }
    val scope = rememberCoroutineScope()
    var p by remember(id) { mutableStateOf(proyecto) }
    var paso by remember(id) { mutableStateOf<PasoEdicion>(PasoEdicion.Lista) }
    var guardando by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var aviso by remember { mutableStateOf<String?>(null) }
    val gente = rememberListaDeApoyo("las personas") { ConsoleRepository(context).usersFetch() }
    val personas = gente.lista

    fun ir(a: PasoEdicion) {
        error = null
        aviso = null
        paso = a
    }

    val guardado = Guardado(guardando, error, aviso, { aviso = it }, gente = gente, correr = { llamada ->
        if (!guardando) {
            guardando = true
            error = null
            aviso = null
            scope.launch {
                runCatching { llamada(repo) }
                    .onSuccess {
                        p = it
                        onCambio(it)
                        paso = PasoEdicion.Lista
                    }
                    .onFailure { e ->
                        error = e.toUserMessage("No se pudo guardar")
                        if ((e as? HttpException)?.code() == 409) {
                            // Se trae la versión de ahora sin tocar lo escrito: el siguiente «Guardar» ya no choca.
                            runCatching { repo.proyecto(id) }.onSuccess {
                                p = it
                                onCambio(it)
                                error = EdicionProyectoRules.OTRO_LO_CAMBIO
                            }
                        }
                    }
                guardando = false
            }
        }
    })
    val volver = { if (!guardando) ir(PasoEdicion.Lista) }

    when (val actual = paso) {
        PasoEdicion.Lista -> ListaDelPlan(p, seccion, guardado, ::ir, onCerrar)
        PasoEdicion.Ficha -> HojaFicha(p, personas, guardado, volver)
        PasoEdicion.Documentos -> HojaSubirDocumentos(id, repo, guardado, volver)
        PasoEdicion.Programar -> HojaProgramar(id, repo, personas, guardado, volver)
        PasoEdicion.Ligar -> HojaLigarActividades(p, id, repo, guardado, volver)
        is PasoEdicion.Renglon -> HojaRenglon(p, id, repo, actual.antes, personas, guardado, volver)
    }
}

@Composable
private fun Nota(texto: String) = Text(texto, style = MaterialTheme.typography.bodySmall, color = NxColors.Muted)

@Composable
private fun Rotulo(texto: String) = Text(texto, style = MaterialTheme.typography.labelLarge, color = NxColors.Slate)

@Composable
private fun ErrorDeLaHoja(texto: String?) {
    texto?.let { Text(it, modifier = Modifier.nxSeVe(it), style = MaterialTheme.typography.bodyMedium, color = NxColors.DangerText) }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Opciones(opciones: List<Pair<String, String>>, elegida: String, onElegir: (String) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        opciones.forEach { (valor, texto) ->
            NxFilterPill(label = texto, count = null, selected = valor == elegida, onClick = { onElegir(valor) })
        }
    }
}

// ── La lista ────────────────────────────────────────────────────────────────

@Composable
private fun ListaDelPlan(p: ProyectoDetalleDto, seccion: Seccion?, g: Guardado, onIr: (PasoEdicion) -> Unit, onCerrar: () -> Unit) {
    NxSheet(onDismiss = onCerrar, titulo = seccion?.titulo ?: "Editar el plan", fraccionDeAlto = ALTO, etiquetaCancelar = "Cerrar") {
        g.aviso?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = NxColors.BrandDark) }
        if (seccion == null) {
            NxGrupo(titulo = "Proyecto") {
                NxFila(
                    principal = p.title.orEmpty().ifEmpty { "Sin nombre" },
                    secundario = "Nombre, objetivo, fechas y quién lo lleva",
                    onClick = { onIr(PasoEdicion.Ficha) },
                    separador = false,
                )
            }
        }
        Seccion.entries.filter { seccion == null || it == seccion }.forEach { s ->
            GrupoDelPlan(p, s, g, onIr)
        }
        if (seccion == null) {
            val motivo = EdicionProyectoRules.noSePuedeLigar(p.status, p.startDate, p.endDate)
            val sinPrograma = EdicionProyectoRules.noSePuedeProgramar(p.status, p.milestones.orEmpty().size)
            NxGrupo(titulo = "Actividades") {
                NxFila(
                    principal = "Programar una etapa",
                    secundario = sinPrograma ?: "Una actividad por día de trabajo, con quien la lleva",
                    onClick = if (sinPrograma == null) ({ onIr(PasoEdicion.Programar) }) else null,
                )
                NxFila(
                    principal = "Ligar actividades que ya existen",
                    secundario = motivo ?: "Del mismo cliente, sin proyecto y dentro de estas fechas",
                    onClick = if (motivo == null) ({ onIr(PasoEdicion.Ligar) }) else null,
                    separador = false,
                )
            }
            GrupoDeDocumentos(p, g, onIr)
        }
        ErrorDeLaHoja(g.error)
    }
}

@Composable
private fun GrupoDelPlan(p: ProyectoDetalleDto, s: Seccion, g: Guardado, onIr: (PasoEdicion) -> Unit) {
    val renglones: List<Pair<EdicionProyectoRules.Forma, String>> = when (s) {
        Seccion.ETAPAS -> p.milestones.orEmpty().sortedBy { it.orden ?: 0 }.map { e ->
            EdicionProyectoRules.de(e) to unir(
                etiqueta(s, e.status),
                ProyectosRules.fechaCorta(e.actualDate ?: e.plannedDate),
                e.responsable?.nombre,
            )
        }
        Seccion.REQUERIMIENTOS -> p.requirements.orEmpty().map { r ->
            EdicionProyectoRules.de(r) to unir(etiqueta(s, r.status), ProyectosRules.fechaCorta(r.dueDate), r.responsable?.nombre)
        }
        Seccion.ALCANCE -> p.scopeItems.orEmpty().sortedBy { it.orden ?: 0 }.map { a ->
            EdicionProyectoRules.de(a) to unir(etiqueta(s, a.kind), a.detalle)
        }
        Seccion.EQUIPO -> p.members.orEmpty().map { m ->
            EdicionProyectoRules.de(m) to unir(ProyectoDetalleRules.etiquetaRol(m.rolEtiqueta, m.role), m.notas)
        }
    }
    NxGrupo(titulo = s.titulo) {
        renglones.filter { it.first.id != null }.forEach { (forma, detalle) ->
            NxFila(
                principal = forma.titulo.ifEmpty { "Sin nombre" },
                secundario = detalle.ifEmpty { null },
                onClick = { onIr(PasoEdicion.Renglon(forma)) },
            )
        }
        if (s == Seccion.ALCANCE && p.cotizacion?.id != null) {
            NxFila(
                principal = "Traer el alcance de la cotización",
                secundario = "Si ya lo trajiste, no se duplica.",
                flecha = false,
                onClick = { g.correr { it.aplicar(p.id ?: 0, EdicionProyectoRules.traerAlcance) } },
            )
        }
        NxTextButton(s.agregar, onClick = { onIr(PasoEdicion.Renglon(EdicionProyectoRules.nueva(s))) }, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
private fun GrupoDeDocumentos(p: ProyectoDetalleDto, g: Guardado, onIr: (PasoEdicion) -> Unit) {
    // Quitar un archivo no se deshace: el primer toque pregunta y el segundo lo quita.
    var porQuitar by remember { mutableStateOf<Long?>(null) }
    NxGrupo(titulo = "Documentos") {
        p.documents.orEmpty().forEach { d ->
            val docId = d.id ?: return@forEach
            NxFila(
                principal = d.nombre.orEmpty().ifEmpty { "Documento" },
                secundario = ProyectoDetalleRules.detalleDeDocumento(d),
                fin = {
                    NxTextButton(
                        if (porQuitar == docId) "Sí, quitar" else "Quitar",
                        onClick = {
                            if (porQuitar == docId) {
                                porQuitar = null
                                g.correr { it.aplicar(p.id ?: 0, EdicionProyectoRules.quitarDocumento(docId)) }
                            } else {
                                porQuitar = docId
                            }
                        },
                        contentColor = NxColors.DangerText,
                    )
                },
            )
        }
        NxTextButton("Subir documentos", onClick = { onIr(PasoEdicion.Documentos) }, modifier = Modifier.fillMaxWidth())
    }
}

private fun unir(vararg partes: String?): String = partes.mapNotNull { it?.trim()?.ifEmpty { null } }.joinToString(" · ")

private fun etiqueta(s: Seccion, valor: String?): String? = EdicionProyectoRules.opciones(s).firstOrNull { it.first == valor }?.second

// ── Programar una etapa ────────────────────────────────────────────────────

/** Primero la etapa; luego sus fechas y su gente. Repetirla no duplica: la API solo crea los días que faltan. */
@Composable
private fun HojaProgramar(proyectoId: Long, repo: EdicionProyectoRepository, personas: List<VisibleUserDto>, g: Guardado, onVolver: () -> Unit) {
    var propuesta by remember { mutableStateOf<PropuestaProgramacionDto?>(null) }
    var fallo by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableStateOf(0) }
    var etapa by remember { mutableStateOf<EtapaPropuestaDto?>(null) }

    LaunchedEffect(intento) {
        fallo = null
        try {
            propuesta = repo.programacion(proyectoId)
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            fallo = e.toUserMessage("No se pudo preparar la programación")
        }
    }

    val elegida = etapa
    val datos = propuesta
    if (elegida != null && datos != null) {
        HojaProgramarEtapa(proyectoId, elegida, datos, personas, g) { if (!g.guardando) etapa = null }
        return
    }
    NxSheet(onDismiss = onVolver, titulo = "Programar una etapa", fraccionDeAlto = ALTO, etiquetaCancelar = "Volver") {
        when {
            fallo != null -> {
                ErrorDeLaHoja(fallo)
                NxSecondaryButton(text = "Reintentar", onClick = { intento++ }, modifier = Modifier.fillMaxWidth())
            }
            datos == null -> Nota("Preparando las etapas…")
            else -> NxGrupo(titulo = "¿Cuál?") {
                datos.etapas.orEmpty().filter { it.hitoId != null }.forEach { e ->
                    val hechas = e.programadas.orEmpty().size
                    NxFila(
                        principal = e.nombre.orEmpty().ifEmpty { "Etapa" },
                        secundario = unir(
                            listOfNotNull(ProyectosRules.fechaCorta(e.inicio), ProyectosRules.fechaCorta(e.fin)).distinct().joinToString(" al "),
                            if (hechas == 0) "Sin programar" else if (hechas == 1) "1 actividad programada" else "$hechas actividades programadas",
                        ),
                        onClick = { etapa = e },
                    )
                }
            }
        }
    }
}

@Composable
private fun HojaProgramarEtapa(
    proyectoId: Long,
    etapa: EtapaPropuestaDto,
    propuesta: PropuestaProgramacionDto,
    personas: List<VisibleUserDto>,
    g: Guardado,
    onVolver: () -> Unit,
) {
    val hoy = propuesta.proyecto?.hoy?.let { runCatching { LocalDate.parse(it.take(10)) }.getOrNull() } ?: NxFormat.hoyMexico()
    val sitios = propuesta.proyecto?.siteCount?.takeIf { it > 0 }
    var f by remember(etapa) {
        mutableStateOf(
            ProgramarProyectoRules.Forma(
                hitoId = etapa.hitoId ?: 0,
                inicio = etapa.inicio.orEmpty().take(10),
                fin = etapa.fin.orEmpty().take(10),
                persona = etapa.responsableId,
            ),
        )
    }
    val total = ProgramarProyectoRules.porCrear(f, hoy, sitios)
    val falta = ProgramarProyectoRules.falta(f, hoy, sitios)

    NxSheet(
        onDismiss = onVolver,
        titulo = etapa.nombre.orEmpty().ifEmpty { "Etapa" },
        fraccionDeAlto = ALTO,
        etiquetaAccion = if (falta == null) ProgramarProyectoRules.boton(total) else "Crear actividades",
        accionHabilitada = falta == null && !g.guardando,
        accionCargando = g.guardando,
        onAccion = {
            g.correr { repo ->
                val r = repo.programar(proyectoId, ProgramarProyectoRules.cuerpo(f))
                val despues = r.proyecto ?: repo.proyecto(proyectoId)
                g.avisar(
                    ProgramarProyectoRules.resultado(
                        creadas = r.creadas.orEmpty().size,
                        yaEstaban = r.omitidas.orEmpty().any { it.activityId != null },
                        fallidas = r.fallidas.orEmpty().size,
                        apoyosFallidos = r.apoyosFallidos.orEmpty().size,
                    ),
                )
                despues
            }
        },
        etiquetaCancelar = "Volver",
    ) {
        DatePickerField(label = "Primer día", value = f.inicio, onValueChange = { f = f.copy(inicio = it) })
        DatePickerField(label = "Último día", value = f.fin, onValueChange = { f = f.copy(fin = it) })
        NxAvisoDeApoyo(g.gente)
        QuienLoLleva("Quién la lleva", f.persona, personas, limpiar = false) { f = f.copy(persona = it, apoyo = f.apoyo - setOfNotNull(it)) }
        val nombres = personas.associate { it.id to it.nombre }
        if (f.apoyo.isNotEmpty()) {
            NxGrupo(titulo = "De apoyo") {
                f.apoyo.forEach { id ->
                    NxFila(principal = nombres[id] ?: "Otra persona", fin = { NxTextButton("Quitar", onClick = { f = f.copy(apoyo = f.apoyo - id) }) })
                }
            }
        }
        QuienLoLleva("Sumar a alguien de apoyo", null, personas.filter { it.id != f.persona && it.id !in f.apoyo }) { quien ->
            if (quien != null) f = f.copy(apoyo = f.apoyo + quien)
        }
        if (sitios != null && sitios > 1) {
            NxGrupo {
                NxFila(
                    principal = "Una por sitio",
                    secundario = "El proyecto tiene $sitios sitios",
                    fin = { Checkbox(checked = f.porSitio, onCheckedChange = null) },
                    onClick = { f = f.copy(porSitio = !f.porSitio) },
                    separador = false,
                )
            }
        }
        ProgramarProyectoRules.avisos(f, hoy, propuesta.proyecto?.inicio, propuesta.proyecto?.fin).forEach { Nota(it) }
        ErrorDeLaHoja(g.error)
        if (g.error == null) falta?.let { Nota(it) }
    }
}

// ── Ligar actividades ──────────────────────────────────────────────────────

/** Las que se crearon sueltas y son de esta obra: se marcan y quedan en el proyecto. Solo se ligan, no cambian de estatus. */
@Composable
private fun HojaLigarActividades(p: ProyectoDetalleDto, proyectoId: Long, repo: EdicionProyectoRepository, g: Guardado, onVolver: () -> Unit) {
    var actividades by remember { mutableStateOf<List<ProyectoActividadDto>?>(null) }
    var fallo by remember { mutableStateOf<String?>(null) }
    var intento by remember { mutableStateOf(0) }
    var elegidas by remember { mutableStateOf<Set<Long>>(emptySet()) }

    // Con el proyecto de ahora: si alguien más ligó una, al chocar se vuelve a leer la lista.
    LaunchedEffect(intento, p, g.error) {
        fallo = null
        try {
            val lista = repo.actividadesSinProyecto(proyectoId).filter { it.id != null }
            actividades = lista
            elegidas = elegidas intersect lista.mapNotNull { it.id }.toSet()
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Throwable) {
            if (actividades == null) fallo = e.toUserMessage("No se pudieron cargar las actividades sin proyecto")
        }
    }

    NxSheet(
        onDismiss = onVolver,
        titulo = "Ligar actividades",
        fraccionDeAlto = ALTO,
        etiquetaAccion = if (elegidas.isEmpty()) "Ligar" else "Ligar ${elegidas.size}",
        accionHabilitada = elegidas.isNotEmpty() && !g.guardando,
        accionCargando = g.guardando,
        onAccion = { g.correr { it.aplicar(proyectoId, EdicionProyectoRules.ligar(elegidas)) } },
        etiquetaCancelar = "Volver",
    ) {
        val lista = actividades
        when {
            fallo != null -> {
                ErrorDeLaHoja(fallo)
                NxSecondaryButton(text = "Reintentar", onClick = { intento++ }, modifier = Modifier.fillMaxWidth())
            }
            lista == null -> Nota("Buscando actividades…")
            lista.isEmpty() -> Nota("No hay actividades de este cliente sin proyecto dentro de las fechas del proyecto.")
            else -> {
                Nota("Solo se ligan: no cambian de estatus ni se avisa a nadie.")
                NxGrupo {
                    lista.forEachIndexed { i, a ->
                        val aid = a.id ?: return@forEachIndexed
                        NxFila(
                            principal = a.titulo.orEmpty().ifEmpty { a.anNumber ?: "Actividad $aid" },
                            secundario = unir(a.anNumber, ProyectosRules.fechaCorta(ProyectoResumenRules.diaDe(a)?.toString())),
                            fin = { Checkbox(checked = aid in elegidas, onCheckedChange = null) },
                            onClick = { if (!g.guardando) elegidas = if (aid in elegidas) elegidas - aid else elegidas + aid },
                            separador = i < lista.lastIndex,
                        )
                    }
                }
            }
        }
        ErrorDeLaHoja(g.error)
    }
}

// ── Un renglón ──────────────────────────────────────────────────────────────

@Composable
private fun HojaRenglon(
    p: ProyectoDetalleDto,
    proyectoId: Long,
    repo: EdicionProyectoRepository,
    antes: EdicionProyectoRules.Forma,
    personas: List<VisibleUserDto>,
    g: Guardado,
    onVolver: () -> Unit,
) {
    val s = antes.seccion
    val esNuevo = antes.id == null
    var f by remember(antes) { mutableStateOf(antes) }
    var ocupacion by remember(antes) { mutableStateOf<OcupacionDePersonaDto?>(null) }
    var sale by remember(antes) { mutableStateOf<List<Long>>(emptyList()) }
    var confirmaQuitar by remember(antes) { mutableStateOf(false) }
    val lleva = EdicionProyectoRules.esResponsable(p, antes)
    val falta = EdicionProyectoRules.falta(f)

    if (s == Seccion.EQUIPO && esNuevo) {
        LaunchedEffect(f.persona) {
            ocupacion = null
            sale = emptyList()
            val quien = f.persona ?: return@LaunchedEffect
            // Si la consulta falla no se estorba: la persona se puede sumar igual, solo sin el aviso.
            ocupacion = runCatching { repo.ocupacion(proyectoId, quien) }.getOrNull()
            sale = EdicionProyectoRules.saleDe(EdicionProyectoRules.movibles(ocupacion?.puedesTraerla, ocupacion?.proyectos.orEmpty()))
        }
    }

    NxSheet(
        onDismiss = onVolver,
        titulo = if (esNuevo) s.nueva else s.editar,
        fraccionDeAlto = ALTO,
        etiquetaAccion = if (esNuevo) "Agregar" else "Guardar",
        accionHabilitada = falta == null && !g.guardando,
        accionCargando = g.guardando,
        onAccion = {
            val cambio = if (esNuevo) EdicionProyectoRules.agregar(f, sale) else EdicionProyectoRules.cambiar(antes, f)
            if (cambio == null) onVolver() else g.correr { it.aplicar(proyectoId, cambio) }
        },
        etiquetaDestructiva = when {
            esNuevo || lleva -> null
            confirmaQuitar -> "Sí, ${s.quitar.replaceFirstChar(Char::lowercase)}"
            else -> s.quitar
        },
        onDestructiva = {
            when {
                g.guardando -> Unit
                confirmaQuitar -> g.correr { it.aplicar(proyectoId, EdicionProyectoRules.quitar(antes)) }
                else -> confirmaQuitar = true
            }
        },
        etiquetaCancelar = "Volver",
    ) {
        if (s != Seccion.ALCANCE && (s != Seccion.EQUIPO || esNuevo)) NxAvisoDeApoyo(g.gente)
        if (s == Seccion.EQUIPO) {
            CamposDeEquipo(p, f, esNuevo, lleva, personas, ocupacion, sale, { f = it }, { sale = it })
        } else {
            CamposDelPlan(f, esNuevo, personas) { f = it }
        }
        ErrorDeLaHoja(g.error)
        if (g.error == null) falta?.let { Nota(it) }
        if (confirmaQuitar) Nota("No se puede deshacer.")
    }
}

@Composable
private fun CamposDelPlan(
    f: EdicionProyectoRules.Forma,
    esNuevo: Boolean,
    personas: List<VisibleUserDto>,
    onCambio: (EdicionProyectoRules.Forma) -> Unit,
) {
    val s = f.seccion
    if (s == Seccion.ALCANCE) {
        Opciones(EdicionProyectoRules.TIPOS_ALCANCE, f.opcion) { onCambio(f.copy(opcion = it)) }
        Nota(EdicionProyectoRules.ayudaDeAlcance(f.opcion))
    }
    NxFormTextField(
        value = f.titulo,
        onValueChange = { onCambio(f.copy(titulo = it.take(if (s == Seccion.ETAPAS) 200 else 240))) },
        label = when (s) {
            Seccion.ETAPAS -> "Nombre de la etapa"
            Seccion.REQUERIMIENTOS -> "Qué se necesita"
            else -> "Qué es"
        },
    )
    if (s != Seccion.ETAPAS) CampoLargo(f.detalle, "Detalle (opcional)") { onCambio(f.copy(detalle = it)) }
    if (s != Seccion.ALCANCE) {
        DatePickerField(
            label = if (s == Seccion.ETAPAS) "Fecha planeada" else "Para cuándo",
            value = f.dia,
            onValueChange = { onCambio(f.copy(dia = it)) },
        )
        QuienLoLleva("Responsable", f.persona, personas) { onCambio(f.copy(persona = it)) }
    }
    if (!esNuevo && s != Seccion.ALCANCE) {
        Rotulo("¿Cómo va?")
        Opciones(EdicionProyectoRules.opciones(s), f.opcion) { onCambio(EdicionProyectoRules.conEstado(f, it, EdicionProyectoRules.hoy())) }
        if (s == Seccion.ETAPAS) {
            DatePickerField(label = "Se cumplió el", value = f.diaReal, onValueChange = { onCambio(f.copy(diaReal = it)) })
            if (f.diaReal.isNotEmpty()) {
                NxTextButton("Quitar la fecha en que se cumplió", onClick = { onCambio(f.copy(diaReal = "")) })
            }
        }
    }
}

@Composable
private fun CamposDeEquipo(
    p: ProyectoDetalleDto,
    f: EdicionProyectoRules.Forma,
    esNuevo: Boolean,
    lleva: Boolean,
    personas: List<VisibleUserDto>,
    ocupacion: OcupacionDePersonaDto?,
    sale: List<Long>,
    onCambio: (EdicionProyectoRules.Forma) -> Unit,
    onSale: (List<Long>) -> Unit,
) {
    val yaEstan = p.members.orEmpty().mapNotNull { it.userId ?: it.user?.id }
    if (esNuevo) {
        QuienLoLleva("Persona", f.persona, personas.filter { it.id !in yaEstan }) { onCambio(f.copy(persona = it)) }
    } else {
        Text(f.titulo, style = MaterialTheme.typography.titleMedium, color = NxColors.Slate)
    }
    if (lleva) {
        Nota("Lleva el proyecto. Para cambiarlo, abre los datos del proyecto y elige a otra persona.")
    } else {
        Rotulo("Papel")
        Opciones(EdicionProyectoRules.PAPELES, f.opcion) { onCambio(f.copy(opcion = it)) }
    }
    CampoLargo(f.detalle, "Qué hará en el proyecto", 300) { onCambio(f.copy(detalle = it)) }

    val nombre = personas.firstOrNull { it.id == f.persona }?.nombre ?: "La persona"
    val otros = ocupacion?.proyectos.orEmpty()
    val movibles = EdicionProyectoRules.movibles(ocupacion?.puedesTraerla, otros).mapNotNull { it.proyectoId }
    otros.forEach { o ->
        Nota(EdicionProyectoRules.fraseDeOtroProyecto(nombre, o))
        val otroId = o.proyectoId
        if (otroId != null && otroId in movibles) {
            Opciones(listOf("sale" to "Sale de ese proyecto", "queda" to "Se queda en los dos"), if (otroId in sale) "sale" else "queda") {
                onSale(if (it == "sale") (sale + otroId).distinct() else sale - otroId)
            }
        }
    }
}

@Composable
private fun CampoLargo(valor: String, etiqueta: String, maximo: Int = 4000, onCambio: (String) -> Unit) {
    NxFormTextField(
        value = valor,
        onValueChange = { onCambio(it.take(maximo)) },
        label = etiqueta,
        singleLine = false,
        minLines = 2,
        imeAction = ImeAction.Default,
    )
}

@Composable
private fun QuienLoLleva(etiqueta: String, elegida: Long?, personas: List<VisibleUserDto>, limpiar: Boolean = true, onElegir: (Long?) -> Unit) {
    PickerField(
        label = etiqueta,
        value = elegida?.let { id -> personas.firstOrNull { it.id == id }?.nombre ?: "Otra persona" },
        placeholder = "Elige a la persona",
        options = personas,
        optionText = { it.nombre },
        onPick = { onElegir(it?.id) },
        allowClear = limpiar,
    )
}

// ── Ficha ───────────────────────────────────────────────────────────────────

@Composable
private fun HojaFicha(p: ProyectoDetalleDto, personas: List<VisibleUserDto>, g: Guardado, onVolver: () -> Unit) {
    // Lo cargado al abrir: si otro lo cambió, se compara contra esto y se manda solo lo que esta persona tocó.
    val antes = remember { EdicionProyectoRules.ficha(p) }
    var f by remember { mutableStateOf(antes) }
    val falta = EdicionProyectoRules.faltaEnFicha(f)
    val quienes = p.responsable?.let { r ->
        val id = r.id
        if (id == null || personas.any { it.id == id }) personas else listOf(VisibleUserDto(id = id, nombre = r.nombre.orEmpty())) + personas
    } ?: personas
    NxSheet(
        onDismiss = onVolver,
        titulo = "Datos del proyecto",
        fraccionDeAlto = ALTO,
        etiquetaAccion = "Guardar",
        accionHabilitada = falta == null && !g.guardando,
        accionCargando = g.guardando,
        onAccion = {
            val cuerpo = EdicionProyectoRules.cambiarFicha(antes, f, p.updatedAt)
            if (cuerpo == null) onVolver() else g.correr { it.guardarFicha(p.id ?: 0, cuerpo, p.responsable?.id) }
        },
        etiquetaCancelar = "Volver",
    ) {
        NxFormTextField(value = f.titulo, onValueChange = { f = f.copy(titulo = it.take(220)) }, label = "Nombre del proyecto")
        CampoLargo(f.objetivo, "Objetivo") { f = f.copy(objetivo = it) }
        CampoLargo(f.alcance, "El alcance en una frase") { f = f.copy(alcance = it) }
        CampoLargo(f.descripcion, "Descripción") { f = f.copy(descripcion = it) }
        DatePickerField(label = "Empieza", value = f.inicio, onValueChange = { f = f.copy(inicio = it) })
        DatePickerField(label = "Termina", value = f.fin, onValueChange = { f = f.copy(fin = it) })
        NxAvisoDeApoyo(g.gente)
        QuienLoLleva("Quién lo lleva", f.responsable, quienes, limpiar = false) { f = f.copy(responsable = it) }
        if (f.responsable != antes.responsable) Nota("Quien lo llevaba se queda en el equipo como coordinador.")
        ErrorDeLaHoja(g.error)
        if (g.error == null) falta?.let { Nota(it) }
    }
}

// ── Documentos ──────────────────────────────────────────────────────────────

@Composable
private fun HojaSubirDocumentos(proyectoId: Long, repo: EdicionProyectoRepository, g: Guardado, onVolver: () -> Unit) {
    val scope = rememberCoroutineScope()
    var tipo by remember { mutableStateOf("PLANO") }
    var nombre by remember { mutableStateOf("") }
    var archivos by remember { mutableStateOf<List<ArchivoPorSubir>>(emptyList()) }
    var avisos by remember { mutableStateOf<List<String>>(emptyList()) }
    var leyendo by remember { mutableStateOf(false) }

    fun elegir(uris: List<Uri>) {
        if (uris.isEmpty() || leyendo) return
        leyendo = true
        scope.launch {
            val caben = EdicionProyectoRules.MAX_ARCHIVOS - archivos.size
            runCatching { repo.preparar(uris.take(caben)) }
                .onSuccess {
                    archivos = archivos + it.listos
                    avisos = it.rechazos + if (uris.size > caben) listOf("Sube como máximo 10 archivos a la vez.") else emptyList()
                }
                .onFailure { avisos = listOf("No se pudieron leer los archivos.") }
            leyendo = false
        }
    }
    val selector = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { elegir(it) }

    NxSheet(
        onDismiss = onVolver,
        titulo = "Subir documentos",
        fraccionDeAlto = ALTO,
        etiquetaAccion = "Subir",
        accionHabilitada = archivos.isNotEmpty() && !g.guardando && !leyendo,
        accionCargando = g.guardando,
        onAccion = { g.correr { it.subirDocumentos(proyectoId, archivos, tipo, nombre) } },
        etiquetaCancelar = "Volver",
    ) {
        Rotulo("¿Qué es?")
        Opciones(EdicionProyectoRules.TIPOS_DOCUMENTO, tipo) { tipo = it }
        if (archivos.isEmpty()) {
            NxPrimaryButton(text = "Elegir archivos", loading = leyendo, onClick = { selector.launch(arrayOf("*/*")) })
            Nota("PDF, Office, planos o fotos. Hasta 10 archivos de 25 MB.")
        } else {
            NxGrupo {
                archivos.forEach { a ->
                    NxFila(principal = a.nombre, fin = { NxTextButton("Quitar", onClick = { archivos = archivos - a }) })
                }
            }
            if (archivos.size == 1) {
                NxFormTextField(value = nombre, onValueChange = { nombre = it.take(220) }, label = "Nombre (opcional)")
            }
            if (archivos.size < EdicionProyectoRules.MAX_ARCHIVOS) {
                NxSecondaryButton(text = "Agregar más", onClick = { selector.launch(arrayOf("*/*")) }, modifier = Modifier.fillMaxWidth())
            }
        }
        avisos.forEach { ErrorDeLaHoja(it) }
        ErrorDeLaHoja(g.error)
    }
}
