package mx.nexara.mobile.nativeapp.ui.console.herramientas

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.coroutines.flow.MutableStateFlow
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.RenovacionPendienteDto
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Las cuentas de Herramientas, sin una sola línea de Android: así se prueban en
 * la JVM (`HerramientasRulesTest`) y la pantalla se queda solo con el dibujo.
 *
 * Toda la lógica de esta pantalla es de fechas, y las fechas del API llegan como
 * texto ISO en UTC. Compararlas «a ojo» con `startsWith` o `take(10)` es de donde
 * salen los «vence hoy» que en realidad vencieron ayer: aquí se pasan siempre por
 * [fecha], que devuelve `null` cuando no entiende en vez de inventar una.
 *
 * El vocabulario de estados es el del servidor (`ToolRequestStatus` y
 * `ToolInventoryStatus` de `schema.prisma`), traducido a lo que una persona de
 * campo diría: `IN_USE` no es «en uso», es «la traes tú».
 */
object HerramientasRules {
    /** «Pedir herramienta» desde Inicio: el módulo abre con la hoja puesta. Se apaga al usarse. */
    var pedirAlAbrir: Boolean = false

    /** «Pedir material» desde Inicio: abre en Material con su hoja puesta. Se apaga al usarse. */
    var materialAlAbrir: Boolean = false

    /** La pestaña que pide un aviso o un enlace (`?tab=`). La pantalla la toma y la apaga. */
    val vistaPedida = MutableStateFlow<Vista?>(null)

    /** Los nombres de pestaña de la web. */
    fun vistaDeEnlace(tab: String?): Vista? = when (tab?.trim()?.lowercase(Locale.ROOT)) {
        "material" -> Vista.MATERIAL
        "requests", "approvals", "renewals" -> Vista.EMPRESA
        "inventory" -> Vista.INVENTARIO
        "kits" -> Vista.KITS
        "mykit" -> Vista.KIT
        "myloans", "myrequests" -> Vista.PRESTAMOS
        else -> null
    }

    /** La zona en la que trabaja la gente; con ella se decide qué día es «hoy». */
    val ZONA: ZoneId = ZoneId.of("America/Mexico_City")

    /**
     * Tono de la tarjeta, en vocabulario propio.
     *
     * No se usa `NxTone` aquí a propósito: ese enum vive junto a los composables
     * y arrastrar la interfaz a las reglas obligaría a levantar Compose para
     * probar una resta de días. La pantalla traduce.
     */
    enum class Tono { NEUTRO, EXITO, AVISO, PELIGRO, INFO, MARCA }

    // ── Quién mira ───────────────────────────────────────────────────────────

    /**
     * Adam (04-11-2026): el CEO ve lo administrativo sin escáner, Iván da de alta y aprueba, y la gente
     * solo pide. Los mandos (`tools.inventory`) además consultan quién trae cada pieza, como en la web.
     * Lo decide `PorRol`; aquí está qué le toca a cada uno.
     */
    enum class Perfil { DIRECCION, ADMINISTRA, CONSULTA, PERSONAL }

    fun perfil(esDireccion: Boolean, administra: Boolean, consulta: Boolean = false): Perfil = when {
        esDireccion -> Perfil.DIRECCION
        administra -> Perfil.ADMINISTRA
        consulta -> Perfil.CONSULTA
        else -> Perfil.PERSONAL
    }

    /** Las pestañas de la pantalla. La primera de [vistas] es la que se abre. */
    enum class Vista(val etiqueta: String) {
        EMPRESA("Préstamos"),
        INVENTARIO("Inventario"),
        KITS("Kits"),
        KIT("Mi kit"),
        PRESTAMOS("Mis préstamos"),
        MATERIAL("Material"),
    }

    fun vistas(perfil: Perfil): List<Vista> = when (perfil) {
        Perfil.DIRECCION -> listOf(Vista.EMPRESA, Vista.INVENTARIO, Vista.MATERIAL)
        // «Por aprobar» no es una pestaña: vive arriba de «Préstamos», como en iPhone.
        Perfil.ADMINISTRA -> listOf(Vista.EMPRESA, Vista.INVENTARIO, Vista.KITS, Vista.KIT, Vista.PRESTAMOS, Vista.MATERIAL)
        Perfil.CONSULTA -> listOf(Vista.INVENTARIO, Vista.EMPRESA, Vista.KIT, Vista.PRESTAMOS, Vista.MATERIAL)
        Perfil.PERSONAL -> listOf(Vista.KIT, Vista.PRESTAMOS, Vista.MATERIAL)
    }

    /** Con el kit vacío y algo prestado, abre en los préstamos: es lo que la persona trae o le falta recoger. */
    fun vistaConAlgo(vista: Vista, kitVacio: Boolean, conPrestamosAbiertos: Boolean): Vista =
        if (vista == Vista.KIT && kitVacio && conPrestamosAbiertos) Vista.PRESTAMOS else vista

    /** Solo quien entrega y recibe con la herramienta en la mano. */
    fun muestraEscaner(perfil: Perfil): Boolean = perfil == Perfil.ADMINISTRA

