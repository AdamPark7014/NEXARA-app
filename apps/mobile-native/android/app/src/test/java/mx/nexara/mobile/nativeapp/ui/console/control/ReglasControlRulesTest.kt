package mx.nexara.mobile.nativeapp.ui.console.control

import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.Instant
import java.time.ZoneId
import mx.nexara.mobile.nativeapp.data.api.ConfigLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.FlujoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ParametroEmpresaDto
import mx.nexara.mobile.nativeapp.data.api.PasoFirmaDto
import mx.nexara.mobile.nativeapp.data.api.ResumenControlDto
import mx.nexara.mobile.nativeapp.data.api.PersonaDeLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.TandaLlamadasDto
import mx.nexara.mobile.nativeapp.data.api.VistaConfigLlamadasDto
import mx.nexara.mobile.nativeapp.data.offline.OfflineHttpInterceptor
import mx.nexara.mobile.nativeapp.ui.console.control.ReglasControlRules.Posicion
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Mismos casos que `ReglasControlRulesTests.swift`. */
class ReglasControlRulesTest {

    private val zona = ZoneId.of("GMT-06:00")
    private val ahora = Instant.parse("2026-11-30T15:00:00Z")
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    private fun resumen(pausa: Boolean = false) = moshi.adapter(ResumenControlDto::class.java).fromJson(
        """
        {"interruptores": {"ok": true, "datos": [
           {"clave": "traslados.exigir_destino", "tipo": "parametro", "titulo": "Pedir de qué proyecto es", "descripcion": "Un traslado no se guarda sin dueño.", "posicion": "activo", "desde": "2026-11-20T18:00:00Z", "alBajar": "Se podrán guardar sin dueño."},
           {"clave": "visibilidad.compartimentada", "tipo": "plataforma", "titulo": "Cada quien ve solo lo suyo", "descripcion": "Cotizaciones y precios.", "posicion": "apagado", "alSubir": "Cada quien ve lo suyo.", "aviso": "Avisa antes."},
           {"clave": "fija.una", "tipo": "fija", "titulo": "Un día por actividad", "descripcion": "Nada dura más.", "posicion": "activo", "desde": "2026-11-20"}
         ]},
         "reglas": {"ok": true, "datos": {"todasApagadas": $pausa, "reglas": [
           {"clave": "edicion_simultanea", "descripcion": "Avisa si dos editan.", "modo": "aprendizaje", "dias": 14, "desde": "2026-11-01", "listoParaDecidir": true, "total": {"evaluadas": 1200, "choques": 4, "aplicadas": 0}}
         ]}},
         "funciones": {"ok": true, "datos": {"botonRojo": $pausa, "funciones": [
           {"clave": "piloto.expediente", "titulo": "Historial", "descripcion": "Guarda quién cambió qué.", "posicion": "observar"}
         ]}}}
        """.trimIndent(),
    )!!

    @Test
    fun lasReglasSeJuntanPorEstadoYPrimeroLoQueYaSeDecide() {
        val filas = ReglasControlRules.filas(resumen(), ahora, zona)
        val g = ReglasControlRules.grupos(filas)
        assertEquals(listOf("Listas para decidir", "Activas", "Aprendiendo", "Apagadas"), g.map { it.titulo })
        assertEquals("14 días cumplidos · Habría actuado 4 veces: 1,200 casos revisados.", ReglasControlRules.detalle(g[0].filas[0]))
        assertEquals("Desde 20 nov", ReglasControlRules.detalle(g[1].filas[0]))
        assertEquals("Desde 20 nov", ReglasControlRules.detalle(g[1].filas[1]))
        assertFalse(ReglasControlRules.faltan(resumen()))
        assertTrue(ReglasControlRules.faltan(ResumenControlDto()))
    }

    @Test
    fun diceQueCambiaAntesDeMover() {
        val f = ReglasControlRules.filas(resumen(), ahora, zona).associateBy { it.clave }
        assertEquals("Se podrán guardar sin dueño.", ReglasControlRules.queCambia(f.getValue("traslados.exigir_destino"), Posicion.APAGADO))
        assertEquals("Cada quien ve lo suyo. Avisa antes.", ReglasControlRules.queCambia(f.getValue("visibilidad.compartimentada"), Posicion.ACTIVO))
        assertEquals("Empieza a actuar. Avisa si dos editan.", ReglasControlRules.queCambia(f.getValue("edicion_simultanea"), Posicion.ACTIVO))
        assertEquals("Deja de hacerlo por completo.", ReglasControlRules.queCambia(f.getValue("piloto.expediente"), Posicion.APAGADO))
        assertEquals("", ReglasControlRules.queCambia(f.getValue("piloto.expediente"), Posicion.OBSERVAR))
    }

