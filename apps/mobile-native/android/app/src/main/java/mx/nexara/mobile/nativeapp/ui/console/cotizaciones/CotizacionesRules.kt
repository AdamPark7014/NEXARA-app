package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionGrupoDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionPartidaDto
import mx.nexara.mobile.nativeapp.data.api.CotizacionResumenDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxFormat
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj

/**
 * Cotizaciones en el teléfono: qué se enseña de cada una y en qué orden.
 *
 * La web tiene una tabla de nueve columnas (folio, cliente, proyecto, segmento,
 * estado, monto, emisión, vigencia y las siglas de quienes intervinieron). En
 * 375 px eso no se lee, así que cada cotización es una tarjeta con la jerarquía
 * que pide el teléfono: **folio y cliente arriba, el monto grande, el estado al
 * lado**, y debajo la única alerta que obliga a hacer algo hoy — que una
 * enviada esté a punto de vencer.
 *
 * El orden es el del servidor (la más reciente primero) y aquí se hace
 * explícito: inventar un orden distinto del de la web dejaría a la misma
 * persona viendo dos listas que no coinciden.
 *
 * Los importes son `Decimal` de Prisma y viajan como número (`listaCore` hace
 * `Number(...)`) o como texto (`detalleCore` reexpone la fila tal cual); todo
 * pasa por [centavos], que se traga las dos formas y devuelve `null` si no
 * entiende — nunca un cero fingido, que en dinero es una mentira cara.
 *
 * Sin Android: se prueba en la JVM (`CotizacionesRulesTest`).
 */
object CotizacionesRules {

    // ── Estado ───────────────────────────────────────────────────────────────

    /** `EstadoCotizacion` del servidor (`apps/api/src/cotizaciones/estado-cotizacion.ts`). */
    enum class Estado(val clave: String, val etiqueta: String) {
        BORRADOR("BORRADOR", "Borrador"),
        ENVIADA("ENVIADA", "Enviada"),
        // Los mismos nombres que la web (`ESTADO_LABEL`): «Ganada» y «Perdida». «Aprobar» queda para el módulo Aprobaciones.
        APROBADA("APROBADA", "Ganada"),
        RECHAZADA("RECHAZADA", "Perdida"),
        VENCIDA("VENCIDA", "Vencida"),
        DESCONOCIDO("", "Sin estado"),
    }

    /**
     * Estado a partir de lo que mande el servidor.
     *
     * Acepta también el enum en inglés de la base (`DRAFT`, `SENT`…): las rutas
     * de Core ya traducen, pero una cotización que llegue por otra vía no puede
     * quedarse sin estado por eso.
     */
    fun estado(valor: String?): Estado {
        val clave = valor?.trim()?.uppercase().orEmpty()
        Estado.entries.firstOrNull { it.clave == clave && it != Estado.DESCONOCIDO }?.let { return it }
        return when (clave) {
            "DRAFT" -> Estado.BORRADOR
            "SENT" -> Estado.ENVIADA
            "APPROVED" -> Estado.APROBADA
            "REJECTED" -> Estado.RECHAZADA
            "EXPIRED" -> Estado.VENCIDA
            else -> Estado.DESCONOCIDO
        }
    }

    fun estadoDe(row: CotizacionResumenDto): Estado = estado(row.estado)

    /**
     * El nombre del estado, el mismo que en la web: «Borrador», «Enviada», «Ganada», «Perdida» (o «Descartada» si nunca salió) y «Vencida».
     * Manda nuestro glosario sobre la etiqueta del servidor (que dice «Aprobada» y «Rechazada»); solo un estado desconocido usa la suya.
     */
    fun etiquetaEstado(row: CotizacionResumenDto): String = etiquetaDe(estadoDe(row), salio = !row.sentAt.isNullOrBlank(), delServidor = row.estadoEtiqueta)

    fun etiquetaEstado(detalle: CotizacionDetalleDto): String =
        etiquetaDe(estado(detalle.estado), salio = !detalle.sentAt.isNullOrBlank(), delServidor = detalle.estadoEtiqueta)

    private fun etiquetaDe(estado: Estado, salio: Boolean, delServidor: String?): String = when {
        estado == Estado.DESCONOCIDO -> delServidor?.trim()?.ifEmpty { null } ?: estado.etiqueta
        estado == Estado.RECHAZADA && !salio -> "Descartada"
        else -> estado.etiqueta
    }

    /** Estos tipos se llaman igual que una sección: a la vista se leerían como otra sección distinta. */
    private val TIPOS_QUE_PARECEN_SECCION = setOf("comercial", "servicio", "servicios", "proyecto", "proyectos")

    /** El tipo («Obra», «Licitación») si no se confunde con la sección; si se confunde, `null`. */
    fun tipoVisible(etiqueta: String?): String? =
        etiqueta?.trim()?.ifEmpty { null }?.takeUnless { it.lowercase(ESPANOL) in TIPOS_QUE_PARECEN_SECCION }

    /** Etiqueta del segmento; el servidor la manda en español (`ETIQUETA_SEGMENTO`). */
    fun etiquetaSegmento(row: CotizacionResumenDto): String? = tipoVisible(
        row.segmentoEtiqueta?.trim()?.ifEmpty { null }
            ?: row.segmento?.trim()?.lowercase(ESPANOL)?.replaceFirstChar { it.uppercase() },
    )

    // ── Filtros ──────────────────────────────────────────────────────────────

