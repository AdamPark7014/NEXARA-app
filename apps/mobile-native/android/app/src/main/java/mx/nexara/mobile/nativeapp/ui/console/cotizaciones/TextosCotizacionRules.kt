package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import mx.nexara.mobile.nativeapp.data.api.CotizacionRedactadaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionVersionDto
import mx.nexara.mobile.nativeapp.data.api.PartidaRedactarBody
import mx.nexara.mobile.nativeapp.data.api.PlantillaCompletaDto
import mx.nexara.mobile.nativeapp.data.api.PlantillaCotizacionDto
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida

/**
 * Los textos de la propuesta («01 Alcance ejecutivo» y los puntos del «02») y las plantillas, en el teléfono y con las reglas de la web
 * (`lib/cotizacion-documento.ts`). El objetivo se guarda como un solo texto con las marcas «Beneficios:» y «Cierre:»: si cambia allá, cambia
 * aquí y en `TextosCotizacionRules.swift`.
 *
 * Sin Android: `TextosCotizacionRulesTest`.
 */
object TextosCotizacionRules {

    /** Un apartado del alcance. [vinetas] va una por renglón; [parametros] es de los paquetes y se regresa como llegó. */
    data class Bloque(
        val clave: String,
        val titulo: String = "",
        val texto: String = "",
        val vinetas: String = "",
        val parametros: Any? = null,
    )

    /** [beneficios], uno por renglón. */
    data class Textos(
        val intro: String = "",
        val beneficios: String = "",
        val cierre: String = "",
        val bloques: List<Bloque> = emptyList(),
    )

    /** De qué plantilla salió y lo que trae que aquí no se edita: se guarda tal cual. */
    data class Plantilla(val id: Long, val nombre: String, val segmento: String?, val entrada: String?, val nota: String?)

    const val MAX_INDICACION = 200
    private const val DE_PAQUETE = "paquete:"

    // ── El objetivo, como lo guarda la web ──────────────────────────────────

    private val MARCA_BENEFICIOS = Regex("^\\s*beneficios\\s*:?\\s*$", RegexOption.IGNORE_CASE)
    private val MARCA_CIERRE = Regex("^\\s*(cierre|conclusi[oó]n)\\s*:?\\s*$", RegexOption.IGNORE_CASE)
    private val FRASE_BENEFICIOS = Regex("^\\s*entre los principales beneficios se encuentran\\s*:?\\s*$", RegexOption.IGNORE_CASE)
    private val ITEM = Regex("^\\s*(?:\\d{1,2}\\s*[.)-]|[-•*])\\s+(.*\\S)\\s*$")
    private val NUMERADO = Regex("^\\s*\\d")
    private val ESPACIOS = Regex("\\s+")

    private fun parrafos(s: String): String =
        s.replace(Regex("[ \\t]+\\n"), "\n").replace(Regex("\\n{3,}"), "\n\n").trim()

    /** Una lista escrita en un campo: un renglón por elemento, sin vacíos. */
    fun renglones(s: String): List<String> = s.lines().map { it.replace(ESPACIOS, " ").trim() }.filter { it.isNotEmpty() }

    private enum class Fase { INTRO, BENEFICIOS, CIERRE }

