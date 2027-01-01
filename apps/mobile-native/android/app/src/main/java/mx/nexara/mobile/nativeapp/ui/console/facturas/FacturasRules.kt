package mx.nexara.mobile.nativeapp.ui.console.facturas

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.FacturaBody
import mx.nexara.mobile.nativeapp.data.api.FacturaConceptoBody
import mx.nexara.mobile.nativeapp.data.api.FacturaConceptoDto
import mx.nexara.mobile.nativeapp.data.api.FacturaDto
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoDto
import mx.nexara.mobile.nativeapp.data.api.FacturaPagoRespuestaDto
import mx.nexara.mobile.nativeapp.data.api.FacturasConexionDto
import mx.nexara.mobile.nativeapp.data.api.FacturasResumenDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.Dinero
import mx.nexara.mobile.nativeapp.ui.enterprise.NxReloj
import mx.nexara.mobile.nativeapp.ui.enterprise.NxTone

/** Lo que se lee y lo que se puede hacer con una factura. Mismos textos que la web (`erp/invoicing`); los saldos y estados los da la API. */
object FacturasRules {

    // ── Lectura ────────────────────────────────────────────────────────────

    fun centavos(monto: String?): Long = Dinero.deApi(monto?.trim()?.toDoubleOrNull())

    fun pesos(monto: String?): String = Dinero.pesos(centavos(monto))

    /** Todo lo que se debe ya venció: «Vencido» y «Por cobrar» serían la misma cifra dos veces. */
    fun todoVencido(r: FacturasResumenDto): Boolean = centavos(r.vencido) > 0 && centavos(r.vencido) == centavos(r.porCobrar)

    /** El importe de la factura; si no es en pesos, dice en qué moneda va («$1,200.00 USD»). */
    fun importe(f: FacturaDto): String {
        val moneda = f.currency?.trim()?.uppercase().orEmpty()
        return pesos(f.totalAmount) + if (moneda.isEmpty() || moneda == "MXN") "" else " $moneda"
    }

    fun esIngreso(f: FacturaDto): Boolean = f.type == "ACCOUNTS_RECEIVABLE" || f.type == "INCOME"

    fun esNota(f: FacturaDto): Boolean = f.esNotaCredito == true

    fun cancelada(f: FacturaDto): Boolean = f.isCancelled == true || f.status == "CANCELLED"

    fun timbrada(f: FacturaDto): Boolean = !f.cfdiUuid.isNullOrBlank()

    fun cancelacionEnEspera(f: FacturaDto): Boolean = !cancelada(f) && !f.cancelRequestedAt.isNullOrBlank()

    fun saldo(f: FacturaDto): Long = (centavos(f.totalAmount) - centavos(f.paidAmount)).coerceAtLeast(0L)

    fun quien(f: FacturaDto): String =
        (if (esIngreso(f)) f.receptorName ?: f.emisorName else f.emisorName ?: f.receptorName)?.trim()?.ifEmpty { null } ?: "Sin nombre"

    fun folio(f: FacturaDto): String = f.invoiceNumber?.trim()?.ifEmpty { null } ?: "Factura ${f.id ?: ""}".trim()

    fun tipo(f: FacturaDto): String = when {
        !esIngreso(f) -> "Egreso"
        esNota(f) -> "Nota de crédito"
        else -> "Ingreso"
    }

    /** Lo primero que se busca en una factura: cómo está ante el SAT. */
    fun estadoFiscal(f: FacturaDto): Pair<String, NxTone> = when {
        cancelada(f) -> "Cancelada" to NxTone.Danger
        !timbrada(f) -> "Sin timbrar" to NxTone.Warning
        cancelacionEnEspera(f) -> "Cancelación en espera" to NxTone.Warning
        f.satPaymentMethod == "PPD" -> "Timbrada · PPD" to NxTone.Neutral
        else -> "Timbrada" to NxTone.Neutral
    }

