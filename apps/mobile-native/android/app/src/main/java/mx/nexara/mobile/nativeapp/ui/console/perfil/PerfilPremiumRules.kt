package mx.nexara.mobile.nativeapp.ui.console.perfil

import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import java.io.IOException
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import mx.nexara.mobile.nativeapp.data.api.AvisosParcheBody
import mx.nexara.mobile.nativeapp.data.api.AvisosPerfilDto
import mx.nexara.mobile.nativeapp.data.api.CambioContrasenaDto
import mx.nexara.mobile.nativeapp.data.api.CierreDispositivoDto
import mx.nexara.mobile.nativeapp.data.api.DispositivoDto
import mx.nexara.mobile.nativeapp.data.api.NoMolestarDto
import mx.nexara.mobile.nativeapp.data.api.NoMolestarParcheBody
import mx.nexara.mobile.nativeapp.data.api.MiResumenMesDto
import retrofit2.HttpException

/**
 * Reglas del Perfil premium (20-12-2026), sin Android ni Compose: se prueban en la JVM (`PerfilPremiumRulesTest`).
 * Aquí viven los textos y las decisiones; la pantalla solo los pinta. La regla de negocio es del API: nada se recalcula.
 */
object PerfilPremiumRules {

    // ── Mes de «Mis números» ────────────────────────────────────────────────

    /** El primer mes que el API deja consultar (`PRIMER_MES_CONSULTABLE`). */
    const val PRIMER_MES = "2020-01"

    private val MES = Regex("""^(\d{4})-(0[1-9]|1[0-2])$""")
    private val MESES = listOf(
        "enero", "febrero", "marzo", "abril", "mayo", "junio",
        "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
    )

    /** `AAAA-MM` del mes de [hoy]. */
    fun mesDe(hoy: LocalDate): String = "%04d-%02d".format(hoy.year, hoy.monthValue)

    fun mesValido(mes: String?): Boolean = mes != null && MES.matches(mes)

    private fun partes(mes: String): Pair<Int, Int>? =
        MES.matchEntire(mes)?.let { it.groupValues[1].toInt() to it.groupValues[2].toInt() }

    /** El mes anterior, o `null` si ya no hay datos antes (el API contesta 400). */
    fun mesAnterior(mes: String): String? {
        val (a, m) = partes(mes) ?: return null
        val anterior = if (m == 1) "%04d-12".format(a - 1) else "%04d-%02d".format(a, m - 1)
        return anterior.takeIf { it >= PRIMER_MES }
    }

    /** El mes siguiente, o `null` si todavía no llega (el API contesta 400 «Ese mes todavía no llega»). */
    fun mesSiguiente(mes: String, hoy: LocalDate): String? {
        val (a, m) = partes(mes) ?: return null
        val siguiente = if (m == 12) "%04d-01".format(a + 1) else "%04d-%02d".format(a, m + 1)
        return siguiente.takeIf { it <= mesDe(hoy) }
    }

    /** «diciembre» en el año de [hoy]; «noviembre 2025» en otro año. */
    fun etiquetaMes(mes: String, hoy: LocalDate): String {
        val (a, m) = partes(mes) ?: return mes
        val nombre = MESES[m - 1]
        return if (a == hoy.year) nombre else "$nombre $a"
    }

    // ── Mis números del mes ─────────────────────────────────────────────────

    /** Un anillo de «Mis números»: la cifra grande al centro, su título, su pie y cuánto del anillo se llena (0 a 1). */
    data class NumeroMes(
        val clave: String,
        val valor: String,
        val titulo: String,
        val pie: String,
        val fraccion: Float,
    )

    /**
     * `seMide: false` (dirección, RH externa…) y cualquier bloque nulo: no se pintan ceros, no hay tarjeta. Sin el campo
     * (servidor viejo) se pinta lo que venga.
     */
    fun seMide(r: MiResumenMesDto): Boolean = r.seMide != false && (r.horas != null || r.puntualidad != null || r.actividades != null)

    /** «112» · «98.5»: un decimal solo si hace falta, con el separador de México (el mismo de todo NxFormat). */
    fun formatoHoras(horas: Double): String {
        val redondeado = Math.round(horas * 10.0) / 10.0
        return if (redondeado == Math.floor(redondeado)) redondeado.toLong().toString()
        else String.format(Locale.forLanguageTag("es-MX"), "%.1f", redondeado)
    }

    /**
     * La cifra del mes va en horas. En la primera hora dice «<1»: en minutos competía con «Tu semana», que redondea
     * distinto («15 min» arriba y «14 min» abajo, el mismo rato).
     */
    fun horasTrabajadas(horas: Double, minutos: Int? = null): String = when {
        minutos != null && minutos in 1..59 -> "<1"
        minutos == null && horas > 0.0 && horas < 1.0 -> "<1"
        else -> formatoHoras(horas)
    }

