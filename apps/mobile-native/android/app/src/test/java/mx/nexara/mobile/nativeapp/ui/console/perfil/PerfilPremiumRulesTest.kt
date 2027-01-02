package mx.nexara.mobile.nativeapp.ui.console.perfil

import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.io.IOException
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.AvisosParcheBody
import mx.nexara.mobile.nativeapp.data.api.AvisosPerfilDto
import mx.nexara.mobile.nativeapp.data.api.CambiarContrasenaBody
import mx.nexara.mobile.nativeapp.data.api.CambioContrasenaDto
import mx.nexara.mobile.nativeapp.data.api.CierreDispositivoDto
import mx.nexara.mobile.nativeapp.data.api.DispositivoDto
import mx.nexara.mobile.nativeapp.data.api.DispositivosDto
import mx.nexara.mobile.nativeapp.data.api.FotoPerfilDto
import mx.nexara.mobile.nativeapp.data.api.NoMolestarDto
import mx.nexara.mobile.nativeapp.data.api.MiResumenMesDto
import mx.nexara.mobile.nativeapp.security.AppLock
import mx.nexara.mobile.nativeapp.ui.console.perfil.PerfilPremiumRules.CampoContrasena
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

/**
 * Reglas del Perfil premium: mes de «Mis números», avisos, dispositivos, contraseña y foto. Los JSON de los DTO son los
 * ejemplos de `api-perfil.md` (el contrato del API), no inventados: si el API cambia de forma, esta prueba lo dice.
 */
class PerfilPremiumRulesTest {
    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()
    private val hoy = LocalDate.of(2026, 12, 20)

    private fun http(code: Int, body: String) =
        HttpException(Response.error<Any>(code, body.toResponseBody("application/json".toMediaType())))

    // ── Contrato: los JSON de api-perfil.md se leen ─────────────────────────

    private val resumenJson = """
        {"mes":"2026-12","desde":"2026-12-01","hasta":"2026-12-31","enCurso":true,"hastaEfectivo":"2026-12-17","seMide":true,
         "horas":{"trabajadas":98,"plan":184,"planAlDia":104,"pctDelMes":53,"pctAlDia":94},
         "puntualidad":{"pct":94,"puntuales":16,"esperados":17,"retardos":1},
         "actividades":{"medidas":33,"terminadas":31,"aTiempo":29,"tarde":2,"sinEntregar":2,"pctATiempo":88},
         "generadoAt":"2026-12-20T15:00:00.000Z"}
    """.trimIndent()

    @Test
    fun elResumenDelMesSeLeeConLasMismasLlavesDelApi() {
        val r = moshi.adapter(MiResumenMesDto::class.java).fromJson(resumenJson)!!
        assertEquals("2026-12", r.mes)
        assertEquals(true, r.seMide)
        assertEquals(98.0, r.horas!!.trabajadas!!, 0.0)
        assertEquals(53, r.horas!!.pctDelMes)
        assertEquals(16, r.puntualidad!!.puntuales)
        assertEquals(31, r.actividades!!.terminadas)
    }

    @Test
    fun losAvisosSeLeenYElParcheViajaSoloConLoQueCambio() {
        val json = """
            {"version":1,"categorias":[
              {"clave":"actividad_asignada","grupo":"actividades","grupoTitulo":"Actividades","titulo":"Nueva actividad asignada","descripcion":"d","activo":true},
              {"clave":"actividad_atraso","grupo":"actividades","titulo":"Atrasos y tiempo excedido","activo":false},
              {"clave":"chat_directo","grupo":"chat","titulo":"Mensajes directos","activo":true},
              {"clave":"aprobacion_pendiente","grupo":"aprobaciones","grupoTitulo":"Aprobaciones y pagos","titulo":"Algo espera mi aprobación","activo":true}],
             "noMolestar":{"activo":false,"desde":"21:00","hasta":"07:00","ahoraActivo":false},
             "siempre":[{"clave":"llamadas","titulo":"Llamadas y videollamadas"},{"clave":"seguridad","titulo":"Alertas de seguridad"}],
             "zonaHoraria":"America/Mexico_City","actualizadoEl":null}
        """.trimIndent()
        val dto = moshi.adapter(AvisosPerfilDto::class.java).fromJson(json)!!
        val grupos = PerfilPremiumRules.agrupar(dto)
        assertEquals(listOf("Actividades", "Chat", "Aprobaciones y pagos"), grupos.map { it.titulo })
        assertEquals(listOf(true, false), grupos[0].filas.map { it.activo })
        assertEquals("1 apagado", PerfilPremiumRules.resumenAvisos(dto))

        val parche = moshi.adapter(AvisosParcheBody::class.java).toJson(PerfilPremiumRules.parcheCategoria("chat_canal", false))
        assertEquals("""{"categorias":{"chat_canal":false}}""", parche)
        val horario = moshi.adapter(AvisosParcheBody::class.java).toJson(PerfilPremiumRules.parcheNoMolestar(activo = true, desde = "22:00", hasta = "06:30"))
        assertEquals("""{"noMolestar":{"activo":true,"desde":"22:00","hasta":"06:30"}}""", horario)
    }

