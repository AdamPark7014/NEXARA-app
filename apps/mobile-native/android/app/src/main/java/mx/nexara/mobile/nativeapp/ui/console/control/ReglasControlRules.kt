package mx.nexara.mobile.nativeapp.ui.console.control

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.ConfigLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.TandaLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.VistaConfigLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.FlujoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ParametroEmpresaDto
import mx.nexara.mobile.nativeapp.data.api.PasoFirmaBody
import mx.nexara.mobile.nativeapp.data.api.PasoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto

/**
 * Las reglas y los parámetros de la empresa en palabras: las mismas que la web (`control-api.ts`, `settings/reglas`) y que
 * iPhone (`ReglasControlRules.swift`). Qué se puede y qué vale lo decide el servidor; aquí se ordena, se nombra y se avisa
 * antes de mandar lo que seguro va a rechazar.
 */
object ReglasControlRules {

    /** El interruptor que pausa todas las reglas nuevas: `activo` = en pausa. */
    const val BOTON_ROJO = "reglas.todas.apagadas"

    // ───────────────────────── Reglas que se prenden y se apagan ─────────────────────────

    enum class Posicion(val clave: String, val palabra: String, val verbo: String) {
        APAGADO("apagado", "Apagada", "Apagar"),
        OBSERVAR("observar", "Aprendiendo", "Poner a aprender"),
        ACTIVO("activo", "Activa", "Activar");

        companion object {
            fun de(clave: String?): Posicion = entries.firstOrNull { it.clave == clave } ?: APAGADO
        }
    }

    data class Regla(
        val clave: String,
        val titulo: String,
        val descripcion: String,
        val posicion: Posicion,
        /** A dónde se puede mover. Vacío: está fija, o en pausa con las demás nuevas. */
        val posiciones: List<Posicion>,
        /** «desde 20 nov», «3 de 7 días». */
        val cuando: String,
        /** Lo que ha hecho o habría hecho, para decidir. */
        val comoVa: String?,
        /** Ya cumplió sus días aprendiendo: se puede decidir. */
        val lista: Boolean,
        val alSubir: String?,
        val alBajar: String?,
        val aviso: String?,
        val ilegible: Boolean,
        /** De las que aprenden: el botón de pausa las detiene. */
        val nueva: Boolean,
    )

    data class Grupo(val titulo: String, val filas: List<Regla>)

    private val DOS = listOf(Posicion.APAGADO, Posicion.ACTIVO)
    private val TRES = Posicion.entries.toList()
    private val DE_MODO = mapOf("apagada" to Posicion.APAGADO, "aprendizaje" to Posicion.OBSERVAR, "activa" to Posicion.ACTIVO)

    private fun desdeCuando(iso: String?, ahora: Instant, zona: ZoneId): String {
        val dia = iso?.let { ControlRules.instante(it) ?: runCatching { LocalDate.parse(it).atTime(12, 0).atZone(zona).toInstant() }.getOrNull() }
        return dia?.let { "desde ${ControlRules.diaCorto(it, ahora, zona)}" }.orEmpty()
    }

    private fun contar(n: Int, uno: String, varios: String) = "${ControlRules.miles(n)} ${if (n == 1) uno else varios}"

