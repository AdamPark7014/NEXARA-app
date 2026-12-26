package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.text.Normalizer
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.CotizacionClienteDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionPartidaBody
import mx.nexara.mobile.nativeapp.data.api.CrearCotizacionBody
import mx.nexara.mobile.nativeapp.data.api.PartidaFrecuenteDto
import mx.nexara.mobile.nativeapp.data.api.PartidaPropuestaDto
import mx.nexara.mobile.nativeapp.data.api.PropuestaCotizacionDto
import mx.nexara.mobile.nativeapp.data.api.ValoresPorOmisionDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaBody
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaDto
import mx.nexara.mobile.nativeapp.data.api.VistaPreviaPartidaBody
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero

/**
 * «Nueva cotización» desde el teléfono: un flujo corto (cliente → partidas → guardar, con revisión opcional) que deja un BORRADOR con folio.
 * Los textos y las plantillas van en `TextosCotizacionRules`; los planos, los paquetes y los términos se cambian en su ficha (`PlanosCotizacion.kt`); aquí no se rehace ninguna regla:
 * el folio, los totales, la vigencia y quién puede enviarla los decide el servidor (`POST cotizaciones`).
 *
 * **Valores por omisión.** Se leen de la API (`GET cotizaciones/valores-por-omision`, API v2) para que un borrador hecho en el teléfono y otro hecho
 * en la computadora salgan iguales: vigencia de 15 días, anticipo de 50 %, margen de 20 % sobre el total, IVA de 16 % y pesos. Si la API no
 * contesta o manda algo fuera de rango, rigen [Valores.RESPALDO], que son los mismos números. Segmento Comercial y trabajo «Ventas» siguen fijos.
 *
 * **Totales en vivo.** Subtotal, IVA, margen, total y anticipo los calcula el servidor sin guardar (`POST cotizaciones/vista-previa`, el mismo cálculo que al
 * guardar): la app no suma ni multiplica, solo manda las partidas y pinta lo que vuelve ([filasDeTotales]).
 *
 * **Dónde va el margen** (decisión de Adam, 05-12-2026). Una cotización nueva lleva el margen general ANTES del IVA (el total no cambia) y quien la maneja puede
 * pasarlo a DESPUÉS del IVA ([MargenModo]). Lo que elige ([Borrador.modoMargen]) viaja en la vista previa y al guardar; sin elegir rige lo que sugiere la API y,
 * si no dice nada, la API usa antes del IVA.
 *
 * Sin Android: `NuevaCotizacionRulesTest`.
 */
object NuevaCotizacionRules {
    const val SEGMENTO = "COMERCIAL"
    const val TRABAJO = "Ventas"
    const val VIGENCIA_DIAS = 15L
    const val ANTICIPO_PCT = 50
    const val MARGEN_PCT = 20
    const val IVA_PCT = 16
    const val MONEDA = "MXN"
    const val DOLARES = "USD"
    const val MAX_TIPO_CAMBIO = 200
    const val UNIDAD = "Pieza"

    /**
     * Con qué abre una cotización nueva. [RESPALDO] son los números de siempre (`documentoVacio` de la web) y rigen mientras la API no contesta.
     * Los porcentajes del margen y del anticipo son SUGERENCIAS: al guardar se mandan explícitos (la API no los aplica por su cuenta).
     */
    data class Valores(
        val margenPct: Double,
        val anticipoPct: Int,
        val vigenciaDias: Long,
        val ivaPct: Int,
        val conIva: Boolean,
        val moneda: String,
        /** Donde la API sugiere aplicar el margen; null si no lo dijo (API vieja o sin respuesta todavía): entonces no se manda y la API usa antes del IVA. */
        val modoMargen: MargenModo? = null,
    ) {
        companion object {
            val RESPALDO = Valores(
                margenPct = MARGEN_PCT.toDouble(),
                anticipoPct = ANTICIPO_PCT,
                vigenciaDias = VIGENCIA_DIAS,
                ivaPct = IVA_PCT,
                conIva = true,
                moneda = MONEDA,
            )
        }
    }

    /**
     * Lo que manda `valores-por-omision`, campo por campo: el que falte o venga fuera de rango (margen de −100 a 1000, anticipo de 0 a 100, vigencia de
     * 1 a 365 días, IVA de 0 a 100) cae en su valor de [Valores.RESPALDO]. Se abre en pesos; los dólares se eligen en cada cotización.
     */
    fun valoresDe(dto: ValoresPorOmisionDto?): Valores {
        val base = Valores.RESPALDO
        dto ?: return base
        return Valores(
            margenPct = dto.marginPercent?.takeIf { it.isFinite() && it >= -100.0 && it <= 1000.0 } ?: base.margenPct,
            anticipoPct = dto.depositPercent?.takeIf { it in 0..100 } ?: base.anticipoPct,
            vigenciaDias = dto.validityDays?.takeIf { it in 1..365 }?.toLong() ?: base.vigenciaDias,
            ivaPct = dto.taxPercent?.takeIf { it in 0..100 } ?: base.ivaPct,
            conIva = dto.conIva ?: base.conIva,
            moneda = dto.currency?.trim()?.uppercase()?.takeIf { it == MONEDA } ?: base.moneda,
            modoMargen = MargenModo.conocido(dto.marginMode),
        )
    }