    @Test
    fun lasRespuestasDeDispositivosFotoYContrasenaSeLeen() {
        val d = moshi.adapter(DispositivosDto::class.java).fromJson(
            """{"dispositivos":[{"id":812,"nombre":"NEXARA App · iOS","tipo":"Móvil","plataforma":"iOS","esApp":true,"actual":true,
                "inicio":"2026-12-01T16:03:11.000Z","ultimoUso":"2026-12-20T14:58:02.000Z","ip":"189.203.14.*"}]}""",
        )!!
        assertEquals(812L, d.dispositivos!![0].id)
        assertEquals(true, d.dispositivos!![0].actual)
        assertEquals("/uploads/users/1766246400000-9f3a1c2b7e.jpg", moshi.adapter(FotoPerfilDto::class.java).fromJson("""{"avatarUrl":"/uploads/users/1766246400000-9f3a1c2b7e.jpg"}""")!!.avatarUrl)
        val ok = moshi.adapter(CambioContrasenaDto::class.java).fromJson("""{"ok":true,"sesionesCerradas":2}""")!!
        assertEquals(2, ok.sesionesCerradas)
        assertNull(ok.avisoSesiones)
        val nulo = moshi.adapter(CambioContrasenaDto::class.java).fromJson("""{"ok":true,"sesionesCerradas":null,"avisoSesiones":"Tu contraseña cambió, pero no pudimos cerrar tus otras sesiones."}""")!!
        assertNull(nulo.sesionesCerradas)
        assertEquals("""{"actual":"a","nueva":"b"}""", moshi.adapter(CambiarContrasenaBody::class.java).toJson(CambiarContrasenaBody("a", "b")))
    }

    // ── Mes ─────────────────────────────────────────────────────────────────

    @Test
    fun elMesSeMueveSinSalirseDeLoQueElApiAcepta() {
        assertEquals("2026-12", PerfilPremiumRules.mesDe(hoy))
        assertEquals("2026-11", PerfilPremiumRules.mesAnterior("2026-12"))
        assertEquals("2025-12", PerfilPremiumRules.mesAnterior("2026-01"))
        assertNull("Antes de 2020-01 el API contesta 400", PerfilPremiumRules.mesAnterior("2020-01"))
        assertNull("Un mes futuro no existe todavía", PerfilPremiumRules.mesSiguiente("2026-12", hoy))
        assertEquals("2026-12", PerfilPremiumRules.mesSiguiente("2026-11", hoy))
        assertEquals("2027-01", PerfilPremiumRules.mesSiguiente("2026-12", LocalDate.of(2027, 1, 3)))
        assertTrue(PerfilPremiumRules.mesValido("2026-02"))
        assertFalse(PerfilPremiumRules.mesValido("2026-13"))
        assertFalse(PerfilPremiumRules.mesValido("2026-1"))
        assertEquals("diciembre", PerfilPremiumRules.etiquetaMes("2026-12", hoy))
        assertEquals("noviembre 2025", PerfilPremiumRules.etiquetaMes("2025-11", hoy))
    }

    // ── Mis números ─────────────────────────────────────────────────────────

    private fun resumen() = moshi.adapter(MiResumenMesDto::class.java).fromJson(resumenJson)!!

    @Test
    fun losTresAnillosUsanLoQueDiceElApi() {
        val n = PerfilPremiumRules.numeros(resumen())
        assertEquals(listOf("horas", "puntualidad", "actividades"), n.map { it.clave })
        assertEquals("98", n[0].valor)
        assertEquals("de 184 h del mes", n[0].pie)
        assertEquals(0.53f, n[0].fraccion, 0.001f)
        assertEquals("94%", n[1].valor)
        assertEquals("16 de 17 días", n[1].pie)
        assertEquals(0.94f, n[1].fraccion, 0.001f)
        assertEquals("31", n[2].valor)
        assertEquals("de 33 con plazo", n[2].pie)
        assertEquals(31f / 33f, n[2].fraccion, 0.001f)
    }

    @Test
    fun unaCuentaQueNoSeMideNoPintaCerosNiTarjeta() {
        val r = resumen().copy(seMide = false, horas = null, puntualidad = null, actividades = null)
        assertFalse(PerfilPremiumRules.seMide(r))
        assertTrue(PerfilPremiumRules.numeros(r).isEmpty())
        // Aunque (mal) vinieran cifras, seMide:false manda.
        assertTrue(PerfilPremiumRules.numeros(resumen().copy(seMide = false)).isEmpty())
    }