    /** Todas en una sola lista: las de la empresa y las fijas, las que aprenden y las funciones de Nexara. */
    fun filas(r: ResumenControlDto, ahora: Instant, zona: ZoneId = ControlRules.ZONA): List<Regla> {
        val pausa = ControlRules.botonRojo(r)
        val deEmpresa = r.interruptores?.datos.orEmpty().map { i ->
            Regla(
                i.clave.orEmpty(), i.titulo.orEmpty(), i.descripcion.orEmpty(), Posicion.de(i.posicion),
                if (i.tipo == "fija") emptyList() else DOS, desdeCuando(i.desde, ahora, zona), null, false,
                i.alSubir, i.alBajar, i.aviso, ilegible = false, nueva = false,
            )
        }
        val cortas = r.reglas?.datos?.let { ControlRules.reglas(it, ahora, zona).filas }.orEmpty()
        val aprenden = r.reglas?.datos?.reglas.orEmpty().zip(cortas) { g, corta ->
            val posicion = DE_MODO[g.modo] ?: Posicion.APAGADO
            val evaluadas = g.total?.evaluadas ?: 0
            val choques = g.total?.choques ?: 0
            val casos = contar(evaluadas, "caso revisado", "casos revisados")
            Regla(
                clave = g.clave.orEmpty(),
                titulo = corta.titulo,
                descripcion = g.descripcion.orEmpty(),
                posicion = posicion,
                posiciones = if (pausa) emptyList() else TRES,
                cuando = if (posicion == Posicion.OBSERVAR) corta.avance else "",
                comoVa = when {
                    posicion == Posicion.APAGADO -> null
                    posicion == Posicion.ACTIVO -> "Actuó ${contar(g.total?.aplicadas ?: 0, "vez", "veces")}."
                    evaluadas == 0 -> "Todavía no hay nada contado."
                    choques == 0 -> "No habría hecho falta: $casos."
                    else -> "Habría actuado ${contar(choques, "vez", "veces")}: $casos."
                },
                lista = g.listoParaDecidir == true,
                alSubir = "Empieza a actuar. ${g.descripcion.orEmpty()}".trim(),
                alBajar = null,
                aviso = null,
                ilegible = false,
                nueva = true,
            )
        }
        val funciones = r.funciones?.datos?.funciones.orEmpty().map { f ->
            Regla(
                f.clave.orEmpty(), f.titulo.orEmpty(), f.descripcion.orEmpty(), Posicion.de(f.posicion), TRES,
                desdeCuando(f.desde, ahora, zona), null, false, f.alSubir, f.alBajar, f.aviso, f.ilegible == true, nueva = false,
            )
        }
        return (deEmpresa + aprenden + funciones).filter { it.clave.isNotBlank() && it.titulo.isNotBlank() }
    }

    /** ¿Alguno de los tres bloques no se pudo leer? La lista está incompleta y se dice. */
    fun faltan(r: ResumenControlDto): Boolean = r.interruptores?.ok != true || r.reglas?.ok != true || r.funciones?.ok != true

    /** Primero lo que ya se puede decidir; luego por cómo está cada una. */
    fun grupos(filas: List<Regla>): List<Grupo> {
        val (listas, resto) = filas.partition { it.lista }
        return listOf(
            Grupo("Listas para decidir", listas),
            Grupo("Activas", resto.filter { it.posicion == Posicion.ACTIVO }),
            Grupo("Aprendiendo", resto.filter { it.posicion == Posicion.OBSERVAR }),
            Grupo("Apagadas", resto.filter { it.posicion == Posicion.APAGADO }),
        ).filter { it.filas.isNotEmpty() }
    }

    /** La línea de abajo de una regla: cómo va; su estado ya lo dice el grupo. */
    fun detalle(r: Regla): String = when {
        r.lista -> listOf(r.cuando, r.comoVa.orEmpty()).filter { it.isNotBlank() }.joinToString(" · ")
        r.cuando.isNotBlank() -> r.cuando.replaceFirstChar { it.uppercase() }
        else -> r.descripcion
    }

    /** Qué cambia para la gente: la frase que se lee antes de confirmar. */
    fun queCambia(r: Regla, a: Posicion): String {
        if (a == r.posicion) return ""
        val frase = when {
            a == Posicion.ACTIVO -> r.alSubir ?: "Empieza a actuar."
            r.posicion == Posicion.APAGADO -> "Empieza a contar lo que haría, sin cambiar nada para la gente."
            r.alBajar != null -> r.alBajar
            a == Posicion.APAGADO -> "Deja de hacerlo por completo."
            else -> "Sigue contando, pero deja de actuar."
        }
        return if (a == Posicion.ACTIVO && !r.aviso.isNullOrBlank()) "$frase ${r.aviso}" else frase
    }

    /** Por qué no se puede mover, o `null`. */
    fun porQueFija(r: Regla, pausa: Boolean): String? = when {
        r.posiciones.isNotEmpty() -> null
        r.nueva && pausa -> "Las reglas nuevas están en pausa. Reanúdalas, abajo de la lista, para mover esta."
        else -> "Siempre está activa: es parte de cómo trabaja la empresa."
    }

    fun hecho(titulo: String, a: Posicion): String = "«$titulo»: ${a.palabra.lowercase()}"

    // ───────────────────────── Parámetros de la empresa ─────────────────────────

    data class Parametro(
        val clave: String,
        val etiqueta: String,
        val ayuda: String,
        val grupo: String,
        val tipo: String,
        val opciones: List<Pair<String, String>>,
        val fabrica: String,
        val min: Double?,
        val max: Double?,
        val unidad: String,
        val valor: String,
        val ajustado: Boolean,
        /** El sistema ya lo lee. Si no, se enseña y no se deja cambiar. */
        val activo: Boolean,
    ) {
        /** Los de 0 o 1 son un sí o no. */
        val siNo: Boolean get() = tipo == "entero" && min == 0.0 && max == 1.0
    }

