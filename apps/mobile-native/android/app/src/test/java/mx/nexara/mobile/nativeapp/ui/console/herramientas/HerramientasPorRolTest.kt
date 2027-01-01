package mx.nexara.mobile.nativeapp.ui.console.herramientas

import com.squareup.moshi.Moshi
import com.squareup.moshi.Types
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import java.time.Instant
import java.time.LocalDate
import mx.nexara.mobile.nativeapp.data.api.HerramientaPersonaDto
import mx.nexara.mobile.nativeapp.data.api.KitAsignacionDto
import mx.nexara.mobile.nativeapp.data.api.KitPiezaDto
import mx.nexara.mobile.nativeapp.data.api.PrestamoHerramientaDto
import mx.nexara.mobile.nativeapp.data.api.RenovacionPendienteDto
import mx.nexara.mobile.nativeapp.data.tools.sugerida
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.AccionAlmacen
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.BotonPrincipal
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.FiltroEmpresa
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.Perfil
import mx.nexara.mobile.nativeapp.ui.console.herramientas.HerramientasRules.Vista
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Qué le toca a cada quien en Herramientas: dirección lee, Iván opera y la gente pide. */
class HerramientasPorRolTest {

    private val hoy = LocalDate.of(2026, 11, 4)
    private val ahora = Instant.parse("2026-11-04T18:00:00Z")

    private fun prestamo(
        id: Long,
        status: String,
        regreso: String? = "2026-11-20T12:00:00.000Z",
        persona: String? = "Ana López",
        pieza: Long? = null,
        codigo: String? = null,
        caduca: String? = null,
        pedida: String? = null,
    ) = PrestamoHerramientaDto(
        id = id,
        toolName = "Taladro",
        status = status,
        expectedReturnDate = regreso,
        usuario = persona?.let { HerramientaPersonaDto(id = 9L, nombre = it) },
        inventoryItemId = pieza,
        pickupCode = codigo,
        pickupExpiresAt = caduca,
        requestDate = pedida,
    )

    private fun pieza(id: Long, status: String = "AVAILABLE", nombre: String = "Taladro") =
        KitPiezaDto(id = id, toolName = nombre, model = "HP1640", serialNumber = "S$id", codigoInterno = "TAL-$id", status = status)

    // ── Quién ve qué ─────────────────────────────────────────────────────────

    @Test
    fun `direccion gana aunque traiga el permiso de administrar`() {
        assertEquals(Perfil.DIRECCION, HerramientasRules.perfil(esDireccion = true, administra = true))
        assertEquals(Perfil.ADMINISTRA, HerramientasRules.perfil(esDireccion = false, administra = true))
        assertEquals(Perfil.PERSONAL, HerramientasRules.perfil(esDireccion = false, administra = false))
    }

    @Test
    fun `cada quien abre lo suyo`() {
        assertEquals(listOf(Vista.EMPRESA, Vista.INVENTARIO, Vista.MATERIAL), HerramientasRules.vistas(Perfil.DIRECCION))
        assertEquals(
            listOf(Vista.EMPRESA, Vista.INVENTARIO, Vista.KITS, Vista.KIT, Vista.PRESTAMOS, Vista.MATERIAL),
            HerramientasRules.vistas(Perfil.ADMINISTRA),
        )
        assertEquals(listOf(Vista.KIT, Vista.PRESTAMOS, Vista.MATERIAL), HerramientasRules.vistas(Perfil.PERSONAL))
    }

    @Test
    fun `los mandos consultan el inventario y tambien piden lo suyo`() {
        assertEquals(Perfil.CONSULTA, HerramientasRules.perfil(esDireccion = false, administra = false, consulta = true))
        assertEquals(Perfil.ADMINISTRA, HerramientasRules.perfil(esDireccion = false, administra = true, consulta = true))
        assertEquals(
            listOf(Vista.INVENTARIO, Vista.EMPRESA, Vista.KIT, Vista.PRESTAMOS, Vista.MATERIAL),
            HerramientasRules.vistas(Perfil.CONSULTA),
        )
        (Vista.entries - Vista.MATERIAL).forEach { assertEquals(BotonPrincipal.PEDIR_PRESTAMO, HerramientasRules.botonPrincipal(Perfil.CONSULTA, it)) }
        assertFalse(HerramientasRules.puedeOperar(Perfil.CONSULTA))
        assertFalse(HerramientasRules.muestraEscaner(Perfil.CONSULTA))
    }