    /** El único botón principal de cada pestaña; `null` donde solo se consulta. */
    enum class BotonPrincipal(val etiqueta: String) {
        PEDIR_PRESTAMO("Pedir herramienta"),
        ASIGNAR("Asignar herramienta"),
        NUEVA_HERRAMIENTA("Nueva herramienta"),
        AGREGAR_AL_KIT("Agregar al kit"),
        PEDIR_MATERIAL("Pedir material"),
        ASIGNAR_MATERIAL("Asignar material"),
    }

    /** Dirección no pide para sí: asigna. */
    fun puedePedir(perfil: Perfil): Boolean = perfil != Perfil.DIRECCION

    /** Si desde su ficha se puede pedir: está libre, nadie la apartó y quien mira pide. */
    fun sePuedePedir(pieza: KitPiezaDto, quien: String?, perfil: Perfil): Boolean =
        puedePedir(perfil) && pieza.id != null && quien == null && clave(pieza.status) == "AVAILABLE" && bloqueoDe(pieza) == null

    /**
     * [asigna] y [asignaMaterial] los dice la API (`asignaciones/opciones`), no el perfil: Liz asigna material y Tere no asigna nada.
     * [loMio]: en «Material» se está viendo lo propio.
     */
    fun botonPrincipal(
        perfil: Perfil,
        vista: Vista,
        asigna: Boolean = false,
        asignaMaterial: Boolean = false,
        loMio: Boolean = true,
    ): BotonPrincipal? = when {
        vista == Vista.MATERIAL -> when {
            asignaMaterial && !loMio -> BotonPrincipal.ASIGNAR_MATERIAL
            puedePedir(perfil) -> BotonPrincipal.PEDIR_MATERIAL
            else -> null
        }
        vista == Vista.EMPRESA && asigna -> BotonPrincipal.ASIGNAR
        perfil == Perfil.ADMINISTRA && vista == Vista.INVENTARIO -> BotonPrincipal.NUEVA_HERRAMIENTA
        perfil == Perfil.ADMINISTRA && vista == Vista.KITS -> BotonPrincipal.AGREGAR_AL_KIT
        perfil == Perfil.PERSONAL || perfil == Perfil.CONSULTA || (perfil == Perfil.ADMINISTRA && vista == Vista.PRESTAMOS) -> BotonPrincipal.PEDIR_PRESTAMO
        else -> null
    }

    /** Dirección no toca nada; solo Iván entrega y recibe. */
    fun puedeOperar(perfil: Perfil): Boolean = perfil == Perfil.ADMINISTRA

    /** Qué préstamos se enseñan. «Abiertos» es lo que todavía se debe. */
    enum class FiltroPrestamo(val etiqueta: String) {
        ABIERTOS("Abiertos"),
        TODOS("Historial"),
    }

    // ── Estados ──────────────────────────────────────────────────────────────

    private fun clave(valor: String?): String = valor?.trim()?.uppercase(Locale.ROOT).orEmpty()

    /** `ToolRequestStatus` dicho como se dice en campo. */
    fun etiquetaEstado(status: String?): String = when (clave(status)) {
        "PENDING" -> "Por aprobar"
        "APPROVED" -> "Lista para recoger"
        "IN_USE" -> "La traes tú"
        "RETURNED" -> "Devuelta"
        "DAMAGED" -> "Devuelta con daño"
        "REJECTED" -> "Rechazada"
        else -> "Sin estado"
    }

    fun tonoEstado(status: String?): Tono = when (clave(status)) {
        "PENDING" -> Tono.AVISO
        "APPROVED" -> Tono.INFO
        "IN_USE" -> Tono.MARCA
        "RETURNED" -> Tono.EXITO
        "DAMAGED", "REJECTED" -> Tono.PELIGRO
        else -> Tono.NEUTRO
    }

    /** `ToolInventoryStatus` de la pieza del kit. */
    fun etiquetaEstadoPieza(status: String?): String = when (clave(status)) {
        "AVAILABLE" -> "Disponible"
        "ASSIGNED" -> "Asignada"
        "IN_REPAIR" -> "En reparación"
        "RETIRED" -> "Dada de baja"
        else -> "Sin estado"
    }

    fun tonoEstadoPieza(status: String?): Tono = when (clave(status)) {
        "ASSIGNED" -> Tono.MARCA
        "AVAILABLE" -> Tono.EXITO
        "IN_REPAIR" -> Tono.AVISO
        "RETIRED" -> Tono.PELIGRO
        else -> Tono.NEUTRO
    }

    /** Lo que todavía cuenta, y lo que se lee de toda la empresa. */
    val ESTADOS_ABIERTOS: List<String> = listOf("PENDING", "APPROVED", "IN_USE")

    /** Todavía cuenta: o la esperas, o la tienes. Lo devuelto y lo rechazado es historia. */
    fun estaAbierto(prestamo: PrestamoHerramientaDto): Boolean =
        clave(prestamo.status) in ESTADOS_ABIERTOS

