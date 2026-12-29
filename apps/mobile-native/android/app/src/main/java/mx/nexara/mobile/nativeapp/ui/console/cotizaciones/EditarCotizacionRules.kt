package mx.nexara.mobile.nativeapp.ui.console.cotizaciones

import java.time.LocalDate
import java.time.temporal.ChronoUnit
import mx.nexara.mobile.nativeapp.data.api.CotizacionDetalleDto
import mx.nexara.mobile.nativeapp.data.api.EditarCotizacionBody
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Borrador
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Cliente
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Partida
import mx.nexara.mobile.nativeapp.ui.console.cotizaciones.NuevaCotizacionRules.Valores

/**
 * Editar una cotización que ya existe y mandarla por correo, como el editor de la web (Adam, 24-12-2026: «que se pueda hacer todo lo que se
 * puede hacer en la web, en la móvil»). Se edita con la misma pantalla de «Nueva cotización»; al guardar solo viaja lo que cambió, y el
 * los planos y los términos quedan como estaban.
 *
 * Sin Android: `EditarCotizacionRulesTest`.
 */
object EditarCotizacionRules {

    /** Una ganada ya no se cambia (la API la rechaza) y aquí se cotiza en pesos o en dólares: otra moneda no ofrece «Editar». */
    fun puede(d: CotizacionDetalleDto): Boolean =
        d.margenReservado != true && d.id != null && d.items != null && d.estado?.trim()?.uppercase() != "APROBADA" && NuevaCotizacionRules.monedaDe(d.currency) != null

    /** Ya salió o se cerró: guardar conserva la versión que vio el cliente y la regresa a borrador. */
    fun avisoDeVersion(d: CotizacionDetalleDto): String? =
        if (d.bloqueada == true) "Esta cotización ya salió. Al guardar se conserva la versión enviada y la nueva queda en borrador, para volver a mandarla." else null

