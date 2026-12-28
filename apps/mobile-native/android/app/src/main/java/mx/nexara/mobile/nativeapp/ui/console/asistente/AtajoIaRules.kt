package mx.nexara.mobile.nativeapp.ui.console.asistente

import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.PersonaAsignableDto
import mx.nexara.mobile.nativeapp.ui.console.activities.CoreActivityKinds

/**
 * «Escribe el atajo» (Adam, 20-12-2026: «debes poder tú escribir un atajo y ver si te lo interpreta bien»). En lugar de
 * elegir un formato se escribe lo que se quiere asignar, la IA (`POST ai/asistente/interpretar`, la misma de «Asignar con
 * IA») lo interpreta para la persona elegida, se enseña «Entendí: …» y, con «Aplicar» (un toque de confirmación; la IA
 * nunca crea sola), se crea lo que no necesita revisión. Lo que sí la necesita (una duda, un cliente por dar de alta, varios
 * días, un bloqueo) no se crea aquí: se manda a «Asignar con IA».
 *
 * Espejo de `apps/web/lib/atajo-ia.ts`. Reglas puras, probadas en la JVM (`AtajoIaRulesTest`); el cuerpo de la petición y
 * el de «crear» son los de `AsistenteIaRules` y `AsistenteIaViewModel`, no se duplican.
 */
object AtajoIaRules {
    const val MENSAJE_SIN_PERSONA = "Elige primero a quién se la asignas"
    const val MENSAJE_ATAJO_CORTO = "Escribe qué quieres asignar, por ejemplo: instalación de 6 cámaras en Toks el lunes"
    const val MIN_LARGO = 6
    const val MAX_LARGO = 600

    /** Lo que se le manda a la IA: la persona elegida va por delante, como en «¿Curso de qué?» (`textoAclarado`). Sin nombre o sin texto: null. */
    fun textoParaPersona(nombre: String?, texto: String?): String? {
        val quien = nombre?.trim().orEmpty()
        val dicho = texto?.trim().orEmpty().replace(Regex("\\s+"), " ")
        if (quien.isEmpty() || dicho.isEmpty()) return null
        return "Que $quien: $dicho".take(2000)
    }

    /** ¿Ya se puede interpretar? Devuelve lo que falta, en palabras sencillas, o null. */
    fun faltaParaInterpretar(hayPersona: Boolean, texto: String): String? = when {
        !hayPersona -> MENSAJE_SIN_PERSONA
        texto.trim().length < MIN_LARGO -> MENSAJE_ATAJO_CORTO
        else -> null
    }

    /** Todo sale a nombre de la persona elegida, como `ajustes.responsableId` de la web; su hora de entrada manda si nadie dijo hora. */
    fun conPersona(p: AsistenteIaRules.Propuesta, persona: PersonaAsignableDto): AsistenteIaRules.Propuesta =
        p.copy(
            responsableId = persona.id,
            responsableNombre = persona.nombre,
            textoResponsable = null,
            hora = if (p.horaDicha) p.hora else null,
        )

    /** ¿La IA entendió varios días? Un atajo es de un solo día: lo de varios días se reparte en «Asignar con IA». */
    fun variosDias(p: AsistenteIaRules.Propuesta): Boolean = p.dia != null && p.hasta != null && p.hasta > p.dia

    /**
     * Por qué NO se puede crear aquí. Vacío = lista para aplicar. Suma a los bloqueos de «Asignar con IA» lo propio del
     * atajo: lo que la IA dijo que faltaba, el cliente por dar de alta y los varios días.
     */
    fun motivos(p: AsistenteIaRules.Propuesta, permitidos: List<String>?): List<String> {
        val out = AsistenteIaRules.bloqueos(p, permitidos, paraMi = false).toMutableList()
        out += AsistenteIaRules.faltantesSinPregunta(p)
        p.clienteNuevo?.takeIf { p.clienteId == null }?.let {
            val aviso = "Falta dar de alta al cliente «$it»."
            // En un servicio ya lo dice el bloqueo de siempre («no está registrado»): no se repite.
            if (out.none { m -> m.contains("«$it»") }) out += aviso
        }
        p.proyectoNuevo?.takeIf { p.proyectoId == null }?.let { out += "Falta crear el proyecto «$it»." }
        if (variosDias(p)) out += "Dura varios días: se reparte día por día en «Asignar con IA»."
        return out.distinct()
    }

    fun lista(motivos: List<String>): Boolean = motivos.isEmpty()

    /** «Entendí: …»: lo que dijo la IA, en una línea (título) y lo de a quién, dónde y cuándo en otra (detalle). */
    fun lineaEntendida(p: AsistenteIaRules.Propuesta, hoy: LocalDate): Pair<String, String> {
        val tipo = CoreActivityKinds.meta(p.tipo)?.title
        val detalle = listOfNotNull(
            p.responsableNombre,
            tipo,
            AsistenteIaRules.quedaEn(p).takeUnless { it == "Operativo" && p.tipo == CoreActivityKinds.TAREA },
            AsistenteIaRules.textoCuando(p.dia, p.hora, hoy),
            p.duracionMin?.takeIf { it > 0 }?.let { AsistenteIaRules.textoDuracion(it) },
        ).joinToString(" · ")
        return p.titulo.ifBlank { "Actividad sin título" } to detalle
    }

    /** El botón: «Aplicar», «Aplicar 3 actividades» o, si algo falló, «Reintentar». */
    fun etiquetaAplicar(pendientes: Int, huboErrores: Boolean): String = when {
        huboErrores -> "Reintentar"
        pendientes == 1 -> "Aplicar"
        else -> "Aplicar $pendientes actividades"
    }

    /** «Otra necesita revisión y no se crea aquí.» / «2 necesitan revisión…». */
    fun avisoDeRevision(porRevisar: Int): String? = when {
        porRevisar <= 0 -> null
        porRevisar == 1 -> "Otra necesita revisión y no se crea aquí."
        else -> "$porRevisar necesitan revisión y no se crean aquí."
    }

    /** «Listo: 1 actividad para Ana.» */
    fun listo(creadas: Int, nombre: String?): String =
        "Listo: ${if (creadas == 1) "1 actividad" else "$creadas actividades"}${nombre?.let { " para $it" }.orEmpty()}."
}