    /** El estado visto desde fuera: «La traes tú» solo es cierto para quien la trae. */
    fun etiquetaEstadoEmpresa(status: String?): String = when (clave(status)) {
        "IN_USE" -> "En uso"
        else -> etiquetaEstado(status)
    }

    /**
     * Solo se pide más plazo de algo que ya te dieron.
     *
     * Con la solicitud en `PENDING` no hay fecha que correr —nadie ha aprobado
     * nada— y el servidor aceptaría la renovación igual, dejando una petición de
     * prórroga colgando de un préstamo que quizá se rechace.
     */
    fun sePuedeRenovar(prestamo: PrestamoHerramientaDto): Boolean =
        clave(prestamo.status) in setOf("APPROVED", "IN_USE")

    /** Mientras nadie conteste, quien la pidió se puede arrepentir. */
    fun sePuedeCancelar(prestamo: PrestamoHerramientaDto): Boolean = clave(prestamo.status) == "PENDING"

    /** `NOTA_CANCELADA` del servidor: la cerró quien la pidió, no se la rechazaron. */
    fun esCancelada(prestamo: PrestamoHerramientaDto): Boolean =
        clave(prestamo.status) == "REJECTED" && prestamo.adminNotes?.trim() == "La canceló quien la pidió."

    // ── Fechas ───────────────────────────────────────────────────────────────

    private val FORMATO_CORTO: DateTimeFormatter = NxFormat.patron("d MMM")
    private val FORMATO_CON_ANIO: DateTimeFormatter = NxFormat.patron("d MMM yyyy")

    /**
     * Texto ISO del API → el día que le toca en México.
     *
     * Prisma serializa `DateTime` como `2026-09-30T00:00:00.000Z`. Ese instante
     * en UTC es el 29 a las 18:00 en México, así que convertir a la zona local
     * daría un día antes del que la web enseña. Una fecha de vencimiento es un
     * **día**, no un instante, y por eso se lee el día que trae el texto tal cual.
     */
    fun fecha(iso: String?): LocalDate? {
        val texto = iso?.trim()?.takeIf { it.length >= 10 } ?: return null
        return runCatching { LocalDate.parse(texto.substring(0, 10)) }.getOrNull()
    }

    /** El instante completo; solo hace falta para saber si un código ya caducó. */
    fun instante(iso: String?): Instant? {
        val texto = iso?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return runCatching { Instant.parse(texto) }.getOrNull()
    }

    /** «30 sep», o vacío si no hay fecha: nunca un «null» en pantalla. El año solo sale cuando no es el año en curso, como en iPhone. */
    fun fechaCorta(iso: String?, hoy: LocalDate = NxReloj.hoy()): String = fecha(iso)?.let { fechaCorta(it, hoy) }.orEmpty()

    fun fechaCorta(dia: LocalDate, hoy: LocalDate = NxReloj.hoy()): String =
        dia.format(if (dia.year == hoy.year) FORMATO_CORTO else FORMATO_CON_ANIO)

    /** Días que faltan para [iso]. Negativo = ya venció. `null` = no hay fecha. */
    fun diasPara(iso: String?, hoy: LocalDate): Long? {
        val dia = fecha(iso) ?: return null
        return ChronoUnit.DAYS.between(hoy, dia)
    }

    /**
     * El plazo en palabras: «Venció hace 3 días», «Vence hoy», «Vence mañana»,
     * «Faltan 5 días».
     *
     * Siempre se dice con letras además del color, porque el color no llega a
     * quien no lo distingue ni al sol de mediodía.
     */
    fun textoPlazo(iso: String?, hoy: LocalDate): String? {
        val dias = diasPara(iso, hoy) ?: return null
        return when {
            dias < -1L -> "Venció hace ${-dias} días"
            dias == -1L -> "Venció ayer"
            dias == 0L -> "Vence hoy"
            dias == 1L -> "Vence mañana"
            else -> "Faltan $dias días"
        }
    }

    /** Solo corre el plazo de lo que ya se entregó: «Vence mañana» junto a «Lista para recoger» se contradecía. */
    fun correPlazo(prestamo: PrestamoHerramientaDto): Boolean = clave(prestamo.status) == "IN_USE"

    /** Rojo pasado el plazo, ámbar en los tres días previos, gris el resto. */
    fun tonoPlazo(iso: String?, hoy: LocalDate): Tono {
        val dias = diasPara(iso, hoy) ?: return Tono.NEUTRO
        return when {
            dias < 0L -> Tono.PELIGRO
            dias <= 3L -> Tono.AVISO
            else -> Tono.NEUTRO
        }
    }

    /** Pasado de fecha y todavía sin devolver: lo que hay que resolver hoy mismo. */
    fun estaVencido(prestamo: PrestamoHerramientaDto, hoy: LocalDate): Boolean {
        if (!estaAbierto(prestamo)) return false
        return (diasPara(prestamo.expectedReturnDate, hoy) ?: return false) < 0L
    }