    /** La moneda de algo guardado: sin dato son pesos; null si no es una de las dos con las que se cotiza. */
    fun monedaDe(texto: String?): String? = when (val m = texto?.trim()?.uppercase().orEmpty()) {
        "", MONEDA -> MONEDA
        DOLARES -> m
        else -> null
    }

    /** El catálogo se consulta con 2 letras o más (`MIN_LETRAS_BUSQUEDA` de la API); con menos casi todo coincide. */
    private val CORREO = Regex("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$")

    const val MIN_LETRAS_PARTIDA = 2
    const val MAX_CANTIDAD = 99_999

    /** El cliente elegido. [id] null = solo el nombre, sin darlo de alta (la API lo guarda como texto y no deja enviarla hasta ligarlo). */
    data class Cliente(
        val id: Long?,
        val nombre: String,
        val razonSocial: String? = null,
        val correo: String? = null,
        val telefono: String? = null,
    ) {
        val sinAlta: Boolean get() = id == null
    }

    /** Una partida del borrador. [clave] es local (identifica la fila al quitarla o cambiar su cantidad); no viaja a la API. */
    data class Partida(
        val clave: Long,
        val nombre: String,
        val descripcion: String? = null,
        val marca: String? = null,
        val modelo: String? = null,
        val unidad: String = UNIDAD,
        val cantidad: Int = 1,
        val precioCentavos: Long = 0L,
        val costoCentavos: Long? = null,
        /** En cuántas cotizaciones salió (de las frecuentes); solo para ordenar y rotular. */
        val veces: Int? = null,
        /** La propuso la IA sin estar segura o sin precio: se marca «Revisa» hasta que alguien la toque. */
        val revisar: Boolean = false,
        /** Lo que se pidió con palabras cuando la propuso la IA («4 cámaras para el patio»), para comparar. */
        val pedido: String? = null,
        /** Al editar: el id de la partida guardada y lo que trae y aquí no se cambia; cuenta para los totales. */
        val idGuardada: Long? = null,
        val descuentoPct: Int = 0,
        val ivaPct: Int? = null,
        val iepsPct: Int? = null,
        val retencionPct: Int? = null,
        val horasManoDeObra: Double? = null,
        val tarifaManoDeObra: Double? = null,
        /** Solo de una plantilla: en qué grupo de la propuesta va y su foto. */
        val grupo: String? = null,
        val imagenUrl: String? = null,
    ) {
        val manoDeObraCentavos: Long get() = Math.round((horasManoDeObra ?: 0.0) * (tarifaManoDeObra ?: 0.0) * 100)
        val importeCentavos: Long get() = precioCentavos * cantidad + manoDeObraCentavos
    }

    data class Borrador(
        val cliente: Cliente? = null,
        val proyecto: String = "",
        val partidas: List<Partida> = emptyList(),
        /** Persona a la que se le pide revisión al guardar (`POST cotizaciones/:id/pedir-revision`); null = solo guardar. */
        val revisorId: Long? = null,
        /** Dónde se aplica el margen general, si quien cotiza lo eligió; null = el de [Valores.modoMargen] (y, sin él, antes del IVA). */
        val modoMargen: MargenModo? = null,
        /** La actividad iniciada de la que sale (Adam, 18-12-2026); sin ella no se abre el formulario. */
        val activityId: Long? = null,
        /** Condiciones que quien cotiza cambió; null = las de [Valores] (las de la empresa). */
        val margenPct: Double? = null,
        val anticipoPct: Int? = null,
        val vigenciaDias: Long? = null,
        val conIva: Boolean? = null,
        /** La moneda, si no es la de [Valores]. Cambiarla no convierte los precios (igual que la web). */
        val moneda: String? = null,
        /** Los textos de la propuesta; vacíos, el PDF lleva los generales. */
        val textos: TextosCotizacionRules.Textos = TextosCotizacionRules.Textos(),
        /** Personalización del PDF, tal como la manda el servidor; null = la de siempre. */
        val opciones: Map<String, Any?>? = null,
        val plantilla: TextosCotizacionRules.Plantilla? = null,
    )

    /** El título de la actividad que se crea para cotizar: «Cotización …» (como la web). */
    fun tituloActividad(texto: String): String {
        val t = texto.trim()
        return (if (t.startsWith("cotizaci", ignoreCase = true)) t else "Cotización $t").take(200)
    }