    /**
     * Los filtros de arriba, pensados por lo que se hace con cada grupo y no
     * por el nombre del estado:
     *
     * - **Por cerrar**: enviadas. Es el dinero que está en la mesa esperando al
     *   cliente, y lo primero que pregunta dirección.
     * - **Borradores**: lo que falta terminar; solo se termina en la web.
     * - **Ganadas**: lo que ya se ganó (en la web, «Ganada»).
     * - **Perdidas**: rechazadas y vencidas juntas, porque para quien las mira
     *   son lo mismo: no se cobró.
     */
    enum class Filtro(val etiqueta: String) {
        TODAS("Todas"),
        POR_CERRAR("Por cerrar"),
        BORRADORES("Borradores"),
        APROBADAS("Ganadas"),
        PERDIDAS("Perdidas"),
    }

    fun cumple(row: CotizacionResumenDto, filtro: Filtro): Boolean = when (filtro) {
        Filtro.TODAS -> true
        Filtro.POR_CERRAR -> estadoDe(row) == Estado.ENVIADA
        Filtro.BORRADORES -> estadoDe(row) == Estado.BORRADOR
        Filtro.APROBADAS -> estadoDe(row) == Estado.APROBADA
        Filtro.PERDIDAS -> estadoDe(row) == Estado.RECHAZADA || estadoDe(row) == Estado.VENCIDA
    }

    /**
     * Lo que la búsqueda mira: lo mismo que la web (folio, cliente, empresa,
     * proyecto, quien la hizo y quienes intervinieron con nombre y siglas).
     * Buscar «JA» tiene que encontrar la que revisó Juan Aguilar.
     */
    private fun camposBuscables(row: CotizacionResumenDto): List<String> = buildList {
        listOfNotNull(
            row.folio,
            row.clienteNombre,
            row.clienteEmpresa,
            row.projectName,
            row.elaboro?.nombre,
            row.elaboro?.siglas,
        ).forEach { add(it) }
        row.intervinieron.orEmpty().forEach { p ->
            p.nombre?.let { add(it) }
            p.siglas?.let { add(it) }
        }
    }

    // ── Etapas de la ficha (mismas que `etapasDe` de la web, lib/cotizaciones-detalle.ts) ──

    enum class EstadoEtapa(val texto: String) {
        HECHA("hecha"),
        ACTUAL("en curso"),
        PENDIENTE("pendiente"),
        MALA("sin cerrar"),
    }

    data class Etapa(val id: String, val etiqueta: String, val estado: EstadoEtapa)

    /**
     * Borrador › Enviada › Ganada › Proyecto › Facturada, con la que toca marcada. Una perdida, descartada o vencida se queda en tres y la última
     * es la mala. Sale de `estado`, `sentAt` e `hilo` del detalle; un estado que la app no conoce no pinta etapas (no se adivina).
     */
    fun etapas(d: CotizacionDetalleDto): List<Etapa> {
        val e = estado(d.estado)
        if (e == Estado.DESCONOCIDO) return emptyList()
        val salio = !d.sentAt.isNullOrBlank()
        val borrador = Etapa("borrador", "Borrador", if (e == Estado.BORRADOR) EstadoEtapa.ACTUAL else EstadoEtapa.HECHA)
        val enviada = Etapa(
            "enviada",
            "Enviada",
            when {
                e == Estado.ENVIADA -> EstadoEtapa.ACTUAL
                e == Estado.BORRADOR -> EstadoEtapa.PENDIENTE
                salio -> EstadoEtapa.HECHA
                else -> EstadoEtapa.PENDIENTE
            },
        )
        if (e == Estado.RECHAZADA) return listOf(borrador, enviada, Etapa("final", if (salio) "Perdida" else "Descartada", EstadoEtapa.MALA))
        if (e == Estado.VENCIDA) return listOf(borrador, enviada, Etapa("final", "Vencida", EstadoEtapa.MALA))
        val proyecto = d.hilo?.proyecto
        val facturada = d.hilo?.factura?.estado.equals("FACTURADA", ignoreCase = true)
        val etapas = mutableListOf(
            borrador,
            enviada,
            Etapa("ganada", "Ganada", if (e == Estado.APROBADA) EstadoEtapa.HECHA else EstadoEtapa.PENDIENTE),
            Etapa(
                "proyecto",
                "Proyecto",
                when {
                    proyecto == null -> EstadoEtapa.PENDIENTE
                    proyecto.status.equals("COMPLETED", ignoreCase = true) -> EstadoEtapa.HECHA
                    else -> EstadoEtapa.ACTUAL
                },
            ),
            Etapa("factura", "Facturada", if (facturada) EstadoEtapa.HECHA else EstadoEtapa.PENDIENTE),
        )
        // Una sola en curso: la primera que falta, si nadie la marcó ya.
        if (etapas.none { it.estado == EstadoEtapa.ACTUAL }) {
            val i = etapas.indexOfFirst { it.estado == EstadoEtapa.PENDIENTE }
            if (i >= 0) etapas[i] = etapas[i].copy(estado = EstadoEtapa.ACTUAL)
        }
        return etapas
    }

    /**
     * Lo que sobra entre subtotal + impuestos y el total, en centavos (el margen sobre el total con IVA, como `desgloseDeTotal.ajuste` de la web).
     * Null si cuadra, o si el servidor no mandó alguno de los tres importes (no se inventa una diferencia).
     */
    fun ajusteCentavos(d: CotizacionDetalleDto): Long? {
        val subtotal = centavos(d.subtotal) ?: return null
        val total = centavos(d.total) ?: return null
        val impuestos = centavos(d.taxTotal) ?: 0L
        val resto = total - subtotal - impuestos
        return resto.takeIf { Math.abs(it) > 1L }
    }

