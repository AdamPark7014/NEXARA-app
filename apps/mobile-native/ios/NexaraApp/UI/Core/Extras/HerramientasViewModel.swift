import Foundation

/// Estado de Herramientas — espejo de `HerramientasUiState` / `HerramientasViewModel.kt`.
///
/// La regla que ordena todo: **un refresco fallido no borra lo que ya se veía**. La
/// primera carga fallida deja `error` y pantalla de error; a partir de ahí, lo que
/// falla se cuenta en `avisoRefresco`, una cinta encima de la lista de siempre.
/// `error` y «no tienes nada» nunca conviven: mientras haya `error` no se pinta el
/// estado vacío.
struct HerramientasEstado {
    var cargando = true
    var refrescando = false
    /// Primera carga fallida: no hay nada en pantalla.
    var error: String?
    /// Refresco fallido con datos viejos todavía puestos.
    var avisoRefresco: String?
    /// Una parte falló y las otras no: se dice, pero no tapa lo que sí llegó.
    var avisoParcial: String?
    var kit: [KitAsignacion] = []
    var prestamos: [PrestamoHerramienta] = []
    /// Los préstamos de toda la empresa (dirección y quien administra).
    var empresa: [PrestamoHerramienta] = []
    var renovaciones: [RenovacionHerramienta] = []
    var inventario: [PiezaDeInventario] = []
    /// Los kits de la gente: quién trae cada pieza del inventario y, para quien administra, la vista «Kits».
    var kitsEmpresa: [KitAsignacion] = []
    var kitsLeidos = true
    /// `false` = no se pudo leer mi kit: vacío no quiere decir que no traiga nada.
    var kitLeido = true
    /// Lo que las listas no dicen: estorbos, para qué y a quién ya se le avisó.
    var resumen: ResumenDeHerramientas?
    var cargado = false
    /// Una acción en curso: los botones y las hojas se bloquean mientras tanto.
    var enviando = false
    var accionError: String?
}

/// Herramientas por rol: lo que cada quien lee y lo que puede hacer (`HerramientasReglas.Perfil`).
///
/// El día de hoy se fija al crear la pantalla (`hoy`) en vez de leerse en cada
/// dibujo: los plazos («vence mañana») se calculan en varios sitios de la misma
/// lista y dos lecturas del reloj a caballo de la medianoche darían dos respuestas.
@MainActor
final class HerramientasViewModel: ObservableObject {
    /// Quién mira. Se fija al abrir: el menú ya se decidió con la misma sesión.
    let perfil: HerramientasReglas.Perfil = HerramientasReglas.perfil(de: SessionStore.shared.currentUser)
    /// Christian, Getzemani y Adam ven «Borrar para siempre». El servidor lo vuelve a revisar.
    let puedeBorrar: Bool = CoreOrg.puedeBorrarDefinitivo(SessionStore.shared.currentUser?.email)

    /// Para no ofrecerle a nadie que decida lo suyo.
    let miId: Int? = SessionStore.shared.currentUser.flatMap { Int($0.id) }

    @Published private(set) var estado = HerramientasEstado()
    @Published private(set) var vista: HerramientasReglas.Vista = HerramientasReglas.vistaInicial(
        HerramientasReglas.perfil(de: SessionStore.shared.currentUser)
    )
    @Published var filtro: HerramientasReglas.FiltroPrestamo = .abiertos
    @Published var filtroEmpresa: HerramientasReglas.FiltroEmpresa = .abiertos
    @Published var consulta = ""
    /// Aviso pasajero al pie (Android `Snackbar`).
    @Published private(set) var mensaje: String?

    /// Qué día es hoy donde está la persona, no donde está el servidor. Lee el reloj de la app
    /// (`NxClock`): en el demo es la mañana fija de las 09:41, igual que los datos.
    let hoy = HerramientasReglas.Dia.hoy(NxClock.now)