    /** Lo mínimo que se pide al escribir qué se va a cotizar (como la web). */
    fun puedeCrearActividad(texto: String): Boolean = texto.trim().length >= 6

    /** Cuerpo de `POST me/activities` para la actividad de cotización: comercial, a mi nombre (lo pone el servidor). */
    fun cuerpoActividad(texto: String, ahoraIso: String): Map<String, Any?> = mapOf(
        "titulo" to tituloActividad(texto),
        "descripcion" to "Hacer la cotización y enviársela al cliente.",
        "coreKind" to "comercial",
        "activityType" to "INTERNAL",
        "fechaInicio" to ahoraIso,
    )

    /** Las condiciones que rigen este borrador: lo que se cambió aquí y, lo demás, lo de la empresa. Es lo que viaja al guardar y a la vista previa. */
    fun condiciones(b: Borrador, v: Valores = Valores.RESPALDO): Valores = v.copy(
        margenPct = b.margenPct ?: v.margenPct,
        anticipoPct = b.anticipoPct ?: v.anticipoPct,
        vigenciaDias = b.vigenciaDias ?: v.vigenciaDias,
        conIva = b.conIva ?: v.conIva,
        moneda = b.moneda ?: v.moneda,
    )

    /** ¿Alguna condición difiere de la de la empresa? (para decir «cambiaste las condiciones» y ofrecer volver). */
    fun condicionesCambiadas(b: Borrador, v: Valores = Valores.RESPALDO): Boolean = condiciones(b, v).copy(moneda = v.moneda) != v

    fun enDolares(b: Borrador, v: Valores = Valores.RESPALDO): Boolean = condiciones(b, v).moneda == DOLARES

    fun conDolares(b: Borrador, si: Boolean, v: Valores = Valores.RESPALDO): Borrador =
        b.copy(moneda = (if (si) DOLARES else MONEDA).takeIf { it != v.moneda })

    fun textoDolares(b: Borrador, v: Valores = Valores.RESPALDO): String = when {
        !enDolares(b, v) && b.moneda == null -> "Los precios van en pesos"
        b.partidas.isNotEmpty() && b.moneda != null -> "Cambiar la moneda no convierte los precios"
        enDolares(b, v) -> "Los precios van en dólares"
        else -> "Los precios van en pesos"
    }

    /** La nota de tipo de cambio que sale en el PDF; vive en la personalización, como en la web. */
    fun tipoCambio(b: Borrador): String = (b.opciones?.get(TIPO_CAMBIO) as? String)?.trim().orEmpty()

    fun conTipoCambio(b: Borrador, nota: String): Borrador {
        val limpia = nota.trim().replace(Regex("\\s+"), " ").take(MAX_TIPO_CAMBIO)
        return if (limpia == tipoCambio(b)) b else b.copy(opciones = b.opciones.orEmpty() + (TIPO_CAMBIO to limpia))
    }

    private const val TIPO_CAMBIO = "tipoCambioNota"

    /** Margen escrito: de −50 a 300 % (lo de afuera suele ser un dedazo); null si no se entiende. */
    fun margenDe(texto: String): Double? =
        texto.trim().replace(',', '.').removeSuffix("%").trim().toDoubleOrNull()?.takeIf { it.isFinite() && it in -50.0..300.0 }?.let { Math.round(it * 100) / 100.0 }

    /** Anticipo escrito: entero de 0 a 100; null si no se entiende. */
    fun anticipoDe(texto: String): Int? = texto.trim().removeSuffix("%").trim().toIntOrNull()?.takeIf { it in 0..100 }

    /** Vigencia escrita: días enteros de 1 a 365; null si no se entiende. */
    fun vigenciaDe(texto: String): Long? = texto.trim().toLongOrNull()?.takeIf { it in 1L..365L }

    /** «15 días» · «1 día». */
    fun textoDias(n: Long): String = if (n == 1L) "1 día" else "$n días"

    /** El modo del margen que rige para este borrador: lo que eligió quien cotiza, si no lo que sugiere la API y, si tampoco, antes del IVA (como nace una cotización nueva). */
    fun modoDe(b: Borrador, valores: Valores = Valores.RESPALDO): MargenModo = b.modoMargen ?: valores.modoMargen ?: MargenModo.NUEVA

    /** El borrador con el modo elegido en el selector; null si ya era ese (un segundo toque no cambia nada ni pide otro cálculo). */
    fun conModoMargen(b: Borrador, modo: MargenModo, valores: Valores = Valores.RESPALDO): Borrador? =
        if (modoDe(b, valores) == modo) null else b.copy(modoMargen = modo)

    // ── Texto ───────────────────────────────────────────────────────────────