    /** Con menos días checados que estos no se califica a nadie: un «100 %» o un «0 %» de un día no dice nada. */
    private const val DIAS_PARA_CALIFICAR = 3

    /**
     * La puntualidad es de los días que sí checó; los que no, se dicen aparte: «5 %» por 19 días sin checar acusaba de
     * llegar tarde a quien no llegó tarde. Sin el dato de retardos (servidor viejo), como venga.
     */
    fun pieDePuntualidad(puntuales: Int, esperados: Int, retardos: Int?): String {
        if (retardos == null) return "$puntuales de $esperados días"
        val checados = puntuales + retardos
        val sinChecar = (esperados - checados).coerceAtLeast(0)
        val base = "$puntuales de $checados ${if (checados == 1) "día" else "días"}"
        return if (sinChecar == 0) base else "$base · ${diasSinChecar(sinChecar)}"
    }

    /** Con «días»: «11 sin checar» a secas no se sabía de qué hablaba. */
    private fun diasSinChecar(n: Int): String = if (n == 1) "1 día sin checar" else "$n días sin checar"

    /** El porcentaje a enseñar; `null` = aún no hay con qué calificar, o faltan más días de los que checó: «100 %» con 11 sin checar engaña. */
    fun pctDePuntualidad(pct: Int?, puntuales: Int, retardos: Int?, esperados: Int = 0): Int? {
        if (retardos == null) return pct
        val checados = puntuales + retardos
        return if (checados < DIAS_PARA_CALIFICAR || esperados - checados > checados) null else porcentaje(puntuales.toDouble(), checados.toDouble())
    }

    fun numeros(r: MiResumenMesDto): List<NumeroMes> {
        if (!seMide(r)) return emptyList()
        val salida = mutableListOf<NumeroMes>()
        r.horas?.let { h ->
            val trabajadas = h.trabajadas ?: 0.0
            val plan = h.plan ?: 0.0
            salida += if (plan > 0.0) {
                NumeroMes(
                    "horas", horasTrabajadas(trabajadas, h.trabajadasMin), "Horas",
                    "de ${formatoHoras(plan)} h del mes",
                    ((h.pctDelMes ?: porcentaje(trabajadas, plan)) / 100f).coerceIn(0f, 1f),
                )
            } else {
                // Sin jornada fija (dirección 24/7 que sí se mide): no hay «de cuántas», no se inventa un anillo.
                NumeroMes("horas", horasTrabajadas(trabajadas, h.trabajadasMin), "Horas", "trabajadas en el mes", 0f)
            }
        }
        // Sin horario fijo no hay hora a la que llegar tarde: «aún sin días que medir» junto a 74.9 h se contradecía.
        val sinHorario = (r.puntualidad?.esperados ?: 0) == 0 && (r.horas?.plan ?: 0.0) <= 0.0 && (r.horas?.trabajadas ?: 0.0) > 0.0
        r.puntualidad?.takeUnless { sinHorario }?.let { p ->
            // Sin una sola hora registrada no hay puntualidad que medir: «0 %» acusaba a quien no checa.
            val sinChecadas = (p.puntuales ?: 0) == 0 && r.horas != null && (r.horas.trabajadas ?: 0.0) <= 0.0
            val pct = if (sinChecadas) null else pctDePuntualidad(p.pct, p.puntuales ?: 0, p.retardos, p.esperados ?: 0)
            salida += if (pct == null) {
                val checados = (p.puntuales ?: 0) + (p.retardos ?: 0)
                // Sin porcentaje, el hecho: «10 de 10» a tiempo. Una raya junto a «10 de 10 días» se leía como que no había dato.
                if (sinChecadas || p.retardos == null || checados == 0 || (p.esperados ?: 0) == 0) {
                    NumeroMes("puntualidad", "—", "Puntualidad", "aún sin días que medir", 0f)
                } else {
                    val sinChecar = ((p.esperados ?: 0) - checados).coerceAtLeast(0)
                    // «0 de 1 · puntualidad · a tiempo» se leía a saltos: la cifra y su renglón dicen la frase entera.
                    NumeroMes(
                        "puntualidad", "${p.puntuales ?: 0} de $checados", if (checados == 1) "Día a tiempo" else "Días a tiempo",
                        if (sinChecar > 0) diasSinChecar(sinChecar) else "", 0f,
                    )
                }
            } else {
                NumeroMes(
                    "puntualidad", "$pct%", "Puntualidad",
                    pieDePuntualidad(p.puntuales ?: 0, p.esperados ?: 0, p.retardos),
                    (pct / 100f).coerceIn(0f, 1f),
                )
            }
        }
        r.actividades?.let { a ->
            val medidas = a.medidas ?: 0
            val terminadas = a.terminadas ?: 0
            salida += if (medidas <= 0) {
                // Solo cuenta lo entregado y lo vencido: con una para hoy, «0 con plazo este mes» era falso.
                NumeroMes("actividades", "—", "Actividades", "aún sin entregas que medir", 0f)
            } else {
                NumeroMes(
                    "actividades", terminadas.toString(), if (terminadas == 1) "Actividad" else "Actividades",
                    "de $medidas con plazo",
                    (terminadas.toFloat() / medidas).coerceIn(0f, 1f),
                )
            }
        }
        return salida
    }

