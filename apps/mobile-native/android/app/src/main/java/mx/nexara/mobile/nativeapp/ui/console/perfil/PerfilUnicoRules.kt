package mx.nexara.mobile.nativeapp.ui.console.perfil

import java.time.Instant
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.PerfilActividadesDto
import mx.nexara.mobile.nativeapp.data.api.PerfilHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.PerfilKitDto
import mx.nexara.mobile.nativeapp.data.api.PerfilRendimientoDto
import mx.nexara.mobile.nativeapp.data.api.PerfilUnicoDto
import mx.nexara.mobile.nativeapp.data.api.PerfilVehiculoDto
import mx.nexara.mobile.nativeapp.data.api.PerfilViaticosDto
import mx.nexara.mobile.nativeapp.ui.console.viaticos.SaldoViaticosRules
import mx.nexara.mobile.nativeapp.ui.enterprise.NxMetric

/**
 * «Lo tuyo hoy» (punto 6.6), espejo de `tarjetasDelPerfil` de la web. Adam, 13-12-2026: «todos los que son instaladores
 * y de soporte pues ven todos de un perfil único… Como si fuera una escuela y ellos son estudiantes». La API junta las
 * seis partes; aquí solo se decide qué dice cada cifra.
 */
object PerfilUnicoRules {
    const val ACTIVIDADES = "actividades"
    const val VIATICOS = "viaticos"
    const val VEHICULO = "vehiculo"
    const val HERRAMIENTA = "herramienta"
    const val KIT = "kit"
    const val RENDIMIENTO = "rendimiento"

    private val ORDEN = listOf(ACTIVIDADES, VIATICOS, VEHICULO, HERRAMIENTA, KIT, RENDIMIENTO)
    private val TITULO = mapOf(
        ACTIVIDADES to "Actividades",
        VIATICOS to "Viáticos",
        VEHICULO to "Vehículo",
        HERRAMIENTA to "Herramienta",
        KIT to "Kit",
        RENDIMIENTO to "Rendimiento",
    )
    private val NIVEL = mapOf("ALTO" to "Alto", "EN_TIEMPO" to "En tiempo", "BAJO" to "Bajo")

    const val ROJO = 0xFFDC2626L
    const val AMBAR = 0xFFD97706L

    private val MESES = listOf("ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic")
    private val MEXICO: ZoneId = ZoneId.of("America/Mexico_City")

    /** «17 dic», en el día de México (las fechas llegan en UTC). */
    fun diaMes(iso: String?): String {
        if (iso.isNullOrBlank()) return ""
        val fecha = runCatching { Instant.parse(iso).atZone(MEXICO).toLocalDate() }
            .recoverCatching { java.time.LocalDate.parse(iso.take(10)) }
            .getOrNull() ?: return ""
        return "${fecha.dayOfMonth} ${MESES[fecha.monthValue - 1]}"
    }

    private fun plural(n: Int, uno: String, varios: String) = "$n ${if (n == 1) uno else varios}"

    private data class Cuerpo(val valor: String, val detalle: String, val aviso: String? = null, val color: Long? = null)

    /** La tira solo se enseña a quien la API marca como de campo (instalador o soporte). */
    fun mostrar(p: PerfilUnicoDto?): Boolean = p?.campo == true

    /** Sin vehículo, herramienta o kit no hay nada que ver: esas cifras no se pintan. Lo que no se pudo leer, sí. */
    fun visibles(p: PerfilUnicoDto): List<NxMetric> = tarjetas(p).filterNot {
        (it.clave == VEHICULO && it.valor == "Ninguno") || (it.clave == HERRAMIENTA && it.valor == "0") || (it.clave == KIT && it.valor == "Sin kit")
    }

    /** Las seis cifras, siempre en el mismo orden. Lo que no se pudo leer dice «No se pudo leer», nunca un cero. */
    fun tarjetas(p: PerfilUnicoDto): List<NxMetric> {
        val sinLeer = p.sinLeer.orEmpty().toSet()
        return ORDEN.map { clave ->
            val c = if (clave in sinLeer) null else cuerpo(clave, p)
            NxMetric(
                clave = clave,
                etiqueta = TITULO.getValue(clave),
                valor = c?.valor ?: "—",
                pista = when {
                    c == null -> "No se pudo leer"
                    c.aviso != null -> "${c.aviso} · ${c.detalle}"
                    else -> c.detalle
                },
                color = c?.color,
                pistaLineas = 2,
            )
        }
    }

    private fun cuerpo(clave: String, p: PerfilUnicoDto): Cuerpo? = when (clave) {
        ACTIVIDADES -> p.actividades?.let(::actividades)
        VIATICOS -> p.viaticos?.let(::viaticos)
        VEHICULO -> vehiculo(p.vehiculo)
        HERRAMIENTA -> p.herramienta?.let(::herramienta)
        KIT -> kit(p.kit)
        RENDIMIENTO -> p.rendimiento?.let(::rendimiento)
        else -> null
    }