    /** «Margen 20 %» si el servidor lo mandó; null si no (no se inventa una meta). */
    fun margenTexto(d: CotizacionDetalleDto): String? {
        val n = d.marginPercent?.trim()?.toBigDecimalOrNull() ?: return null
        return "Margen ${n.stripTrailingZeros().toPlainString()} %"
    }

    /** Dónde se aplicó el margen general de la cotización guardada. Sin el campo (API vieja o cotización de antes) o con otra cosa: después del IVA, la forma de siempre. */
    fun modoMargen(d: CotizacionDetalleDto): MargenModo = MargenModo.deApi(d.marginMode)

    /** Un renglón del desglose de importes de la ficha, con su cifra ya escrita. El Total va aparte, destacado. */
    data class RenglonImporte(val etiqueta: String, val valor: String)

    /**
     * Los renglones de importes que van arriba del Total, todos tal como los guardó el servidor:
     * - Después del IVA (o sin `marginMode`): Subtotal · Impuestos · «Margen X %» (lo que sobra para llegar al total; «Ajuste» si no se sabe el porcentaje). Como siempre.
     * - Antes del IVA: Subtotal (con margen X %) · Descuento · Impuestos · IEPS · Retenciones. El margen ya está dentro del subtotal y de los impuestos y la suma
     *   da el total, así que NO hay renglón de margen (sería contarlo dos veces). Descuento, IEPS y Retenciones solo salen si valen algo.
     */
    fun renglonesDeImportes(d: CotizacionDetalleDto): List<RenglonImporte> {
        val impuestos = if (d.conIva == false) "Sin IVA (sin factura)" else pesos(d.taxTotal)
        if (modoMargen(d) == MargenModo.ANTES_IVA) {
            val pct = d.marginPercent?.trim()?.toBigDecimalOrNull()?.takeIf { it.signum() != 0 }?.stripTrailingZeros()?.toPlainString()
            val descuento = centavos(d.discountTotal)?.takeIf { it > 0L }
            val ieps = centavos(d.iepsTotal)?.takeIf { it != 0L }
            val retenciones = centavos(d.retentionTotal)?.takeIf { it != 0L }
            return listOfNotNull(
                RenglonImporte(if (pct != null) "Subtotal (con margen $pct %)" else "Subtotal", pesos(d.subtotal)),
                descuento?.let { RenglonImporte("Descuento", Dinero.pesos(-it)) },
                RenglonImporte("Impuestos", impuestos),
                ieps?.let { RenglonImporte("IEPS", Dinero.pesos(it)) },
                retenciones?.let { RenglonImporte("Retenciones", Dinero.pesos(-it)) },
            )
        }
        return listOfNotNull(
            RenglonImporte("Subtotal", pesos(d.subtotal)),
            RenglonImporte("Impuestos", impuestos),
            // Lo que sobra entre subtotal + IVA y el total: sin esta fila las cuentas no cuadraban a la vista.
            ajusteCentavos(d)?.let { RenglonImporte(margenTexto(d) ?: "Ajuste", Dinero.pesos(it)) },
        )
    }

    /** «Facturada · A-8» o «Factura en borrador»; null mientras no hay factura. */
    fun facturaTexto(d: CotizacionDetalleDto): String? {
        val f = d.hilo?.factura ?: return null
        return when (f.estado?.trim()?.uppercase()) {
            "FACTURADA" -> "Facturada" + (f.folio?.trim()?.takeIf { it.isNotEmpty() }?.let { " · $it" } ?: "")
            "BORRADOR" -> "Factura en borrador"
            else -> null
        }
    }

    /** Solo con factura emitida: «Cobrada», «Cobro parcial» o «Pendiente de cobro». */
    fun cobroTexto(d: CotizacionDetalleDto): String? {
        if (!d.hilo?.factura?.estado.equals("FACTURADA", ignoreCase = true)) return null
        return when (d.hilo?.cobro?.estado?.trim()?.uppercase()) {
            "PAGADA" -> "Cobrada"
            "PARCIAL" -> "Cobro parcial"
            "PENDIENTE" -> "Pendiente de cobro"
            else -> null
        }
    }

    fun coincide(row: CotizacionResumenDto, consulta: String): Boolean {
        val q = consulta.trim().lowercase(ESPANOL)
        if (q.isEmpty()) return true
        return camposBuscables(row).any { it.lowercase(ESPANOL).contains(q) }
    }

    /**
     * El orden de la web: la más reciente primero.
     *
     * `createdAt` es ISO y se compara como texto, que para ese formato ordena
     * igual que como fecha. Las que no traen fecha caen al final por `id`
     * descendente, que es el mismo criterio con otro nombre.
     */
    fun ordenar(cotizaciones: List<CotizacionResumenDto>): List<CotizacionResumenDto> =
        cotizaciones.sortedWith(
            compareByDescending<CotizacionResumenDto> { it.createdAt.orEmpty() }
                .thenByDescending { it.id ?: 0L },
        )

    /** Filtro + búsqueda, ya ordenado: lo que se pinta. */
    fun aplicar(
        cotizaciones: List<CotizacionResumenDto>,
        filtro: Filtro,
        consulta: String,
    ): List<CotizacionResumenDto> =
        ordenar(cotizaciones.filter { cumple(it, filtro) && coincide(it, consulta) })