    /** En qué va el dinero. */
    fun estadoComercial(f: FacturaDto): Pair<String, NxTone> = when {
        cancelada(f) -> "Cancelada" to NxTone.Danger
        esNota(f) -> "Nota de crédito" to NxTone.Neutral
        f.vencida == true || f.status == "OVERDUE" -> "Vencida" to NxTone.Danger
        f.status == "DRAFT" -> "Borrador" to NxTone.Neutral
        f.status == "STAMPING" -> "Timbrando" to NxTone.Info
        f.status == "SENT" -> "Enviada" to NxTone.Neutral
        f.status == "PARTIALLY_PAID" -> "Pago parcial" to NxTone.Neutral
        f.status == "PAID" -> "Pagada" to NxTone.Success
        f.status == "CREDITED" -> "Con nota de crédito" to NxTone.Neutral
        else -> f.status.orEmpty().replace('_', ' ').lowercase().ifEmpty { "—" } to NxTone.Neutral
    }

    /** Todavía es un borrador: ni se debe ni se cobra. Lo registrado como enviado sí, aunque su CFDI no esté aquí. */
    private fun enBorrador(f: FacturaDto): Boolean = !timbrada(f) && (f.status == "DRAFT" || f.status == "STAMPING")

    /** El chip de la lista: uno solo; al que no se puede timbrar todavía le dice por qué. En un ingreso por timbrar (o que se está cancelando) manda lo fiscal; si no, el cobro. */
    fun estadoDeFila(f: FacturaDto): Pair<String, NxTone> =
        if (faltaParaTimbrar(f) != null) "Faltan datos" to NxTone.Warning
        else if (cancelada(f) || cancelacionEnEspera(f) || (esIngreso(f) && enBorrador(f))) estadoFiscal(f) else estadoComercial(f)

    private val FECHA = DateTimeFormatter.ofPattern("d MMM", Locale("es", "MX"))
    private val FECHA_LARGA = DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy", Locale("es", "MX"))

    /** Fechas de calendario: se leen los primeros diez caracteres, sin zona, para que no se recorran un día. */
    private fun dia(iso: String?): LocalDate? = iso?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    fun fecha(iso: String?): String = dia(iso)?.format(FECHA)?.replace(".", "") ?: "—"

    fun fechaLarga(iso: String?): String = dia(iso)?.format(FECHA_LARGA) ?: "—"

    /** «venció hace 36 días»: la fecha de emisión no decía cuánto llevan debiéndola. Null si no está vencida o no trae fecha. */
    fun vencio(f: FacturaDto, hoy: LocalDate = NxReloj.hoy()): String? {
        if (estadoComercial(f).first != "Vencida") return null
        val dias = java.time.temporal.ChronoUnit.DAYS.between(dia(f.dueDate) ?: return null, hoy)
        return if (dias < 1) null else if (dias == 1L) "venció ayer" else "venció hace $dias días"
    }

    fun secundario(f: FacturaDto, hoy: LocalDate = NxReloj.hoy()): String {
        val saldo = saldo(f)
        val pendiente = saldo > 0 && centavos(f.paidAmount) > 0 && !cancelada(f) && !esNota(f)
        return listOfNotNull(
            folio(f),
            vencio(f, hoy) ?: fecha(f.issueDate),
            tipo(f).takeIf { it != "Ingreso" },
            if (pendiente) "pendiente ${Dinero.pesos(saldo)}" else null,
            queFalta(f),
        ).joinToString(" · ")
    }

    // ── Lista ──────────────────────────────────────────────────────────────

    enum class Filtro(val etiqueta: String) {
        TODAS("Todas"), POR_TIMBRAR("Por timbrar"), POR_COBRAR("Por cobrar"), VENCIDAS("Vencidas"), PAGADAS("Pagadas"),
        NOTAS("Notas de crédito"), EGRESOS("Egresos"), CANCELADAS("Canceladas")
    }

    fun cumple(f: FacturaDto, filtro: Filtro): Boolean = when (filtro) {
        Filtro.TODAS -> true
        Filtro.POR_TIMBRAR -> esIngreso(f) && enBorrador(f) && !cancelada(f)
        Filtro.POR_COBRAR -> esIngreso(f) && !esNota(f) && !enBorrador(f) && !cancelada(f) && saldo(f) > 0
        Filtro.VENCIDAS -> !cancelada(f) && estadoComercial(f).first == "Vencida"
        Filtro.PAGADAS -> f.status == "PAID" && !cancelada(f)
        Filtro.NOTAS -> esNota(f)
        Filtro.EGRESOS -> !esIngreso(f)
        Filtro.CANCELADAS -> cancelada(f)
    }