    private fun texto(s: String?): String? = s?.trim()?.takeIf { it.isNotEmpty() }
    private fun entero(s: String?): Int? = s?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() }?.let { Math.round(it).toInt() }
    private fun numero(s: String?): Double? = s?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() && it != 0.0 }
    private fun dia(s: String?): LocalDate? = s?.take(10)?.let { runCatching { LocalDate.parse(it) }.getOrNull() }

    /** Lo guardado, en la forma en que se captura. */
    fun borradorDe(d: CotizacionDetalleDto): Borrador = Borrador(
        cliente = texto(d.clientName)?.let {
            Cliente(id = d.salesClientId, nombre = it, razonSocial = texto(d.clientCompany), correo = texto(d.clientEmail), telefono = texto(d.clientPhone))
        },
        proyecto = d.projectName?.trim().orEmpty(),
        partidas = d.items.orEmpty().mapIndexed { i, p ->
            Partida(
                clave = i + 1L,
                nombre = p.name?.trim().orEmpty(),
                descripcion = texto(p.description),
                marca = texto(p.brand),
                modelo = texto(p.model),
                unidad = texto(p.unit) ?: NuevaCotizacionRules.UNIDAD,
                cantidad = (entero(p.qty) ?: 1).coerceAtLeast(1),
                precioCentavos = NuevaCotizacionRules.centavosDe(p.unitPrice) ?: 0L,
                costoCentavos = NuevaCotizacionRules.centavosDe(p.unitCost),
                idGuardada = p.id,
                descuentoPct = entero(p.discount) ?: 0,
                ivaPct = entero(p.tax),
                iepsPct = entero(p.ieps)?.takeIf { it != 0 },
                retencionPct = entero(p.retention)?.takeIf { it != 0 },
                horasManoDeObra = numero(p.laborHours),
                tarifaManoDeObra = numero(p.laborRate),
            )
        },
        textos = TextosCotizacionRules.leer(d.objetivo, d.alcanceBloques),
        opciones = d.opciones,
    )

    /** Las condiciones que ya tiene: son las que rigen mientras no se cambien aquí. */
    fun valoresDe(d: CotizacionDetalleDto): Valores {
        val emitida = dia(d.issueDate)
        val vence = dia(d.validUntil)
        val dias = if (emitida != null && vence != null) ChronoUnit.DAYS.between(emitida, vence).takeIf { it in 1..365 } else null
        return Valores(
            margenPct = d.marginPercent?.trim()?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: 0.0,
            anticipoPct = entero(d.depositPercent)?.takeIf { it in 0..100 } ?: 0,
            vigenciaDias = dias ?: NuevaCotizacionRules.VIGENCIA_DIAS,
            ivaPct = d.items.orEmpty().firstNotNullOfOrNull { p -> entero(p.tax)?.takeIf { it > 0 } } ?: NuevaCotizacionRules.IVA_PCT,
            conIva = d.conIva != false,
            moneda = NuevaCotizacionRules.monedaDe(d.currency) ?: NuevaCotizacionRules.MONEDA,
            modoMargen = MargenModo.deApi(d.marginMode),
        )
    }

    /** ¿Hay algo que guardar? Elegir revisor no cambia la cotización. */
    fun hayCambios(original: Borrador, b: Borrador): Boolean = b.copy(revisorId = original.revisorId) != original

    /**
     * Lo que cambió, y nada más. La vigencia se cuenta desde la fecha de emisión (como al crearla). Cambiar a un cliente sin alta manda la
     * liga en 0: si solo viajara el nombre, la cotización seguiría ligada al cliente anterior.
     */
    fun cuerpo(d: CotizacionDetalleDto, original: Borrador, b: Borrador, hoy: LocalDate): EditarCotizacionBody {
        val c = b.cliente?.takeIf { it != original.cliente }
        val valores = NuevaCotizacionRules.condiciones(b, valoresDe(d))
        return EditarCotizacionBody(
            versionEsperada = d.updatedAt,
            salesClientId = c?.let { it.id ?: 0L },
            clientName = c?.nombre,
            clientCompany = c?.let { it.razonSocial.orEmpty() },
            clientEmail = c?.correo,
            clientPhone = c?.let { it.telefono.orEmpty() },
            clienteSinAlta = c?.takeIf { it.sinAlta }?.let { true },
            projectName = b.proyecto.trim().takeIf { it != original.proyecto },
            validUntil = b.vigenciaDias?.let { (dia(d.issueDate) ?: hoy).plusDays(it).toString() },
            depositPercent = b.anticipoPct,
            marginPercent = b.margenPct,
            conIva = b.conIva,
            currency = b.moneda?.takeIf { it != valoresDe(d).moneda },
            marginMode = b.modoMargen?.clave,
            items = if (b.partidas != original.partidas) NuevaCotizacionRules.partidasDeApi(b.partidas, valores) else null,
            objetivo = TextosCotizacionRules.escribirObjetivo(b.textos).takeIf { it != TextosCotizacionRules.escribirObjetivo(original.textos) },
            alcanceBloques = if (b.textos.bloques != original.textos.bloques) TextosCotizacionRules.bloquesParaApi(b.textos.bloques) else null,
            opciones = b.opciones.takeIf { it != original.opciones },
        )
    }

    // ── Enviar por correo ───────────────────────────────────────────────────

    /** El mismo texto con que abre la web (`DialogoEnvio.tsx`). */
    fun mensajeInicial(d: CotizacionDetalleDto): String {
        val saludo = texto(d.clientName)?.let { "Estimado(a) $it:" } ?: "Buen día:"
        val sobre = texto(d.projectName)?.let { " para «$it»" }.orEmpty()
        return "$saludo\n\nLe compartimos nuestra propuesta técnica$sobre. Quedamos atentos a sus comentarios y a cualquier ajuste que necesite."
    }

    data class Copias(val validas: List<String>, val invalidas: List<String>)

    /** Correos separados por coma, punto y coma o espacio. */
    fun copias(escrito: String): Copias {
        val partes = escrito.split(Regex("[\\s,;]+")).filter { it.isNotEmpty() }.distinct()
        val (si, no) = partes.partition { NuevaCotizacionRules.correoDeCliente(it) != null }
        return Copias(si, no)
    }

    const val MAX_COPIAS = 10

    /** Lo que impide mandarla, en una frase; null = lista. */
    fun problemaDeCorreo(para: String, copias: String): String? {
        val c = copias(copias)
        return when {
            para.isBlank() -> "Escribe el correo del cliente"
            NuevaCotizacionRules.correoDeCliente(para) == null -> "Revisa el correo: parece incompleto"
            c.invalidas.isNotEmpty() -> "Revisa la copia: ${c.invalidas.joinToString(", ")}"
            c.validas.size > MAX_COPIAS -> "Máximo $MAX_COPIAS correos en copia"
            else -> null
        }
    }
}