    @Test
    fun enPausaLasNuevasNoSeMuevenYLasFijasNunca() {
        val f = ReglasControlRules.filas(resumen(pausa = true), ahora, zona).associateBy { it.clave }
        assertTrue(ReglasControlRules.porQueFija(f.getValue("edicion_simultanea"), true)!!.contains("en pausa"))
        assertTrue(ReglasControlRules.porQueFija(f.getValue("fija.una"), true)!!.contains("Siempre está activa"))
        assertNull(ReglasControlRules.porQueFija(f.getValue("piloto.expediente"), true))
    }

    private val parametros: List<ParametroEmpresaDto> = moshi.adapter<List<ParametroEmpresaDto>>(Types.newParameterizedType(List::class.java, ParametroEmpresaDto::class.java)).fromJson(
        """
        [{"clave": "jornada.gracia_min", "etiqueta": "Tolerancia", "ayuda": "Minutos.", "grupo": "Jornada", "tipo": "entero", "porOmision": 15, "min": 0, "max": 60, "unidad": "min", "valor": 20, "esPorOmision": false, "activo": true},
         {"clave": "traslados.pasaje_tarifa", "etiqueta": "Pasaje", "grupo": "Traslados", "tipo": "decimal", "porOmision": 8.5, "min": 0, "max": 200, "unidad": "$", "valor": 8.5, "esPorOmision": true, "activo": true},
         {"clave": "cotizaciones.exigir_destino", "etiqueta": "Exigir", "ayuda": "Con 1, no sale. Con 0 no se exige.", "grupo": "Cotizaciones", "tipo": "entero", "porOmision": 1, "min": 0, "max": 1, "valor": 1, "activo": true},
         {"clave": "asistente.donde", "etiqueta": "Dónde", "grupo": "Asistente", "tipo": "lista", "porOmision": "privado, grupos", "opciones": [{"valor": "privado", "etiqueta": "Chat privado"}, {"valor": "grupos", "etiqueta": "Grupos"}, {"valor": "publico", "etiqueta": "Página"}], "valor": "privado", "esPorOmision": false, "activo": true},
         {"clave": "traslados.exigir_destino", "etiqueta": "Repetido", "grupo": "Traslados", "tipo": "entero", "porOmision": 1, "min": 0, "max": 1, "valor": 1, "activo": true}]
        """.trimIndent(),
    )!!

    @Test
    fun losParametrosSeLeenConSuUnidadYSinRepetirLasReglas() {
        val p = ReglasControlRules.parametros(parametros, setOf("traslados.exigir_destino")).associateBy { it.clave }
        assertEquals(4, p.size)
        assertEquals("20 min", ReglasControlRules.visible(p.getValue("jornada.gracia_min")))
        assertEquals("De 0 min a 60 min", ReglasControlRules.rango(p.getValue("jornada.gracia_min")))
        assertEquals("$8.50", ReglasControlRules.visible(p.getValue("traslados.pasaje_tarifa")))
        assertEquals("Chat privado", ReglasControlRules.visible(p.getValue("asistente.donde")))
        val exigir = p.getValue("cotizaciones.exigir_destino")
        assertTrue(exigir.siNo)
        assertEquals("Prendido", ReglasControlRules.visible(exigir))
        assertEquals("Prendido: no sale. Apagado: no se exige.", exigir.ayuda)
    }

    @Test
    fun avisaAntesDeMandarLoQueElServidorRechazaria() {
        val p = ReglasControlRules.parametros(parametros, emptySet()).associateBy { it.clave }
        val gracia = p.getValue("jornada.gracia_min")
        assertEquals("Sigue igual que antes", ReglasControlRules.falta(gracia, "20"))
        assertEquals("El máximo es 60 min", ReglasControlRules.falta(gracia, "61"))
        assertEquals("Va sin decimales", ReglasControlRules.falta(gracia, "10.5"))
        assertEquals("Escribe un número", ReglasControlRules.falta(gracia, "x"))
        assertNull(ReglasControlRules.falta(gracia, "10"))
        assertEquals("9.25", ReglasControlRules.limpio(p.getValue("traslados.pasaje_tarifa"), " 9,250 "))
        val donde = p.getValue("asistente.donde")
        assertEquals("Elige al menos una opción", ReglasControlRules.falta(donde, ""))
        assertEquals("privado, publico", ReglasControlRules.limpio(donde, "publico, privado"))
    }