    fun aplicar(todas: List<FacturaDto>, filtro: Filtro, consulta: String): List<FacturaDto> {
        val q = consulta.trim().lowercase()
        return todas.filter { f ->
            cumple(f, filtro) && (q.isEmpty() || listOf(f.invoiceNumber, f.receptorName, f.emisorName, f.receptorRfc, f.cfdiUuid).any { it?.lowercase()?.contains(q) == true })
        }
    }

    // ── Qué se puede hacer (la API vuelve a comprobarlo todo) ─────────────

    fun puedeTimbrar(f: FacturaDto): Boolean =
        esIngreso(f) && !timbrada(f) && !cancelada(f) && (f.status == "DRAFT" || f.timbradoAtorado == true)

    /** «Falta: RFC del receptor y uso de CFDI.»; vacío si ya se puede timbrar. */
    /** Un renglón por dueño del dato: lo del cliente, lo de la factura y lo de la empresa se corrigen en lugares distintos. */
    fun faltaParaTimbrar(f: FacturaDto): String? {
        // Con importe ya hay un renglón: lo que le falta es decir qué se vendió, igual que al editarla.
        val falta = f.faltaParaTimbrar.orEmpty().map { it.substringBefore(" (") }
            .map { if (it == SIN_CONCEPTO && conceptoDelImporte(f) != null) "descripción del concepto" else it }
        if (falta.isEmpty() || !puedeTimbrar(f)) return null
        fun renglon(de: String, datos: List<String>) =
            datos.takeIf { it.isNotEmpty() }?.let { "$de: " + (if (it.size == 1) it.first() else it.dropLast(1).joinToString(", ") + " y " + it.last()) + "." }
        return listOfNotNull(
            renglon("Del cliente", falta.filter { it.endsWith(DEL_RECEPTOR) }.map { it.removeSuffix(DEL_RECEPTOR) }),
            renglon("De la factura", falta.filter { !it.endsWith(DEL_RECEPTOR) && !it.endsWith(DEL_EMISOR) }),
            renglon("De tu empresa", falta.filter { it.endsWith(DEL_EMISOR) }.map { it.removeSuffix(DEL_EMISOR) }),
        ).joinToString("\n")
    }

    /** «falta RFC, CP fiscal y 4 más»: en la lista, «Faltan datos» a secas obligaba a entrar para saber cuáles. */
    fun queFalta(f: FacturaDto): String? {
        if (!puedeTimbrar(f)) return null
        val datos = f.faltaParaTimbrar.orEmpty().map { it.substringBefore(" (").removeSuffix(DEL_RECEPTOR).removeSuffix(DEL_EMISOR) }
            .map { if (it == SIN_CONCEPTO && conceptoDelImporte(f) != null) "descripción del concepto" else it }.distinct()
        return when (datos.size) {
            0 -> null
            1 -> "falta ${datos[0]}"
            2 -> "falta ${datos[0]} y ${datos[1]}"
            else -> "falta ${datos[0]}, ${datos[1]} y ${datos.size - 2} más"
        }
    }

    private const val SIN_CONCEPTO = "al menos un concepto"
    private const val DEL_RECEPTOR = " del receptor"
    private const val DEL_EMISOR = " del emisor"

    fun puedeEditar(f: FacturaDto): Boolean = f.status == "DRAFT" && !timbrada(f) && !esNota(f)

    fun puedeEliminar(f: FacturaDto): Boolean = f.status == "DRAFT" && !timbrada(f)

    fun cotejoPendiente(f: FacturaDto): Boolean =
        f.type == "ACCOUNTS_PAYABLE" && (f.purchaseOrderId != null || f.goodsReceiptId != null) &&
            f.matchStatus !in setOf("MATCHED", "WAIVED", "NOT_REQUIRED")

    fun puedePagar(f: FacturaDto): Boolean =
        !esNota(f) && !cancelada(f) && !(esIngreso(f) && enBorrador(f)) && saldo(f) > 0 && f.status !in setOf("STAMPING", "PAID", "CREDITED") && !cotejoPendiente(f)

    private fun viva(f: FacturaDto) = esIngreso(f) && timbrada(f) && !cancelada(f)

    fun puedeEnviar(f: FacturaDto): Boolean = viva(f)

    fun puedeAcreditar(f: FacturaDto): Boolean = viva(f) && !esNota(f) && f.status != "CREDITED"

    fun puedeCancelar(f: FacturaDto): Boolean = viva(f) && !cancelacionEnEspera(f)