    /**
     * ¿El código de recolección sigue sirviendo?
     *
     * Sin `pickupExpiresAt` se da por bueno: el servidor solo pone caducidad
     * cuando la hay, y esconder el código por falta de un dato dejaría a alguien
     * parado en la ventanilla sin nada que enseñar.
     */
    fun codigoVigente(prestamo: PrestamoHerramientaDto, ahora: Instant): Boolean {
        if (prestamo.pickupCode.isNullOrBlank()) return false
        if (prestamo.pickedUpAt != null) return false
        val caduca = instante(prestamo.pickupExpiresAt) ?: return true
        return ahora.isBefore(caduca)
    }

    // ── Kit ──────────────────────────────────────────────────────────────────

    /** Partes de daño que nadie ha dictaminado todavía. */
    fun eventosAbiertos(asignacion: KitAsignacionDto): Int =
        asignacion.events.orEmpty().count { clave(it.resolution) == "PENDING" || it.resolvedAt == null }

    /** Revisión periódica pasada de fecha. Sin revisión programada no hay nada que vencer. */
    fun revisionVencida(asignacion: KitAsignacionDto, hoy: LocalDate): Boolean {
        val dias = diasPara(asignacion.proximaInspeccion, hoy) ?: return false
        return dias < 0L
    }

    /** Lo que traigo encima ahora mismo: asignaciones vivas, sin devolver. */
    fun kitActivo(kit: List<KitAsignacionDto>): List<KitAsignacionDto> =
        kit.filter { it.isActive != false && it.returnedAt == null }

    /** Nombre de la pieza; si el inventario no trae nombre, al menos el modelo. */
    fun tituloPieza(asignacion: KitAsignacionDto): String = tituloPieza(asignacion.inventoryItem)

    fun tituloPieza(item: KitPiezaDto?): String =
        item?.toolName?.trim()?.ifEmpty { null }
            ?: item?.model?.trim()?.ifEmpty { null }
            ?: item?.codigoInterno?.trim()?.ifEmpty { null }
            ?: "Herramienta sin nombre"

    /**
     * Código, modelo y serie, cada uno listo para su renglón y en ese orden.
     *
     * Vacío si no hay nada: la pantalla pone entonces «Sin identificación registrada».
     */
    fun renglonesPieza(asignacion: KitAsignacionDto): List<String> = renglonesPieza(asignacion.inventoryItem)

    /** La serie que ya va dentro del código («ESC-ES-0014» y «ES-0014») no se dice dos veces. */
    private fun serieSinRepetir(serie: String?, codigo: String?): String? =
        serie?.trim()?.takeIf { it.isNotEmpty() && codigo?.contains(it, ignoreCase = true) != true }?.let { "Serie $it" }

    fun renglonesPieza(item: KitPiezaDto?): List<String> = listOfNotNull(
        item?.codigoInterno?.trim()?.ifEmpty { null },
        item?.model?.trim()?.ifEmpty { null },
        serieSinRepetir(item?.serialNumber, item?.codigoInterno),
    )

    /** «MUL-12345 · Makita HP1640 · Serie 4419B» — la misma identificación, dicha de un tirón. */
    fun identificacionPieza(asignacion: KitAsignacionDto): String {
        val partes = renglonesPieza(asignacion)
        return if (partes.isEmpty()) "Sin identificación registrada" else partes.joinToString(" · ")
    }

    /** Lo mismo para un préstamo, que guarda su propia copia de los datos. */
    fun tituloPrestamo(prestamo: PrestamoHerramientaDto): String =
        prestamo.toolName?.trim()?.ifEmpty { null }
            ?: prestamo.model?.trim()?.ifEmpty { null }
            ?: "Herramienta sin nombre"

    /** Modelo y serie del préstamo, cada uno en su renglón. El préstamo no trae código interno. */
    fun renglonesPrestamo(prestamo: PrestamoHerramientaDto): List<String> = listOfNotNull(
        prestamo.model?.trim()?.ifEmpty { null },
        prestamo.serialNumber?.trim()?.ifEmpty { null }?.let { "Serie $it" },
    )

    fun identificacionPrestamo(prestamo: PrestamoHerramientaDto): String {
        val partes = renglonesPrestamo(prestamo)
        return if (partes.isEmpty()) "Sin identificación registrada" else partes.joinToString(" · ")
    }

    // ── Orden y filtros ──────────────────────────────────────────────────────

    /**
     * Primero lo que urge: lo vencido, luego lo abierto por fecha de devolución
     * más cercana, y al final el historial de lo más reciente a lo más viejo.
     *
     * Un préstamo abierto sin fecha de devolución se va detrás de los que sí la
     * tienen: no se puede decir que urja algo que nadie fechó.
     */
    fun ordenarPrestamos(prestamos: List<PrestamoHerramientaDto>, hoy: LocalDate): List<PrestamoHerramientaDto> =
        prestamos.sortedWith(
            compareBy(
                { if (estaVencido(it, hoy)) 0 else if (estaAbierto(it)) 1 else 2 },
                { diasPara(it.expectedReturnDate, hoy) ?: Long.MAX_VALUE },
                { fecha(it.requestDate)?.toEpochDay()?.unaryMinus() ?: 0L },
            ),
        )

