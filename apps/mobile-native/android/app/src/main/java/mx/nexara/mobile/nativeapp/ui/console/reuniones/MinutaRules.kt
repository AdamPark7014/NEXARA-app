package mx.nexara.mobile.nativeapp.ui.console.reuniones

import mx.nexara.mobile.nativeapp.data.api.AcuerdoParaGuardarRequest
import mx.nexara.mobile.nativeapp.data.api.EdicionMinutaRequest
import mx.nexara.mobile.nativeapp.data.api.EditarAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.MinutaDto
import mx.nexara.mobile.nativeapp.data.api.NotasGuardadasDto
import mx.nexara.mobile.nativeapp.data.api.NuevoAcuerdoRequest
import mx.nexara.mobile.nativeapp.data.api.TextoParteDto
import mx.nexara.mobile.nativeapp.data.api.ReferenciaMinutaDto
import mx.nexara.mobile.nativeapp.data.api.TemaEdicionRequest

/**
 * La minuta de la junta en el teléfono, sin Android (se prueba en la JVM: `MinutaRulesTest`). Espejo de
 * `lib/grabacion-api.ts` y de `EditarMinuta.tsx` de la web: qué se propone guardar, qué falta, cómo se edita.
 */
object MinutaRules {

    // ── Acuerdos que propone la IA ────────────────────────────────────────────────────────────────

    /** Una tarjeta de propuesta: un acuerdo, una lección o un riesgo que la minuta sugiere guardar. */
    data class Propuesta(
        val incluir: Boolean,
        /** ACUERDO · LECCION · RIESGO */
        val tipo: String,
        val descripcion: String,
        val responsableId: Long? = null,
        /** AAAA-MM-DD, o vacío. */
        val fechaCompromiso: String = "",
        /** alta · media · baja */
        val prioridad: String = "media",
        val crearActividad: Boolean = false,
        /** Lo que se oyó («Luis», «el de compras») cuando la IA no pudo ligarlo a una persona. */
        val textoResponsable: String? = null,
        val candidatos: List<ReferenciaMinutaDto> = emptyList(),
        /** Empresa o proyecto del que salió. */
        val asunto: String? = null,
    ) {
        /** Un acuerdo marcado necesita responsable (regla del API); lección y riesgo no. */
        val faltaResponsable: Boolean get() = incluir && tipo == "ACUERDO" && responsableId == null
    }

    /** Acuerdos marcados (y con actividad); lecciones y riesgos se ofrecen sin marcar. */
    fun propuestasDe(m: MinutaDto): List<Propuesta> = buildList {
        m.acuerdos.orEmpty().forEach { a ->
            val descripcion = a.descripcion?.trim().orEmpty()
            if (descripcion.isEmpty()) return@forEach
            add(
                Propuesta(
                    incluir = true,
                    tipo = "ACUERDO",
                    descripcion = descripcion,
                    responsableId = a.responsable?.id,
                    fechaCompromiso = a.fechaCompromiso.orEmpty(),
                    prioridad = a.prioridad?.takeIf { it in PRIORIDADES } ?: "media",
                    crearActividad = true,
                    textoResponsable = a.textoResponsable?.trim()?.ifEmpty { null },
                    candidatos = a.responsableCandidatos.orEmpty(),
                    asunto = a.asunto?.trim()?.ifEmpty { null },
                ),
            )
        }
        m.lecciones.orEmpty().filter { it.isNotBlank() }.forEach { add(Propuesta(incluir = false, tipo = "LECCION", descripcion = it.trim())) }
        m.riesgos.orEmpty().forEach { r ->
            val riesgo = r.riesgo?.trim().orEmpty()
            if (riesgo.isEmpty()) return@forEach
            val mitigacion = r.mitigacion?.trim().orEmpty()
            add(Propuesta(incluir = false, tipo = "RIESGO", descripcion = if (mitigacion.isEmpty()) riesgo else "$riesgo (mitigación: $mitigacion)"))
        }
    }

    /** Uno que la IA no encontró y se agrega a mano, en el asunto que se está viendo. */
    fun acuerdoAMano(asunto: String? = null): Propuesta = Propuesta(incluir = true, tipo = "ACUERDO", descripcion = "", crearActividad = true, asunto = asunto)