    fun faltaComplemento(f: FacturaDto, p: FacturaPagoDto): Boolean =
        viva(f) && f.satPaymentMethod == "PPD" && p.cfdiPaymentUuid.isNullOrBlank()

    // ── Servicio de timbrado ───────────────────────────────────────────────

    /** Con el proveedor caído un momento se deja intentar; con la cuenta sin acceso o sin configurar, no. */
    fun timbradoBloqueado(c: FacturasConexionDto?): Boolean = c?.estado != null && c.estado != "conectado" && c.estado != "sin_respuesta"

    fun textoDeTimbrado(c: FacturasConexionDto): String {
        if (c.proveedor == "mock") return "Timbrado de prueba: las facturas no son fiscales"
        val nombre = c.proveedor.orEmpty().replaceFirstChar { it.uppercase() }
        return "Timbra con $nombre" + if (c.ambiente == "pruebas") " en pruebas: las facturas no son fiscales" else ""
    }

    // ── Textos de lo hecho ─────────────────────────────────────────────────

    fun avisoDePago(r: FacturaPagoRespuestaDto): String = when {
        !r.complement?.cfdiPaymentUuid.isNullOrBlank() -> "Pago registrado y complemento timbrado"
        !r.complementStampWarning.isNullOrBlank() -> "Pago registrado, pero el complemento no se timbró: ${r.complementStampWarning}"
        else -> "Pago registrado"
    }

    fun avisoDeCancelacion(resultado: String?): String = when (resultado) {
        "cancelada" -> "El cliente aceptó: la factura quedó cancelada"
        "rechazada" -> "El cliente rechazó la cancelación: la factura sigue vigente"
        else -> "El cliente todavía no contesta"
    }

    /** Coma, punto y coma o espacio: como la gente pega varios correos. */
    fun correos(texto: String): List<String> = texto.split(Regex("[\\s,;]+")).map { it.trim() }.filter { it.isNotEmpty() }.distinct()

    fun correoValido(texto: String): Boolean = Regex("^[^\\s@,;]+@[^\\s@,;]+\\.[^\\s@,;]+$").matches(texto.trim())

    // ── Catálogos (los mismos de la web) ───────────────────────────────────

    val USOS = listOf(
        "G03" to "Gastos en general", "I04" to "Equipo de cómputo", "G01" to "Adquisición de mercancías", "I01" to "Construcciones",
        "I02" to "Mobiliario y equipo de oficina", "I08" to "Otra maquinaria y equipo", "S01" to "Sin efectos fiscales",
    )
    val METODOS_SAT = listOf("PUE" to "Pago en una sola exhibición", "PPD" to "Pago en parcialidades o diferido")

    /** PUE es para lo que se cobra en el mes de la factura: con vencimiento después se avisa, sin cambiarlo por la persona. */
    fun avisoDePue(metodo: String, emision: String, vencimiento: String): String? {
        val vence = vencimiento.take(7)
        if (metodo != "PUE" || emision.length < 7 || vence.length < 7 || vence <= emision.take(7)) return null
        return "Vence después del mes de la factura. Si te van a pagar hasta entonces, elige «Pago en parcialidades o diferido»."
    }

    val FORMAS_SAT = listOf("03" to "Transferencia", "01" to "Efectivo", "02" to "Cheque", "04" to "Tarjeta de crédito", "28" to "Tarjeta de débito")
    val METODOS_DE_PAGO = listOf("SPEI" to "SPEI / Transferencia", "CASH" to "Efectivo", "CHECK" to "Cheque", "CARD" to "Tarjeta")
    val IVAS = listOf("16" to "16 %", "8" to "8 % (frontera)", "0" to "0 %")
    /** Las que se usan en México: RESICO y honorarios o arrendamiento; en el IVA, autotransporte y dos terceras partes. */
    val RETENCIONES_ISR = listOf("" to "Sin retención", "1.25" to "1.25 % (RESICO)", "10" to "10 %")
    val RETENCIONES_IVA = listOf("" to "Sin retención", "4" to "4 % (fletes)", "10.6667" to "10.6667 %")
    val MOTIVOS = listOf(
        "02" to "Emitida con errores, sin relación", "01" to "Emitida con errores, con relación",
        "03" to "No se llevó a cabo la operación", "04" to "Operación en factura global",
    )