    /** El kit se ordena por lo que reclama atención: daño abierto, revisión vencida, y el resto por nombre. */
    fun ordenarKit(kit: List<KitAsignacionDto>, hoy: LocalDate): List<KitAsignacionDto> =
        kit.sortedWith(
            compareBy(
                { if (eventosAbiertos(it) > 0) 0 else 1 },
                { if (revisionVencida(it, hoy)) 0 else 1 },
                { tituloPieza(it).lowercase(Locale.ROOT) },
            ),
        )

    fun filtrarPrestamos(
        prestamos: List<PrestamoHerramientaDto>,
        filtro: FiltroPrestamo,
    ): List<PrestamoHerramientaDto> = when (filtro) {
        FiltroPrestamo.ABIERTOS -> prestamos.filter { estaAbierto(it) }
        FiltroPrestamo.TODOS -> prestamos
    }

    /** Buscar por nombre, modelo o serie, que es como se busca una herramienta a ojo. */
    fun buscarPrestamos(prestamos: List<PrestamoHerramientaDto>, consulta: String): List<PrestamoHerramientaDto> {
        val q = consulta.trim().lowercase(Locale.ROOT)
        if (q.isEmpty()) return prestamos
        return prestamos.filter { prestamo ->
            listOfNotNull(prestamo.toolName, prestamo.model, prestamo.serialNumber, prestamo.reason, prestamo.usuario?.nombre)
                .any { it.lowercase(Locale.ROOT).contains(q) }
        }
    }

    // ── Resúmenes ────────────────────────────────────────────────────────────

    /**
     * «5 abiertos · 1 vencido», o `null` cuando no hay nada abierto que contar. Es LA cuenta de préstamos de la pantalla: sale de la
     * misma lista que el filtro «Abiertos».
     */
    fun resumenPrestamos(prestamos: List<PrestamoHerramientaDto>, hoy: LocalDate): String? {
        val abiertos = prestamos.filter { estaAbierto(it) }
        if (abiertos.isEmpty()) return null
        val vencidos = abiertos.count { estaVencido(it, hoy) }
        val partes = mutableListOf(if (abiertos.size == 1) "1 abierto" else "${abiertos.size} abiertos")
        if (vencidos > 0) partes += if (vencidos == 1) "1 vencido" else "$vencidos vencidos"
        return partes.joinToString(" · ")
    }

    /** «2 préstamos y 1 prórroga»: de qué se compone lo «Por aprobar». */
    fun composicionPorAprobar(prestamos: Int, prorrogas: Int): String = listOfNotNull(
        if (prestamos > 0) (if (prestamos == 1) "1 préstamo" else "$prestamos préstamos") else null,
        if (prorrogas > 0) (if (prorrogas == 1) "1 prórroga" else "$prorrogas prórrogas") else null,
    ).joinToString(" y ")

    /** Lo que el kit reclama: daños sin cerrar y revisiones pasadas de fecha. */
    fun resumenKit(kit: List<KitAsignacionDto>, hoy: LocalDate): String? {
        val activo = kitActivo(kit)
        val conDanio = activo.count { eventosAbiertos(it) > 0 }
        val conRevision = activo.count { revisionVencida(it, hoy) }
        val partes = mutableListOf<String>()
        if (conDanio > 0) partes += if (conDanio == 1) "1 con daño sin cerrar" else "$conDanio con daño sin cerrar"
        if (conRevision > 0) {
            partes += if (conRevision == 1) "1 con revisión vencida" else "$conRevision con revisión vencida"
        }
        return partes.takeIf { it.isNotEmpty() }?.joinToString(" · ")
    }

    // ── Renovación ───────────────────────────────────────────────────────────

    /**
     * Los plazos que se ofrecen al renovar, contados desde la fecha que hoy
     * tiene el préstamo — o desde hoy si ya venció, porque ampliar una fecha
     * pasada dejaría un plazo que nace vencido.
     */
    fun fechasSugeridas(
        prestamo: PrestamoHerramientaDto,
        hoy: LocalDate,
        dias: List<Long> = listOf(7L, 15L, 30L),
    ): List<Pair<String, LocalDate>> {
        val base = fecha(prestamo.expectedReturnDate)?.takeIf { !it.isBefore(hoy) } ?: hoy
        return dias.map { d -> "+$d días" to base.plusDays(d) }
    }

    /**
     * La fecha elegida, en el texto que espera el API.
     *
     * Se manda mediodía UTC a propósito: el servidor hace `new Date(...)` y la
     * guarda tal cual, y con `T00:00:00Z` la misma fecha se leería como el día
     * anterior en cualquier huso al oeste de Greenwich —México incluido—, que es
     * exactamente el bug de «pedí hasta el 30 y me dieron hasta el 29».
     */
    fun fechaParaApi(fecha: LocalDate): String = "${fecha}T12:00:00.000Z"

    // ── Toda la empresa ──────────────────────────────────────────────────────