    /** Cuántas hay en cada filtro, para el número de la pastilla. */
    fun conteos(cotizaciones: List<CotizacionResumenDto>): Map<Filtro, Int> =
        Filtro.entries.associateWith { filtro -> cotizaciones.count { cumple(it, filtro) } }

    // ── Dinero ───────────────────────────────────────────────────────────────

    /**
     * Importe del API → centavos. `null` si no es un número.
     *
     * Se redondea a centavo con `HALF_UP`, la misma regla que el servidor
     * (`Math.round(n * 100)`), para que los dos lados digan la misma cifra.
     */
    fun centavos(valor: String?): Long? {
        val texto = valor?.trim()?.takeIf { it.isNotEmpty() && it != "null" } ?: return null
        val decimal = runCatching { BigDecimal(texto) }.getOrNull()
            ?: texto.toDoubleOrNull()?.let { BigDecimal.valueOf(it) }
            ?: return null
        return runCatching {
            decimal.movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact()
        }.getOrNull()
    }

    /**
     * Importe listo para leer: `"$1,234.56"`, o `"—"` si no hay cifra.
     *
     * Usa [Dinero], el mismo formateador de pesos que Viáticos: dos maneras de
     * escribir un peso en la misma app son dos maneras de dudar de la cifra.
     */
    fun pesos(valor: String?): String = centavos(valor)?.let { Dinero.pesos(it) } ?: "—"

    /** Monto de la cotización, con la moneda cuando no es el peso mexicano. */
    fun montoTexto(row: CotizacionResumenDto): String {
        val monto = pesos(row.total)
        val moneda = row.currency?.trim()?.uppercase(ESPANOL)
        return if (monto != "—" && !moneda.isNullOrEmpty() && moneda != "MXN") "$monto $moneda" else monto
    }

    /**
     * El monto con su moneda siempre que el servidor la diga («$14,500.50 MXN»): en una cotización el
     * importe sin moneda es ambiguo. Sin moneda en el dato, solo la cifra. El API (`GET cotizaciones/core`,
     * `listaCore`) no dice si `total` lleva IVA, así que no se escribe «+ IVA» hasta que lo mande.
     */
    fun montoConMoneda(row: CotizacionResumenDto): String {
        val monto = pesos(row.total)
        val moneda = row.currency?.trim()?.uppercase(ESPANOL)
        return if (monto != "—" && !moneda.isNullOrEmpty()) "$monto $moneda" else monto
    }

    /**
     * Las dos cifras de arriba: lo que está en la mesa y lo que ya se ganó.
     *
     * Es la primera pregunta de quien abre esta pantalla, y la web la contesta
     * con una tira de cuatro números. En el teléfono caben dos, así que van las
     * dos que mueven a hacer algo: llamar al cliente que no ha contestado, y
     * saber cuánto se cerró. Las cotizaciones sin importe legible no suman —
     * antes una cifra corta que una inflada con ceros fingidos. Los importes son en pesos; lo de otra
     * moneda va aparte en [otras], porque sumar dólares y pesos inventa un número (igual que `montosPorMoneda` del API).
     */
    data class Cifras(
        val porCerrarCentavos: Long,
        val porCerrar: Int,
        val aprobadoCentavos: Long,
        /** Las ganadas (estado `APROBADA` del servidor). */
        val aprobadas: Int,
        val otras: List<OtraMoneda> = emptyList(),
    )

    data class OtraMoneda(val moneda: String, val porCerrarCentavos: Long, val aprobadoCentavos: Long)

    private fun monedaDe(row: CotizacionResumenDto): String = row.currency?.trim()?.uppercase(ESPANOL)?.ifEmpty { null } ?: "MXN"

    private fun sumaEn(moneda: String, filas: List<CotizacionResumenDto>): Long =
        filas.filter { monedaDe(it) == moneda }.sumOf { centavos(it.total) ?: 0L }

    fun cifras(cotizaciones: List<CotizacionResumenDto>): Cifras {
        val enviadas = cotizaciones.filter { estadoDe(it) == Estado.ENVIADA }
        val aprobadas = cotizaciones.filter { estadoDe(it) == Estado.APROBADA }
        return Cifras(
            porCerrarCentavos = sumaEn("MXN", enviadas),
            porCerrar = enviadas.size,
            aprobadoCentavos = sumaEn("MXN", aprobadas),
            aprobadas = aprobadas.size,
            otras = (enviadas + aprobadas).map(::monedaDe).distinct().filter { it != "MXN" }.sorted()
                .map { OtraMoneda(it, sumaEn(it, enviadas), sumaEn(it, aprobadas)) },
        )
    }

    // ── Secciones por semana (dirección v2) ──────────────────────────────────

    /**
     * En qué sección vive una cotización (Adam, 30-12-2026): el módulo las trae todas, divididas; cada sala, solo las
     * suyas. La decide el servidor (`seccion-cotizacion.ts`); el nombre es el valor que viaja.
     */
    enum class Area(val etiqueta: String) {
        SIN_DESTINO("Sin sección"),
        PROYECTO("Proyectos"),
        SERVICIO("Servicios"),
        OPERATIVO("Comercial"),
        ;

        companion object {
            /** Las que se pueden elegir: «Sin sección» es la falta de todas. */
            val ELEGIBLES = entries - SIN_DESTINO

            fun de(valor: String?): Area = entries.firstOrNull { it.name == valor?.trim()?.uppercase() } ?: SIN_DESTINO
        }
    }