    fun metodoDePago(clave: String?): String = METODOS_DE_PAGO.firstOrNull { it.first == clave }?.second ?: when (clave) {
        null, "", "TRANSFER" -> "Transferencia"
        else -> clave
    }

    private val UUID = Regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")

    fun problemaDeCancelacion(motivo: String, sustituto: String): String? = when {
        motivo == "01" && !UUID.matches(sustituto.trim()) -> "Con este motivo escribe el folio fiscal completo de la factura que la sustituye."
        else -> null
    }

    // ── Alta y edición ─────────────────────────────────────────────────────

    data class Concepto(
        val clave: Long,
        val descripcion: String = "",
        val cantidad: String = "1",
        val precio: String = "",
        val iva: String = "16",
        val claveProducto: String = "80101500",
        val claveUnidad: String = "E48",
        val unidad: String = "Servicio",
        /** En pesos y sobre el concepto completo; las retenciones, en por ciento. `null` = no lleva. */
        val descuento: Double? = null,
        val retIsr: Double? = null,
        val retIva: Double? = null,
    )

    data class Borrador(
        val ingreso: Boolean = true,
        val contraparteId: Long? = null,
        val nombre: String = "",
        val rfc: String = "",
        val cp: String = "",
        val regimen: String = "601",
        val uso: String = "G03",
        val metodo: String = "PUE",
        val forma: String = "03",
        val emision: String = "",
        val vencimiento: String = "",
        val moneda: String = "MXN",
        val tipoCambio: String = "",
        val conceptos: List<Concepto> = emptyList(),
        /** El renglón que se armó solo con el importe: mientras siga igual no se pide ni se manda. */
        val delImporte: Concepto? = null,
        /** Lo que falta de la empresa que emite (RFC, CP fiscal…): no se corrige aquí, pero también frena el timbrado. */
        val faltaDeEmpresa: List<String> = emptyList(),
    )

    private fun importeSinTocar(b: Borrador): Boolean = b.delImporte != null && b.conceptos == listOf(b.delImporte)

    private fun numero(texto: String): Double? = texto.trim().removePrefix("$").replace(",", "").toDoubleOrNull()?.takeIf { it.isFinite() }

    private fun redondo(n: Double): Long = Math.round(n * 100.0 + 1e-6)

    fun importe(c: Concepto): Long = redondo((numero(c.cantidad) ?: 0.0) * (numero(c.precio) ?: 0.0))

    /** Mismo redondeo que el servidor, que es quien manda: esto solo adelanta el total en pantalla. */
    fun total(conceptos: List<Concepto>): Long = conceptos.sumOf { c ->
        val base = importe(c) - redondo(c.descuento ?: 0.0)
        fun parte(tasa: Double) = Math.round(base * tasa / 100.0 + 1e-6)
        base + parte(numero(c.iva) ?: 0.0) - parte(c.retIsr ?: 0.0) - parte(c.retIva ?: 0.0)
    }

    /** 10.0 → «10»; `null` → «» (no lleva). */
    fun claveDeTasa(tasa: Double?): String = tasa?.let { java.math.BigDecimal(it.toString()).stripTrailingZeros().toPlainString() } ?: ""

    /** Las de siempre y, si el borrador trae otra, también esa: cambiarla es decisión de quien captura. */
    fun conLaActual(opciones: List<Pair<String, String>>, tasa: Double?): List<Pair<String, String>> {
        val clave = claveDeTasa(tasa)
        return if (opciones.any { it.first == clave }) opciones else opciones + (clave to "$clave %")
    }

    fun problemaDeConcepto(c: Concepto): String? = when {
        c.descripcion.isBlank() -> "Escribe la descripción."
        (numero(c.cantidad) ?: 0.0) <= 0.0 -> "La cantidad debe ser mayor a cero."
        (numero(c.precio) ?: 0.0) <= 0.0 -> "El precio debe ser mayor a cero."
        redondo(c.descuento ?: 0.0) >= importe(c) -> "El descuento debe ser menor que el importe."
        !Regex("\\d{8}").matches(c.claveProducto.trim()) -> "La clave SAT de producto lleva 8 dígitos."
        c.claveUnidad.isBlank() -> "Escribe la clave SAT de unidad."
        else -> null
    }

    private val TIPO_DE_CAMBIO = Regex("\\d{1,5}(\\.\\d{1,4})?")