    /** Un valor que llega como texto o como número: «15», «0.05», «10:00». */
    fun texto(v: Any?): String = when (v) {
        null -> ""
        is Number -> BigDecimal(v.toString()).stripTrailingZeros().toPlainString()
        else -> v.toString()
    }

    fun parametro(p: ParametroEmpresaDto): Parametro? {
        val clave = p.clave?.takeIf { it.isNotBlank() } ?: return null
        val base = Parametro(
            clave = clave,
            etiqueta = p.etiqueta ?: clave,
            ayuda = p.ayuda.orEmpty(),
            grupo = p.grupo ?: "Otros",
            tipo = p.tipo ?: "texto",
            opciones = p.opciones.orEmpty().mapNotNull { o -> o.valor?.let { it to (o.etiqueta ?: it) } },
            fabrica = texto(p.porOmision),
            min = p.min,
            max = p.max,
            unidad = p.unidad.orEmpty(),
            valor = texto(p.valor ?: p.porOmision),
            ajustado = p.esPorOmision == false,
            activo = p.activo == true,
        )
        // Para la base son 0 y 1; en la pantalla, un interruptor: la ayuda habla de prendido y apagado.
        return if (base.siNo) base.copy(ayuda = base.ayuda.replace("Con 1, ", "Prendido: ").replace("Con 0 ", "Apagado: ")) else base
    }

    /** Los que ya se mueven como regla no se repiten como parámetro. */
    fun parametros(lista: List<ParametroEmpresaDto>, reglas: Set<String>): List<Parametro> =
        lista.mapNotNull(::parametro).filter { it.clave !in reglas }

    /** Por su grupo, en el orden en que los manda el servidor. */
    fun porGrupo(lista: List<Parametro>): List<Pair<String, List<Parametro>>> = lista.groupBy { it.grupo }.toList()

    fun elegidas(valor: String): List<String> = valor.split(',').map { it.trim() }.filter { it.isNotEmpty() }

    /** El valor como se lee: «15 min», «$8.50», «Prendido», «Ingeniero de Campo, Ingeniero de Soporte». */
    fun visible(p: Parametro, valor: String = p.valor): String = when {
        valor.isBlank() -> "Sin valor"
        p.siNo -> if (valor == "0") "Apagado" else "Prendido"
        p.tipo == "lista" -> elegidas(valor).joinToString(", ") { v -> p.opciones.firstOrNull { it.first == v }?.second ?: v }
        p.unidad == "$" -> "$" + (valor.toDoubleOrNull()?.takeIf { it % 1.0 != 0.0 }?.let { "%.2f".format(java.util.Locale.US, it) } ?: valor)
        p.unidad == "%" -> "$valor%"
        p.unidad.isNotBlank() -> "$valor ${p.unidad}"
        else -> valor
    }

    fun rango(p: Parametro): String? {
        val min = p.min?.let { visible(p, texto(it)) }
        val max = p.max?.let { visible(p, texto(it)) }
        return if (min != null && max != null) "De $min a $max" else null
    }

    /** Lo que se manda: con punto decimal, y las opciones en el orden del catálogo. */
    fun limpio(p: Parametro, escrito: String): String = when (p.tipo) {
        "entero", "decimal" -> escrito.trim().replace(',', '.').toBigDecimalOrNull()?.let { texto(it) } ?: escrito.trim()
        "lista" -> elegidas(escrito).toSet().let { si -> p.opciones.map { it.first }.filter { it in si }.joinToString(", ") }
        else -> escrito.trim()
    }

    /** Qué falta para guardar, o `null` si ya se puede. */
    fun falta(p: Parametro, escrito: String): String? {
        val v = limpio(p, escrito)
        if (p.tipo == "lista" && v.isEmpty()) return "Elige al menos una opción"
        if (p.tipo == "entero" || p.tipo == "decimal") {
            val n = v.toBigDecimalOrNull() ?: return "Escribe un número"
            if (p.tipo == "entero" && n.stripTrailingZeros().scale() > 0) return "Va sin decimales"
            if (p.min != null && n < BigDecimal(p.min.toString())) return "El mínimo es ${visible(p, texto(p.min))}"
            if (p.max != null && n > BigDecimal(p.max.toString())) return "El máximo es ${visible(p, texto(p.max))}"
        }
        if (v.isEmpty()) return "Escribe un valor"
        return if (v == p.valor) "Sigue igual que antes" else null
    }

    // ───────────────────────── Llamadas: los mismos renglones que un parámetro ─────────────────────────