    /** Lo primero que impide aprobar: en cuál acuerdo está y qué decirle a quien aprueba. `null` si ya se puede. */
    fun loQueFalta(lista: List<Propuesta>): Pair<Int, String>? {
        val i = lista.indexOfFirst { it.incluir && it.tipo == "ACUERDO" && (it.descripcion.isBlank() || it.faltaResponsable) }
        if (i < 0) return null
        return i to if (lista[i].descripcion.isBlank()) "Hay un acuerdo sin texto. Escríbelo o quítalo." else "Falta a quién le toca este acuerdo. Asígnalo o quítalo."
    }

    /** «David · vie 18 dic · prioridad alta»; `null` si falta a quién le toca. */
    fun lineaDe(p: Propuesta, nombre: String?): String? {
        if (p.responsableId == null || nombre.isNullOrBlank()) return null
        return listOfNotNull(
            ReunionesTablero.primerNombre(nombre),
            ReunionesTablero.diaCorto(p.fechaCompromiso).ifEmpty { "sin fecha" },
            "prioridad alta".takeIf { p.prioridad == "alta" },
        ).joinToString(" · ")
    }

    /** Entre quienes dudó la IA: van primero al elegir. */
    fun quiza(p: Propuesta): Set<Long> = p.candidatos.mapNotNull { it.id }.filterTo(LinkedHashSet()) { it != p.responsableId }

    fun loQueDijeron(p: Propuesta): String? = p.textoResponsable?.takeIf { p.responsableId == null }?.let { "En la reunión dijeron «$it»" }

    val PRIORIDADES = listOf("alta", "media", "baja")
    val PRIORIDAD_ETIQUETA = mapOf("alta" to "Alta", "media" to "Media", "baja" to "Baja")
    val TIPO_ETIQUETA = mapOf("ACUERDO" to "Acuerdo", "LECCION" to "Lección", "RIESGO" to "Riesgo")

    /** Lo que se manda a guardar: lo marcado, con texto y con responsable si es acuerdo. */
    fun cuerposParaGuardar(lista: List<Propuesta>): List<AcuerdoParaGuardarRequest> = lista
        .filter { it.incluir && it.descripcion.isNotBlank() && !it.faltaResponsable }
        .map { p ->
            val acuerdo = p.tipo == "ACUERDO"
            AcuerdoParaGuardarRequest(
                tipo = p.tipo,
                descripcion = p.descripcion.trim(),
                responsableId = if (acuerdo) p.responsableId else null,
                fechaCompromiso = if (acuerdo) p.fechaCompromiso.ifBlank { null } else null,
                prioridad = p.prioridad,
                crearActividad = acuerdo && p.responsableId != null && p.crearActividad,
            )
        }

    /** Lo que dice el botón de guardar: «Guardar 3 acuerdos y crear 2 actividades». */
    fun textoGuardar(lista: List<Propuesta>): String {
        val cuerpos = cuerposParaGuardar(lista)
        if (cuerpos.isEmpty()) return "Guardar"
        val actividades = cuerpos.count { it.crearActividad }
        val base = if (cuerpos.size == 1) "Guardar 1" else "Guardar ${cuerpos.size}"
        return if (actividades > 0) "$base y crear ${if (actividades == 1) "1 actividad" else "$actividades actividades"}" else base
    }

    // ── Acuerdo a mano (sin minuta) ───────────────────────────────────────────────────────────────

    /** Lo que falta para registrar un acuerdo, lección o riesgo a mano; `null` si se puede (misma regla que el API). */
    fun errorDeAcuerdoManual(tipo: String, descripcion: String, responsableId: Long?): String? = when {
        descripcion.isBlank() -> if (tipo == "ACUERDO") "Escribe qué se acordó." else "Escríbelo para guardarlo."
        descripcion.trim().length > 4000 -> "El texto es muy largo."
        tipo == "ACUERDO" && responsableId == null -> "Un acuerdo necesita a alguien a cargo."
        else -> null
    }

    fun cuerpoDeAcuerdoManual(tipo: String, descripcion: String, responsableId: Long?, fecha: String, crearActividad: Boolean): NuevoAcuerdoRequest {
        val acuerdo = tipo == "ACUERDO"
        return NuevoAcuerdoRequest(
            tipo = tipo,
            descripcion = descripcion.trim(),
            responsableId = if (acuerdo) responsableId else null,
            fechaCompromiso = if (acuerdo) fecha.ifBlank { null } else null,
            crearActividad = acuerdo && responsableId != null && crearActividad,
        )
    }