    /** Las de una sección; `null` = todas. */
    fun deArea(filas: List<CotizacionResumenDto>, area: Area?): List<CotizacionResumenDto> =
        if (area == null) filas else filas.filter { Area.de(it.seccion) == area }

    fun conteosPorArea(filas: List<CotizacionResumenDto>): Map<Area, Int> = filas.groupingBy { Area.de(it.seccion) }.eachCount()

    /** Divididas por sección, en el orden de [Area] y sin las vacías. */
    fun porArea(filas: List<CotizacionResumenDto>): List<Pair<Area, List<CotizacionResumenDto>>> {
        val grupos = filas.groupBy { Area.de(it.seccion) }
        return Area.entries.mapNotNull { a -> grupos[a]?.let { a to it } }
    }

    fun avisoDeArea(area: Area): String = "Ahora es de ${area.etiqueta}."

    enum class Seccion(val titulo: String) { ESTA_SEMANA("Esta semana"), ANTES("Antes") }

    /**
     * «Esta semana» (de lunes a hoy, en México) o «Antes». Se usa la fecha que dice en qué va: cuándo salió
     * si ya se envió; cuándo se creó si sigue en borrador. Sin fecha legible cae en «Antes».
     */
    fun seccionDe(row: CotizacionResumenDto, hoy: LocalDate = NxFormat.hoyMexico()): Seccion {
        val dia = (if (estadoDe(row) == Estado.BORRADOR) fecha(row.createdAt) else fecha(row.sentAt) ?: fecha(row.createdAt))
            ?: return Seccion.ANTES
        val lunes = hoy.minusDays((hoy.dayOfWeek.value - 1).toLong())
        return if (!dia.isBefore(lunes)) Seccion.ESTA_SEMANA else Seccion.ANTES
    }

    /** Las secciones en orden, sin las vacías; dentro de cada una se respeta el orden recibido. */
    fun porSemana(filas: List<CotizacionResumenDto>, hoy: LocalDate = NxFormat.hoyMexico()): List<Pair<Seccion, List<CotizacionResumenDto>>> {
        val g = filas.groupBy { seccionDe(it, hoy) }
        return Seccion.entries.mapNotNull { sec -> g[sec]?.takeIf { it.isNotEmpty() }?.let { sec to it } }
    }

    /** El monto SIN moneda: «MXN» se dice una vez arriba de la lista, no en cada fila. Otra moneda sí se nombra. */
    fun montoDeFila(row: CotizacionResumenDto): String = montoTexto(row)

    /** ¿Todas están en pesos? Entonces la lista dice «Montos en MXN» una sola vez. */
    fun todasEnPesos(filas: List<CotizacionResumenDto>): Boolean =
        filas.all { f -> f.currency?.trim()?.uppercase(ESPANOL).let { it.isNullOrEmpty() || it == "MXN" } }

    // ── Textos de la tarjeta ─────────────────────────────────────────────────

    /**
     * A quién se le cotizó. La empresa manda sobre el contacto: en una lista se
     * busca «Bachoco», no «Ing. Pérez». Cada uno va en su renglón.
     */
    fun clienteTexto(row: CotizacionResumenDto): String {
        val empresa = row.clienteEmpresa?.trim()?.ifEmpty { null }
        val persona = row.clienteNombre?.trim()?.ifEmpty { null }
        return when {
            empresa != null && persona != null && !empresa.equals(persona, ignoreCase = true) ->
                "$empresa\n$persona"
            empresa != null -> empresa
            persona != null -> persona
            else -> "Sin cliente"
        }
    }

    /** El título de la fila: la empresa y, si no hay, el contacto (que está en el detalle). */
    fun clientePrincipal(row: CotizacionResumenDto): String =
        row.clienteEmpresa?.trim()?.ifEmpty { null } ?: row.clienteNombre?.trim()?.ifEmpty { null } ?: "Sin cliente"

    /** Proyecto y segmento en una línea: «Alumbrado perimetral LED · Licitación»; `null` si no hay. */
    fun conceptoTexto(row: CotizacionResumenDto): String? =
        listOfNotNull(row.projectName?.trim()?.ifEmpty { null }, etiquetaSegmento(row)).joinToString(" · ").ifEmpty { null }

    /** Proyecto y segmento, cada uno en su renglón; ninguno es obligatorio. */
    fun contextoTexto(row: CotizacionResumenDto): String? {
        val partes = listOfNotNull(
            row.projectName?.trim()?.ifEmpty { null },
            etiquetaSegmento(row),
        )
        return partes.joinToString("\n").ifEmpty { null }
    }

    /**
     * Siglas de quienes intervinieron, sin repetir y en orden.
     *
     * Si nadie quedó registrado se enseñan las de quien la hizo: el folio ya
     * lleva su nomenclatura, así que decir «nadie» sería falso.
     */
    fun siglas(row: CotizacionResumenDto): List<String> {
        val registradas = row.intervinieron.orEmpty()
            .mapNotNull { it.siglas?.trim()?.ifEmpty { null } }
            .distinct()
        if (registradas.isNotEmpty()) return registradas
        return listOfNotNull(row.elaboro?.siglas?.trim()?.ifEmpty { null })
    }

    /** «Elaboró Ana López» y, debajo, «revisión 2» si no es la primera. */
    fun autoriaTexto(row: CotizacionResumenDto): String? {
        val quien = row.elaboro?.nombre?.trim()?.ifEmpty { null }
        val revision = row.revision ?: 1
        val partes = listOfNotNull(
            quien?.let { "Elaboró $it" },
            if (revision > 1) "revisión $revision" else null,
        )
        return partes.joinToString("\n").ifEmpty { null }
    }