    /// Un solo instante para toda la lista: dos lecturas del reloj podrían dar por
    /// caducado un código en una tarjeta y por vigente el mismo en otra. Se
    /// renueva cada vez que llegan préstamos nuevos.
    @Published private(set) var ahora = NxClock.now

    private var arrancado = false
    /// Cada carga lleva su número: si una vieja contesta después de una nueva, se ignora.
    private var generacion = 0
    private var tareaMensaje: Task<Void, Never>?

    // MARK: Listas ya calculadas

    var kitVisible: [KitAsignacion] {
        HerramientasReglas.ordenarKit(HerramientasReglas.kitActivo(estado.kit), hoy: hoy)
    }

    var prestamosVisibles: [PrestamoHerramienta] {
        HerramientasReglas.ordenarPrestamos(
            HerramientasReglas.buscarPrestamos(
                HerramientasReglas.filtrarPrestamos(estado.prestamos, filtro: filtro),
                consulta: consulta
            ),
            hoy: hoy
        )
    }

    /// «Préstamos» de toda la empresa: primero lo vencido y lo que vence antes. Quien administra ve
    /// lo que espera aprobación arriba, en «Por aprobar», y no se repite en esta lista.
    var empresaVisibles: [PrestamoHerramienta] {
        let base = HerramientasReglas.prestamosDeEmpresa(estado.empresa, perfil: perfil, filtro: filtroEmpresa, hoy: hoy)
        let lista = perfil == .administra ? HerramientasReglas.sinPorAprobar(base) : base
        return HerramientasReglas.ordenarPrestamos(
            HerramientasReglas.buscarPrestamos(lista, consulta: consulta),
            hoy: hoy
        )
    }

    /// De dónde sale LA cuenta de préstamos: una sola para dirección y para quien administra.
    var resumenEmpresa: String? {
        HerramientasReglas.resumenPrestamos(estado.empresa, hoy: hoy)
    }

    var pendientes: [PrestamoHerramienta] { HerramientasReglas.pendientes(estado.empresa) }

    var renovacionesPendientes: [RenovacionHerramienta] {
        HerramientasReglas.renovacionesPendientes(estado.renovaciones)
    }

    var inventarioVisible: [PiezaDeInventario] {
        HerramientasReglas.buscarInventario(estado.inventario, consulta: consulta)
    }

    /// La cuenta técnica entra como quien administra, pero el servidor no la deja decidir: él lo dice.
    var opera: Bool { perfil == .administra && estado.resumen?.puede?.administrar != false }

    /// Primera carga fallida: no hay nada que enseñar y el vacío no aplica.
    var soloError: Bool { estado.error != nil && !estado.cargado }

    // MARK: Carga

    /// La primera carga la dispara la pantalla, no el constructor: volver a la
    /// pantalla no vuelve a pedirlo todo.
    func arrancar() async {
        guard !arrancado else { return }
        arrancado = true
        await cargar(refresco: false)
    }

    func refrescar() async { await cargar(refresco: true) }

    func reintentar() async { await cargar(refresco: estado.cargado) }

    func descartarAviso() { estado.avisoRefresco = nil }

    /// La persona ya eligió pestaña: la carga no se la cambia.
    private var vistaElegida = false

    /// La búsqueda es de la pestaña en que se escribió: en otra lista no significa nada.
    func cambiarVista(_ nueva: HerramientasReglas.Vista) {
        vistaElegida = true
        if nueva != vista { consulta = "" }
        vista = nueva
    }

    func cambiarFiltro(_ nuevo: HerramientasReglas.FiltroPrestamo) { filtro = nuevo }

    func cambiarFiltroEmpresa(_ nuevo: HerramientasReglas.FiltroEmpresa) { filtroEmpresa = nuevo }

    func limpiarAccionError() { estado.accionError = nil }