    /** Qué préstamos de la empresa se enseñan. */
    enum class FiltroEmpresa(val etiqueta: String) {
        ABIERTOS("Abiertos"),
        VENCIDOS("Vencidos"),
        HISTORIAL("Historial"),
    }

    fun filtrarEmpresa(
        prestamos: List<PrestamoHerramientaDto>,
        filtro: FiltroEmpresa,
        hoy: LocalDate,
    ): List<PrestamoHerramientaDto> = when (filtro) {
        FiltroEmpresa.ABIERTOS -> prestamos.filter { estaAbierto(it) }
        FiltroEmpresa.VENCIDOS -> prestamos.filter { estaVencido(it, hoy) }
        FiltroEmpresa.HISTORIAL -> prestamos
    }

    /** Lo que espera a Iván, de lo más viejo a lo más nuevo: lo primero que entró es lo que más espera. */
    fun porAprobar(prestamos: List<PrestamoHerramientaDto>): List<PrestamoHerramientaDto> =
        prestamos.filter { clave(it.status) == "PENDING" }.sortedBy { it.requestDate.orEmpty() }

    /** Sin los que esperan aprobación: quien administra los ve arriba, en «Por aprobar». */
    fun sinPorAprobar(prestamos: List<PrestamoHerramientaDto>): List<PrestamoHerramientaDto> =
        prestamos.filter { clave(it.status) != "PENDING" }

    fun personaDe(prestamo: PrestamoHerramientaDto): String =
        prestamo.usuario?.nombre?.trim()?.ifEmpty { null } ?: "Sin persona registrada"

    /** Lo que Iván hace con un préstamo; `null` si todavía no le toca o ya se cerró. */
    enum class AccionAlmacen(val etiqueta: String) {
        ENTREGAR("Entregar"),
        NUEVO_CODIGO("Generar otro código"),
        RECIBIR("Recibir"),
    }

    /**
     * Con el código de recolección vencido el servidor no deja entregar (`validarPickup`). Lo que sí
     * deja es volver a aprobar, que genera otro. Sin código, un préstamo viejo, se entrega y ya.
     */
    fun accionAlmacen(prestamo: PrestamoHerramientaDto, ahora: Instant): AccionAlmacen? = when (clave(prestamo.status)) {
        "APPROVED" -> if (codigoVencido(prestamo, ahora)) AccionAlmacen.NUEVO_CODIGO else AccionAlmacen.ENTREGAR
        "IN_USE" -> AccionAlmacen.RECIBIR
        else -> null
    }

    fun codigoVencido(prestamo: PrestamoHerramientaDto, ahora: Instant): Boolean {
        if (prestamo.pickupCode.isNullOrBlank()) return false
        val caduca = instante(prestamo.pickupExpiresAt) ?: return false
        return !ahora.isBefore(caduca)
    }

    /** Solo se pide teclear el código a quien lo tiene: uno viejo sin código se entrega sin más. */
    fun pideCodigo(prestamo: PrestamoHerramientaDto): Boolean = !prestamo.pickupCode.isNullOrBlank()

    /** Los renglones que ayudan a decidir un préstamo por aprobar. */
    fun datosDeRevision(prestamo: PrestamoHerramientaDto): List<String> = listOfNotNull(
        renglonesPrestamo(prestamo).takeIf { it.isNotEmpty() }?.joinToString(" · "),
        fechaCorta(prestamo.expectedReturnDate).takeIf { it.isNotEmpty() }?.let { "La regresaría el $it" },
    )

    /** De cuándo a cuándo se corre la fecha de una prórroga. */
    fun datosDeRevision(renovacion: RenovacionPendienteDto): List<String> {
        val antes = fechaCorta(renovacion.previousReturnDate ?: renovacion.toolRequest?.expectedReturnDate)
        val despues = fechaCorta(renovacion.newReturnDate)
        if (despues.isEmpty()) return emptyList()
        return listOf(if (antes.isEmpty()) "Pide hasta el $despues" else "Del $antes al $despues")
    }

    fun nombreRenovacion(renovacion: RenovacionPendienteDto): String =
        renovacion.toolRequest?.let { tituloPrestamo(it) } ?: "Herramienta sin nombre"

    fun quienPideRenovacion(renovacion: RenovacionPendienteDto): String =
        renovacion.toolRequest?.let { personaDe(it) } ?: "Sin persona registrada"

    // ── Inventario ───────────────────────────────────────────────────────────

    fun buscarInventario(piezas: List<KitPiezaDto>, consulta: String): List<KitPiezaDto> {
        val q = consulta.trim().lowercase(Locale.ROOT)
        val ordenadas = piezas.sortedBy { tituloPieza(it).lowercase(Locale.ROOT) }
        if (q.isEmpty()) return ordenadas
        return ordenadas.filter { pieza ->
            listOfNotNull(pieza.toolName, pieza.model, pieza.serialNumber, pieza.codigoInterno, pieza.barcode)
                .any { it.lowercase(Locale.ROOT).contains(q) }
        }
    }