    fun leerObjetivo(texto: String?): Textos {
        val intro = mutableListOf<String>()
        val beneficios = mutableListOf<String>()
        val cierre = mutableListOf<String>()
        var fase = Fase.INTRO
        var huboBlanco = false
        for (linea in texto.orEmpty().replace("\r\n", "\n").replace('\r', '\n').split("\n")) {
            if (MARCA_CIERRE.matches(linea)) {
                fase = Fase.CIERRE
                continue
            }
            if (fase == Fase.CIERRE) {
                cierre += linea
                continue
            }
            if (MARCA_BENEFICIOS.matches(linea) || FRASE_BENEFICIOS.matches(linea)) {
                fase = Fase.BENEFICIOS
                huboBlanco = false
                continue
            }
            val item = ITEM.find(linea)?.groupValues?.get(1)?.trim()
            if (fase == Fase.INTRO) {
                if (item != null && NUMERADO.containsMatchIn(linea)) {
                    fase = Fase.BENEFICIOS
                    beneficios += item
                } else {
                    intro += linea
                }
                continue
            }
            when {
                item != null -> { beneficios += item; huboBlanco = false }
                linea.isBlank() -> huboBlanco = true
                huboBlanco || beneficios.isEmpty() -> { fase = Fase.CIERRE; cierre += linea }
                else -> beneficios[beneficios.lastIndex] = "${beneficios.last()} ${linea.trim()}"
            }
        }
        return Textos(
            intro = parrafos(intro.joinToString("\n")),
            beneficios = beneficios.map { it.replace(ESPACIOS, " ").trim() }.filter { it.isNotEmpty() }.joinToString("\n"),
            cierre = parrafos(cierre.joinToString("\n")),
        )
    }

    fun escribirObjetivo(t: Textos): String {
        val lista = renglones(t.beneficios)
        val intro = parrafos(t.intro)
        val cierre = parrafos(t.cierre)
        return listOfNotNull(
            intro.takeIf { it.isNotEmpty() },
            lista.takeIf { it.isNotEmpty() }?.let { l -> (listOf("Beneficios:") + l.mapIndexed { i, b -> "${i + 1}. $b" }).joinToString("\n") },
            cierre.takeIf { it.isNotEmpty() }?.let { "Cierre:\n$it" },
        ).joinToString("\n\n")
    }

    // ── Los apartados del alcance ───────────────────────────────────────────

    fun leerBloques(crudos: List<Map<String, Any?>>?): List<Bloque> = crudos.orEmpty().mapIndexed { i, b ->
        val vinetas = when (val v = b["vinetas"]) {
            is List<*> -> v.map { it?.toString().orEmpty() }
            is String -> v.lines()
            else -> emptyList()
        }
        Bloque(
            clave = b["clave"]?.toString()?.trim()?.takeIf { it.isNotEmpty() } ?: "libre-${i + 1}",
            titulo = b["titulo"]?.toString().orEmpty(),
            texto = b["texto"]?.toString().orEmpty(),
            vinetas = vinetas.map { it.trim() }.filter { it.isNotEmpty() }.joinToString("\n"),
            parametros = b["parametros"] as? Map<*, *>,
        )
    }

    /** Los vacíos no se mandan: en el PDF saldrían como «3.» solo. */
    fun bloquesParaApi(bloques: List<Bloque>): List<Map<String, Any?>> = bloques.mapNotNull { b ->
        val titulo = b.titulo.trim()
        val texto = b.texto.trim()
        val vinetas = renglones(b.vinetas)
        if (titulo.isEmpty() && texto.isEmpty() && vinetas.isEmpty()) return@mapNotNull null
        buildMap {
            put("clave", b.clave)
            put("titulo", titulo)
            put("texto", texto)
            put("vinetas", vinetas)
            b.parametros?.let { put("parametros", it) }
        }
    }

    fun leer(objetivo: String?, bloques: List<Map<String, Any?>>?): Textos = leerObjetivo(objetivo).copy(bloques = leerBloques(bloques))

    fun conBloqueNuevo(t: Textos): Textos {
        val n = generateSequence(t.bloques.size + 1) { it + 1 }.first { i -> t.bloques.none { it.clave == "libre-$i" } }
        return t.copy(bloques = t.bloques + Bloque("libre-$n"))
    }

    fun conBloque(t: Textos, b: Bloque): Textos = t.copy(bloques = t.bloques.map { if (it.clave == b.clave) b else it })

    fun sinBloque(t: Textos, clave: String): Textos = t.copy(bloques = t.bloques.filter { it.clave != clave })

    /** Nada escrito por una persona ni por la IA: lo de un paquete no cuenta. */
    fun sinTextos(t: Textos): Boolean =
        t.intro.isBlank() && t.beneficios.isBlank() && t.cierre.isBlank() && t.bloques.none { !it.clave.startsWith(DE_PAQUETE) }