    private func cargar(refresco: Bool) async {
        generacion += 1
        let mia = generacion
        if refresco {
            estado.refrescando = true
            estado.avisoRefresco = nil
        } else {
            estado.cargando = true
            estado.error = nil
            estado.avisoRefresco = nil
        }

        let datos = await HerramientasRepository.shared.cargar(perfil: perfil)
        guard mia == generacion else { return }

        // Que caiga todo es lo único que cuenta como «no se pudo»: con una parte viva la
        // pantalla sigue sirviendo. Se prefiere el mensaje de la parte principal de cada
        // quien, que es el que más veces acierta.
        if datos.todoFallo {
            let primero = datos.falloPrestamos ?? datos.falloEmpresa ?? datos.falloKit ?? datos.falloInventario
            let mensaje = primero?.toUserMessage(fallback: "No se pudieron cargar las herramientas")
                ?? "No se pudieron cargar las herramientas"
            estado.cargando = false
            estado.refrescando = false
            if estado.cargado {
                estado.avisoRefresco = mensaje
            } else {
                estado.error = mensaje
            }
            return
        }

        if !vistaElegida, !estado.cargado, datos.falloKit == nil {
            vista = HerramientasReglas.vistaConAlgo(
                vista, kitVacio: datos.kit.isEmpty, conPrestamosAbiertos: datos.prestamos.contains { HerramientasReglas.estaAbierto($0) }
            )
        }
        estado.cargando = false
        estado.refrescando = false
        estado.error = nil
        estado.avisoRefresco = nil
        estado.avisoParcial = Self.avisoParcial(datos, perfil: perfil)
        // Lo que no se pudo leer no borra lo que ya se veía.
        if datos.falloKit == nil { estado.kit = datos.kit }
        estado.kitLeido = datos.falloKit == nil
        if datos.falloPrestamos == nil { estado.prestamos = datos.prestamos }
        estado.empresa = datos.empresa
        estado.renovaciones = datos.renovaciones
        estado.inventario = datos.inventario
        estado.kitsEmpresa = datos.kitsEmpresa
        estado.kitsLeidos = datos.falloKits == nil
        estado.resumen = datos.resumen
        estado.cargado = true
        ahora = NxClock.now
    }

    /// Qué parte no llegó, en una línea. `nil` cuando llegaron todas.
    private static func avisoParcial(_ datos: HerramientasRepository.Datos, perfil: HerramientasReglas.Perfil) -> String? {
        if let fallo = datos.falloEmpresa { return fallo.toUserMessage(fallback: "No se pudieron leer los préstamos") }
        if let fallo = datos.falloInventario { return fallo.toUserMessage(fallback: "No se pudo leer el inventario") }
        if let fallo = datos.falloRenovaciones { return fallo.toUserMessage(fallback: "No se pudieron leer las prórrogas") }
        if let fallo = datos.falloKit { return fallo.toUserMessage(fallback: "No se pudo leer tu kit") }
        if let fallo = datos.falloPrestamos { return fallo.toUserMessage(fallback: "No se pudieron leer tus préstamos") }
        if perfil == .administra, let fallo = datos.falloKits { return fallo.toUserMessage(fallback: "No se pudieron leer los kits") }
        return nil
    }

    // MARK: Acciones

    /// Nada es optimista: la fila cambia cuando el servidor confirma y se relee. Mientras
    /// falle, la hoja se queda abierta con lo que la persona escribió.
    private func ejecutar(
        hecho: String,
        fallo: String,
        bloque: @escaping () async throws -> Void
    ) async -> Bool {
        guard !estado.enviando else { return false }
        estado.enviando = true
        estado.accionError = nil
        do {
            try await bloque()
            estado.enviando = false
            avisar(hecho)
            await cargar(refresco: true)
            return true
        } catch {
            estado.enviando = false
            estado.accionError = error.toUserMessage(fallback: fallo)
            return false
        }
    }

    /// Lo que no tiene hoja abierta cuenta su error en el aviso del pie.
    private func contarError() {
        guard let texto = estado.accionError else { return }
        estado.accionError = nil
        avisar(texto)
    }