    @Test
    fun `el escaner solo le sale a quien entrega y recibe`() {
        assertTrue(HerramientasRules.muestraEscaner(Perfil.ADMINISTRA))
        assertFalse(HerramientasRules.muestraEscaner(Perfil.DIRECCION))
        assertFalse(HerramientasRules.muestraEscaner(Perfil.PERSONAL))
    }

    @Test
    fun `un solo boton principal por pestana, y direccion no pide`() {
        Vista.entries.forEach { assertNull(HerramientasRules.botonPrincipal(Perfil.DIRECCION, it)) }

        assertEquals(BotonPrincipal.PEDIR_PRESTAMO, HerramientasRules.botonPrincipal(Perfil.PERSONAL, Vista.KIT))
        assertEquals(BotonPrincipal.PEDIR_PRESTAMO, HerramientasRules.botonPrincipal(Perfil.PERSONAL, Vista.PRESTAMOS))

        assertEquals(BotonPrincipal.NUEVA_HERRAMIENTA, HerramientasRules.botonPrincipal(Perfil.ADMINISTRA, Vista.INVENTARIO))
        assertEquals(BotonPrincipal.AGREGAR_AL_KIT, HerramientasRules.botonPrincipal(Perfil.ADMINISTRA, Vista.KITS))
        assertEquals(BotonPrincipal.PEDIR_PRESTAMO, HerramientasRules.botonPrincipal(Perfil.ADMINISTRA, Vista.PRESTAMOS))
        assertNull(HerramientasRules.botonPrincipal(Perfil.ADMINISTRA, Vista.KIT))
        assertNull(HerramientasRules.botonPrincipal(Perfil.ADMINISTRA, Vista.EMPRESA))
    }

    @Test
    fun `asignar sale en prestamos y en material a quien la api se lo permite`() {
        assertEquals(BotonPrincipal.ASIGNAR, HerramientasRules.botonPrincipal(Perfil.DIRECCION, Vista.EMPRESA, asigna = true))
        assertEquals(BotonPrincipal.ASIGNAR, HerramientasRules.botonPrincipal(Perfil.ADMINISTRA, Vista.EMPRESA, asigna = true))
        assertEquals(BotonPrincipal.ASIGNAR_MATERIAL, HerramientasRules.botonPrincipal(Perfil.PERSONAL, Vista.MATERIAL, asignaMaterial = true, loMio = false))
        assertEquals(BotonPrincipal.PEDIR_MATERIAL, HerramientasRules.botonPrincipal(Perfil.PERSONAL, Vista.MATERIAL, asignaMaterial = true, loMio = true))
        assertEquals(BotonPrincipal.PEDIR_MATERIAL, HerramientasRules.botonPrincipal(Perfil.PERSONAL, Vista.MATERIAL))
        assertNull(HerramientasRules.botonPrincipal(Perfil.DIRECCION, Vista.MATERIAL))
    }

    @Test
    fun `los enlaces de la web abren su pestana`() {
        assertEquals(Vista.MATERIAL, HerramientasRules.vistaDeEnlace("material"))
        assertEquals(Vista.EMPRESA, HerramientasRules.vistaDeEnlace("approvals"))
        assertEquals(Vista.PRESTAMOS, HerramientasRules.vistaDeEnlace(" MyLoans "))
        assertNull(HerramientasRules.vistaDeEnlace(null))
        assertNull(HerramientasRules.vistaDeEnlace("otra"))
    }

    @Test
    fun `solo ivan opera`() {
        assertTrue(HerramientasRules.puedeOperar(Perfil.ADMINISTRA))
        assertFalse(HerramientasRules.puedeOperar(Perfil.DIRECCION))
        assertFalse(HerramientasRules.puedeOperar(Perfil.PERSONAL))
    }

    @Test
    fun `visto desde fuera nadie la trae tu`() {
        assertEquals("La traes tú", HerramientasRules.etiquetaEstado("IN_USE"))
        assertEquals("En uso", HerramientasRules.etiquetaEstadoEmpresa("IN_USE"))
        assertEquals("Lista para recoger", HerramientasRules.etiquetaEstadoEmpresa("APPROVED"))
        assertEquals("Por aprobar", HerramientasRules.etiquetaEstadoEmpresa("PENDING"))
    }

    // ── Toda la empresa ──────────────────────────────────────────────────────