    private fun lugar(titulo: String?, lugar: String?) = listOfNotNull(titulo?.trim()?.ifEmpty { null }, lugar?.trim()?.ifEmpty { null }).joinToString(" · ")

    private fun actividades(a: PerfilActividadesDto): Cuerpo {
        val vencidas = a.vencidas ?: 0
        val sigue = a.proximas.orEmpty().firstOrNull()
        return Cuerpo(
            valor = (a.abiertas ?: 0).toString(),
            detalle = when {
                a.enCurso != null -> "En curso: ${lugar(a.enCurso.titulo, a.enCurso.lugar)}"
                sigue != null -> "Sigue: ${lugar(sigue.titulo, sigue.lugar)}"
                (a.enRevision ?: 0) > 0 -> "${a.enRevision} en revisión"
                else -> "Sin actividades abiertas"
            },
            aviso = if (vencidas > 0) plural(vencidas, "vencida", "vencidas") else null,
            color = if (vencidas > 0) ROJO else null,
        )
    }

    private fun viaticos(v: PerfilViaticosDto): Cuerpo {
        val partes = listOfNotNull(
            v.porComprobarCuantos?.takeIf { it > 0 }?.let { "$it por comprobar" },
            v.enTramite?.takeIf { it > 0 }?.let { "$it en trámite" },
        )
        return Cuerpo(
            // Sin nada por comprobar, «$0.00» junto a «1 en trámite» parecía que pidió cero.
            valor = SaldoViaticosRules.pesos(v.porComprobar?.takeIf { it > 0 } ?: v.enTramiteMonto ?: v.porComprobar),
            detalle = if (partes.isEmpty()) "Nada por comprobar" else partes.joinToString(" · "),
            color = if (SaldoViaticosRules.centavos(v.porComprobar) > 0) AMBAR else null,
        )
    }

    private fun vehiculo(v: PerfilVehiculoDto?): Cuerpo {
        if (v == null) return Cuerpo("Ninguno", "Sin vehículo a tu nombre")
        val estado = when (v.estado) {
            "EN_USO" -> if (!v.hasta.isNullOrBlank()) "En uso hasta el ${diaMes(v.hasta)}" else "En uso"
            "POR_RECOGER" -> if (v.porAutorizar == true) "Pedido, espera autorización" else "Aprobado, por recoger"
            else -> "Asignado a tu nombre"
        }
        return Cuerpo(v.nombre?.trim()?.ifEmpty { null } ?: "Vehículo", listOfNotNull(v.placas?.ifBlank { null }, estado).joinToString(" · "))
    }

    private fun herramienta(h: PerfilHerramientaDto): Cuerpo {
        val enMiPoder = h.enMiPoder ?: 0
        val primera = h.piezas.orEmpty().firstOrNull()
        if (enMiPoder == 0 || primera == null) return Cuerpo("0", "Sin herramienta prestada")
        val vencidas = h.vencidas ?: 0
        val nombre = primera.nombre ?: "Herramienta"
        if (vencidas > 0) {
            return Cuerpo(enMiPoder.toString(), "Devolver ya: $nombre", plural(vencidas, "vencida", "vencidas"), ROJO)
        }
        return Cuerpo(enMiPoder.toString(), "$nombre, se devuelve el ${diaMes(primera.devolverEl)}")
    }

    private fun kit(k: PerfilKitDto?): Cuerpo {
        if (k == null) return Cuerpo("Sin kit", "No tiene kit asignado")
        val valor = plural(k.piezas ?: 0, "pieza", "piezas")
        if (k.inspeccionVencida == true && !k.proximaInspeccion.isNullOrBlank()) {
            return Cuerpo(valor, "Inspección pendiente desde el ${diaMes(k.proximaInspeccion)}", color = AMBAR)
        }
        val nombres = k.nombres.orEmpty().take(3).joinToString(", ").ifEmpty { null }
        val inspeccion = k.proximaInspeccion?.takeIf { it.isNotBlank() }?.let { "inspección el ${diaMes(it)}" }
        return Cuerpo(valor, listOfNotNull(nombres, inspeccion).joinToString(" · ").ifEmpty { "Kit asignado" })
    }

    private fun rendimiento(r: PerfilRendimientoDto): Cuerpo {
        val nivel = r.nivel?.let { NIVEL[it] }
        val medidas = r.medidas ?: 0
        if (nivel == null || medidas == 0) return Cuerpo("Sin medir", "Aún no hay actividades medidas esta semana")
        val noCumplidas = r.noCumplidas ?: 0
        val partes = listOfNotNull(
            "${plural(medidas, "medida", "medidas")} esta semana",
            if (noCumplidas > 0) plural(noCumplidas, "no cumplida", "no cumplidas") else null,
        )
        return Cuerpo(nivel, partes.joinToString(" · "), color = if (r.nivel == "BAJO") AMBAR else null)
    }
}