    /** Corregir uno guardado. El día no se puede dejar vacío desde aquí: sin él, se queda el que tenía. */
    fun cuerpoDeCorreccion(tipo: String, descripcion: String, responsableId: Long?, fecha: String): EditarAcuerdoRequest {
        val acuerdo = tipo == "ACUERDO"
        return EditarAcuerdoRequest(
            descripcion = descripcion.trim(),
            responsableId = responsableId.takeIf { acuerdo },
            fechaCompromiso = fecha.ifBlank { null }.takeIf { acuerdo },
        )
    }

    // ── Editar la minuta ──────────────────────────────────────────────────────────────────────────

    /** Una lista de la minuta como texto de varias líneas: un renglón por elemento. */
    fun aRenglones(lista: List<String>?): String = lista.orEmpty().joinToString("\n")

    /** Lo contrario: sin renglones vacíos ni espacios sobrando. */
    fun deRenglones(texto: String): List<String> = texto.lines().map { it.trim() }.filter { it.isNotEmpty() }

    /** Lo que se edita de un tema, como texto. */
    data class TemaEditable(val titulo: String, val resumen: String, val puntos: String, val conclusion: String)

    data class MinutaEditable(
        val resumen: String,
        val loMasImportante: String,
        val decisiones: String,
        val pendientes: String,
        val preguntasAbiertas: String,
        val proximosPasos: String,
        val temas: List<TemaEditable>,
    )

    fun editableDe(m: MinutaDto): MinutaEditable = MinutaEditable(
        resumen = m.resumenEjecutivo.orEmpty(),
        loMasImportante = aRenglones(m.loMasImportante),
        decisiones = aRenglones(m.decisiones),
        pendientes = aRenglones(m.pendientes),
        preguntasAbiertas = aRenglones(m.preguntasAbiertas),
        proximosPasos = aRenglones(m.proximosPasos),
        temas = m.temas.orEmpty().map { TemaEditable(it.titulo.orEmpty(), it.resumen.orEmpty(), aRenglones(it.puntos), it.conclusion.orEmpty()) },
    )

    /** El resumen no puede quedar vacío (lo exige el API); los temas van por posición y no se agregan ni quitan. */
    fun errorDeEdicion(e: MinutaEditable): String? = when {
        e.resumen.isBlank() -> "El resumen no puede quedar vacío."
        e.temas.any { it.titulo.isBlank() } -> "Cada tema necesita su título."
        else -> null
    }

    fun cuerpoDeEdicion(e: MinutaEditable): EdicionMinutaRequest = EdicionMinutaRequest(
        resumenEjecutivo = e.resumen.trim(),
        loMasImportante = deRenglones(e.loMasImportante),
        decisiones = deRenglones(e.decisiones),
        pendientes = deRenglones(e.pendientes),
        preguntasAbiertas = deRenglones(e.preguntasAbiertas),
        proximosPasos = deRenglones(e.proximosPasos),
        temas = e.temas.map { TemaEdicionRequest(it.titulo.trim(), it.resumen.trim(), deRenglones(it.puntos), it.conclusion.trim()) },
    )

    fun hayCambios(original: MinutaEditable, actual: MinutaEditable): Boolean = original != actual

    // ── Notas en vivo ─────────────────────────────────────────────────────────────────────────────

    /** Junta las notas nuevas a las que ya se tenían: el servidor manda solo desde [desde] (el último tramo puede crecer). */
    fun juntarNotas(previas: List<NotasGuardadasDto>, nuevas: List<NotasGuardadasDto>, desde: Int): List<NotasGuardadasDto> =
        previas.take(desde.coerceIn(0, previas.size)) + nuevas

    /** Une el texto transcrito nuevo al que había, por número de parte y en orden. */
    fun juntarTextos(previos: List<TextoParteDto>, nuevos: List<TextoParteDto>): List<TextoParteDto> =
        (previos + nuevos).filter { it.parte != null }.associateBy { it.parte }.values.sortedBy { it.parte }

    /** Desde qué parte pedir el texto la próxima vez. */
    fun textoDesde(textos: List<TextoParteDto>): Int = textos.maxOfOrNull { it.parte ?: 0 } ?: 0