    @Test
    fun `abiertos y vencidos`() {
        val vencido = prestamo(1, "IN_USE", regreso = "2026-11-01T12:00:00.000Z")
        val aTiempo = prestamo(2, "IN_USE")
        val devuelto = prestamo(3, "RETURNED", regreso = "2026-10-01T12:00:00.000Z")
        val lista = listOf(vencido, aTiempo, devuelto)

        assertEquals(listOf(1L, 2L), HerramientasRules.filtrarEmpresa(lista, FiltroEmpresa.ABIERTOS, hoy).map { it.id })
        assertEquals(listOf(1L), HerramientasRules.filtrarEmpresa(lista, FiltroEmpresa.VENCIDOS, hoy).map { it.id })
        assertEquals(listOf(1L, 2L, 3L), HerramientasRules.filtrarEmpresa(lista, FiltroEmpresa.HISTORIAL, hoy).map { it.id })
    }

    @Test
    fun `lo que espera a ivan va de lo mas viejo a lo mas nuevo`() {
        val lista = listOf(
            prestamo(1, "PENDING", pedida = "2026-11-03T10:00:00Z"),
            prestamo(2, "APPROVED"),
            prestamo(3, "PENDING", pedida = "2026-11-01T10:00:00Z"),
            prestamo(4, "IN_USE"),
            prestamo(5, "REJECTED"),
        )
        assertEquals(listOf(3L, 1L), HerramientasRules.porAprobar(lista).map { it.id })
        assertEquals(listOf(2L, 4L, 5L), HerramientasRules.sinPorAprobar(lista).map { it.id })
    }

    @Test
    fun `buscar tambien encuentra por la persona`() {
        val lista = listOf(prestamo(1, "IN_USE", persona = "Ana López"), prestamo(2, "IN_USE", persona = "Joan"))
        assertEquals(listOf(1L), HerramientasRules.buscarPrestamos(lista, "ana").map { it.id })
    }

    @Test
    fun `sin persona se dice, no se inventa`() {
        assertEquals("Sin persona registrada", HerramientasRules.personaDe(prestamo(1, "IN_USE", persona = null)))
        assertEquals("Ana López", HerramientasRules.personaDe(prestamo(1, "IN_USE")))
    }

    @Test
    fun `la accion de almacen depende del estado`() {
        val conCodigo = prestamo(1, "APPROVED", codigo = "ABC123", caduca = "2026-11-05T18:00:00Z")
        assertEquals(AccionAlmacen.ENTREGAR, HerramientasRules.accionAlmacen(conCodigo, ahora))
        assertEquals(AccionAlmacen.RECIBIR, HerramientasRules.accionAlmacen(prestamo(2, "IN_USE"), ahora))
        assertNull(HerramientasRules.accionAlmacen(prestamo(3, "PENDING"), ahora))
        assertNull(HerramientasRules.accionAlmacen(prestamo(4, "RETURNED"), ahora))
        assertNull(HerramientasRules.accionAlmacen(prestamo(5, "REJECTED"), ahora))
    }

    @Test
    fun `con el codigo vencido no se ofrece entregar sino generar otro`() {
        val vencido = prestamo(1, "APPROVED", codigo = "ABC123", caduca = "2026-11-04T17:59:59Z")
        assertTrue(HerramientasRules.codigoVencido(vencido, ahora))
        assertEquals(AccionAlmacen.NUEVO_CODIGO, HerramientasRules.accionAlmacen(vencido, ahora))
    }

    @Test
    fun `un prestamo viejo sin codigo se entrega sin teclear nada`() {
        val sinCodigo = prestamo(1, "APPROVED")
        assertFalse(HerramientasRules.codigoVencido(sinCodigo, ahora))
        assertFalse(HerramientasRules.pideCodigo(sinCodigo))
        assertEquals(AccionAlmacen.ENTREGAR, HerramientasRules.accionAlmacen(sinCodigo, ahora))
        assertTrue(HerramientasRules.pideCodigo(prestamo(2, "APPROVED", codigo = "ABC123")))
    }

    @Test
    fun `una prorroga dice de quien es y de que`() {
        val r = RenovacionPendienteDto(id = 1L, toolRequest = prestamo(9, "IN_USE"))
        assertEquals("Taladro", HerramientasRules.nombreRenovacion(r))
        assertEquals("Ana López", HerramientasRules.quienPideRenovacion(r))
        assertEquals("Herramienta sin nombre", HerramientasRules.nombreRenovacion(RenovacionPendienteDto(id = 2L)))
        assertEquals("Sin persona registrada", HerramientasRules.quienPideRenovacion(RenovacionPendienteDto(id = 2L)))
    }