    private fun porcentaje(parte: Double, todo: Double): Int = if (todo > 0) Math.round(parte / todo * 100).toInt() else 0

    /** La línea bajo los anillos: cómo van las actividades del mes. `null` si no hay nada que decir. */
    fun detalleActividades(r: MiResumenMesDto): String? {
        val a = r.actividades ?: return null
        val medidas = a.medidas ?: 0
        if (medidas <= 0) return null
        val tarde = a.tarde ?: 0
        val sin = a.sinEntregar ?: 0
        if (tarde == 0 && sin == 0) return "Actividades del mes: todas a tiempo."
        val partes = mutableListOf<String>()
        a.aTiempo?.takeIf { it > 0 }?.let { partes += "$it a tiempo" }
        if (tarde > 0) partes += "$tarde con retraso"
        if (sin > 0) partes += if (sin == 1) "1 sin entregar" else "$sin sin entregar"
        return partes.joinToString(" · ")
    }

    /** Lo que lee TalkBack de los tres anillos en una sola frase. */
    fun descripcionNumeros(numeros: List<NumeroMes>): String =
        numeros.joinToString(". ") { n ->
            // «<1» se lee «menos de 1»; sin renglón de abajo no queda una coma colgando.
            "${n.titulo}: ${n.valor.replace("<", "menos de ")}" + if (n.pie.isEmpty()) "" else ", ${n.pie}"
        }

    // ── Un solo aviso ───────────────────────────────────────────────────────

    /**
     * Sin señal fallan todas las lecturas a la vez. Cuando el perfil ya dice que no cargó, las secciones que tampoco
     * llegaron no repiten su aviso ni su «Reintentar»: el del perfil las vuelve a pedir todas. Mientras el perfil sigue
     * cargando tampoco lo pintan: saldría un instante y se quitaría al llegar el aviso del perfil.
     */
    fun unSoloAviso(cargando: Boolean, errorDelPerfil: String?): Boolean = cargando || !errorDelPerfil.isNullOrBlank()

    /**
     * «Guardar perfil» manda TODOS los campos y el servidor guarda vacío lo que llega vacío. Sin haber leído el perfil
     * (no cargó, o sigue cargando) no se guarda: borraba teléfono, CURP, RFC y domicilio.
     */
    fun puedeGuardarDatos(leido: Boolean, cargando: Boolean, guardando: Boolean, errorDeCarga: String?): Boolean =
        leido && !cargando && !guardando && errorDeCarga.isNullOrBlank()

    // ── Perfil completo (anillo de la foto) ─────────────────────────────────

    /** El anillo de la foto: «perfil completo» de 0 a 1 (los 7 campos que cuenta la web). */
    fun fraccionPerfil(porcentaje: Int): Float = (porcentaje / 100f).coerceIn(0f, 1f)

    /** «En jornada · 08:52» si ya entró y no ha salido; `null` si no (no se inventa un estado). */
    fun chipJornada(entradaHhmm: String?, salidaHhmm: String?): String? = when {
        entradaHhmm == null -> null
        salidaHhmm != null -> "Jornada cerrada · $salidaHhmm"
        else -> "En jornada · $entradaHhmm"
    }

    fun chipNumeroEmpleado(numero: String?): String? =
        numero?.trim()?.takeIf { it.isNotEmpty() && it != "—" }?.let { "N.º $it" }

    // ── Avisos y No molestar ────────────────────────────────────────────────

    data class AvisoFila(val clave: String, val titulo: String, val descripcion: String?, val activo: Boolean)
    data class GrupoAvisos(val clave: String, val titulo: String, val filas: List<AvisoFila>)

    private val TITULOS_DE_GRUPO = mapOf(
        "actividades" to "Actividades",
        "chat" to "Chat",
        "aprobaciones" to "Aprobaciones y pagos",
    )