    // ── Vigencia ─────────────────────────────────────────────────────────────

    /** Días que faltan para que venza; negativo si ya pasó. `null` sin fecha. */
    fun diasParaVencer(validUntil: String?, hoy: LocalDate = NxReloj.hoy()): Long? {
        val fecha = fecha(validUntil) ?: return null
        return java.time.temporal.ChronoUnit.DAYS.between(hoy, fecha)
    }

    /**
     * La única alerta de la lista: una **enviada** a punto de vencer, o ya
     * vencida sin que nadie la haya marcado.
     *
     * Solo se avisa de las enviadas: la vigencia de un borrador no significa
     * nada (no ha salido), y la de una aprobada tampoco (ya se cerró).
     */
    fun vigenciaTexto(row: CotizacionResumenDto, hoy: LocalDate = NxReloj.hoy()): String? {
        if (estadoDe(row) != Estado.ENVIADA) return null
        val dias = diasParaVencer(row.validUntil, hoy) ?: return null
        return when {
            dias < -1L -> "Venció hace ${-dias} días"
            dias == -1L -> "Venció ayer"
            dias == 0L -> "Vence hoy"
            dias == 1L -> "Vence mañana"
            dias <= AVISO_VIGENCIA_DIAS -> "Vence en $dias días"
            else -> null
        }
    }

    /** ¿Ese aviso de vigencia es ya un problema (venció o vence hoy)? */
    fun vigenciaVencida(row: CotizacionResumenDto, hoy: LocalDate = NxReloj.hoy()): Boolean {
        if (estadoDe(row) != Estado.ENVIADA) return false
        val dias = diasParaVencer(row.validUntil, hoy) ?: return false
        return dias <= 0L
    }

    /** ¿Faltan 3 días o menos? Solo entonces el aviso va en ámbar; con más tiempo es información, no urgencia. */
    fun vigenciaUrgente(row: CotizacionResumenDto, hoy: LocalDate = NxReloj.hoy()): Boolean {
        if (estadoDe(row) != Estado.ENVIADA) return false
        val dias = diasParaVencer(row.validUntil, hoy) ?: return false
        return dias <= 3L
    }

    /** A partir de cuántos días antes se avisa de una vigencia que se acaba. */
    const val AVISO_VIGENCIA_DIAS = 7L

    // ── Fechas ───────────────────────────────────────────────────────────────

    /**
     * Fecha del API (`2026-09-25` o con hora) como `LocalDate`.
     *
     * Se corta a los diez primeros caracteres a propósito: emisión y vigencia
     * se guardan a medianoche UTC y convertirlas a la hora de México las
     * retrasaba un día — «2026-09-18» se leía 17 de septiembre.
     */
    fun fecha(iso: String?): LocalDate? {
        val texto = iso?.trim()?.takeIf { it.length >= 10 } ?: return null
        return runCatching {
            LocalDate.parse(texto.substring(0, 10), DateTimeFormatter.ISO_LOCAL_DATE)
        }.getOrNull()
    }

    /** «25 sep» · `null` si no se puede leer: antes ninguna fecha que una inventada. */
    fun fechaCorta(iso: String?, hoy: LocalDate = NxFormat.hoyMexico()): String? =
        fecha(iso)?.let { NxFormat.fechaCorta(it, hoy) }

    /** «25 sep 2026» — para el detalle, donde el año sí importa. */
    fun fechaLarga(iso: String?): String? = fecha(iso)?.format(FORMATO_LARGO)

    /**
     * La fecha que corresponde al estado: cuándo salió si ya se envió, cuándo
     * se creó si sigue en borrador. Enseñar «creada» en una enviada esconde el
     * dato que importa, que es desde cuándo el cliente la tiene.
     */
    fun fechaTexto(row: CotizacionResumenDto): String? =
        if (estadoDe(row) == Estado.BORRADOR) {
            fechaCorta(row.createdAt)?.let { "Creada $it" }
        } else {
            fechaCorta(row.sentAt)?.let { "Enviada $it" }
                ?: fechaCorta(row.createdAt)?.let { "Creada $it" }
        }

    // ── Detalle ──────────────────────────────────────────────────────────────

    /** Etiqueta del grupo; el servidor ya la manda en español (`ETIQUETA_GRUPO`). */
    fun etiquetaGrupo(grupo: CotizacionGrupoDto): String =
        grupo.etiqueta?.trim()?.ifEmpty { null } ?: when (grupo.grupo?.trim()?.uppercase()) {
            "EQUIPOS" -> "Equipos"
            "MATERIALES" -> "Materiales"
            "MANO_DE_OBRA" -> "Mano de obra"
            else -> "Otros conceptos"
        }

    /**
     * Grupos con partidas, en el orden en que llegan.
     *
     * El servidor ya los manda ordenados (Equipos → Materiales → Mano de obra)
     * y sin los vacíos; aquí solo se descartan los que llegaran sin partidas,
     * para no pintar una cabecera que no abre nada.
     */
    fun gruposConPartidas(detalle: CotizacionDetalleDto): List<CotizacionGrupoDto> =
        detalle.grupos.orEmpty().filter { !it.partidas.isNullOrEmpty() }

    fun totalPartidas(detalle: CotizacionDetalleDto): Int =
        gruposConPartidas(detalle).sumOf { it.partidas.orEmpty().size }