    // ── Inventario ───────────────────────────────────────────────────────────

    @Test
    fun `quien la trae sale de los prestamos y los kits`() {
        val prestada = pieza(1, "AVAILABLE")
        val prestamos = listOf(prestamo(10, "IN_USE", persona = "Ana", pieza = 1), prestamo(11, "APPROVED", persona = "Joan", pieza = 2))
        val kits = listOf(
            KitAsignacionDto(id = 20, inventoryItemId = 3, user = HerramientaPersonaDto(nombre = "Iván")),
            // Ya la devolvió: no cuenta.
            KitAsignacionDto(id = 21, inventoryItemId = 4, returnedAt = "2026-10-01", user = HerramientaPersonaDto(nombre = "Luis")),
        )
        assertEquals("La trae Ana", HerramientasRules.quienLaTrae(prestada, prestamos, kits))
        assertEquals("Reservada para Joan", HerramientasRules.quienLaTrae(pieza(2), prestamos, kits))
        assertEquals("En el kit de Iván", HerramientasRules.quienLaTrae(pieza(3, "ASSIGNED"), prestamos, kits))
        assertNull(HerramientasRules.quienLaTrae(pieza(4, "ASSIGNED"), prestamos, kits))
        val pedida = pieza(9).copy(yaPedida = true, pedidaPara = "30 dic al 2 ene")
        assertEquals("Pedida: 30 dic al 2 ene", HerramientasRules.quienLaTrae(pedida, prestamos, kits))
        assertEquals("Pedida" to "30 dic al 2 ene", HerramientasRules.datoDeQuien("Pedida: 30 dic al 2 ene"))
        assertEquals("La trae" to "Ana", HerramientasRules.datoDeQuien("La trae Ana"))
        assertEquals("Está" to "En el kit de Iván", HerramientasRules.datoDeQuien("En el kit de Iván"))
        assertEquals("Ya la pidieron", HerramientasRules.chipDePieza(pedida, "Pedida: 30 dic al 2 ene").first)
    }

    @Test
    fun `el chip de la pieza dice en que anda`() {
        assertEquals("Disponible", HerramientasRules.chipDePieza(pieza(1), null).first)
        assertEquals("Reservada", HerramientasRules.chipDePieza(pieza(1), "Reservada para Joan").first)
        assertEquals("En kit", HerramientasRules.chipDePieza(pieza(3, "ASSIGNED"), "En el kit de Iván").first)
        assertEquals("En préstamo", HerramientasRules.chipDePieza(pieza(4, "ASSIGNED"), null).first)
        assertEquals("En reparación", HerramientasRules.chipDePieza(pieza(2, "IN_REPAIR"), null).first)
    }

    @Test
    fun `el inventario va en orden y se busca por lo que trae la etiqueta`() {
        val lista = listOf(pieza(1, nombre = "Taladro"), pieza(2, nombre = "Amoladora"))
        assertEquals(listOf(2L, 1L), HerramientasRules.buscarInventario(lista, "").map { it.id })
        assertEquals(listOf(1L), HerramientasRules.buscarInventario(lista, "tal-1").map { it.id })
        assertEquals(listOf(2L), HerramientasRules.buscarInventario(lista, "s2").map { it.id })
        assertTrue(HerramientasRules.buscarInventario(lista, "nada").isEmpty())
    }

    // ── Formularios ──────────────────────────────────────────────────────────

    @Test
    fun `quien pide sin actividad cuenta para que, y nadie mas`() {
        assertTrue(HerramientasRules.pideMotivo(asigna = false, conActividad = false))
        assertFalse(HerramientasRules.pideMotivo(asigna = false, conActividad = true))
        assertFalse(HerramientasRules.pideMotivo(asigna = true, conActividad = false))
        assertEquals("Elige las fechas.", HerramientasRules.faltaDeUso(hoy, null, false, ""))
        assertEquals("Se devuelve después de recogerla.", HerramientasRules.faltaDeUso(hoy, hoy.minusDays(1), false, ""))
        assertEquals("Cuenta qué vas a hacer con ella.", HerramientasRules.faltaDeUso(hoy, hoy, true, " obra "))
        assertNull(HerramientasRules.faltaDeUso(hoy, hoy, true, "Fijar las cámaras"))
        assertNull(HerramientasRules.faltaDeUso(hoy, hoy, false, ""))
    }