    @Test
    fun sinJornadaFijaNiPuntosQueMedirNoSeInventaUnAnillo() {
        val r = resumen().copy(
            horas = resumen().horas!!.copy(plan = 0.0, pctDelMes = null),
            puntualidad = resumen().puntualidad!!.copy(pct = null, puntuales = 0, esperados = 0),
            actividades = resumen().actividades!!.copy(medidas = 0, terminadas = 0),
        )
        val n = PerfilPremiumRules.numeros(r)
        assertEquals(0f, n[0].fraccion, 0f)
        assertEquals("trabajadas en el mes", n[0].pie)
        // Sin horario fijo no hay puntualidad: junto a las horas trabajadas, «aún sin días que medir» se contradecía.
        assertEquals(listOf("horas", "actividades"), n.map { it.clave })
        assertEquals("—", n[1].valor)
        assertEquals("aún sin entregas que medir", n[1].pie)
        // Con horario y sin días todavía, sí se dice.
        val conHorario = PerfilPremiumRules.numeros(r.copy(horas = resumen().horas))
        assertEquals("aún sin días que medir", conHorario[1].pie)
    }

    @Test
    fun lasHorasLlevanUnDecimalSoloSiHaceFalta() {
        assertEquals("112", PerfilPremiumRules.formatoHoras(112.0))
        assertEquals("98.5", PerfilPremiumRules.formatoHoras(98.5))
        assertEquals("98.5", PerfilPremiumRules.formatoHoras(98.46))
        assertEquals("0", PerfilPremiumRules.formatoHoras(0.0))
        // La cifra del mes va en horas: en la primera hora dice «<1» y no compite con los minutos de «Tu semana».
        assertEquals("<1", PerfilPremiumRules.horasTrabajadas(28 / 60.0))
        assertEquals("1", PerfilPremiumRules.horasTrabajadas(1.0))
        assertEquals("<1", PerfilPremiumRules.horasTrabajadas(0.4, 22))
        assertEquals("<1", PerfilPremiumRules.horasTrabajadas(1.0, 59))
        assertEquals("1", PerfilPremiumRules.horasTrabajadas(1.0, 61))
        assertEquals("0", PerfilPremiumRules.horasTrabajadas(0.0, 0))
    }

    @Test
    fun `el primer dia del mes se lee de corrido`() {
        // Checó tarde hace un cuarto de hora: ni «15 min horas» ni «0 de 1 puntualidad a tiempo».
        val r = resumen().copy(
            horas = resumen().horas!!.copy(trabajadas = 0.3, trabajadasMin = 15, plan = 168.0, pctDelMes = 0),
            puntualidad = resumen().puntualidad!!.copy(pct = 0, puntuales = 0, esperados = 1, retardos = 1),
            actividades = resumen().actividades!!.copy(medidas = 0, terminadas = 0),
        )
        val n = PerfilPremiumRules.numeros(r)
        assertEquals("<1", n[0].valor)
        assertEquals("Horas", n[0].titulo)
        assertEquals("de 168 h del mes", n[0].pie)
        assertEquals("0 de 1", n[1].valor)
        assertEquals("Día a tiempo", n[1].titulo)
        assertEquals("", n[1].pie)
        assertEquals(
            "Horas: menos de 1, de 168 h del mes. Día a tiempo: 0 de 1. Actividades: —, aún sin entregas que medir",
            PerfilPremiumRules.descripcionNumeros(n),
        )
        // Con dos checados y días sin checar, lo que falta va en el renglón de abajo.
        val dos = PerfilPremiumRules.numeros(r.copy(puntualidad = r.puntualidad!!.copy(puntuales = 2, esperados = 5, retardos = 0)))
        assertEquals("2 de 2", dos[1].valor)
        assertEquals("Días a tiempo", dos[1].titulo)
        assertEquals("3 días sin checar", dos[1].pie)
    }

    @Test
    fun `con el aviso del perfil las secciones no repiten el suyo`() {
        assertTrue(PerfilPremiumRules.unSoloAviso(cargando = false, errorDelPerfil = "Sin conexión. Revisa tu red e inténtalo de nuevo."))
        // Mientras el perfil carga tampoco: su aviso saldría un instante y se quitaría al llegar el del perfil.
        assertTrue(PerfilPremiumRules.unSoloAviso(cargando = true, errorDelPerfil = null))
        // Con el perfil ya en pantalla, cada sección que falle lo dice en su lugar.
        assertFalse(PerfilPremiumRules.unSoloAviso(cargando = false, errorDelPerfil = null))
        assertFalse(PerfilPremiumRules.unSoloAviso(cargando = false, errorDelPerfil = "  "))
    }