    private const val LLAMADAS = "llamadas:"

    fun esDeLlamadas(clave: String): Boolean = clave.startsWith(LLAMADAS)

    fun llamadas(c: ConfigLlamadasDto): List<Parametro> {
        fun siNo(clave: String, etiqueta: String, ayuda: String, valor: Boolean?, fabrica: Boolean): Parametro {
            val v = if (valor ?: fabrica) "1" else "0"
            val f = if (fabrica) "1" else "0"
            return Parametro(LLAMADAS + clave, etiqueta, ayuda, "Llamadas", "entero", emptyList(), f, 0.0, 1.0, "", v, v != f, activo = true)
        }
        val segundos = c.timbreSeg ?: 20
        return listOf(
            siNo("activo", "Llamar desde Nexara", "Apagado: nadie ve los botones de llamar ni le suena nada.", c.activo, fabrica = false),
            siNo("iaRecepcion", "La IA contesta a los clientes", "Escucha qué necesita y lo pasa al área. Apagado: el cliente elige el área con botones.", c.iaRecepcion, fabrica = true),
            siNo("minuta", "Minuta de cada llamada", "Se graba y al colgar se escribe la minuta. La ven quienes estuvieron, sus jefes y dirección.", c.minuta, fabrica = true),
            siNo("invitadosPorLink", "Invitados con enlace", "Las reuniones con videollamada dan un enlace para gente de fuera, válido ese día.", c.invitadosPorLink, fabrica = true),
            Parametro(
                LLAMADAS + "timbreSeg", "Segundos que suena cada tanda", "Si nadie contesta, pasa a la siguiente tanda del área.",
                "Llamadas", "entero", emptyList(), "20", 10.0, 60.0, "s", segundos.toString(), segundos != 20, activo = true,
            ),
        )
    }

    fun conCambio(c: ConfigLlamadasDto, clave: String, valor: String): ConfigLlamadasDto = when (clave.removePrefix(LLAMADAS)) {
        "activo" -> c.copy(activo = valor == "1")
        "iaRecepcion" -> c.copy(iaRecepcion = valor == "1")
        "minuta" -> c.copy(minuta = valor == "1")
        "invitadosPorLink" -> c.copy(invitadosPorLink = valor == "1")
        "timbreSeg" -> c.copy(timbreSeg = valor.toIntOrNull() ?: c.timbreSeg)
        else -> c
    }

    // ───────────────────────── A quién le suena cada área ─────────────────────────

    data class Area(val clave: String, val titulo: String, val ayuda: String)

    /** Los mismos nombres y ayudas de la web. */
    val AREAS = listOf(
        Area("SOPORTE", "Soporte", "Fallas, tickets y equipos que no funcionan."),
        Area("COMERCIAL", "Clientes y cotizaciones", "Cotizaciones, compras, proyectos nuevos y pagos."),
        Area("DIRECCION", "Dirección", "Solo clientes marcados como cuenta clave que piden a la gerencia."),
    )
    const val MAX_TANDAS = 4
    const val MAX_POR_TANDA = 6
    const val AREA_SIN_NADIE = "Sin nadie, las llamadas de esta área se pierden."

    /** Las tandas de un área, o `null` si no se pudieron leer: no es lo mismo que no tener a nadie. */
    fun tandas(c: ConfigLlamadasDto?, area: String): List<List<Long>>? = c?.carriles?.let { a -> a[area].orEmpty().map { it.userIds.orEmpty() } }

    /** Una tanda vacía no se guarda. */
    fun tandasLimpias(tandas: List<List<Long>>): List<List<Long>> = tandas.filter { it.isNotEmpty() }

    fun conTandas(c: ConfigLlamadasDto, area: String, tandas: List<List<Long>>): ConfigLlamadasDto =
        c.copy(carriles = c.carriles.orEmpty() + (area to tandasLimpias(tandas).map { TandaLlamadasDto(it) }))

    fun nombreEnLlamadas(v: VistaConfigLlamadasDto?, id: Long): String =
        (v?.personas.orEmpty() + v?.equipo.orEmpty()).firstOrNull { it.id == id }?.nombre?.takeIf { it.isNotBlank() } ?: "Persona $id"

    fun dadoDeBaja(v: VistaConfigLlamadasDto?, id: Long): Boolean = v?.personas.orEmpty().any { it.id == id && it.isActive == false }

    fun rotuloTanda(i: Int): String = if (i == 0) "Suenan primero" else "Si nadie contesta (tanda ${i + 1})"