    /**
     * El inventario ya trae `poseedor`; con un servidor viejo se cruza con los préstamos abiertos y los kits.
     * `null` = ninguna de las dos la tiene a nombre de alguien: basta con su chip.
     */
    fun quienLaTrae(
        pieza: KitPiezaDto,
        prestamos: List<PrestamoHerramientaDto>,
        kits: List<KitAsignacionDto>,
        hoy: LocalDate = NxReloj.hoy(),
    ): String? {
        SeguimientoHerramientas.quienLaTrae(pieza.poseedor, hoy)?.let { return it }
        val id = pieza.id
        if (id != null) {
            prestamos.firstOrNull { it.inventoryItemId == id && clave(it.status) == "IN_USE" }?.let {
                return "La trae ${personaDe(it)}"
            }
            prestamos.firstOrNull { it.inventoryItemId == id && clave(it.status) == "APPROVED" }?.let {
                return "Reservada para ${personaDe(it)}"
            }
            kitActivo(kits).firstOrNull { it.inventoryItemId == id }?.user?.nombre?.trim()?.ifEmpty { null }?.let {
                return "En el kit de $it"
            }
        }
        // En almacén pero ya pedida: los días dicen si conviene esperar o buscar otra.
        return pieza.pedidaPara?.trim()?.ifEmpty { null }?.takeIf { pieza.yaPedida == true }?.let { "Pedida: $it" }
    }

    /** En la ficha: «La trae» · «Ana»; «Pedida» · «Pablo, 30 dic»; lo demás, «Está» · «En el kit de Luis». Antes salía «La trae: Pedida: Pablo». */
    fun datoDeQuien(quien: String?): Pair<String, String>? {
        val t = quien?.trim()?.ifEmpty { null } ?: return null
        return when {
            t.startsWith("La trae ") -> "La trae" to t.removePrefix("La trae ")
            t.startsWith("Pedida: ") -> "Pedida" to t.removePrefix("Pedida: ")
            else -> "Está" to t
        }
    }

    /** El chip de una pieza del inventario: en qué anda, sin repetir el nombre de quien la trae. */
    fun chipDePieza(pieza: KitPiezaDto, quien: String?): Pair<String, Tono> = when {
        (pieza.poseedor?.tarde ?: 0) > 0 -> "No ha vuelto" to Tono.PELIGRO
        clave(pieza.status) == "ASSIGNED" -> (if (quien?.startsWith("En el kit") == true) "En kit" else "En préstamo") to Tono.MARCA
        // Libre en el inventario pero ya prometida a alguien (préstamo aprobado, todavía sin recoger).
        clave(pieza.status) == "AVAILABLE" && quien?.startsWith("Reservada") == true -> "Reservada" to Tono.INFO
        // Pedida y sin contestar: si se elige, el servidor la rechaza.
        clave(pieza.status) == "AVAILABLE" && pieza.yaPedida == true -> "Ya la pidieron" to Tono.AVISO
        else -> etiquetaEstadoPieza(pieza.status) to tonoEstadoPieza(pieza.status)
    }

    /** En «Mi kit» todo está asignado: solo se dice el estado cuando es otro (en reparación, dada de baja…). */
    fun estadoPiezaMerecePalabra(status: String?): Boolean = clave(status) != "ASSIGNED"

    // ── Formularios ──────────────────────────────────────────────────────────

    const val MIN_MOTIVO = 5

    fun motivoValido(texto: String): Boolean = texto.trim().length >= MIN_MOTIVO

    /** Las que caben al asignar; pedir es una a la vez, porque cada una se aprueba por separado. */
    const val MAX_AL_ASIGNAR = 20

    private const val MOTIVO_AL_PEDIR = 10

    /** Con actividad el motivo es ese trabajo. Sin ella, quien pide cuenta para qué: es lo que lee quien aprueba. */
    fun pideMotivo(asigna: Boolean, conActividad: Boolean): Boolean = !asigna && !conActividad

    /** Lo que falta de fechas y motivo, después de elegir a quién, qué y para qué trabajo. */
    fun faltaDeUso(sale: LocalDate?, regreso: LocalDate?, pideMotivo: Boolean, motivo: String): String? = when {
        sale == null || regreso == null -> "Elige las fechas."
        regreso.isBefore(sale) -> "Se devuelve después de recogerla."
        pideMotivo && motivo.trim().length < MOTIVO_AL_PEDIR -> "Cuenta qué vas a hacer con ella."
        else -> null
    }

    /** El día en que toca la actividad, o [hoy] si ya pasó o no tiene. */
    fun diaUtil(dia: String?, hoy: LocalDate): LocalDate = diaPactado(dia)?.takeIf { !it.isBefore(hoy) } ?: hoy