    func aprobar(_ prestamo: PrestamoHerramienta) async {
        let id = prestamo.id
        _ = await ejecutar(
            hecho: "Préstamo aprobado: ya tiene su código para recoger.",
            fallo: "No se pudo aprobar el préstamo"
        ) { try await HerramientasRepository.shared.aprobar(prestamoId: id) }
        contarError()
    }

    /// Aprobar desde la hoja de revisión: devuelve `true` si salió, para cerrar la hoja; si falla,
    /// el error se queda dentro de la hoja.
    func aprobarDesdeHoja(_ prestamo: PrestamoHerramienta) async -> Bool {
        let id = prestamo.id
        return await ejecutar(
            hecho: "Préstamo aprobado: ya tiene su código para recoger.",
            fallo: "No se pudo aprobar el préstamo"
        ) { try await HerramientasRepository.shared.aprobar(prestamoId: id) }
    }

    /// Volver a aprobar es lo que el servidor entiende por «dame otro código».
    func generarOtroCodigo(_ prestamo: PrestamoHerramienta) async {
        let id = prestamo.id
        let listo = await ejecutar(
            hecho: "Código nuevo generado: ya le llegó a quien la pidió.",
            fallo: "No se pudo generar otro código"
        ) { try await HerramientasRepository.shared.aprobar(prestamoId: id) }
        if !listo { contarError() }
    }

    /// «Otra fecha»: cambia el día en que vuelve, sin rechazar ni volver a pedir.
    func moverFecha(_ prestamo: PrestamoHerramienta, dia: HerramientasReglas.Dia) async -> Bool {
        let id = prestamo.id
        return await ejecutar(
            hecho: SeguimientoHerramientas.avisoDeFecha(prestamo, dia: dia, hoy: hoy),
            fallo: "No se pudo cambiar la fecha"
        ) { try await HerramientasRepository.shared.moverDevolucion(prestamoId: id, dia: dia) }
    }

    func avisarle(_ prestamo: PrestamoHerramienta) async {
        let id = prestamo.id
        _ = await ejecutar(
            hecho: "Se le avisó a \(SeguimientoHerramientas.primerNombre(prestamo)).",
            fallo: "No se pudo avisar"
        ) { try await HerramientasRepository.shared.recordarDevolucion(prestamoId: id) }
        contarError()
    }

    func aprobarRenovacionDesdeHoja(_ renovacion: RenovacionHerramienta) async -> Bool {
        let id = renovacion.id
        return await ejecutar(
            hecho: "Prórroga aprobada.",
            fallo: "No se pudo aprobar la prórroga"
        ) { try await HerramientasRepository.shared.aprobarRenovacion(id: id) }
    }

    func cancelar(_ prestamo: PrestamoHerramienta) async {
        let id = prestamo.id
        _ = await ejecutar(
            hecho: "Solicitud cancelada.",
            fallo: "No se pudo cancelar la solicitud"
        ) { try await HerramientasRepository.shared.cancelar(prestamoId: id) }
        contarError()
    }

    func rechazar(_ prestamo: PrestamoHerramienta, motivo: String) async -> Bool {
        let id = prestamo.id
        return await ejecutar(
            hecho: "Préstamo rechazado.",
            fallo: "No se pudo rechazar el préstamo"
        ) { try await HerramientasRepository.shared.rechazar(prestamoId: id, motivo: motivo) }
    }

    func aprobarRenovacion(_ renovacion: RenovacionHerramienta) async {
        let id = renovacion.id
        _ = await ejecutar(
            hecho: "Prórroga aprobada.",
            fallo: "No se pudo aprobar la prórroga"
        ) { try await HerramientasRepository.shared.aprobarRenovacion(id: id) }
        contarError()
    }