    @Test
    fun `sin haber leido el perfil no se guarda`() {
        // «Guardar perfil» manda todos los campos: vacíos, borraban teléfono, CURP y domicilio.
        assertFalse(PerfilPremiumRules.puedeGuardarDatos(leido = false, cargando = true, guardando = false, errorDeCarga = null))
        assertFalse(PerfilPremiumRules.puedeGuardarDatos(leido = false, cargando = false, guardando = false, errorDeCarga = "Sin conexión"))
        // El caso que borraba datos: falló la lectura y el error ya se había quitado de la pantalla.
        assertFalse(PerfilPremiumRules.puedeGuardarDatos(leido = false, cargando = false, guardando = false, errorDeCarga = null))
        assertTrue(PerfilPremiumRules.puedeGuardarDatos(leido = true, cargando = false, guardando = false, errorDeCarga = null))
        // Ni dos veces a la vez, ni encima de una relectura que sigue o que falló.
        assertFalse(PerfilPremiumRules.puedeGuardarDatos(leido = true, cargando = false, guardando = true, errorDeCarga = null))
        assertFalse(PerfilPremiumRules.puedeGuardarDatos(leido = true, cargando = true, guardando = false, errorDeCarga = null))
        assertFalse(PerfilPremiumRules.puedeGuardarDatos(leido = true, cargando = false, guardando = false, errorDeCarga = "Sin conexión"))
    }

    @Test
    fun elDetalleDeActividadesDiceLoQueFalta() {
        assertEquals("29 a tiempo · 2 con retraso · 2 sin entregar", PerfilPremiumRules.detalleActividades(resumen()))
        val todo = resumen().copy(actividades = resumen().actividades!!.copy(tarde = 0, sinEntregar = 0))
        assertEquals("Actividades del mes: todas a tiempo.", PerfilPremiumRules.detalleActividades(todo))
        assertNull(PerfilPremiumRules.detalleActividades(resumen().copy(actividades = resumen().actividades!!.copy(medidas = 0))))
        assertEquals(
            "29 a tiempo · 1 sin entregar",
            PerfilPremiumRules.detalleActividades(resumen().copy(actividades = resumen().actividades!!.copy(tarde = 0, sinEntregar = 1))),
        )
    }

    @Test
    fun losChipsDelHeroNoInventanEstados() {
        assertEquals("En jornada · 08:52", PerfilPremiumRules.chipJornada("08:52", null))
        assertEquals("Jornada cerrada · 18:03", PerfilPremiumRules.chipJornada("08:52", "18:03"))
        assertNull(PerfilPremiumRules.chipJornada(null, null))
        assertEquals("N.º 0142", PerfilPremiumRules.chipNumeroEmpleado("0142"))
        assertNull(PerfilPremiumRules.chipNumeroEmpleado("—"))
        assertNull(PerfilPremiumRules.chipNumeroEmpleado(null))
        assertEquals(0.86f, PerfilPremiumRules.fraccionPerfil(86), 0.001f)
        assertEquals(1f, PerfilPremiumRules.fraccionPerfil(140), 0f)
    }

    // ── Avisos ──────────────────────────────────────────────────────────────

    @Test
    fun elHorarioDeSilencioSeValidaAntesDeMandarlo() {
        assertNull(PerfilPremiumRules.errorHorario("21:00", "07:00"))
        assertEquals("La hora de inicio y la de fin no pueden ser la misma.", PerfilPremiumRules.errorHorario("07:00", "07:00"))
        assertEquals("Elige una hora válida.", PerfilPremiumRules.errorHorario("24:00", "07:00"))
        assertEquals("Elige una hora válida.", PerfilPremiumRules.errorHorario(null, "07:00"))
        assertEquals("07:05", PerfilPremiumRules.hhmm(7, 5))
        assertEquals(22, PerfilPremiumRules.horaDe("22:30"))
        assertEquals(30, PerfilPremiumRules.minutoDe("22:30"))
        assertEquals(0, PerfilPremiumRules.horaDe("basura"))
    }

    @Test
    fun elParcheSeVeAlInstanteYNoTocaLoDemas() {
        val base = AvisosPerfilDto(
            categorias = listOf(
                mx.nexara.mobile.nativeapp.data.api.AvisoCategoriaDto("a", "chat", titulo = "A", activo = true),
                mx.nexara.mobile.nativeapp.data.api.AvisoCategoriaDto("b", "chat", titulo = "B", activo = true),
            ),
            noMolestar = NoMolestarDto(activo = false, desde = "21:00", hasta = "07:00", ahoraActivo = false),
        )
        val sinB = PerfilPremiumRules.aplicarParche(base, PerfilPremiumRules.parcheCategoria("b", false))
        assertEquals(listOf(true, false), sinB.categorias!!.map { it.activo })
        val conSilencio = PerfilPremiumRules.aplicarParche(base, PerfilPremiumRules.parcheNoMolestar(activo = true, desde = "22:00"))
        assertEquals(NoMolestarDto(activo = true, desde = "22:00", hasta = "07:00", ahoraActivo = false), conSilencio.noMolestar)
        assertEquals("Silencio 22:00 a 07:00", PerfilPremiumRules.resumenAvisos(conSilencio))
        assertEquals("1 apagado · silencio 21:00 a 07:00", PerfilPremiumRules.resumenAvisos(sinB.copy(noMolestar = sinB.noMolestar!!.copy(activo = true))))
        assertEquals("Todos encendidos", PerfilPremiumRules.resumenAvisos(base))
    }