    /** Las categorías del API en sus grupos, en el orden en que vienen. Sin título propio, el de la clave o «Otros avisos». */
    fun agrupar(dto: AvisosPerfilDto): List<GrupoAvisos> {
        val orden = LinkedHashMap<String, MutableList<AvisoFila>>()
        val titulos = HashMap<String, String>()
        dto.categorias.orEmpty().forEach { c ->
            val grupo = c.grupo?.takeIf { it.isNotBlank() } ?: "otros"
            orden.getOrPut(grupo) { mutableListOf() } += AvisoFila(
                clave = c.clave,
                titulo = c.titulo?.takeIf { it.isNotBlank() } ?: c.clave,
                descripcion = c.descripcion?.takeIf { it.isNotBlank() },
                activo = c.activo != false,
            )
            c.grupoTitulo?.takeIf { it.isNotBlank() }?.let { titulos.putIfAbsent(grupo, it) }
        }
        return orden.map { (g, filas) -> GrupoAvisos(g, titulos[g] ?: TITULOS_DE_GRUPO[g] ?: "Otros avisos", filas) }
    }

    private val HORA = Regex("""^([01]\d|2[0-3]):[0-5]\d$""")

    fun horaValida(hhmm: String?): Boolean = hhmm != null && HORA.matches(hhmm)

    /** «07:05» a partir de la hora y el minuto de un selector. */
    fun hhmm(hora: Int, minuto: Int): String = "%02d:%02d".format(hora.coerceIn(0, 23), minuto.coerceIn(0, 59))

    fun horaDe(hhmm: String?): Int = hhmm?.takeIf(::horaValida)?.substring(0, 2)?.toInt() ?: 0
    fun minutoDe(hhmm: String?): Int = hhmm?.takeIf(::horaValida)?.substring(3, 5)?.toInt() ?: 0

    /** El API rechaza `desde == hasta`: se dice aquí, antes de mandar. `null` = vale. */
    fun errorHorario(desde: String?, hasta: String?): String? = when {
        !horaValida(desde) || !horaValida(hasta) -> "Elige una hora válida."
        desde == hasta -> "La hora de inicio y la de fin no pueden ser la misma."
        else -> null
    }

    /** «21:00 a 07:00» y, si cruza la medianoche, se aclara con «de la noche a la mañana» en la nota de la pantalla. */
    fun rangoSilencio(nm: NoMolestarDto?): String = "${nm?.desde ?: "21:00"} a ${nm?.hasta ?: "07:00"}"

    /** El subtítulo de «Avisos» en la lista de Preferencias. */
    fun resumenAvisos(dto: AvisosPerfilDto?): String {
        dto ?: return "Actividades, chat y aprobaciones"
        val apagados = dto.categorias.orEmpty().count { it.activo == false }
        val silencio = dto.noMolestar?.activo == true
        val apagadosTexto = if (apagados == 1) "1 apagado" else "$apagados apagados"
        return when {
            apagados == 0 && !silencio -> "Todos encendidos"
            apagados > 0 && silencio -> "$apagadosTexto · silencio ${rangoSilencio(dto.noMolestar)}"
            apagados > 0 -> apagadosTexto
            else -> "Silencio ${rangoSilencio(dto.noMolestar)}"
        }
    }

    /** La nota al pie: lo que el servidor dice que no se puede apagar (`siempre`). No promete lo que el API no hace. */
    fun notaSiempreSuena(dto: AvisosPerfilDto?): String {
        val titulos = dto?.siempre.orEmpty().mapNotNull { it.titulo?.takeIf { t -> t.isNotBlank() } }
        if (titulos.isEmpty()) return "Las llamadas y las alertas de seguridad siempre suenan."
        val lista = titulos.map { it.replaceFirstChar { c -> c.lowercase() } }
        val texto = if (lista.size == 1) lista[0] else lista.dropLast(1).joinToString(", ") + " y " + lista.last()
        return "Siempre suenan: $texto."
    }

    fun parcheCategoria(clave: String, activo: Boolean): AvisosParcheBody = AvisosParcheBody(categorias = mapOf(clave to activo))

    fun parcheNoMolestar(activo: Boolean? = null, desde: String? = null, hasta: String? = null): AvisosParcheBody =
        AvisosParcheBody(noMolestar = NoMolestarParcheBody(activo, desde, hasta))

    /** Lo que se ve al instante, antes de que conteste el servidor (si falla, se vuelve a lo anterior). */
    fun aplicarParche(dto: AvisosPerfilDto, parche: AvisosParcheBody): AvisosPerfilDto {
        val categorias = dto.categorias?.map { c ->
            parche.categorias?.get(c.clave)?.let { c.copy(activo = it) } ?: c
        }
        val nm = parche.noMolestar?.let { p ->
            val actual = dto.noMolestar ?: NoMolestarDto()
            actual.copy(activo = p.activo ?: actual.activo, desde = p.desde ?: actual.desde, hasta = p.hasta ?: actual.hasta)
        } ?: dto.noMolestar
        return dto.copy(categorias = categorias, noMolestar = nm)
    }