    /** Hasta cuatro decimales, como lo publica el DOF; `null` = no sirve. */
    fun tipoDeCambio(texto: String): Double? =
        texto.trim().takeIf { TIPO_DE_CAMBIO.matches(it) }?.toDoubleOrNull()?.takeIf { it > 0.0 }

    /** Lo primero que falta, en una frase; `null` = se puede guardar. */
    fun falta(b: Borrador): String? = when {
        b.nombre.isBlank() -> if (b.ingreso) "Elige el cliente o escribe su razón social" else "Elige el proveedor o escribe su nombre"
        // Vacío se guarda (es un borrador) y se dice en [faltaDespues]; a medias, no.
        b.cp.isNotBlank() && !Regex("\\d{5}").matches(b.cp.trim()) -> "El código postal fiscal lleva 5 dígitos"
        // Vacío se puede guardar: el servidor lo pide al timbrar.
        b.moneda != "MXN" && b.tipoCambio.isNotBlank() && tipoDeCambio(b.tipoCambio) == null -> "El tipo de cambio lleva hasta 4 decimales"
        b.conceptos.isEmpty() -> "Agrega al menos un concepto"
        importeSinTocar(b) -> null
        else -> b.conceptos.withIndex().firstNotNullOfOrNull { (i, c) ->
            problemaDeConcepto(c)?.let { if (b.conceptos.size > 1) "Concepto ${i + 1}: $it" else it }
        }
    }

    /** Lo que el borrador todavía necesita para timbrarse, todo de una vez y con las palabras de la ficha; `null` si nada. */
    fun faltaDespues(b: Borrador): String? {
        if (!b.ingreso) return null
        val datos = listOfNotNull(
            "RFC".takeIf { b.rfc.isBlank() },
            "CP fiscal".takeIf { b.cp.isBlank() },
            "régimen fiscal".takeIf { b.regimen.isBlank() },
            "descripción del concepto".takeIf { b.conceptos.any { it.descripcion.isBlank() } },
        )
        fun lista(x: List<String>) = if (x.size == 1) x.first() else x.dropLast(1).joinToString(", ") + " y " + x.last()
        return listOfNotNull(
            datos.takeIf { it.isNotEmpty() }?.let { "Para timbrar falta: ${lista(it)}." },
            b.faltaDeEmpresa.takeIf { it.isNotEmpty() }?.let { "De tu empresa falta: ${lista(it)}." },
        ).joinToString("\n").ifEmpty { null }
    }

    fun cuerpo(b: Borrador, nueva: Boolean): FacturaBody = FacturaBody(
        type = if (!nueva) null else if (b.ingreso) "ACCOUNTS_RECEIVABLE" else "ACCOUNTS_PAYABLE",
        clientId = b.contraparteId.takeIf { nueva && b.ingreso },
        supplierId = b.contraparteId.takeIf { nueva && !b.ingreso },
        issueDate = b.emision,
        dueDate = b.vencimiento,
        receptorName = b.nombre.trim(),
        receptorRfc = b.rfc.trim().uppercase().ifEmpty { null },
        receptorZipCode = b.cp.trim(),
        receptorRegime = b.regimen.trim().ifEmpty { null },
        cfdiUsage = b.uso,
        satPaymentMethod = b.metodo,
        // PPD siempre va con «99 · Por definir»: el SAT rechaza otra cosa.
        satPaymentForm = if (b.metodo == "PPD") "99" else b.forma,
        exchangeRate = if (nueva || b.moneda == "MXN") null else tipoDeCambio(b.tipoCambio),
        items = if (!nueva && importeSinTocar(b)) null else b.conceptos.map { c ->
            FacturaConceptoBody(
                description = c.descripcion.trim(),
                quantity = numero(c.cantidad) ?: 0.0,
                unitPrice = numero(c.precio) ?: 0.0,
                taxRate = numero(c.iva) ?: 16.0,
                satProductKey = c.claveProducto.trim(),
                satUnitKey = c.claveUnidad.trim().uppercase(),
                unitName = c.unidad,
                discount = c.descuento,
                isrRetRate = c.retIsr,
                ivaRetRate = c.retIva,
            )
        },
    )

    /** «16.0000» → «16»: lo que se enseña en un campo. */
    private fun corto(texto: String?, omision: String): String =
        texto?.trim()?.toBigDecimalOrNull()?.stripTrailingZeros()?.toPlainString() ?: omision

    private fun positivo(texto: String?): Double? = texto?.trim()?.toDoubleOrNull()?.takeIf { it > 0.0 }