    fun resumen(t: Textos): String {
        if (sinTextos(t)) return "Sin escribir: el PDF lleva el texto general"
        val n = bloquesParaApi(t.bloques).size
        val partes = listOfNotNull(
            "alcance ejecutivo".takeIf { escribirObjetivo(t).isNotEmpty() },
            if (n == 0) null else if (n == 1) "1 apartado" else "$n apartados",
        )
        return partes.joinToString(" y ").replaceFirstChar { it.uppercase() }
    }

    // ── Redactar con IA ─────────────────────────────────────────────────────

    fun partidasParaRedactar(ps: List<Partida>): List<PartidaRedactarBody> = ps.filter { it.nombre.isNotBlank() }.map { p ->
        PartidaRedactarBody(
            name = p.nombre.take(4_000),
            description = p.descripcion?.take(12_000),
            brand = p.marca?.take(200),
            model = p.modelo?.take(200),
            unit = p.unidad.take(60),
            grupo = p.grupo?.take(60),
            qty = p.cantidad,
            unitPrice = p.precioCentavos / 100.0,
            laborHours = p.horasManoDeObra,
            laborRate = p.tarifaManoDeObra,
        )
    }

    /**
     * Pone lo redactado: reemplaza los textos y enciende sus dos secciones, porque quien lo pidió quiere verlas. Un título ya escrito se respeta
     * y lo de un paquete se queda.
     */
    fun conRedaccion(b: Borrador, r: CotizacionRedactadaDto): Borrador = b.copy(
        proyecto = b.proyecto.ifBlank { r.proyecto?.trim().orEmpty().take(160) },
        textos = Textos(
            intro = r.objetivo?.intro?.trim().orEmpty(),
            beneficios = r.objetivo?.beneficios.orEmpty().joinToString("\n") { it.trim() },
            cierre = r.objetivo?.cierre?.trim().orEmpty(),
            bloques = leerBloques(r.bloques) + b.textos.bloques.filter { it.clave.startsWith(DE_PAQUETE) },
        ),
        opciones = conSecciones(b.opciones),
    )

    /** Sin opciones propias rigen las de siempre, que ya traen las dos secciones. */
    private fun conSecciones(opciones: Map<String, Any?>?): Map<String, Any?>? {
        if (opciones == null) return null
        val secciones = (opciones["secciones"] as? Map<*, *>).orEmpty().entries.associate { it.key.toString() to it.value }
        return opciones + ("secciones" to (secciones + mapOf("objetivo" to true, "alcance" to true)))
    }

    /** «Deshacer»: regresa lo que la redacción cambió y nada más. */
    fun deshacer(ahora: Borrador, antes: Borrador): Borrador = ahora.copy(proyecto = antes.proyecto, textos = antes.textos, opciones = antes.opciones)

    fun avisoDeRedaccion(via: String?, partidas: Int): String =
        if (via == "ia") "Listo: escribí los textos con ${if (partidas == 1) "tu partida" else "tus $partidas partidas"}. Revísalos antes de guardar."
        else "La IA no respondió: dejé el texto general para que lo ajustes, o vuelve a intentarlo en un momento."

    // ── Plantillas ──────────────────────────────────────────────────────────

    fun detalleDePlantilla(p: PlantillaCotizacionDto): String = listOfNotNull(
        if (p.conPartidas == true) NuevaCotizacionRules.textoPartidas(p.partidas ?: 0) else "Sin partidas",
        "En dólares".takeIf { NuevaCotizacionRules.monedaDe(p.currency) == NuevaCotizacionRules.DOLARES },
        p.projectName?.trim()?.takeIf { it.isNotEmpty() },
    ).joinToString(" · ")

    fun problemaDePlantilla(p: PlantillaCompletaDto): String? =
        if (p.contenido == null) "La plantilla llegó vacía. Vuelve a intentarlo." else null