    /** Lo que se enseña de las notas en vivo: lo más reciente primero, sin repetir renglones y con tope. */
    fun renglonesEnVivo(notas: List<NotasGuardadasDto>, tope: Int = 12): List<String> {
        val vistos = LinkedHashSet<String>()
        fun agregar(prefijo: String, texto: String?, extra: String? = null) {
            val t = texto?.trim().orEmpty()
            if (t.isEmpty()) return
            val e = extra?.trim().orEmpty()
            vistos.add(if (e.isEmpty()) "$prefijo: $t" else "$prefijo: $t ($e)")
        }
        for (n in notas.asReversed()) {
            val t = n.notas ?: continue
            t.decisiones.orEmpty().forEach { agregar("Decisión", it) }
            t.acuerdos.orEmpty().forEach { a -> agregar("Acuerdo", a.que, a.responsable) }
            t.temas.orEmpty().forEach { tema -> agregar("Tema", tema.titulo) }
            t.pendientes.orEmpty().forEach { agregar("Pendiente", it) }
            t.riesgos.orEmpty().forEach { agregar("Riesgo", it) }
            if (vistos.size >= tope) break
        }
        return vistos.take(tope)
    }

    // ── Notas por tramo ──────────────────────────────────────────────────────────────────────────

    /** Un renglón marcado de un tramo: «Acuerdo · Pedir el rack · David, vie 18 dic». */
    data class Marca(val tipo: String, val texto: String, val dato: String? = null)

    /** Lo que NEXARA anotó en unos minutos de la reunión. */
    data class Tramo(val rango: String, val temas: List<Pair<String, List<String>>>, val marcas: List<Marca>) {
        val vacio: Boolean get() = temas.isEmpty() && marcas.isEmpty()
    }

    fun tramos(notas: List<NotasGuardadasDto>): List<Tramo> = notas.map { g ->
        fun sueltas(tipo: String, l: List<String>?) = l.orEmpty().filter { it.isNotBlank() }.map { Marca(tipo, it.trim()) }
        val n = g.notas
        Tramo(
            rango = if (g.inicioMs != null && g.finMs != null) "${duracionLegible(g.inicioMs)} a ${duracionLegible(g.finMs)}" else "Parte ${g.desde ?: 1} a ${g.hasta ?: g.desde ?: 1}",
            temas = n?.temas.orEmpty().filter { !it.titulo.isNullOrBlank() }.map { t -> t.titulo.orEmpty().trim() to t.puntos.orEmpty().filter { it.isNotBlank() } },
            marcas = sueltas("Decisión", n?.decisiones) +
                n?.acuerdos.orEmpty().filter { !it.que.isNullOrBlank() }.map { a ->
                    val dato = listOfNotNull(
                        a.responsable?.trim()?.ifEmpty { null } ?: "sin responsable",
                        ReunionesTablero.diaCorto(ReunionesTablero.claveDia(a.fecha)).ifEmpty { null },
                        "prioridad alta".takeIf { a.prioridad == "alta" },
                    ).joinToString(" · ")
                    Marca("Acuerdo", a.que.orEmpty().trim(), dato)
                } + sueltas("Pendiente", n?.pendientes) + sueltas("Riesgo", n?.riesgos),
        )
    }

    // ── Textos de la grabación ────────────────────────────────────────────────────────────────────

    /** «1 h 05 min», «12 min», «45 s»: lo que lleva grabado o lo que duró. */
    fun duracionLegible(ms: Long?): String {
        val total = ((ms ?: 0L) / 1000).coerceAtLeast(0)
        val h = total / 3600
        val m = (total % 3600) / 60
        val s = total % 60
        return when {
            h > 0 -> "$h h ${m.toString().padStart(2, '0')} min"
            m > 0 -> "$m min"
            else -> "$s s"
        }
    }

    /** El cronómetro: «05:07» o «1:05:07». */
    fun cronometro(ms: Long): String {
        val total = (ms / 1000).coerceAtLeast(0)
        val h = total / 3600
        val m = (total % 3600) / 60
        val s = total % 60
        val mm = m.toString().padStart(2, '0')
        val ss = s.toString().padStart(2, '0')
        return if (h > 0) "$h:$mm:$ss" else "$mm:$ss"
    }

    /** Las palabras de la transcripción pegada (el API pide al menos 15). */
    const val PALABRAS_MINIMAS_TEXTO = 15

    fun contarPalabras(texto: String): Int = texto.trim().split(Regex("\\s+")).count { it.isNotEmpty() }

    fun errorDeTexto(texto: String): String? {
        val n = contarPalabras(texto)
        return if (n < PALABRAS_MINIMAS_TEXTO) "Pega un poco más: la minuta necesita al menos $PALABRAS_MINIMAS_TEXTO palabras (llevas $n)." else null
    }
}