    func rechazarRenovacion(_ renovacion: RenovacionHerramienta, motivo: String) async -> Bool {
        let id = renovacion.id
        return await ejecutar(
            hecho: "Prórroga rechazada.",
            fallo: "No se pudo rechazar la prórroga"
        ) { try await HerramientasRepository.shared.rechazarRenovacion(id: id, motivo: motivo) }
    }

    /// Registra la salida con el código que enseña quien la recoge y las fotos de cómo sale.
    func entregar(_ prestamo: PrestamoHerramienta, codigo: String, fotos: [CapturedGeoPhoto]) async -> Bool {
        let id = prestamo.id
        return await ejecutar(
            hecho: "Salida registrada: \(HerramientasReglas.tituloPrestamo(prestamo)).",
            fallo: "No se pudo registrar la salida"
        ) { try await EscaneoRepository.shared.entregarHerramienta(prestamoId: id, pickupCode: codigo, fotos: fotos) }
    }

    /// Registra la entrada diciendo cómo volvió. Dañada o incompleta queda en reparación;
    /// extraviada se da de baja.
    func recibir(
        _ prestamo: PrestamoHerramienta,
        condicion: CondicionDeDevolucion,
        descripcion: String,
        fotos: [CapturedGeoPhoto]
    ) async -> Bool {
        let id = prestamo.id
        return await ejecutar(
            hecho: EvidenciaPrestamoReglas.avisoEntrada(condicion),
            fallo: "No se pudo registrar la entrada"
        ) {
            try await EscaneoRepository.shared.recibirHerramienta(
                prestamoId: id, condicion: condicion.rawValue, descripcion: descripcion, fotos: fotos
            )
        }
    }

    /// Reporta un daño de una pieza de mi kit. Es lo único de aquí que puede esperar en la cola.
    func reportarDanio(_ asignacion: KitAsignacion, descripcion: String) async -> Bool {
        guard !estado.enviando else { return false }
        estado.enviando = true
        estado.accionError = nil
        do {
            let encolado = try await HerramientasRepository.shared.reportarDanio(
                asignacionId: asignacion.id,
                descripcion: descripcion
            )
            estado.enviando = false
            avisar(encolado
                ? "Sin conexión: el reporte quedó en la cola y sale solo al volver la señal."
                : "Daño reportado: almacén lo revisa.")
            if !encolado { await cargar(refresco: true) }
            return true
        } catch {
            estado.enviando = false
            estado.accionError = error.toUserMessage(fallback: "No se pudo reportar el daño")
            return false
        }
    }

    /// Lo que crearon las hojas con formulario propio: el aviso y la relectura.
    func alCrear(_ aviso: String) {
        avisar(aviso)
        Task { await self.cargar(refresco: true) }
    }

    // MARK: Kits por persona

    /// El historial adorna la hoja: si no llega, se revisa igual.
    func revisionesDeKit(_ id: Int) async -> [RevisionDeKit] {
        (try? await HerramientasRepository.shared.revisionesDeKit(asignacionId: id)) ?? []
    }

    func asignarKit(_ pieza: PiezaDeInventario, a persona: PersonaParaKit, tipo: String, cadaDias: Int) async -> Bool {
        await ejecutar(
            hecho: "\(HerramientasReglas.tituloPieza(pieza)) ya está en el kit de \(persona.nombre?.nilSiVacio ?? "la persona").",
            fallo: "No se pudo asignar la herramienta"
        ) {
            try await HerramientasRepository.shared.asignarKit(
                piezaId: pieza.id, personaId: persona.id, tipo: tipo, cadaDias: cadaDias
            )
        }
    }

    func regresarKit(_ asignacion: KitAsignacion) async -> Bool {
        await ejecutar(
            hecho: "\(HerramientasReglas.tituloPieza(asignacion)) regresó al almacén.",
            fallo: "No se pudo regresar al almacén"
        ) { try await HerramientasRepository.shared.regresarKit(asignacionId: asignacion.id) }
    }