    @Test
    fun `la actividad propone su dia si todavia no pasa`() {
        assertEquals(hoy.plusDays(4), HerramientasRules.diaUtil(hoy.plusDays(4).toString(), hoy))
        assertEquals(hoy, HerramientasRules.diaUtil(hoy.minusDays(2).toString(), hoy))
        assertEquals(hoy, HerramientasRules.diaUtil(null, hoy))
        // 21:43 en México ya es el día siguiente en UTC: se propone el de México.
        val manana = hoy.plusDays(1)
        assertEquals(hoy, HerramientasRules.diaUtil("${manana}T03:43:00.000Z", hoy))
        assertEquals(manana, HerramientasRules.diaUtil("${manana}T00:00:00.000Z", hoy))
    }

    @Test
    fun `una pieza sin fotos o ya pedida no se elige`() {
        val lista = pieza(1).copy(panoramicPhotoUrl = "/a.jpg", serialPhotoUrl = "/b.jpg")
        assertNull(HerramientasRules.bloqueoDe(lista))
        assertEquals("Ya la pidieron", HerramientasRules.bloqueoDe(lista.copy(yaPedida = true)))
        val a = mx.nexara.mobile.nativeapp.data.api.HerramientaActividadDto(id = 1)
        val b = a.copy(id = 2)
        assertEquals(2L, listOf(a, b.copy(sugerida = true)).sugerida()?.id)
        assertEquals(1L, listOf(a.copy(enCurso = true), b).sugerida()?.id)
        assertNull(listOf(a.copy(enCurso = true), b.copy(enCurso = true)).sugerida())
        assertEquals("Ya la pidieron: 30 dic al 2 ene", HerramientasRules.bloqueoDe(lista.copy(yaPedida = true, pedidaPara = "30 dic al 2 ene")))
        assertEquals("Sin fotos en inventario", HerramientasRules.bloqueoDe(lista.copy(serialPhotoUrl = " ")))
    }

    @Test
    fun `desde su ficha se pide solo la que esta libre`() {
        val libre = pieza(1).copy(status = "AVAILABLE", panoramicPhotoUrl = "/a.jpg", serialPhotoUrl = "/b.jpg")
        assertTrue(HerramientasRules.sePuedePedir(libre, null, HerramientasRules.Perfil.CONSULTA))
        assertFalse(HerramientasRules.sePuedePedir(libre, null, HerramientasRules.Perfil.DIRECCION))
        assertFalse(HerramientasRules.sePuedePedir(libre, "Reservada: Ana", HerramientasRules.Perfil.CONSULTA))
        assertFalse(HerramientasRules.sePuedePedir(libre.copy(status = "IN_REPAIR"), null, HerramientasRules.Perfil.CONSULTA))
        assertFalse(HerramientasRules.sePuedePedir(libre.copy(serialPhotoUrl = null), null, HerramientasRules.Perfil.CONSULTA))
    }

    @Test
    fun `se comprueba solo lo que se trae y hasta seis fotos`() {
        val mia = PrestamoHerramientaDto(id = 1, status = "IN_USE")
        assertTrue(HerramientasRules.sePuedeComprobar(mia))
        assertFalse(HerramientasRules.sePuedeComprobar(mia.copy(status = "APPROVED")))
        assertFalse(HerramientasRules.sePuedeComprobar(mia.copy(comprobacionFotos = List(6) { "/f$it.jpg" })))
        assertEquals("Iván", HerramientasRules.quienAsigno(mia.copy(asignadoPor = HerramientaPersonaDto(nombre = " Iván "))))
        assertNull(HerramientasRules.quienAsigno(mia))
        assertEquals("Taladro queda apartada para Ana. Ya tiene su código para recoger.", HerramientasRules.avisoAsignada(1, "Taladro", "Ana"))
        assertEquals("3 herramientas quedan apartadas para Ana. Ya tiene su código para recoger.", HerramientasRules.avisoAsignada(3, "Taladro", "Ana"))
    }