    @Test
    fun lasLlamadasSeCambianSinTocarAQuienLeSuenan() {
        val c = ConfigLlamadasDto(activo = false, iaRecepcion = true, minuta = true, invitadosPorLink = true, timbreSeg = 20, carriles = mapOf("SOPORTE" to listOf(TandaLlamadasDto(listOf(3, 4)))))
        val filas = ReglasControlRules.llamadas(c)
        assertEquals(listOf("Apagado", "Prendido", "Prendido", "Prendido", "20 s"), filas.map { ReglasControlRules.visible(it) })
        assertTrue(filas.none { it.ajustado })
        val nueva = ReglasControlRules.conCambio(c, filas[0].clave, "1")
        assertEquals(true, nueva.activo)
        assertEquals(c.carriles, nueva.carriles)
        assertEquals(30, ReglasControlRules.conCambio(c, filas[4].clave, "30").timbreSeg)
    }

    @Test
    fun seEligeAQuienLeSuenaCadaArea() {
        val c = ConfigLlamadasDto(activo = true, carriles = mapOf("SOPORTE" to listOf(TandaLlamadasDto(listOf(3, 4)), TandaLlamadasDto(listOf(5))), "DIRECCION" to listOf(TandaLlamadasDto(listOf(9)))))
        val v = VistaConfigLlamadasDto(
            c, true,
            personas = listOf(PersonaDeLlamadasDto(3, "Ana", true), PersonaDeLlamadasDto(4, "Beto", true), PersonaDeLlamadasDto(5, "Caro", false), PersonaDeLlamadasDto(9, "Dani", true)),
            equipo = listOf(PersonaDeLlamadasDto(3, "Ana"), PersonaDeLlamadasDto(4, "Beto"), PersonaDeLlamadasDto(9, "Dani")),
        )
        val antes = ReglasControlRules.tandas(c, "SOPORTE")!!
        assertEquals("Ana y Beto, luego Caro", ReglasControlRules.resumenTandas(v, antes))
        assertEquals(ReglasControlRules.AREA_SIN_NADIE, ReglasControlRules.resumenTandas(v, ReglasControlRules.tandas(c, "COMERCIAL")!!))
        assertNull(ReglasControlRules.tandas(ConfigLlamadasDto(), "SOPORTE"))
        assertEquals(listOf(9L to "Dani"), ReglasControlRules.porAgregar(v, antes))
        assertEquals("Quita a Caro: ya no está activo", ReglasControlRules.faltaTandas(v, antes, antes))
        val nuevas = listOf(listOf(3L, 4L), listOf(9L), emptyList())
        assertNull(ReglasControlRules.faltaTandas(v, antes, nuevas))
        assertEquals("Sigue igual que antes", ReglasControlRules.faltaTandas(v, listOf(listOf(3L)), listOf(listOf(3L), emptyList())))
        val guardada = ReglasControlRules.conTandas(c, "SOPORTE", nuevas)
        assertEquals(listOf(TandaLlamadasDto(listOf(3, 4)), TandaLlamadasDto(listOf(9))), guardada.carriles!!["SOPORTE"])
        assertEquals(c.carriles!!["DIRECCION"], guardada.carriles!!["DIRECCION"])
        assertEquals(true, guardada.activo)
    }

    @Test
    fun laCadenaSeEditaYSiempreFirmaAlguien() {
        val f = FlujoFirmaDto("viaticos", "Viáticos", true, listOf(PasoFirmaDto(1, "arquitecto", "Revisión", null), PasoFirmaDto(2, "ceo", "Autorización", 5000.0)))
        assertEquals("Encargado de Obra, luego CEO", ReglasControlRules.resumenFirma(f.pasos))
        val pasos = ReglasControlRules.pasos(f)
        assertNull(ReglasControlRules.faltaFirma(pasos))
        assertEquals(listOf("ceo", "arquitecto"), ReglasControlRules.mover(pasos, 0, 1).map { it.rol })
        assertEquals(pasos, ReglasControlRules.mover(pasos, 0, -1))
        assertEquals("El paso 1 necesita un nombre", ReglasControlRules.faltaFirma(listOf(pasos[0].copy(nombre = " "))))
        assertTrue(ReglasControlRules.faltaFirma(listOf(pasos[1]))!!.contains("sin monto"))
        assertEquals(5000.0, ReglasControlRules.cuerpo(pasos)[1].montoDesde)
        assertFalse(ReglasControlRules.rolesPara("viaticos").any { it.first == "coord_admin" })
        assertTrue(ReglasControlRules.rolesPara("multas").any { it.first == "coord_admin" })
    }

    @Test
    fun nadaDeEstoSeEncolaSinConexion() {
        val base = "https://app.nexara.com.mx/api"
        listOf("control/ajuste", "parametros/jornada.entrada", "reglas-aprobacion/viaticos", "llamadas/config").forEach {
            assertFalse(it, OfflineHttpInterceptor.isQueueable("$base/$it", "PUT"))
        }
    }
}