    func programarRevision(_ asignacion: KitAsignacion, cadaDias: Int) async {
        _ = await ejecutar(
            hecho: KitsDeEmpresa.avisoCadencia(cadaDias),
            fallo: "No se pudo programar la revisión"
        ) { try await HerramientasRepository.shared.programarRevision(asignacionId: asignacion.id, cadaDias: cadaDias) }
    }

    func revisarKit(
        _ asignacion: KitAsignacion, estado revision: KitsDeEmpresa.Estado, notas: String, fotos: [CapturedGeoPhoto]
    ) async -> Bool {
        await ejecutar(hecho: "Revisión registrada.", fallo: "No se pudo registrar la revisión") {
            try await HerramientasRepository.shared.revisarKit(
                asignacionId: asignacion.id, estado: revision.rawValue, notas: notas, fotos: fotos
            )
        }
    }

    func resolverDanio(eventoId: Int, causa: KitsDeEmpresa.Causa, notas: String, multa: Double?) async -> Bool {
        await ejecutar(
            hecho: "Daño resuelto: la herramienta quedó en reparación.",
            fallo: "No se pudo resolver el daño"
        ) {
            try await HerramientasRepository.shared.resolverDanio(
                eventoId: eventoId, causa: causa.rawValue, notas: notas, multa: multa
            )
        }
    }

    func editarHerramienta(id: Int, nombre: String, modelo: String, serie: String, estado nuevo: String?) async -> Bool {
        await ejecutar(hecho: "Herramienta actualizada.", fallo: "No se pudo guardar el cambio") {
            try await HerramientasRepository.shared.editarHerramienta(
                id: id, nombre: nombre, modelo: modelo, serie: serie, estado: nuevo
            )
        }
    }

    // MARK: Prórroga

    /// Aviso cuando la prórroga salió, en una frase.
    ///
    /// Sigue siendo lo mismo: ya se pidió y queda pendiente de que la autoricen.
    static func avisoProrrogaSolicitada() -> String {
        "Prórroga solicitada: queda pendiente de que la aprueben."
    }

    /// Pide más plazo. Devuelve `true` si salió (o si quedó en cola): mientras falle,
    /// el diálogo se queda abierto con lo que la persona eligió.
    func renovar(_ prestamo: PrestamoHerramienta, fecha: HerramientasReglas.Dia, motivo: String?) async -> Bool {
        guard !estado.enviando else { return false }
        estado.enviando = true
        estado.accionError = nil
        do {
            let encolado = try await HerramientasRepository.shared.pedirRenovacion(
                prestamoId: prestamo.id,
                nuevaFecha: fecha,
                motivo: motivo
            )
            estado.enviando = false
            avisar(encolado
                ? "Sin conexión: la prórroga quedó en la cola y sale sola al volver la señal."
                : Self.avisoProrrogaSolicitada())
            Task { await self.cargar(refresco: true) }
            return true
        } catch {
            estado.enviando = false
            estado.accionError = error.toUserMessage(fallback: "No se pudo pedir la prórroga")
            return false
        }
    }

    /// Borra para siempre una herramienta (solo nivel alto). Si falla, el motivo sale en el aviso.
    func borrar(_ pieza: PiezaDeInventario) async {
        let id = pieza.id
        _ = await ejecutar(
            hecho: "Herramienta borrada para siempre.",
            fallo: "No se pudo borrar la herramienta"
        ) { try await HerramientasRepository.shared.borrarHerramienta(id: id) }
        contarError()
    }

    // MARK: Aviso pasajero

    /// Lo enseña unos segundos y lo quita solo (Android `SnackbarDuration.Short`).
    func avisar(_ texto: String) {
        tareaMensaje?.cancel()
        mensaje = texto
        tareaMensaje = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 4_000_000_000)
            guard !Task.isCancelled else { return }
            self?.mensaje = nil
        }
    }

    func cerrarMensaje() {
        tareaMensaje?.cancel()
        mensaje = nil
    }
}