    /** Nombre de la partida; si no hay, la categoría, y si tampoco, algo honesto. */
    fun partidaTitulo(partida: CotizacionPartidaDto): String =
        partida.name?.trim()?.ifEmpty { null }
            ?: partida.category?.trim()?.ifEmpty { null }
            ?: "Concepto sin nombre"

    /**
     * «3 pza × $1,200.00» — cantidad, unidad y precio unitario en una línea.
     *
     * Si falta el precio se enseña solo la cantidad; si falta todo, `null`: una
     * línea vacía ocupa el mismo sitio que una que dice algo.
     */
    fun partidaCantidadTexto(partida: CotizacionPartidaDto): String? {
        val cantidad = numeroTexto(partida.qty)
        val unidad = partida.unit?.trim()?.ifEmpty { null }?.let { unidadConCantidad(cantidad, it) }
        val precio = centavos(partida.unitPrice)?.let { Dinero.pesos(it) }
        val izquierda = listOfNotNull(cantidad, unidad).joinToString(" ").ifEmpty { null }
        return when {
            izquierda != null && precio != null -> "$izquierda × $precio"
            izquierda != null -> izquierda
            precio != null -> precio
            else -> null
        }
    }

    private val PLURALES = mapOf(
        "pieza" to "Piezas", "servicio" to "Servicios", "lote" to "Lotes", "metro" to "Metros", "caja" to "Cajas", "rollo" to "Rollos",
        "hora" to "Horas", "jornada" to "Jornadas", "bobina" to "Bobinas", "paquete" to "Paquetes", "licencia" to "Licencias", "kit" to "Kits",
    )

    /** «12 Piezas», «1 Pieza»: la unidad en plural cuando hay más de una (solo las palabras completas conocidas; «pza» o «m» no cambian). */
    fun unidadConCantidad(cantidad: String?, unidad: String): String {
        val n = cantidad?.toBigDecimalOrNull() ?: return unidad
        if (n.compareTo(java.math.BigDecimal.ONE) == 0) return unidad
        val plural = PLURALES[unidad.lowercase()] ?: return unidad
        return if (unidad.first().isUpperCase()) plural else plural.lowercase()
    }

    /**
     * Qué trae el importe de cada partida: el servidor lo guarda con sus impuestos y sin el margen general. Sin decirlo,
     * «4 pza × $1,890.00» con importe $8,769.60 y un subtotal distinto parecían una suma mal hecha.
     */
    fun notaDeImportes(d: CotizacionDetalleDto): String? {
        val conIva = d.conIva != false && (centavos(d.taxTotal) ?: 0L) != 0L
        val conMargen = (d.marginPercent?.trim()?.toBigDecimalOrNull()?.signum() ?: 0) != 0
        return when {
            conIva && conMargen -> "Cada importe lleva IVA; el margen se suma en el total."
            conIva -> "Cada importe lleva IVA."
            conMargen -> "El margen se suma en el total, no en cada importe."
            else -> null
        }
    }

    /** Importe de la partida, o `"—"` cuando el servidor no lo mandó. */
    fun partidaImporteTexto(partida: CotizacionPartidaDto): String = pesos(partida.lineTotal)

    /**
     * Un número del API sin decimales de adorno: `"3"`, `"2.5"`, `null`.
     *
     * Se conserva el punto solo cuando aporta: «3.00 pza» se lee peor que
     * «3 pza», y en una lista de veinte partidas ese ruido es la diferencia
     * entre barrerla de un vistazo y no barrerla.
     */
    fun numeroTexto(valor: String?): String? {
        val texto = valor?.trim()?.takeIf { it.isNotEmpty() && it != "null" } ?: return null
        val decimal = runCatching { BigDecimal(texto) }.getOrNull()
            ?: texto.toDoubleOrNull()?.let { BigDecimal.valueOf(it) }
            ?: return null
        val limpio = decimal.stripTrailingZeros()
        return if (limpio.scale() <= 0) limpio.toBigInteger().toString() else limpio.toPlainString()
    }

    /** A quién se le pasó por dentro y con qué nota; `null` si no se pasó a nadie. */
    fun asignacionTexto(detalle: CotizacionDetalleDto): String? {
        val quien = detalle.asignadoA?.nombre?.trim()?.ifEmpty { null } ?: return null
        val dePor = detalle.asignadoPor?.nombre?.trim()?.ifEmpty { null }
        return if (dePor != null) "En manos de $quien · se la pasó $dePor" else "En manos de $quien"
    }

    /** Por qué se perdió y quién la marcó así; `null` si no está perdida. («Rechazar» es de Aprobaciones; una cotización se gana o se pierde.) */
    fun rechazoTexto(detalle: CotizacionDetalleDto): String? {
        if (estado(detalle.estado) != Estado.RECHAZADA) return null
        val motivo = detalle.rejectedReason?.trim()?.ifEmpty { null }
        val quien = detalle.rejectedByName?.trim()?.ifEmpty { null }
        return when {
            motivo != null && quien != null -> "$quien la marcó como perdida: $motivo"
            motivo != null -> "Motivo: $motivo"
            quien != null -> "$quien la marcó como perdida, sin motivo registrado."
            else -> "Perdida sin motivo registrado."
        }
    }