    @Test
    fun siFallaElGuardadoSoloEsaFilaVuelveAtras() {
        val base = AvisosPerfilDto(
            categorias = listOf(
                mx.nexara.mobile.nativeapp.data.api.AvisoCategoriaDto("a", "chat", titulo = "A", activo = true),
                mx.nexara.mobile.nativeapp.data.api.AvisoCategoriaDto("b", "chat", titulo = "B", activo = true),
            ),
            noMolestar = NoMolestarDto(activo = false, desde = "21:00", hasta = "07:00"),
        )
        // A en vuelo (apagada), B en vuelo (apagada); falla A: B sigue como la dejó la persona.
        val a = PerfilPremiumRules.parcheCategoria("a", false)
        val b = PerfilPremiumRules.parcheCategoria("b", false)
        val ambas = PerfilPremiumRules.aplicarParche(PerfilPremiumRules.aplicarParche(base, a), b)
        val trasFallarA = PerfilPremiumRules.aplicarParche(ambas, PerfilPremiumRules.inversoDe(base, a))
        assertEquals(listOf(true, false), trasFallarA.categorias!!.map { it.activo })
        // El horario: vuelve la hora y el interruptor de antes, solo lo que viajaba en el parche.
        val horario = PerfilPremiumRules.parcheNoMolestar(activo = true, desde = "22:00")
        val aplicado = PerfilPremiumRules.aplicarParche(base, horario)
        assertEquals(base.noMolestar, PerfilPremiumRules.aplicarParche(aplicado, PerfilPremiumRules.inversoDe(base, horario)).noMolestar)
    }

    @Test
    fun laNotaDeLoQueSiempreSuenaSaleDelApiYNoPrometeMas() {
        val dto = AvisosPerfilDto(
            siempre = listOf(
                mx.nexara.mobile.nativeapp.data.api.AvisoSiempreDto("llamadas", "Llamadas y videollamadas"),
                mx.nexara.mobile.nativeapp.data.api.AvisoSiempreDto("seguridad", "Alertas de seguridad"),
            ),
        )
        assertEquals("Siempre suenan: llamadas y videollamadas y alertas de seguridad.", PerfilPremiumRules.notaSiempreSuena(dto))
        assertEquals("Las llamadas y las alertas de seguridad siempre suenan.", PerfilPremiumRules.notaSiempreSuena(null))
    }

    // ── Dispositivos ────────────────────────────────────────────────────────

    private val ahora = Instant.parse("2026-12-20T15:00:00Z")

    @Test
    fun elTiempoRelativoSeLeeComoPersona() {
        assertEquals("ahora", PerfilPremiumRules.tiempoRelativo("2026-12-20T14:59:40Z", ahora))
        assertEquals("hace 5 min", PerfilPremiumRules.tiempoRelativo("2026-12-20T14:55:00Z", ahora))
        assertEquals("hace 3 h", PerfilPremiumRules.tiempoRelativo("2026-12-20T12:00:00Z", ahora))
        assertEquals("ayer", PerfilPremiumRules.tiempoRelativo("2026-12-19T09:00:00Z", ahora))
        assertEquals("hace 4 días", PerfilPremiumRules.tiempoRelativo("2026-12-16T09:00:00Z", ahora))
        assertEquals("1 de nov", PerfilPremiumRules.tiempoRelativo("2026-11-01T09:00:00Z", ahora))
        assertNull(PerfilPremiumRules.tiempoRelativo("ayer por la tarde", ahora))
        assertNull(PerfilPremiumRules.tiempoRelativo(null, ahora))
    }

    @Test
    fun lasFilasDeDispositivoDistinguenLaSesionActual() {
        val actual = DispositivoDto(1, "NEXARA App · Android", "Móvil", "Android", true, true, "2026-12-01T16:03:11Z", "2026-12-20T14:58:02Z", "189.203.14.*")
        val otro = DispositivoDto(2, "Chrome · Windows", "Escritorio", "Windows", false, false, "2026-12-10T10:00:00Z", "2026-12-18T09:00:00Z", "201.100.2.*")
        assertEquals("Este teléfono · activo ahora", PerfilPremiumRules.lineaDispositivo(actual, ahora))
        assertEquals("Último uso hace 2 días · red 201.100.2.*", PerfilPremiumRules.lineaDispositivo(otro, ahora))
        assertEquals(PerfilPremiumRules.TipoEquipo.Movil, PerfilPremiumRules.tipoDeEquipo(actual))
        assertEquals(PerfilPremiumRules.TipoEquipo.Escritorio, PerfilPremiumRules.tipoDeEquipo(otro))
        assertEquals("Este teléfono y 1 más", PerfilPremiumRules.resumenDispositivos(listOf(actual, otro)))
        assertEquals("Solo este teléfono", PerfilPremiumRules.resumenDispositivos(listOf(actual)))
        assertEquals("2 sesiones abiertas", PerfilPremiumRules.resumenDispositivos(listOf(otro, otro.copy(id = 3))))
    }