    @Test
    fun `dar de alta exige lo que exige el servidor`() {
        assertEquals("Escribe el nombre.", HerramientasRules.faltaParaAlta(" ", "m", "s", true, true))
        assertEquals("Escribe el modelo.", HerramientasRules.faltaParaAlta("n", "", "s", true, true))
        assertEquals("Escribe el número de serie.", HerramientasRules.faltaParaAlta("n", "m", "", true, true))
        assertEquals("Falta la foto de la herramienta completa.", HerramientasRules.faltaParaAlta("n", "m", "s", false, true))
        assertEquals("Falta la foto del número de serie.", HerramientasRules.faltaParaAlta("n", "m", "s", true, false))
        assertNull(HerramientasRules.faltaParaAlta("n", "m", "s", true, true))
    }

    @Test
    fun `un rechazo o un dano piden decir algo`() {
        assertFalse(HerramientasRules.motivoValido("  no  "))
        assertTrue(HerramientasRules.motivoValido("Se rompió la broca"))
    }

    // ── Vacíos ───────────────────────────────────────────────────────────────

    @Test
    fun `buscar y no encontrar no parece un error`() {
        val vacio = HerramientasRules.vacioDeBusqueda(" taladro ")
        assertEquals("No salió ninguna herramienta libre", vacio.titulo)
        assertTrue(vacio.texto.contains("«taladro»"))
        // Sin nombres propios en los textos (sistema de apps 03-12-2026).
        assertTrue(vacio.texto.contains("quien opera el almacén"))
        assertFalse(vacio.texto.contains("Iván"))
        assertFalse(vacio.titulo.contains("rror"))
        assertFalse(vacio.texto.contains("rror"))
    }

    @Test
    fun `el inventario vacio dice que sigue segun quien mira`() {
        assertEquals("Todavía no hay herramientas", HerramientasRules.vacioInventario(Perfil.DIRECCION).titulo)
        assertTrue(HerramientasRules.vacioInventario(Perfil.DIRECCION).texto.contains("Almacén"))
        assertFalse(HerramientasRules.vacioInventario(Perfil.DIRECCION).texto.contains("Iván"))
        assertTrue(HerramientasRules.vacioInventario(Perfil.ADMINISTRA).texto.contains("Da de alta la primera"))
    }

    @Test
    fun `sin vencidos no es lo mismo que sin prestamos`() {
        assertEquals(
            "Nada en «vencidos»",
            HerramientasRules.vacioPrestamosEmpresa(Perfil.DIRECCION, FiltroEmpresa.VENCIDOS, total = 3).titulo,
        )
        assertEquals(
            "Todavía no hay préstamos",
            HerramientasRules.vacioPrestamosEmpresa(Perfil.DIRECCION, FiltroEmpresa.VENCIDOS, total = 0).titulo,
        )
        assertEquals(
            "Todavía no hay préstamos",
            HerramientasRules.vacioPrestamosEmpresa(Perfil.ADMINISTRA, FiltroEmpresa.ABIERTOS, total = 0).titulo,
        )
    }

    // ── Lo que manda el servidor ─────────────────────────────────────────────

    private val moshi = Moshi.Builder().add(KotlinJsonAdapterFactory()).build()

    @Test
    fun `un prestamo de la empresa trae a su persona y su pieza`() {
        val tipo = Types.newParameterizedType(List::class.java, PrestamoHerramientaDto::class.java)
        val lista = moshi.adapter<List<PrestamoHerramientaDto>>(tipo).fromJson(
            """[{"id":7,"status":"IN_USE","toolName":"Taladro","inventoryItemId":12,
                "usuario":{"id":3,"nombre":"Ana López","email":"a@b.c"},"approver":null,"campoNuevo":1}]""",
        ).orEmpty()
        assertEquals(12L, lista.single().inventoryItemId)
        assertEquals("Ana López", HerramientasRules.personaDe(lista.single()))
    }

    @Test
    fun `una prorroga trae el prestamo adentro`() {
        val tipo = Types.newParameterizedType(List::class.java, RenovacionPendienteDto::class.java)
        val lista = moshi.adapter<List<RenovacionPendienteDto>>(tipo).fromJson(
            """[{"id":5,"toolRequestId":7,"newReturnDate":"2026-12-01T12:00:00.000Z","renewalReason":"Se alargó",
                "toolRequest":{"id":7,"toolName":"Taladro","usuario":{"id":3,"nombre":"Ana"}},"approver":null}]""",
        ).orEmpty()
        assertEquals("Taladro", HerramientasRules.nombreRenovacion(lista.single()))
        assertEquals("Ana", HerramientasRules.quienPideRenovacion(lista.single()))
    }
}