    /** Lo que se pierde al usar una plantilla con algo ya capturado; null = nada. */
    fun loQueReemplaza(b: Borrador, conPartidas: Boolean): String? {
        val partidas = conPartidas && b.partidas.isNotEmpty()
        val textos = !sinTextos(b.textos)
        return when {
            partidas && textos -> "Se reemplazan tus partidas y los textos que ya tienes."
            partidas -> "Se reemplazan las partidas que ya tienes."
            textos -> "Se reemplazan los textos que ya tienes."
            else -> null
        }
    }

    /** Textos, secciones, términos, anticipo y, si las trae, partidas con sus precios. El cliente y las fechas los pone quien cotiza. */
    fun conPlantilla(b: Borrador, p: PlantillaCompletaDto): Borrador {
        val c = p.contenido ?: return b
        val partidas = c.items.orEmpty().filter { !it.name.isNullOrBlank() }.mapIndexed { i, x ->
            Partida(
                clave = i + 1L,
                nombre = x.name.orEmpty().trim(),
                descripcion = x.description?.trim()?.takeIf { it.isNotEmpty() },
                marca = x.brand?.trim()?.takeIf { it.isNotEmpty() },
                modelo = x.model?.trim()?.takeIf { it.isNotEmpty() },
                unidad = x.unit?.trim()?.takeIf { it.isNotEmpty() } ?: NuevaCotizacionRules.UNIDAD,
                cantidad = (x.qty ?: 1.0).toInt().coerceIn(1, NuevaCotizacionRules.MAX_CANTIDAD),
                precioCentavos = Math.round((x.unitPrice ?: 0.0) * 100),
                descuentoPct = Math.round(x.discount ?: 0.0).toInt(),
                ivaPct = x.tax?.let { Math.round(it).toInt() },
                grupo = x.grupo,
                imagenUrl = x.imagenUrl,
            )
        }
        return b.copy(
            proyecto = c.projectName?.trim()?.takeIf { it.isNotEmpty() } ?: b.proyecto,
            partidas = partidas.ifEmpty { b.partidas },
            anticipoPct = c.depositPercent?.toInt()?.coerceIn(0, 100) ?: b.anticipoPct,
            // Sin partidas propias se quedan las ya capturadas, con la moneda en que se escribieron.
            moneda = if (partidas.isEmpty() && b.partidas.isNotEmpty()) b.moneda else NuevaCotizacionRules.monedaDe(c.currency) ?: NuevaCotizacionRules.MONEDA,
            textos = leer(c.objetivo, c.alcanceBloques),
            opciones = c.opciones,
            plantilla = Plantilla(
                id = p.id,
                nombre = p.nombre?.trim().orEmpty().ifEmpty { "Plantilla" },
                segmento = c.segmento?.trim()?.takeIf { it.isNotEmpty() },
                entrada = c.scope?.trim()?.takeIf { it.isNotEmpty() },
                nota = c.note?.trim()?.takeIf { it.isNotEmpty() },
            ),
        )
    }

    const val MAX_NOMBRE_PLANTILLA = 120

    fun nombreDePlantilla(s: String): String? = s.replace(ESPACIOS, " ").trim().take(MAX_NOMBRE_PLANTILLA).takeIf { it.length >= 2 }

    // ── Versiones ───────────────────────────────────────────────────────────

    /** «Versión 2 · $556.80». */
    fun tituloDeVersion(v: CotizacionVersionDto): String =
        listOfNotNull("Versión ${v.version ?: 1}", v.total?.let { CotizacionesRules.pesos(it) }).joinToString(" · ")

    /** «Edición sobre Enviada · 24 dic 2026 · Ana López»; [fecha] ya viene en hora de México. */
    fun detalleDeVersion(v: CotizacionVersionDto, fecha: String?): String =
        listOf(v.note, fecha, v.por?.nombre).mapNotNull { it?.trim()?.takeIf(String::isNotEmpty) }.joinToString(" · ")
}