    @Test
    fun alCerrarUnEquipoSeDiceLaVerdadDeSusAvisos() {
        val bien = PerfilPremiumRules.mensajeCierre("Chrome · Windows", CierreDispositivoDto(true, false, 1))
        assertEquals("Cerramos la sesión de Chrome · Windows.", bien.texto)
        assertFalse(bien.advertencia)
        val doble = PerfilPremiumRules.mensajeCierre("Chrome · Windows", CierreDispositivoDto(true, true, 0))
        assertEquals("La sesión de Chrome · Windows ya estaba cerrada.", doble.texto)
        assertFalse(doble.advertencia)
        val sinAvisos = PerfilPremiumRules.mensajeCierre("Chrome · Windows", CierreDispositivoDto(true, false, null))
        assertTrue("avisosQuitados null NO es cero: se avisa", sinAvisos.advertencia)
        assertTrue(sinAvisos.texto.contains("no pudimos quitar sus avisos"))
    }

    // ── Contraseña ──────────────────────────────────────────────────────────

    @Test
    fun laPoliticaEsLaMismaQueLaDeLasAltas() {
        assertTrue(PerfilPremiumRules.contrasenaAceptable("Nexara2026"))
        assertFalse(PerfilPremiumRules.contrasenaAceptable("corta1"))
        assertFalse(PerfilPremiumRules.contrasenaAceptable("sololetrasaqui"))
        assertFalse(PerfilPremiumRules.contrasenaAceptable("1234567890"))
        assertFalse(PerfilPremiumRules.contrasenaAceptable("a1".repeat(37)))
        // 72 caracteres pero más de 72 bytes (ñ ocupa 2): bcrypt los cortaría en silencio.
        assertFalse(PerfilPremiumRules.contrasenaAceptable("ñ".repeat(40) + "a1" + "b".repeat(30)))
    }

    @Test
    fun laValidacionLocalPideLoQueFaltaAntesDeLlamarAlServidor() {
        assertTrue(PerfilPremiumRules.validarContrasena("Vieja2026", "Nueva2026x", "Nueva2026x").isEmpty())
        val vacio = PerfilPremiumRules.validarContrasena("", "", "")
        assertEquals("Escribe tu contraseña actual.", vacio[CampoContrasena.Actual])
        assertEquals("Escribe tu contraseña nueva.", vacio[CampoContrasena.Nueva])
        val debil = PerfilPremiumRules.validarContrasena("Vieja2026", "abc", "abc")
        assertEquals(PerfilPremiumRules.MENSAJE_POLITICA, debil[CampoContrasena.Nueva])
        val igual = PerfilPremiumRules.validarContrasena("Vieja2026", "Vieja2026", "Vieja2026")
        assertEquals("La contraseña nueva debe ser distinta de la actual.", igual[CampoContrasena.Nueva])
        val distinta = PerfilPremiumRules.validarContrasena("Vieja2026", "Nueva2026x", "Nueva2026y")
        assertEquals("No coincide con la contraseña nueva.", distinta[CampoContrasena.Confirmar])
        assertEquals("Repite la contraseña nueva.", PerfilPremiumRules.validarContrasena("Vieja2026", "Nueva2026x", "")[CampoContrasena.Confirmar])
    }

    @Test
    fun laContrasenaActualMalEscritaEsErrorDeCampoNoSesionVencida() {
        val e = PerfilPremiumRules.errorDeContrasena(
            400, """{"statusCode":400,"code":"CONTRASENA_ACTUAL_INCORRECTA","message":"La contraseña actual no es correcta.","intentosRestantes":3}""",
        )
        assertEquals(CampoContrasena.Actual, e.campo)
        assertEquals("La contraseña actual no es correcta. Te quedan 3 intentos.", e.mensaje)
        assertEquals(3, e.intentosRestantes)
        assertNull(e.bloqueoMinutos)
        val ultimo = PerfilPremiumRules.errorDeContrasena(400, """{"code":"CONTRASENA_ACTUAL_INCORRECTA","intentosRestantes":1}""")
        assertEquals("La contraseña actual no es correcta. Te queda 1 intento.", ultimo.mensaje)
        // Con HttpException real: sigue siendo 400, jamás se confunde con 401.
        val ex = PerfilPremiumRules.errorDeContrasena(http(400, """{"code":"CONTRASENA_ACTUAL_INCORRECTA"}"""))
        assertEquals(CampoContrasena.Actual, ex.campo)
    }

    @Test
    fun elBloqueoDicePorCuantoTiempo() {
        val e = PerfilPremiumRules.errorDeContrasena(429, """{"statusCode":429,"code":"CUENTA_BLOQUEADA","message":"Cuenta bloqueada","minutos":15}""")
        assertEquals(CampoContrasena.General, e.campo)
        assertEquals(15, e.bloqueoMinutos)
        assertEquals("Demasiados intentos. Vuelve a intentarlo en 15 minutos.", e.mensaje)
        val uno = PerfilPremiumRules.errorDeContrasena(429, """{"code":"CUENTA_BLOQUEADA","minutos":1}""")
        assertEquals("Demasiados intentos. Vuelve a intentarlo en 1 minuto.", uno.mensaje)
        // El limitador por IP contesta 429 sin código: también se dice, con el tiempo de siempre.
        val ip = PerfilPremiumRules.errorDeContrasena(429, "Too Many Requests")
        assertNotNull(ip.bloqueoMinutos)
    }