    /**
     * El parche que deshace [parche] sobre lo que había [antes]: si falla el guardado de una fila, solo esa fila vuelve a su
     * valor (otra que siga en vuelo no se pisa).
     */
    fun inversoDe(antes: AvisosPerfilDto, parche: AvisosParcheBody): AvisosParcheBody {
        val categorias = parche.categorias?.keys?.associateWith { k -> antes.categorias?.firstOrNull { it.clave == k }?.activo != false }
        val nm = parche.noMolestar?.let { p ->
            val a = antes.noMolestar
            NoMolestarParcheBody(
                activo = if (p.activo != null) a?.activo == true else null,
                desde = if (p.desde != null) a?.desde else null,
                hasta = if (p.hasta != null) a?.hasta else null,
            )
        }
        return AvisosParcheBody(categorias = categorias, noMolestar = nm)
    }

    // ── Dispositivos con sesión ─────────────────────────────────────────────

    enum class TipoEquipo { Movil, Tablet, Escritorio }

    fun tipoDeEquipo(d: DispositivoDto): TipoEquipo = when (d.tipo?.trim()?.lowercase()) {
        "móvil", "movil", "mobile" -> TipoEquipo.Movil
        "tablet" -> TipoEquipo.Tablet
        else -> TipoEquipo.Escritorio
    }

    private val FECHA_CORTA = DateTimeFormatter.ofPattern("d 'de' MMM", Locale.forLanguageTag("es-MX"))

    /** «ahora», «hace 5 min», «hace 3 h», «ayer», «hace 4 días», «12 de dic». `null` si la fecha no se puede leer. */
    fun tiempoRelativo(iso: String?, ahora: Instant, zona: ZoneId = ZoneId.of("America/Mexico_City")): String? {
        val instante = iso?.takeIf { it.isNotBlank() }?.let { runCatching { Instant.parse(it) }.getOrNull() } ?: return null
        val d = Duration.between(instante, ahora)
        if (d.isNegative || d.toMinutes() < 1) return "ahora"
        val minutos = d.toMinutes()
        val horas = d.toHours()
        val dias = d.toDays()
        return when {
            minutos < 60 -> "hace $minutos min"
            horas < 24 -> "hace $horas h"
            dias < 2 -> "ayer"
            dias < 30 -> "hace $dias días"
            else -> FECHA_CORTA.format(instante.atZone(zona)).replace(".", "")
        }
    }

    /** La línea bajo el nombre del equipo. La sesión de este teléfono dice «Este teléfono»; las demás, su último uso y su red. */
    fun lineaDispositivo(d: DispositivoDto, ahora: Instant): String {
        val uso = tiempoRelativo(d.ultimoUso, ahora)
        val partes = mutableListOf<String>()
        if (d.actual == true) {
            partes += "Este teléfono"
            partes += "activo ahora"
        } else {
            partes += uso?.let { if (it == "ahora") "Activo ahora" else "Último uso $it" } ?: "Sesión abierta"
            d.ip?.takeIf { it.isNotBlank() }?.let { partes += "red $it" }
        }
        return partes.joinToString(" · ")
    }

    /** «Este teléfono y 1 más» (la maqueta: «Este iPhone y 1 más»). */
    fun resumenDispositivos(lista: List<DispositivoDto>?): String {
        lista ?: return "Equipos donde tienes la sesión abierta"
        val otros = lista.count { it.actual != true }
        val esteTelefono = lista.any { it.actual == true }
        return when {
            lista.isEmpty() -> "Sin sesiones abiertas"
            esteTelefono && otros == 0 -> "Solo este teléfono"
            esteTelefono -> "Este teléfono y $otros más"
            lista.size == 1 -> "1 sesión abierta"
            else -> "${lista.size} sesiones abiertas"
        }
    }

    data class MensajeCierre(val texto: String, val advertencia: Boolean)

    /** Qué se le dice a la persona tras cerrar un equipo: doble toque, avisos que no se pudieron quitar o todo bien. */
    fun mensajeCierre(nombre: String?, c: CierreDispositivoDto): MensajeCierre {
        val equipo = nombre?.takeIf { it.isNotBlank() } ?: "ese equipo"
        return when {
            // `avisosQuitados: null` = no se pudieron quitar los avisos del equipo; repetir el cierre lo reintenta (aunque ya estuviera cerrada).
            c.avisosQuitados == null ->
                MensajeCierre("Cerramos la sesión de $equipo, pero no pudimos quitar sus avisos. Toca «Reintentar» para quitarlos.", advertencia = true)
            c.yaCerrada == true -> MensajeCierre("La sesión de $equipo ya estaba cerrada.", advertencia = false)
            else -> MensajeCierre("Cerramos la sesión de $equipo.", advertencia = false)
        }
    }