    fun conceptosDe(items: List<FacturaConceptoDto>?): List<Concepto> = items.orEmpty().mapIndexed { i, x ->
        Concepto(
            clave = i + 1L,
            descripcion = x.description.orEmpty(),
            cantidad = corto(x.quantity, "1"),
            precio = corto(x.unitPrice, ""),
            iva = corto(x.taxRate, "16"),
            claveProducto = x.satProductKey ?: "80101500",
            claveUnidad = x.satUnitKey ?: "E48",
            unidad = x.unitName ?: "Servicio",
            descuento = positivo(x.discount),
            retIsr = positivo(x.isrRetRate),
            retIva = positivo(x.ivaRetRate),
        )
    }

    /**
     * Una factura capturada solo con su importe abría el editor en $0.00. Entra como un concepto que da el mismo total;
     * falta escribir qué es. El IVA se toma incluido al 16 %, que es lo usual, y se puede cambiar.
     */
    private fun conceptoDelImporte(f: FacturaDto): Concepto? {
        val total = f.totalAmount?.toDoubleOrNull()?.takeIf { it > 0 } ?: return null
        return Concepto(clave = 1, precio = corto(String.format(java.util.Locale.US, "%.6f", total / 1.16), ""))
    }

    /** «R601» y «FP03» son las claves guardadas; en la pantalla van sin prefijo. */
    fun borradorDe(f: FacturaDto): Borrador = Borrador(
        ingreso = esIngreso(f),
        nombre = f.receptorName.orEmpty(),
        rfc = f.receptorRfc.orEmpty(),
        cp = f.receptorZipCode.orEmpty(),
        regimen = f.receptorRegime?.removePrefix("R") ?: "601",
        uso = f.cfdiUsage ?: "G03",
        metodo = if (f.satPaymentMethod == "PPD") "PPD" else "PUE",
        forma = if (f.satPaymentMethod == "PPD") "03" else f.satPaymentForm?.removePrefix("FP") ?: "03",
        emision = f.issueDate?.take(10).orEmpty(),
        vencimiento = f.dueDate?.take(10).orEmpty(),
        moneda = f.currency?.trim()?.uppercase()?.ifEmpty { null } ?: "MXN",
        tipoCambio = corto(f.exchangeRate, ""),
        conceptos = conceptosDe(f.items).ifEmpty { listOfNotNull(conceptoDelImporte(f)) },
        delImporte = conceptoDelImporte(f).takeIf { f.items.isNullOrEmpty() },
        faltaDeEmpresa = f.faltaParaTimbrar.orEmpty().map { it.substringBefore(" (") }.filter { it.endsWith(DEL_EMISOR) }.map { it.removeSuffix(DEL_EMISOR) },
    )
}

/** El botón grande de abajo: UNA cosa, la que toca según en qué va la factura. */
internal enum class PrincipalDeFactura(val etiqueta: String) { TIMBRAR("Timbrar CFDI"), RETOMAR("Retomar timbrado"), PAGAR("Registrar pago"), ENVIAR("Enviar al cliente") }

internal fun principalDe(f: FacturaDto, edita: Boolean): PrincipalDeFactura? = when {
    !edita -> null
    FacturasRules.puedeTimbrar(f) -> if (f.timbradoAtorado == true) PrincipalDeFactura.RETOMAR else PrincipalDeFactura.TIMBRAR
    // Recién timbrada, lo que sigue es mandarla; ya mandada, cobrarla.
    FacturasRules.puedeEnviar(f) && f.emailSentAt.isNullOrBlank() -> PrincipalDeFactura.ENVIAR
    FacturasRules.puedePagar(f) -> PrincipalDeFactura.PAGAR
    else -> null
}

/** Solo dígitos y un punto, hasta seis decimales, que es lo que acepta el SAT en cantidad y precio. */
internal fun decimal(texto: String): String {
    // «1,500.00» pegado: ahí la coma es de millares; sola, es la coma decimal del teclado latino.
    val limpio = (if ('.' in texto) texto.replace(",", "") else texto.replace(',', '.')).filter { it.isDigit() || it == '.' }
    val punto = limpio.indexOf('.')
    return if (punto < 0) limpio.take(12) else limpio.take(punto).take(12) + "." + limpio.substring(punto + 1).replace(".", "").take(6)
}