    @Test
    fun losDemasErroresDeContrasenaCaenEnSuCampo() {
        assertEquals(
            CampoContrasena.Nueva,
            PerfilPremiumRules.errorDeContrasena(400, """{"code":"CONTRASENA_NUEVA_DEBIL","message":"La contraseña debe tener al menos 8 caracteres, con letras y números."}""").campo,
        )
        assertEquals(CampoContrasena.Nueva, PerfilPremiumRules.errorDeContrasena(400, """{"code":"CONTRASENA_IGUAL"}""").campo)
        assertEquals(CampoContrasena.Actual, PerfilPremiumRules.errorDeContrasena(400, """{"code":"FALTA_CONTRASENA_ACTUAL"}""").campo)
        assertEquals(CampoContrasena.General, PerfilPremiumRules.errorDeContrasena(500, "").campo)
        assertEquals("Sin conexión. Revisa tu red e inténtalo de nuevo.", PerfilPremiumRules.errorDeContrasena(IOException("timeout")).mensaje)
    }

    @Test
    fun elExitoNoTomaNuloPorCeroYMuestraElAviso() {
        val normal = PerfilPremiumRules.resultadoContrasena(CambioContrasenaDto(true, 2))
        assertEquals("Cerramos las sesiones de 2 equipos más.", normal.detalle)
        assertFalse(normal.advertencia)
        assertEquals("Cerramos la sesión de 1 equipo más.", PerfilPremiumRules.resultadoContrasena(CambioContrasenaDto(true, 1)).detalle)
        assertEquals("No había otras sesiones abiertas.", PerfilPremiumRules.resultadoContrasena(CambioContrasenaDto(true, 0)).detalle)
        val aviso = "Tu contraseña cambió, pero no pudimos cerrar tus otras sesiones. Ciérralas desde «Dispositivos con sesión»."
        val nulo = PerfilPremiumRules.resultadoContrasena(CambioContrasenaDto(true, null, aviso))
        assertEquals(aviso, nulo.detalle)
        assertTrue(nulo.advertencia)
        // Con N y aviso (no se quitaron los avisos de los equipos): también se enseña.
        val conN = PerfilPremiumRules.resultadoContrasena(CambioContrasenaDto(true, 2, "…pero no pudimos quitar los avisos de esos equipos."))
        assertTrue(conN.advertencia)
        assertEquals("…pero no pudimos quitar los avisos de esos equipos.", conN.detalle)
        // Nulo sin aviso (no debería pasar): nunca «0 sesiones».
        assertEquals("Tu contraseña cambió.", PerfilPremiumRules.resultadoContrasena(CambioContrasenaDto(true, null)).detalle)
    }

    @Test
    fun laFuerzaSoloOrienta() {
        assertEquals(0, PerfilPremiumRules.fuerza(""))
        assertEquals(1, PerfilPremiumRules.fuerza("corta"))
        assertEquals(2, PerfilPremiumRules.fuerza("Nexara2026"))
        assertEquals(3, PerfilPremiumRules.fuerza("Nexara-2026-Puebla"))
        assertEquals("Débil", PerfilPremiumRules.etiquetaFuerza(1))
    }

    // ── Foto ────────────────────────────────────────────────────────────────

    @Test
    fun losErroresDeLaFotoSonPalabrasNoCodigos() {
        assertEquals("La foto pesa más de 8 MB. Elige otra o tómala de nuevo.", PerfilPremiumRules.errorDeFoto(413, ""))
        assertEquals("La foto debe ser una imagen JPG, PNG o WebP.", PerfilPremiumRules.errorDeFoto(400, """{"message":"La foto debe ser una imagen JPG, PNG o WebP."}"""))
        assertEquals("Sin conexión. Revisa tu red e inténtalo de nuevo.", PerfilPremiumRules.errorDeFoto(IOException()))
        assertEquals(PerfilPremiumRules.errorDeFoto(413, ""), PerfilPremiumRules.errorDeFoto(http(413, "")))
    }

    @Test
    fun laOrientacionExifGiraLaFotoComoDebe() {
        assertEquals(0, PerfilPremiumRules.gradosExif(1))
        assertEquals(90, PerfilPremiumRules.gradosExif(6))
        assertEquals(180, PerfilPremiumRules.gradosExif(3))
        assertEquals(270, PerfilPremiumRules.gradosExif(8))
        assertEquals(0, PerfilPremiumRules.gradosExif(0))
        assertTrue(PerfilPremiumRules.espejoExif(2))
        assertFalse(PerfilPremiumRules.espejoExif(6))
        assertEquals(1, PerfilPremiumRules.muestreo(1200, 800))
        assertEquals(2, PerfilPremiumRules.muestreo(4000, 3000))
        assertEquals(4, PerfilPremiumRules.muestreo(8000, 6000))
    }