    // ── Cambiar contraseña ──────────────────────────────────────────────────

    enum class CampoContrasena { Actual, Nueva, Confirmar, General }

    /** `bloqueoMinutos` ≠ null: la cuenta quedó bloqueada (429); la pantalla no deja reintentar hasta que pase. */
    data class ErrorContrasena(
        val campo: CampoContrasena,
        val mensaje: String,
        val bloqueoMinutos: Int? = null,
        val intentosRestantes: Int? = null,
    )

    const val MENSAJE_POLITICA = "Usa al menos 8 caracteres, con letras y números."

    /** Misma regla de las altas (`contrasenaAceptable`): 8 a 72 caracteres, con letras y números, y ≤ 72 bytes (bcrypt). */
    fun contrasenaAceptable(valor: String): Boolean =
        valor.length in 8..72 && valor.toByteArray(Charsets.UTF_8).size <= 72 &&
            valor.any { it in 'A'..'Z' || it in 'a'..'z' } && valor.any { it in '0'..'9' }

    /** Los errores que se pueden ver sin llamar al servidor. Vacío = se puede enviar. */
    fun validarContrasena(actual: String, nueva: String, confirmar: String): Map<CampoContrasena, String> {
        val e = LinkedHashMap<CampoContrasena, String>()
        if (actual.isEmpty()) e[CampoContrasena.Actual] = "Escribe tu contraseña actual."
        when {
            nueva.isEmpty() -> e[CampoContrasena.Nueva] = "Escribe tu contraseña nueva."
            !contrasenaAceptable(nueva) -> e[CampoContrasena.Nueva] = MENSAJE_POLITICA
            nueva == actual -> e[CampoContrasena.Nueva] = "La contraseña nueva debe ser distinta de la actual."
        }
        if (nueva.isNotEmpty() && confirmar.isEmpty()) e[CampoContrasena.Confirmar] = "Repite la contraseña nueva."
        else if (nueva.isNotEmpty() && confirmar != nueva) e[CampoContrasena.Confirmar] = "No coincide con la contraseña nueva."
        return e
    }

    /** De 0 (vacía) a 3 (fuerte): solo orienta, el API decide. */
    fun fuerza(nueva: String): Int {
        if (nueva.isEmpty()) return 0
        if (!contrasenaAceptable(nueva)) return 1
        val variedad = listOf(
            nueva.any { it in 'a'..'z' }, nueva.any { it in 'A'..'Z' }, nueva.any { it in '0'..'9' }, nueva.any { !it.isLetterOrDigit() },
        ).count { it }
        return if (nueva.length >= 12 && variedad >= 3) 3 else 2
    }

    fun etiquetaFuerza(nivel: Int): String = when (nivel) {
        0 -> ""
        1 -> "Débil"
        2 -> "Aceptable"
        else -> "Fuerte"
    }

    private val moshi: Moshi = Moshi.Builder().build()
    private val adaptadorMapa = moshi.adapter<Map<String, Any?>>(Types.newParameterizedType(Map::class.java, String::class.java, Any::class.java))

    /** El cuerpo de error del API (`{ statusCode, code, message, intentosRestantes, minutos }`) como mapa; vacío si no es JSON. */
    internal fun cuerpoComoMapa(cuerpo: String): Map<String, Any?> =
        runCatching { adaptadorMapa.fromJson(cuerpo.trim()) }.getOrNull().orEmpty()

    private fun texto(m: Map<String, Any?>, clave: String): String? = when (val v = m[clave]) {
        is String -> v.trim().takeIf { it.isNotEmpty() }
        is List<*> -> v.filterIsInstance<String>().joinToString(". ").takeIf { it.isNotBlank() }
        else -> null
    }

    private fun entero(m: Map<String, Any?>, clave: String): Int? = (m[clave] as? Number)?.toInt()