    /** Nombre del archivo con el que se guarda el PDF en el teléfono. */
    fun nombreArchivoPdf(id: Long, folio: String?, interno: Boolean = false): String {
        val base = folio?.trim()?.ifEmpty { null } ?: "cotizacion-$id"
        val limpio = base.replace(Regex("[^A-Za-z0-9._-]"), "-").trim('-').ifEmpty { "cotizacion-$id" }
        val nombre = if (interno) "$limpio-interno" else limpio
        return "$nombre.pdf"
    }

    /** Título del visor del PDF: el folio, o «Cotización» si todavía no tiene. */
    fun tituloPdf(folio: String?, interno: Boolean = false): String {
        val base = folio?.trim()?.ifEmpty { null } ?: "Cotización"
        return if (interno) "$base · interno" else base
    }

    /** Qué hace y qué no hace esta pantalla: desde el teléfono se crea, se afina, se manda y se le da seguimiento. */
    fun limite(): String =
        "Aquí creas borradores, consultas, los mandas al cliente y marcas las ganadas y las perdidas."

    /** La empresa todavía no tiene cotizaciones: se dice qué sigue, con el camino a la vista. */
    fun vacioSinRegistros(esDireccion: Boolean): String =
        if (esDireccion) {
            "Todavía no hay ninguna cotización en esta empresa. Crea la primera con «Nueva»; cuando alguien más arme una, aquí la revisas y le das seguimiento."
        } else {
            "Todavía no hay ninguna cotización en esta empresa. Crea la primera con «Nueva»: eliges el cliente, agregas las partidas y queda en borrador."
        }

    // ── Acciones ─────────────────────────────────────────────────────────────

    /** `MEDIOS_ENVIO` del servidor, con las palabras de la web. */
    enum class MedioEnvio(val clave: String, val etiqueta: String) {
        WHATSAPP("WHATSAPP", "WhatsApp"),
        CORREO_EXTERNO("CORREO_EXTERNO", "Correo fuera de Core"),
        EN_PERSONA("EN_PERSONA", "En persona"),
        OTRO("OTRO", "Otro"),
    }

    /** Lo que se puede hacer con una cotización. Solo hay una a la vez: depende del estado. */
    enum class Accion { MARCAR_ENVIADA, GANAR }

    /** Lo mismo que exige `validarParaEnviar`. La web lo dice igual (`faltaParaEnviar`). */
    fun faltasParaEnviar(d: CotizacionDetalleDto): List<String> = listOfNotNull(
        "al menos una partida".takeIf { totalPartidas(d) == 0 },
        "elegir o crear el cliente".takeIf { d.salesClientId == null },
    )

    /**
     * Lo que la API no permite en ese estado no se ofrece (`estado-cotizacion.ts`): sale desde borrador,
     * se gana una enviada, y la marca quien la lleva, igual que en la web. Lo demás va en `CotizacionSeguimientoRules`.
     */
    fun accion(d: CotizacionDetalleDto): Accion? = when (estado(d.estado)) {
        Estado.BORRADOR -> Accion.MARCAR_ENVIADA.takeIf { faltasParaEnviar(d).isEmpty() }
        Estado.ENVIADA -> Accion.GANAR
        else -> null
    }

    /** Sale por correo un borrador completo o, otra vez, una que ya se envió. */
    fun puedeIrPorCorreo(d: CotizacionDetalleDto): Boolean =
        estado(d.estado).let { it == Estado.BORRADOR || it == Estado.ENVIADA } && faltasParaEnviar(d).isEmpty()

    /** Un borrador al que le falta algo: en vez de un botón que fallaría, se dice qué. */
    fun avisoFaltas(d: CotizacionDetalleDto): String? {
        if (estado(d.estado) != Estado.BORRADOR) return null
        val faltas = faltasParaEnviar(d)
        if (faltas.isEmpty()) return null
        return "Para marcarla como enviada falta ${faltas.joinToString(" y ")}: ${if (d.margenReservado == true) "lo completa quien la lleva" else "tócala en «Editar»"}."
    }

    fun confirmacionGanar(d: CotizacionDetalleDto): String {
        val cliente = d.clientCompany?.trim()?.ifEmpty { null } ?: d.clientName?.trim()?.ifEmpty { null } ?: "el cliente"
        return "Vas a marcar ${d.folio?.trim()?.ifEmpty { null } ?: "esta cotización"} por ${pesos(d.total)} de $cliente como ganada y se crea su proyecto. " +
            "Ya no se reabre."
    }

    const val AVISO_CORREO = "Correo enviado al cliente: arranca su seguimiento."

    const val AVISO_ENVIADA = "Marcada como enviada: arranca su seguimiento."

    /** Ganarla y crear su proyecto son dos pasos: si solo falló el segundo, se dice. */
    fun avisoDeGanada(errorProyecto: String?): String =
        errorProyecto?.trim()?.ifEmpty { null }?.let { "Cotización ganada, pero el proyecto no se pudo crear: $it" }
            ?: "Cotización ganada. Se creó su proyecto."

    /** Cómo aceptó el cliente (`MEDIOS_ACEPTACION` del servidor), con las palabras de la web. */
    enum class MedioAceptacion(val clave: String, val etiqueta: String) {
        FIRMA("FIRMA", "Firmó el enlace"),
        WHATSAPP("WHATSAPP", "Por WhatsApp"),
        CORREO("CORREO", "Por correo"),
        EN_PERSONA("EN_PERSONA", "En persona"),
    }

    private val ESPANOL = Locale.forLanguageTag("es-MX")
    private val FORMATO_CORTO = NxFormat.patron("d MMM")
    private val FORMATO_LARGO = NxFormat.patron("d MMM yyyy")
}