    // ── Lecturas ────────────────────────────────────────────────────────────

    @Test
    fun lasLecturasQueFallanNoEnsenanHttp() {
        assertEquals("Sin conexión. Revisa tu red e inténtalo de nuevo.", PerfilPremiumRules.errorDeLectura(IOException(), "tus números"))
        assertEquals("No se pudo cargar tus números. Inténtalo en unos minutos.", PerfilPremiumRules.errorDeLectura(http(500, ""), "tus números"))
        assertTrue(PerfilPremiumRules.esSinPermiso(http(403, """{"message":"Sin empresa activa."}""")))
        assertFalse(PerfilPremiumRules.esSinPermiso(http(500, "")))
        assertEquals("No se pudo cerrar la sesión. Inténtalo en unos minutos.", PerfilPremiumRules.errorDeGuardado(http(502, ""), "cerrar la sesión"))
        assertEquals("Esa sesión ya no existe.", PerfilPremiumRules.errorDeGuardado(http(404, """{"message":"Esa sesión ya no existe."}"""), "cerrar la sesión"))
    }

    @Test
    fun elNombreDelTelefonoNoRepiteAlFabricante() {
        assertEquals("Samsung SM-S911B", PerfilPremiumRules.nombreTelefono("samsung", "SM-S911B"))
        assertEquals("Google Pixel 8", PerfilPremiumRules.nombreTelefono("Google", "Pixel 8"))
        assertEquals("Motorola moto g", PerfilPremiumRules.nombreTelefono("motorola", "Motorola moto g"))
        assertEquals("Este teléfono", PerfilPremiumRules.nombreTelefono(null, null))
    }

    @Test
    fun elTextoDelBloqueoDiceLoQueHaceSegunElEstado() {
        assertTrue(descripcionBloqueo(activo = true, disponible = false, timeout = AppLock.Timeout.FIVE_MIN).startsWith("Este teléfono no tiene"))
        assertTrue(descripcionBloqueo(activo = false, disponible = true, timeout = AppLock.Timeout.FIVE_MIN).endsWith("Hoy está apagado."))
        assertEquals(
            "Se pide huella, rostro o el código del teléfono cada vez que vuelves a NEXARA.",
            descripcionBloqueo(activo = true, disponible = true, timeout = AppLock.Timeout.IMMEDIATE),
        )
        assertEquals(
            "Se pide huella, rostro o el código del teléfono si pasan más de 5 min fuera de NEXARA.",
            descripcionBloqueo(activo = true, disponible = true, timeout = AppLock.Timeout.FIVE_MIN),
        )
    }

    @Test
    fun lasFilasDePreferenciasResumenSuEstado() {
        assertEquals("Bloqueo activado · tras 5 min", PerfilPremiumRules.resumenSeguridad(true, true, PerfilPremiumRules.cuandoPide("5 min")))
        assertEquals("Bloqueo activado · al volver a la app", PerfilPremiumRules.resumenSeguridad(true, true, PerfilPremiumRules.cuandoPide("Al salir")))
        assertEquals("Bloqueo apagado", PerfilPremiumRules.resumenSeguridad(false, true, "x"))
        assertTrue(PerfilPremiumRules.resumenSeguridad(true, false, "x").startsWith("Activa huella"))
        assertEquals(
            "NEXARA v1.4.0\nTeléfono: Pixel 8 · Android 15\nCuenta: diego@nexara.com.mx",
            PerfilPremiumRules.datosParaSoporte("v1.4.0", "Pixel 8", "15", "diego@nexara.com.mx"),
        )
    }

    @Test
    fun `los dias sin checar no se leen como retardos`() {
        assertEquals("0 de 1 día · 18 días sin checar", PerfilPremiumRules.pieDePuntualidad(0, 19, 1))
        assertEquals("9 de 10 días · 9 días sin checar", PerfilPremiumRules.pieDePuntualidad(9, 19, 1))
        // El porcentaje sale de los días que sí checó, y con uno o dos no se califica.
        assertEquals(90, PerfilPremiumRules.pctDePuntualidad(47, 9, 1))
        assertEquals(null, PerfilPremiumRules.pctDePuntualidad(5, 1, 0))
        // 3 a tiempo y 11 sin checar no es «100 %»: no se califica.
        assertEquals(null, PerfilPremiumRules.pctDePuntualidad(21, 3, 0, esperados = 14))
        assertEquals(90, PerfilPremiumRules.pctDePuntualidad(47, 9, 1, esperados = 19))
        assertEquals(94, PerfilPremiumRules.pctDePuntualidad(94, 16, null))
        assertEquals("16 de 17 días", PerfilPremiumRules.pieDePuntualidad(16, 17, 1))
        assertEquals("16 de 17 días", PerfilPremiumRules.pieDePuntualidad(16, 17, null))
    }
}