    /**
     * El error de `POST me/contrasena` por campo. Un 400 NUNCA es sesión vencida: la contraseña actual mal escrita se
     * dice junto al campo y la sesión sigue abierta. 429: bloqueo con sus minutos.
     */
    fun errorDeContrasena(http: Int, cuerpo: String): ErrorContrasena {
        val m = cuerpoComoMapa(cuerpo)
        val codigo = texto(m, "code")
        val mensajeDelServidor = texto(m, "message")
        return when {
            http == 429 -> {
                val minutos = entero(m, "minutos") ?: if (codigo == "CUENTA_BLOQUEADA") 15 else null
                ErrorContrasena(
                    CampoContrasena.General,
                    if (minutos != null) "Demasiados intentos. Vuelve a intentarlo en $minutos ${if (minutos == 1) "minuto" else "minutos"}."
                    else "Demasiados intentos. Espera unos minutos y vuelve a intentarlo.",
                    bloqueoMinutos = minutos ?: 15,
                )
            }
            codigo == "CONTRASENA_ACTUAL_INCORRECTA" -> {
                val restantes = entero(m, "intentosRestantes")
                val extra = when {
                    restantes == null -> ""
                    restantes <= 0 -> ""
                    restantes == 1 -> " Te queda 1 intento."
                    else -> " Te quedan $restantes intentos."
                }
                ErrorContrasena(CampoContrasena.Actual, "La contraseña actual no es correcta.$extra", intentosRestantes = restantes)
            }
            codigo == "FALTA_CONTRASENA_ACTUAL" -> ErrorContrasena(CampoContrasena.Actual, "Escribe tu contraseña actual.")
            codigo == "FALTA_CONTRASENA_NUEVA" -> ErrorContrasena(CampoContrasena.Nueva, "Escribe tu contraseña nueva.")
            codigo == "CONTRASENA_NUEVA_DEBIL" -> ErrorContrasena(CampoContrasena.Nueva, mensajeDelServidor ?: MENSAJE_POLITICA)
            codigo == "CONTRASENA_IGUAL" -> ErrorContrasena(CampoContrasena.Nueva, "La contraseña nueva debe ser distinta de la actual.")
            http == 400 -> ErrorContrasena(CampoContrasena.General, mensajeDelServidor ?: "Revisa los datos e inténtalo de nuevo.")
            http == 401 || http == 403 ->
                ErrorContrasena(CampoContrasena.General, "Tu cuenta no puede cambiar su contraseña desde la app.")
            http in 500..599 -> ErrorContrasena(CampoContrasena.General, "El servidor no pudo guardar el cambio. Inténtalo en unos minutos.")
            else -> ErrorContrasena(CampoContrasena.General, mensajeDelServidor ?: "No se pudo cambiar la contraseña.")
        }
    }

    /** La excepción de red a [ErrorContrasena]: sin señal no se pierde lo escrito. */
    fun errorDeContrasena(e: Throwable): ErrorContrasena = when (e) {
        is HttpException -> errorDeContrasena(e.code(), runCatching { e.response()?.errorBody()?.string() }.getOrNull().orEmpty())
        is IOException -> ErrorContrasena(CampoContrasena.General, "Sin conexión. Revisa tu red e inténtalo de nuevo.")
        else -> ErrorContrasena(CampoContrasena.General, e.message?.takeIf { it.isNotBlank() } ?: "No se pudo cambiar la contraseña.")
    }

    data class ResultadoContrasena(val titulo: String, val detalle: String, val advertencia: Boolean)

    /**
     * La contraseña YA cambió. `sesionesCerradas: null` no es 0 («no pudimos cerrarlas»): se muestra `avisoSesiones`.
     */
    fun resultadoContrasena(r: CambioContrasenaDto): ResultadoContrasena {
        val aviso = r.avisoSesiones?.takeIf { it.isNotBlank() }
        val cerradas = r.sesionesCerradas
        val detalle = when {
            aviso != null -> aviso
            cerradas == null -> "Tu contraseña cambió."
            cerradas == 0 -> "No había otras sesiones abiertas."
            cerradas == 1 -> "Cerramos la sesión de 1 equipo más."
            else -> "Cerramos las sesiones de $cerradas equipos más."
        }
        return ResultadoContrasena("Contraseña cambiada", detalle, advertencia = aviso != null)
    }

    // ── Foto ────────────────────────────────────────────────────────────────

    /** El tope del API (`FOTO_MAX_BYTES`): más pesa → 413. */
    const val FOTO_MAX_BYTES = 8 * 1024 * 1024

    /** Lado largo al que se baja la foto antes de subirla (el API la deja en 1024 px; con margen para recortar). */
    const val FOTO_LADO_MAX = 1600

    /** Los grados que hay que girar una foto según su orientación EXIF (1 a 8); sin dato, 0. */
    fun gradosExif(orientacion: Int): Int = when (orientacion) {
        3, 4 -> 180
        6, 5 -> 90
        8, 7 -> 270
        else -> 0
    }

    /** Las orientaciones 2, 4, 5 y 7 además están en espejo. */
    fun espejoExif(orientacion: Int): Boolean = orientacion in setOf(2, 4, 5, 7)

    /** Factor de muestreo (potencia de 2) para decodificar una imagen sin cargarla entera. */
    fun muestreo(ancho: Int, alto: Int, ladoObjetivo: Int = FOTO_LADO_MAX): Int {
        var m = 1
        val lado = maxOf(ancho, alto)
        while (lado / (m * 2) >= ladoObjetivo) m *= 2
        return m
    }