    /** «Ana y Beto, luego Caro». */
    fun resumenTandas(v: VistaConfigLlamadasDto?, tandas: List<List<Long>>): String =
        tandasLimpias(tandas).joinToString(", luego ") { t ->
            val n = t.map { nombreEnLlamadas(v, it) }
            if (n.size == 1) n[0] else n.dropLast(1).joinToString(", ") + " y " + n.last()
        }.ifEmpty { AREA_SIN_NADIE }

    /** A quién se puede agregar: quien ya está en el área no se repite. */
    fun porAgregar(v: VistaConfigLlamadasDto?, tandas: List<List<Long>>): List<Pair<Long, String>> {
        val ya = tandas.flatten().toSet()
        return v?.equipo.orEmpty().mapNotNull { p -> p.id?.takeIf { it !in ya }?.let { it to p.nombre.orEmpty() } }
    }

    fun faltaTandas(v: VistaConfigLlamadasDto?, antes: List<List<Long>>, ahora: List<List<Long>>): String? {
        ahora.flatten().firstOrNull { dadoDeBaja(v, it) }?.let { return "Quita a ${nombreEnLlamadas(v, it)}: ya no está activo" }
        return if (tandasLimpias(ahora) == tandasLimpias(antes)) "Sigue igual que antes" else null
    }

    // ───────────────────────── Quién firma ─────────────────────────

    const val MAX_PASOS = 6

    /** Un paso mientras se edita; el monto, como se escribe. [id] solo distingue los renglones. */
    data class Paso(val id: Int, val rol: String, val nombre: String, val monto: String)

    /** Quién puede firmar, con los nombres de la web (`ROLE_LABELS`): ni cliente ni super administrador. */
    private val ROLES = listOf(
        "ceo" to "CEO",
        "arquitecto" to "Encargado de Obra",
        "dir_operaciones" to "Director de Operaciones",
        "dir_admin" to "Director Administrativo",
        "coord_admin" to "Coordinador Administrativo",
        "administrativo" to "Administrativo",
        "coord_operaciones" to "Coordinador de Operaciones",
        "ing_campo" to "Ingeniero de Campo",
        "ing_soporte" to "Ingeniero de Soporte",
        "enc_soporte" to "Encargado de Soporte",
        "coord_ventas" to "Coordinador de Ventas",
        "vendedor" to "Vendedor",
        "lider_diseno" to "Líder de Diseño",
        "disenador" to "Diseñador",
        "rh" to "Recursos Humanos",
        "contabilidad" to "Contabilidad",
    )

    /** Administración asigna y paga los viáticos, pero no los aprueba: el servidor lo rechaza, así que ni se ofrece. */
    fun rolesPara(flujo: String?): List<Pair<String, String>> = if (flujo == "viaticos") ROLES.filter { it.first != "coord_admin" } else ROLES

    fun nombreRol(rol: String?): String = ROLES.firstOrNull { it.first == rol }?.second ?: rol.orEmpty()

    fun pasos(f: FlujoFirmaDto): List<Paso> = f.pasos.orEmpty().mapIndexed { i, p ->
        Paso(i, p.rolKey.orEmpty(), p.etiqueta.orEmpty(), p.montoDesde?.let { texto(it) }.orEmpty())
    }

    /** «Encargado de Obra, luego CEO». */
    fun resumenFirma(pasos: List<PasoFirmaDto>?): String {
        val nombres = pasos.orEmpty().map { nombreRol(it.rolKey) }.filter { it.isNotBlank() }
        return if (nombres.isEmpty()) "Nadie todavía" else nombres.joinToString(", luego ")
    }

    fun mover(pasos: List<Paso>, i: Int, d: Int): List<Paso> {
        val j = i + d
        if (i !in pasos.indices || j !in pasos.indices) return pasos
        return pasos.toMutableList().apply { add(j, removeAt(i)) }
    }

    private fun monto(escrito: String): Double? = escrito.replace(Regex("[$,\\s]"), "").toDoubleOrNull()

    fun faltaFirma(pasos: List<Paso>): String? {
        pasos.forEachIndexed { i, p ->
            if (p.nombre.isBlank()) return "El paso ${i + 1} necesita un nombre"
            if (p.rol.isBlank()) return "Elige quién firma el paso ${i + 1}"
        }
        return if (pasos.none { monto(it.monto) == null }) "Al menos un paso tiene que ir sin monto, para que siempre firme alguien" else null
    }

    fun cuerpo(pasos: List<Paso>): List<PasoFirmaBody> = pasos.map { PasoFirmaBody(it.rol, it.nombre.trim(), monto(it.monto)) }
}