    /** Minúsculas y sin acentos: «Cámara  IP» y «camara ip» son lo mismo (como `normalizarTexto` de la API). */
    fun normalizar(texto: String?): String =
        Normalizer.normalize(texto.orEmpty(), Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase().replace(Regex("\\s+"), " ").trim()

    // ── Cliente ─────────────────────────────────────────────────────────────

    /** El padrón filtrado por lo que se escribe (nombre o razón social), con tope; sin texto, los primeros por orden alfabético. */
    fun filtrarClientes(todos: List<CotizacionClienteDto>, consulta: String, max: Int = 40): List<CotizacionClienteDto> {
        val q = normalizar(consulta)
        val activos = todos.filter { it.activo }
        val coinciden = if (q.isEmpty()) activos else activos.filter { normalizar("${it.name} ${it.legalName.orEmpty()}").contains(q) }
        return coinciden.sortedBy { normalizar(it.name) }.take(max)
    }

    fun clienteDe(dto: CotizacionClienteDto): Cliente = Cliente(
        id = dto.id,
        nombre = dto.name?.trim().orEmpty().ifEmpty { "Cliente #${dto.id}" },
        razonSocial = dto.legalName?.trim()?.takeIf { it.isNotEmpty() },
        // La API rechaza un correo mal escrito (`@IsEmail`): se copia solo si lo es, como hace la web (`esCorreo`).
        correo = dto.billingEmail?.trim()?.takeIf { CORREO.matches(it) },
        telefono = dto.billingPhone?.trim()?.takeIf { it.isNotEmpty() },
    )

    /** «Usar «Nombre» sin dar de alta»: solo con 2 letras o más y sin que ya exista exacto en el padrón. */
    fun puedeUsarSoloNombre(consulta: String, todos: List<CotizacionClienteDto>): Boolean {
        val q = normalizar(consulta)
        return q.length >= 2 && todos.none { normalizar(it.name) == q }
    }

    /** Un correo de facturación bien escrito (o vacío, que es opcional); null si lo escrito no es un correo. */
    fun correoDeCliente(texto: String): String? = texto.trim().takeIf { CORREO.matches(it) }

    /** Un teléfono con al menos 8 dígitos (o vacío, que es opcional); null si lo escrito no parece un teléfono. */
    fun telefonoDeCliente(texto: String): String? = texto.trim().takeIf { t -> t.count { it.isDigit() } >= 8 && t.all { it.isDigit() || it in " +-()." } }

    /** Lo que falta o está mal en el alta de un cliente, en una frase; null = listo. El correo y el teléfono son opcionales pero, si se escriben, deben leerse bien. */
    fun problemaDeAltaDeCliente(nombre: String, correo: String, telefono: String): String? = when {
        nombreDeCliente(nombre) == null -> "Escribe el nombre (mínimo 2 letras)"
        correo.isNotBlank() && correoDeCliente(correo) == null -> "Revisa el correo: parece incompleto"
        telefono.isNotBlank() && telefonoDeCliente(telefono) == null -> "Revisa el teléfono: faltan dígitos"
        else -> null
    }

    /** El nombre de un cliente nuevo, sin espacios de sobra; null si no hay (mínimo 2 letras). */
    fun nombreDeCliente(texto: String): String? = normalizarEspacios(texto).takeIf { it.length >= 2 }

    private fun normalizarEspacios(texto: String): String = texto.trim().split(Regex("\\s+")).joinToString(" ")

    fun clienteSoloNombre(consulta: String): Cliente = Cliente(id = null, nombre = consulta.trim().replace(Regex("\\s+"), " "))

    // ── Partidas ────────────────────────────────────────────────────────────

    /** De una partida que la empresa ya cotizó (`GET cotizaciones/partidas-frecuentes`) a una fila del borrador: nombre, marca, modelo, unidad y precio de la última vez. */
    fun partidaDeFrecuente(f: PartidaFrecuenteDto, clave: Long): Partida = Partida(
        clave = clave,
        nombre = f.name?.trim().orEmpty(),
        descripcion = f.description?.trim()?.takeIf { it.isNotEmpty() },
        marca = f.brand?.trim()?.takeIf { it.isNotEmpty() },
        modelo = f.model?.trim()?.takeIf { it.isNotEmpty() },
        unidad = f.unit?.trim()?.takeIf { it.isNotEmpty() } ?: UNIDAD,
        cantidad = 1,
        precioCentavos = centavosDe(f.unitPrice) ?: 0L,
        costoCentavos = centavosDe(f.unitCost),
        veces = f.veces,
    )

    /** «Agregué 5 partidas; revisa 2.» */
    fun resumenDeIa(agregadas: Int, porRevisar: Int): String = when {
        agregadas == 0 -> "No encontré partidas en lo que escribiste. Prueba con cantidades y productos, por ejemplo «8 cámaras domo y un NVR de 16»."
        porRevisar == 0 -> "Agregué ${textoPartidas(agregadas)}. Revisa precios y cantidades antes de guardar."
        else -> "Agregué ${textoPartidas(agregadas)}; ${if (porRevisar == 1) "1 está marcada" else "$porRevisar están marcadas"} para revisar."
    }

    /** Una partida escrita a mano. Null si falta el nombre, la cantidad no es entera positiva o el precio no se entiende. */
    fun partidaManual(clave: Long, nombre: String, cantidad: String, precio: String): Partida? {
        val n = nombre.trim().replace(Regex("\\s+"), " ")
        if (n.isEmpty()) return null
        val c = cantidad.trim().toIntOrNull()?.takeIf { it in 1..MAX_CANTIDAD } ?: return null
        val p = Dinero.parsearCentavos(precio) ?: return null
        return Partida(clave = clave, nombre = n, cantidad = c, precioCentavos = p)
    }

    fun conCantidad(ps: List<Partida>, clave: Long, cantidad: Int): List<Partida> =
        ps.map { if (it.clave == clave) it.copy(cantidad = cantidad.coerceIn(1, MAX_CANTIDAD)) else it }

    /**
     * Cambia concepto, cantidad y precio de una partida que ya está (tocarla en la lista). Null si algo no se entiende (mismas reglas que a mano); la
     * marca, el modelo, la unidad y el costo se conservan. Al editarla ya la revisó alguien: deja de marcarse «Revisa».
     */
    fun conEdicion(ps: List<Partida>, clave: Long, nombre: String, cantidad: String, precio: String): List<Partida>? {
        val nueva = partidaManual(clave, nombre, cantidad, precio) ?: return null
        if (ps.none { it.clave == clave }) return null
        return ps.map { if (it.clave == clave) it.copy(nombre = nueva.nombre, cantidad = nueva.cantidad, precioCentavos = nueva.precioCentavos, revisar = false) else it }
    }

    /** Cuántas partidas faltan de revisar (las que la IA no supo con certeza o dejó sin precio). */
    fun porRevisar(ps: List<Partida>): Int = ps.count { it.revisar }

    fun sinPartida(ps: List<Partida>, clave: Long): List<Partida> = ps.filterNot { it.clave == clave }

    /** Lo siguiente a usar como [Partida.clave]. */
    fun siguienteClave(ps: List<Partida>): Long = (ps.maxOfOrNull { it.clave } ?: 0L) + 1L

    /** Suma de cantidad × precio: un subtotal para orientarse; los totales con IVA, margen y descuentos los calcula el servidor. */
    fun subtotalCentavos(ps: List<Partida>): Long = ps.sumOf { it.importeCentavos }

    /** `297134.5` → 29713450; null si el servidor no mandó un número. */
    fun centavosDe(valor: String?): Long? {
        val limpio = valor?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return runCatching { java.math.BigDecimal(limpio).movePointRight(2).setScale(0, java.math.RoundingMode.HALF_UP).longValueExact() }.getOrNull()
    }

    /** «1 partida» · «3 partidas». */
    /** Lo mismo que acepta la API (`InterpretarCotizacionDto`). */
    const val MAX_TEXTO_IA = 6000

    fun textoPartidas(n: Int): String = if (n == 1) "1 partida" else "$n partidas"

    // ── Guardar ─────────────────────────────────────────────────────────────

    /** Lo que falta para poder guardar, en una frase; null = listo. */
    fun faltante(b: Borrador): String? = when {
        b.cliente == null -> "Elige el cliente"
        b.partidas.isEmpty() -> "Agrega al menos una partida"
        b.partidas.any { it.nombre.isBlank() } -> "Hay una partida sin nombre"
        b.partidas.any { it.revisar && it.precioCentavos <= 0L } -> "Hay una partida sin precio: tócala para ponérselo"
        else -> null
    }

    fun puedeGuardar(b: Borrador): Boolean = faltante(b) == null

    /** El texto del botón principal: con revisión pedida lo dice, para que nadie crea que solo guardó. */
    fun textoBoton(b: Borrador, editando: Boolean = false): String = when {
        b.revisorId != null -> "Guardar y pedir revisión"
        editando -> "Guardar cambios"
        else -> "Guardar borrador"
    }

    /** Las partidas como viajan a la API: las MISMAS para guardar y para la vista previa, así los totales en vivo son los que se guardarán. */
    internal fun partidasDeApi(ps: List<Partida>, v: Valores): List<CotizacionPartidaBody> = ps.map { p ->
        CotizacionPartidaBody(
            name = p.nombre,
            description = p.descripcion,
            brand = p.marca,
            model = p.modelo,
            unit = p.unidad,
            qty = p.cantidad,
            unitPrice = Dinero.aApi(p.precioCentavos),
            unitCost = p.costoCentavos?.let { Dinero.aApi(it) },
            discount = p.descuentoPct,
            tax = p.ivaPct ?: v.ivaPct,
            id = p.idGuardada,
            laborHours = p.horasManoDeObra,
            laborRate = p.tarifaManoDeObra,
            ieps = p.iepsPct,
            retention = p.retencionPct,
            grupo = p.grupo,
            imagenUrl = p.imagenUrl,
        )
    }

    /** El cuerpo de `POST cotizaciones` con los valores por omisión de la API ([valores]). [hoy] en hora de México. */
    fun cuerpo(b: Borrador, hoy: LocalDate, empresa: Valores = Valores.RESPALDO): CrearCotizacionBody {
        val c = requireNotNull(b.cliente) { "Falta el cliente" }
        val valores = condiciones(b, empresa)
        return CrearCotizacionBody(
            segmento = b.plantilla?.segmento ?: SEGMENTO,
            salesClientId = c.id,
            clientName = c.nombre,
            clientCompany = c.razonSocial,
            clientEmail = c.correo,
            clientPhone = c.telefono,
            // Sin padrón no se da de alta con solo el nombre: el servidor lo guarda como texto y no la deja salir hasta ligarla.
            clienteSinAlta = if (c.sinAlta) true else null,
            trabajo = TRABAJO,
            projectName = b.proyecto.trim().takeIf { it.isNotEmpty() },
            issueDate = hoy.toString(),
            validUntil = hoy.plusDays(valores.vigenciaDias).toString(),
            depositPercent = valores.anticipoPct,
            marginPercent = valores.margenPct,
            conIva = valores.conIva,
            currency = valores.moneda,
            marginMode = modoParaApi(b, valores),
            items = partidasDeApi(b.partidas, valores),
            activityId = b.activityId,
            objetivo = TextosCotizacionRules.escribirObjetivo(b.textos).takeIf { it.isNotEmpty() },
            alcanceBloques = TextosCotizacionRules.bloquesParaApi(b.textos.bloques).takeIf { it.isNotEmpty() },
            scope = b.plantilla?.entrada,
            note = b.plantilla?.nota,
            opciones = b.opciones,
        )
    }

    /** El `marginMode` que viaja: lo elegido o lo que sugirió la API; null (no viaja) si ninguno dijo nada, y entonces la API usa antes del IVA y una API vieja ni se entera. */
    private fun modoParaApi(b: Borrador, valores: Valores): String? = (b.modoMargen ?: valores.modoMargen)?.clave

    // ── Cotizar con IA ──────────────────────────────────────────────────────

    /** Lo dictado o escrito, listo para mandar: sin espacios de sobra, de 3 a 6,000 letras (lo que acepta la API). Null = todavía no hay qué cotizar. */
    fun textoParaCotizar(texto: String): String? = texto.trim().replace(Regex("[ \\t]+"), " ").takeIf { it.length >= 3 }?.take(6_000)

    /** Lo dictado se suma a lo ya escrito (no lo reemplaza), separado por un espacio. */
    fun unirDictado(escrito: String, dictado: String): String =
        listOf(escrito.trim(), dictado.trim()).filter { it.isNotEmpty() }.joinToString(" ").take(6_000)

    /** Una partida propuesta por la IA, lista para el borrador. Null si no trae nombre. La cantidad se redondea hacia arriba (no se cotiza media cámara). */
    fun partidaDePropuesta(p: PartidaPropuestaDto, clave: Long): Partida? {
        val nombre = (p.name ?: p.pedido)?.trim()?.replace(Regex("\\s+"), " ")?.takeIf { it.isNotEmpty() } ?: return null
        val cantidad = p.cantidad?.takeIf { it.isFinite() && it > 0 }?.let { Math.ceil(it).toInt() }?.coerceIn(1, MAX_CANTIDAD) ?: 1
        val precio = centavosDe(p.unitPrice)?.takeIf { it > 0L } ?: 0L
        return Partida(
            clave = clave,
            nombre = nombre.take(200),
            descripcion = p.description?.trim()?.takeIf { it.isNotEmpty() },
            marca = p.brand?.trim()?.takeIf { it.isNotEmpty() },
            modelo = p.model?.trim()?.takeIf { it.isNotEmpty() },
            unidad = p.unidad?.trim()?.takeIf { it.isNotEmpty() }?.replaceFirstChar { it.uppercase() } ?: UNIDAD,
            cantidad = cantidad,
            precioCentavos = precio,
            costoCentavos = centavosDe(p.unitCost),
            veces = p.veces,
            revisar = precio <= 0L || p.seguridad?.trim()?.lowercase() != "alta",
            pedido = p.pedido?.trim()?.takeIf { it.isNotEmpty() && !normalizar(it).equals(normalizar(nombre)) },
        )
    }

    /** Qué hacer con el cliente que entendió la IA. */
    sealed interface ClienteIa {
        /** No lo dijeron: se queda el que ya estaba. */
        data object SinCambio : ClienteIa
        /** Es este, del padrón. */
        data class Elegido(val cliente: Cliente) : ClienteIa
        /** Se parece a uno o varios del padrón: se pregunta cuál (o el nombre tal cual). */
        data class Confirmar(val dicho: String, val opciones: List<Cliente>) : ClienteIa
        /** No está en el padrón: se usa el nombre y se ofrece darlo de alta. */
        data class Nuevo(val nombre: String) : ClienteIa
    }

    fun clienteDePropuesta(dto: PropuestaCotizacionDto): ClienteIa {
        val c = dto.cliente ?: return ClienteIa.SinCambio
        val nombre = c.nombre?.trim()?.replace(Regex("\\s+"), " ").orEmpty()
        val parecidos = c.parecidos.orEmpty().mapNotNull { p -> p.nombre?.trim()?.takeIf { it.isNotEmpty() }?.let { Cliente(id = p.id, nombre = it) } }
        return when (c.seguridad?.trim()?.lowercase()) {
            "alta" -> if (c.salesClientId != null && nombre.isNotEmpty()) ClienteIa.Elegido(Cliente(id = c.salesClientId, nombre = nombre))
                else if (nombre.length >= 2) ClienteIa.Nuevo(nombre) else ClienteIa.SinCambio
            "media" -> {
                val opciones = (listOfNotNull(c.salesClientId?.let { id -> nombre.takeIf { it.isNotEmpty() }?.let { Cliente(id = id, nombre = it) } }) + parecidos)
                    .distinctBy { it.id }.take(4)
                when {
                    opciones.isNotEmpty() -> ClienteIa.Confirmar(nombre, opciones)
                    nombre.length >= 2 -> ClienteIa.Nuevo(nombre)
                    else -> ClienteIa.SinCambio
                }
            }
            "nuevo" -> if (nombre.length >= 2) ClienteIa.Nuevo(nombre) else ClienteIa.SinCambio
            else -> ClienteIa.SinCambio
        }
    }

    /**
     * Aplica la propuesta al borrador: las partidas se SUMAN a las que ya había (no se pierde nada de lo capturado), el proyecto solo se llena si estaba
     * vacío y el margen o el IVA dichos en la frase («con 30 de margen», «sin IVA») quedan como condiciones. El cliente lo resuelve [clienteDePropuesta].
     */
    fun conPropuesta(b: Borrador, dto: PropuestaCotizacionDto): Borrador {
        var clave = siguienteClave(b.partidas)
        val nuevas = dto.partidas.orEmpty().mapNotNull { p -> partidaDePropuesta(p, clave)?.also { clave++ } }
        val proyecto = b.proyecto.ifBlank { dto.proyecto?.trim().orEmpty().take(160) }
        val margen = dto.margen?.takeIf { it.isFinite() && it in -50.0..300.0 }
        return b.copy(
            partidas = b.partidas + nuevas,
            proyecto = proyecto,
            margenPct = margen ?: b.margenPct,
            conIva = if (dto.conIva == false) false else b.conIva,
        )
    }

    /** Los complementos que se ofrecen («suele ir con esto»), sin los que ya están en el borrador por nombre. */
    fun complementosDe(dto: PropuestaCotizacionDto, b: Borrador): List<PartidaPropuestaDto> {
        val ya = b.partidas.map { normalizar(it.nombre) }.toSet()
        return dto.complementos.orEmpty().filter { c -> (c.name ?: c.pedido)?.let { normalizar(it) !in ya && it.isNotBlank() } == true }.take(6)
    }

    /** «Ya cotizaste casi lo mismo»: COT-… a Cliente (7 de 9 partidas). Null si la API no encontró una parecida. */
    fun textoParecida(dto: PropuestaCotizacionDto): String? {
        val p = dto.parecida ?: return null
        val folio = p.folio?.trim()?.takeIf { it.isNotEmpty() } ?: "una cotización"
        val de = listOfNotNull(p.cliente?.trim()?.takeIf { it.isNotEmpty() }?.let { "para $it" }, p.proyecto?.trim()?.takeIf { it.isNotEmpty() }?.let { "($it)" }).joinToString(" ")
        val cuantas = if (p.enComun != null && p.deLineas != null) " · ${p.enComun} de ${p.deLineas} partidas iguales" else ""
        return "Ya cotizaste casi lo mismo: $folio $de$cuantas".replace(Regex("\\s+"), " ").trim()
    }

    // ── Totales en vivo ─────────────────────────────────────────────────────

    /** El cuerpo de `POST cotizaciones/vista-previa` para lo que hay en el borrador; null sin partidas (no hay nada que calcular). */
    fun cuerpoVistaPrevia(b: Borrador, empresa: Valores = Valores.RESPALDO): VistaPreviaBody? {
        if (b.partidas.isEmpty()) return null
        val valores = condiciones(b, empresa)
        return VistaPreviaBody(
            items = partidasDeApi(b.partidas, valores).map { VistaPreviaPartidaBody(it.qty, it.unitPrice, it.unitCost, it.discount, it.tax, it.laborHours, it.laborRate, it.ieps, it.retention) },
            marginPercent = valores.margenPct,
            depositPercent = valores.anticipoPct,
            conIva = valores.conIva,
            marginMode = modoParaApi(b, valores),
        )
    }

    /** Un renglón del bloque de totales: lo que el servidor calculó, ya en centavos. [tenue] = nota informativa («Incluye margen…»), no parte de la suma. */
    data class FilaTotal(val etiqueta: String, val centavos: Long, val destacada: Boolean = false, val tenue: Boolean = false)

    /** `20` → «20», `20.5` → «20.5»: el porcentaje sin ceros de sobra. */
    fun porcentaje(valor: Double): String =
        if (valor == Math.rint(valor)) valor.toLong().toString() else valor.toString().trimEnd('0').trimEnd('.')

    /**
     * Los renglones de totales de lo que contestó el servidor, en el orden de la ficha: Subtotal · Descuento · IVA · Margen · Total · Anticipo. Solo salen
     * los que existen y valen algo (un descuento de cero no se enseña); el margen y el anticipo llevan su porcentaje («Margen 20 %»). null si el servidor no
     * mandó total: no se pinta una cuenta a medias.
     *
     * **Según dónde se aplicó el margen** (`marginMode` de la respuesta; sin él, como siempre):
     * - Antes del IVA: Subtotal (con margen X %) · Descuento · IVA · IEPS · Retenciones · Total · Anticipo, y al final la nota tenue «Incluye margen X %: $…».
     *   Subtotal e impuestos ya traen el margen y suman al total: NO hay renglón «Margen» (`marginAmount` es informativo) para no contarlo dos veces.
     * - Después del IVA: Subtotal · Descuento · IVA · Margen X % · Total · Anticipo; subtotal e IVA van sin margen y el renglón «Margen» se suma al final.
     */
    fun filasDeTotales(v: VistaPreviaDto?, valores: Valores = Valores.RESPALDO): List<FilaTotal>? {
        v ?: return null
        val total = centavosDe(v.total) ?: return null
        val subtotal = centavosDe(v.subtotal)
        val descuento = centavosDe(v.discountTotal)?.takeIf { it > 0L }
        val iva = centavosDe(v.taxTotal)?.takeIf { v.conIva != false && it != 0L }
        val margen = centavosDe(v.marginAmount)?.takeIf { it != 0L }
        val anticipo = centavosDe(v.depositAmount)?.takeIf { (v.depositPercent ?: 0) > 0 }
        val margenPct = v.marginPercent?.trim()?.toDoubleOrNull()?.let { porcentaje(it) } ?: porcentaje(valores.margenPct)
        if (MargenModo.deApi(v.marginMode) == MargenModo.ANTES_IVA) {
            val conMargen = centavosDe(v.marginSubtotalAmount)?.takeIf { it != 0L }
            val ieps = centavosDe(v.iepsTotal)?.takeIf { it != 0L }
            val retenciones = centavosDe(v.retentionTotal)?.takeIf { it != 0L }
            return listOfNotNull(
                subtotal?.let { FilaTotal(if (conMargen != null) "Subtotal (con margen $margenPct %)" else "Subtotal", it) },
                descuento?.let { FilaTotal("Descuento", -it) },
                iva?.let { FilaTotal("IVA ${valores.ivaPct} %", it) },
                ieps?.let { FilaTotal("IEPS", it) },
                retenciones?.let { FilaTotal("Retenciones", -it) },
                FilaTotal("Total", total, destacada = true),
                anticipo?.let { FilaTotal("Anticipo ${v.depositPercent} %", it) },
                conMargen?.let { FilaTotal("Incluye margen $margenPct %", it, tenue = true) },
            )
        }
        return listOfNotNull(
            subtotal?.let { FilaTotal("Subtotal", it) },
            descuento?.let { FilaTotal("Descuento", -it) },
            iva?.let { FilaTotal("IVA ${valores.ivaPct} %", it) },
            margen?.let { FilaTotal("Margen $margenPct %", it) },
            FilaTotal("Total", total, destacada = true),
            anticipo?.let { FilaTotal("Anticipo ${v.depositPercent} %", it) },
        )
    }

    /**
     * Lo que se enseña de la razón social bajo el nombre del cliente: nada si es igual al nombre; solo lo que sigue (el régimen, «SAPI») si empieza
     * con el nombre; completa si es otra cosa.
     */
    fun razonSocialVisible(nombre: String, razonSocial: String?): String? {
        val rs = razonSocial?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val n = nombre.trim()
        if (rs.equals(n, ignoreCase = true)) return null
        if (n.isNotEmpty() && rs.startsWith(n, ignoreCase = true)) {
            return rs.substring(n.length).trimStart(' ', ',', '-').trim().takeIf { it.isNotEmpty() }
        }
        return rs
    }
}