    fun errorDeFoto(http: Int, cuerpo: String): String {
        val mensaje = texto(cuerpoComoMapa(cuerpo), "message")
        return when {
            http == 413 -> "La foto pesa más de 8 MB. Elige otra o tómala de nuevo."
            http == 400 -> mensaje ?: "Esa imagen no se pudo usar. Elige una foto JPG, PNG o WebP."
            http == 403 -> "Tu cuenta no puede cambiar su foto desde la app."
            http in 500..599 -> "El servidor no pudo guardar la foto. Inténtalo en unos minutos."
            else -> mensaje ?: "No se pudo cambiar la foto."
        }
    }

    fun errorDeFoto(e: Throwable): String = when (e) {
        is HttpException -> errorDeFoto(e.code(), runCatching { e.response()?.errorBody()?.string() }.getOrNull().orEmpty())
        is IOException -> "Sin conexión. Revisa tu red e inténtalo de nuevo."
        else -> e.message?.takeIf { it.isNotBlank() } ?: "No se pudo cambiar la foto."
    }

    // ── Errores de lectura (mis números, avisos, dispositivos) ──────────────

    /** El mensaje de una lectura que falló, en una frase y sin «HTTP 400». */
    fun errorDeLectura(e: Throwable, quePedia: String): String = when (e) {
        is HttpException -> {
            val cuerpo = runCatching { e.response()?.errorBody()?.string() }.getOrNull().orEmpty()
            val mensaje = texto(cuerpoComoMapa(cuerpo), "message")
            when {
                e.code() in 500..599 -> "No se pudo cargar $quePedia. Inténtalo en unos minutos."
                e.code() == 400 && mensaje != null -> mensaje
                else -> "No se pudo cargar $quePedia."
            }
        }
        is IOException -> "Sin conexión. Revisa tu red e inténtalo de nuevo."
        else -> "No se pudo cargar $quePedia."
    }

    /** `403` de `resumen-mes` («Sin empresa activa»): la tarjeta se esconde, no se muestra un error. */
    fun esSinPermiso(e: Throwable): Boolean = (e as? HttpException)?.code() == 403

    /** Un error de guardado (Avisos, cerrar equipo) en una frase. */
    fun errorDeGuardado(e: Throwable, queHacia: String): String = when (e) {
        is HttpException -> {
            val cuerpo = runCatching { e.response()?.errorBody()?.string() }.getOrNull().orEmpty()
            val mensaje = texto(cuerpoComoMapa(cuerpo), "message")
            when {
                e.code() in 500..599 -> "No se pudo $queHacia. Inténtalo en unos minutos."
                (e.code() == 400 || e.code() == 404) && mensaje != null -> mensaje
                else -> "No se pudo $queHacia."
            }
        }
        is IOException -> "Sin conexión: no se pudo $queHacia. Inténtalo de nuevo."
        else -> "No se pudo $queHacia."
    }

    // ── Textos fijos de las filas de Preferencias ───────────────────────────

    fun resumenSeguridad(bloqueoActivo: Boolean, disponible: Boolean, minutosEtiqueta: String): String = when {
        !disponible -> "Activa huella, rostro o PIN en los ajustes del teléfono"
        !bloqueoActivo -> "Bloqueo apagado"
        else -> "Bloqueo activado · $minutosEtiqueta"
    }

    /** «Al salir» → «al salir»; «5 min» → «a los 5 min». */
    fun cuandoPide(etiqueta: String): String = when {
        etiqueta.equals("Al salir", ignoreCase = true) -> "al volver a la app"
        else -> "tras $etiqueta"
    }

    /** «Samsung SM-S911B» o «Pixel 8»: el fabricante solo si el modelo no lo trae ya. */
    fun nombreTelefono(fabricante: String?, modelo: String?): String {
        val m = modelo?.trim().orEmpty()
        val f = fabricante?.trim().orEmpty().replaceFirstChar { it.uppercase() }
        return when {
            m.isEmpty() -> f.ifEmpty { "Este teléfono" }
            f.isEmpty() || m.startsWith(f, ignoreCase = true) -> m
            else -> "$f $m"
        }
    }

    /** La versión que se copia para soporte: lo mínimo para ubicar un problema, sin datos personales. */
    fun datosParaSoporte(version: String, modelo: String, android: String, correo: String?): String = buildString {
        append("NEXARA ").append(version).append('\n')
        append("Teléfono: ").append(modelo).append(" · Android ").append(android).append('\n')
        correo?.takeIf { it.isNotBlank() }?.let { append("Cuenta: ").append(it).append('\n') }
    }.trimEnd()
}