    /**
     * El día de la actividad en México (web `lib/dia-pactado.ts`): las 21:43 del 29 llegan como «30T03:43Z» y se proponía el
     * día siguiente. Medianoche UTC exacta es un día suelto y vale como está escrito.
     */
    fun diaPactado(valor: String?): LocalDate? {
        val texto = valor?.trim().orEmpty()
        val instante = runCatching { java.time.OffsetDateTime.parse(texto).toInstant() }.getOrNull() ?: return fecha(texto)
        val utc = instante.atZone(java.time.ZoneOffset.UTC)
        return if (utc.toLocalTime() == java.time.LocalTime.MIDNIGHT) utc.toLocalDate() else instante.atZone(ZONA).toLocalDate()
    }

    /** «Ya la pidieron: 30 dic al 2 ene», para saber si se espera o se busca otra. */
    fun yaPedida(pieza: KitPiezaDto): String =
        "Ya la pidieron" + pieza.pedidaPara?.trim()?.ifEmpty { null }?.let { ": $it" }.orEmpty()

    /** Por qué no se puede elegir una pieza libre; `null` si se puede. */
    fun bloqueoDe(pieza: KitPiezaDto): String? = when {
        pieza.yaPedida == true -> yaPedida(pieza)
        pieza.panoramicPhotoUrl.isNullOrBlank() || pieza.serialPhotoUrl.isNullOrBlank() -> "Sin fotos en inventario"
        else -> null
    }

    fun avisoAsignada(piezas: Int, primera: String, persona: String): String =
        "${if (piezas == 1) "$primera queda apartada" else "$piezas herramientas quedan apartadas"} para $persona. Ya tiene su código para recoger."

    fun quienAsigno(prestamo: PrestamoHerramientaDto): String? = prestamo.asignadoPor?.nombre?.trim()?.ifEmpty { null }

    /** Solo se comprueba lo que se trae, y hasta seis fotos en total. */
    fun sePuedeComprobar(prestamo: PrestamoHerramientaDto): Boolean =
        clave(prestamo.status) == "IN_USE" && fotosDeUso(prestamo).size < EvidenciaPrestamoRules.MAX_FOTOS

    fun fotosDeUso(prestamo: PrestamoHerramientaDto): List<String> = prestamo.comprobacionFotos.orEmpty().filter { it.isNotBlank() }

    /** Qué le falta a «Nueva herramienta». El servidor exige las dos fotos. */
    fun faltaParaAlta(
        nombre: String,
        modelo: String,
        serie: String,
        conPanoramica: Boolean,
        conFotoSerie: Boolean,
    ): String? = when {
        nombre.isBlank() -> "Escribe el nombre."
        modelo.isBlank() -> "Escribe el modelo."
        serie.isBlank() -> "Escribe el número de serie."
        !conPanoramica -> "Falta la foto de la herramienta completa."
        !conFotoSerie -> "Falta la foto del número de serie."
        else -> null
    }

    const val AVISO_PRESTAMO_PEDIDO = "Solicitud enviada. Te avisamos cuando contesten."

    const val AVISO_DANIO = "Daño reportado: almacén lo va a revisar."

    const val AVISO_DANIO_COLA = "Sin conexión: el reporte quedó en la cola y sale solo al volver la señal."

    // ── Vacíos y pie ─────────────────────────────────────────────────────────

    data class Vacio(val titulo: String, val texto: String)

    /** Sin coincidencias o sin nada dado de alta: el servidor no distingue, así que no se afirma ninguna. */
    fun vacioDeBusqueda(consulta: String): Vacio = Vacio(
        titulo = "No salió ninguna herramienta libre",
        texto = "Con «${consulta.trim()}» no encontramos ninguna disponible. Prueba con otra palabra o " +
            "pregunta a quien opera el almacén: él las da de alta, y la que buscas puede estar prestada.",
    )

    fun vacioInventario(perfil: Perfil): Vacio = Vacio(
        titulo = "Todavía no hay herramientas",
        texto = when (perfil) {
            Perfil.ADMINISTRA -> "Da de alta la primera con el botón «+»: nombre, modelo, serie y dos fotos."
            else -> "Almacén las da de alta. En cuanto estén, aquí ves cada pieza y quién la trae."
        },
    )

    fun vacioPrestamosEmpresa(perfil: Perfil, filtro: FiltroEmpresa, total: Int): Vacio = when {
        total == 0 -> Vacio(
            "Todavía no hay préstamos",
            if (perfil == Perfil.ADMINISTRA) {
                "Cuando alguien pida una herramienta te llega aquí, en «Por aprobar». Aprobada, aquí la entregas y la recibes."
            } else {
                "Cuando alguien del equipo pida una herramienta y se la aprueben, aquí ves quién la trae y para cuándo."
            },
        )
        else -> Vacio(
            "Nada en «${filtro.etiqueta.lowercase(Locale.ROOT)}»",
            if (filtro == FiltroEmpresa.VENCIDOS) "Ningún préstamo está pasado de fecha. Al día." else "Ahora mismo nadie trae una herramienta prestada.",
        )
    }

    val VACIO_MIS_PRESTAMOS = Vacio(
        "Todavía no pides herramienta prestada",
        "Pide una, busca la herramienta y di hasta cuándo la ocupas. " +
            "Aquí verás si te la aprueban, su fecha de devolución y su código para recogerla.",
    )
}
