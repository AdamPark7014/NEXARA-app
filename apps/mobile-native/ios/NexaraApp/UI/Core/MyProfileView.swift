import SwiftUI

/// Mi perfil v2 (dirección v2, punto 6) — misma información que `MyProfileScreen` de Android (que a su vez
/// sigue a `/erp/my-profile`), ordenada para leerse en el teléfono:
///
/// 1. Tarjeta de la persona (premium, 20-12): TU foto con el anillo de «Perfil completo» (cámbiala con la cámara o la
///    galería), nombre, puesto, equipo y dos chips («En jornada · 08:52», «N.º 0142»). Sin banda ni etiquetas
///    «Dirección» / «Puebla». Después «Lo tuyo hoy» (quien es de campo), «Mis números» del mes y «Mis accesos»
///    (horas, viáticos, recibos de nómina y mis datos).
/// 2. «Tus aprobaciones» (lo que decidiste esta semana y la anterior: `workflow/mi-firma`) y «Cuando no esté»
///    (delegar tus aprobaciones: `workflow/delegaciones/*`), solo para quien aprueba; sin dato o sin permiso no se
///    pintan ni se inventan. Después, «Tu semana» en barras L–V de 40 pt (quien checa).
/// 3. «Perfil completo al 86 %»: barra, qué te falta («Falta: NSS.») y UN botón primario «Completar perfil» que
///    abre la edición.
/// 4. «Mis datos», plegado: Contacto, Datos personales, Trabajo y Asistencia de hoy. Las fechas salen
///    «12 abr 1988», nunca «1988-04-12».
/// 5. Edición (`PATCH users/profile/me`, la misma de siempre): los mismos campos con contorno, y abajo, fija, la
///    barra «Cancelar» / «Guardar cambios» (el único primario de la pantalla mientras editas).
/// 6. «Preferencias» (Avisos y No molestar, Seguridad con contraseña y dispositivos, Apariencia con tema y tamaño de
///    letra, Ayuda y soporte, Privacidad y datos con los cambios por enviar), «Lo que puedes hacer», Cerrar sesión con
///    confirmación, «Eliminar mi cuenta» (Apple lo exige) y, al pie, la versión y el aviso de privacidad. Cada una
///    de esas pantallas vive en `UI/Core/Perfil/PerfilPremium*.swift`.
///
/// Listas agrupadas sin borde (`NxAgrupada`) y tipografía de sistema con Dynamic Type (`NxV2Type`).
/// La barra con «Mi perfil» la pone quien abre la pantalla (hub «Más» o la cubierta del shell).
///
/// El tema claro/oscuro y el tamaño de letra se eligen en «Apariencia». «Bloquear después de» no existe en iOS: el
/// bloqueo pide Face ID a los 5 min fuera de la app (`AppLock.gracia` es fija).
struct MyProfileView: View {
    @EnvironmentObject var session: SessionStore
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    @State private var confirmLogout = false
    @State private var confirmDeleteAccount = false

    @State private var profile: MyProfileSnapshot?
    @State private var form = MyProfileFields()
    @State private var identity: MyAcsIdentity?
    @State private var hybrid: MyHybridToday?
    @State private var loading = true
    @State private var error: String?
    @State private var saving = false
    /// Por qué no se pudo guardar (se pinta en la barra de edición, en rojo de texto).
    @State private var saveMessage: String?
    /// Confirmación corta tras guardar.
    @State private var aviso: String?
    @State private var editando = false

    /// «Mis datos» abierto o plegado. Mientras editas siempre está abierto.
    @State private var datosAbiertos = false
    @State private var semana: PerfilSemanaEstado = .cargando
    /// «Tus aprobaciones» (`workflow/mi-firma`) y «Cuando no esté» (`workflow/delegaciones/mias`): cada uno se
    /// pinta solo cuando la API trae dato (ver `TuFirmaRules.seDibuja` y `CuandoNoEsteRules.seDibuja`).
    @State private var firma: TuFirmaEstado = .cargando
    /// Reestructura 6.6: «Lo tuyo hoy» de quien es de campo (`GET me/perfil`).
    @State private var loTuyo: PerfilUnicoEstado = .cargando
    @State private var moduloAbierto: CoreExtraModule?
    @State private var delegaciones: CuandoNoEsteEstado = .cargando
    /// Cambios guardados sin señal que aún no salen (`OfflineMutationQueue`).
    @State private var pendientes = 0
    /// Recibos de nómina que esta persona aún no firma. `nil` = no se sabe (cargando o sin señal).
    @State private var recibosPorFirmar: Int?
    /// «Mi gente»: la API dice que puede dar de alta a quien le reporta y no tiene «Usuarios».
    @State private var puedeDarDeAlta = false

    /// A dónde lleva el scroll el mosaico que se tocó en «Mis accesos» (el `ScrollViewReader` lo atiende y lo borra).
    @State private var destinoDeScroll: String?
    /// Se sube al jalar para actualizar: «Mis números» vuelve a pedir su mes.
    @State private var recargaNumeros = 0

    /// Ancla de la primera sección editable, para llevarte ahí al tocar «Completar perfil».
    private static let anclaDatos = "perfil-datos"
    /// El renglón «Mis datos» (siempre está, plegado o no) y «Tu semana», para los mosaicos de «Mis accesos».
    private static let anclaMisDatos = "perfil-mis-datos"
    private static let anclaSemana = "perfil-semana"

    /// Hay algo distinto a lo guardado. Sin perfil cargado no hay nada que guardar.
    private var hayCambios: Bool {
        guard let guardado = profile?.fields else { return false }
        return form != guardado
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                    if let user = session.currentUser {
                        contenido(user)
                    } else {
                        Text("No hay sesión activa.")
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.m)
                .padding(.bottom, NxSpacing.sectionGap)
            }
            .nxRecargable { await recargar() }
            .onChange(of: editando) { _, ahora in
                guard ahora else { return }
                withAnimation { proxy.scrollTo(Self.anclaDatos, anchor: .top) }
            }
            .onChange(of: destinoDeScroll) { _, destino in
                guard let destino else { return }
                withAnimation { proxy.scrollTo(destino, anchor: .top) }
                destinoDeScroll = nil
            }
        }
        .nxScreenBackground()
        .navigationDestination(item: $moduloAbierto) { modulo in
            CoreExtraDestination(module: modulo).nxBrandNavBar(title: modulo.title, modulo: modulo.rawValue)
        }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if editando { barraDeEdicion }
        }
        .nxAvisoCorto($aviso)
        .task { await load() }
        .task { await cargarSemana() }
        .task { await cargarLoTuyo() }
        .task { await cargarFirma() }
        .task { await cargarDelegaciones() }
        .task { await cargarRecibos() }
        .task { await cargarMiGente() }
        .task { pendientes = OfflineMutationQueue.shared.pendingCount }
        .onReceive(
            NotificationCenter.default.publisher(for: .nexaraOfflineQueueChanged)
                .receive(on: DispatchQueue.main)
        ) { _ in
            pendientes = OfflineMutationQueue.shared.pendingCount
        }
        .alert("¿Cerrar sesión?", isPresented: $confirmLogout) {
            Button("Cancelar", role: .cancel) {}
            Button("Cerrar sesión", role: .destructive) { AuthRepository.shared.logout() }
        } message: {
            Text("Tendrás que volver a entrar con tu correo y contraseña.")
        }
        .alert("¿Eliminar tu cuenta?", isPresented: $confirmDeleteAccount) {
            Button("Cancelar", role: .cancel) {}
            Button("Continuar en la web", role: .destructive) { openURL(NxAppMeta.eliminarCuentaURL) }
        } message: {
            Text("La solicitud de eliminación de tu cuenta y tus datos se gestiona desde la web de NEXARA. Se abrirá en tu navegador para que la completes ahí.")
        }
    }

    // MARK: Contenido

    @ViewBuilder
    private func contenido(_ user: SessionUser) -> some View {
        let direccion = Self.cuentaDireccion(user)
        let personal = !user.isClient && !user.isBranchUser
        // Sin señal fallan todas las lecturas a la vez: el aviso del perfil es el único. Lo que tampoco cargó no pinta el
        // suyo (tampoco mientras el perfil carga), y el «Reintentar» del perfil lo vuelve a pedir.
        let calla = PerfilPremiumRules.unSoloAviso(cargando: loading, errorDelPerfil: error)
        hero(user, direccion: direccion)
        if !(calla && fallaLoTuyo) {
            PerfilUnicoView(estado: loTuyo, abrir: { modulo in
                CoreNavigation.canOpenExtra(user, modulo) ? { moduloAbierto = modulo } : nil
            }, onReintentar: {
                loTuyo = .cargando
                Task { await cargarLoTuyo() }
            })
        }
        // «Mis números» del mes (`GET me/resumen-mes`): la tarjeta se esconde sola si la cuenta no se mide.
        if personal {
            PerfilPremiumNumeros(recarga: recargaNumeros, callarError: calla)
        }
        PerfilPremiumAccesos(accesos: accesos(user, direccion: direccion))
        // Capataz 13-12: el perfil abría con analítica. Primero lo tuyo (datos y ajustes); después cómo apruebas,
        // quién te cubre y la semana.
        cuerpoDelPerfil(user, direccion: direccion)
        // Quien no checa (dirección y las externas) no tiene semana que enseñar: se quedaba cargando para siempre.
        if PerfilV2Rules.muestraSemana(
            cuentaDireccion: !Self.checa(user),
            esCliente: user.isClient,
            esSucursal: user.isBranchUser
        ), !(calla && fallaSemana) {
            PerfilSemanaView(
                estado: semana,
                onReintentar: {
                    semana = .cargando
                    Task { await cargarSemana() }
                }
            )
            .id(Self.anclaSemana)
        }
        bloquesDeAprobacion(user, calla: calla)
        if !user.permissions.isEmpty {
            MyProfilePermisosSection(
                permisos: user.permissions,
                accesoTotal: user.isSuperAdmin || Self.esDireccion(user.email)
            )
        }
        PerfilPremiumPreferencias(cuentaDePersonal: personal, pendientesPorEnviar: pendientes)
        accionesDeCuenta
        NxAppMetaFooter(mostrarSoporte: false)
    }

    // MARK: Mis accesos

    /// Los mosaicos de «Mis accesos»: solo los que esta cuenta tiene (quien no checa no ve «Asistencia y horas»; las
    /// cuentas de portal no tienen viáticos ni recibos).
    private func accesos(_ user: SessionUser, direccion: Bool) -> [PerfilAccesoDato] {
        var lista: [PerfilAccesoDato] = []
        let personal = !user.isClient && !user.isBranchUser
        if Self.checa(user),
           PerfilV2Rules.muestraSemana(cuentaDireccion: direccion, esCliente: user.isClient, esSucursal: user.isBranchUser) {
            lista.append(
                PerfilAccesoDato(
                    id: "asistencia",
                    titulo: "Asistencia y horas",
                    subtitulo: subtituloDeLaSemana,
                    simbolo: "clock.fill",
                    tinta: PerfilTintas.asistencia,
                    destino: .accion({ destinoDeScroll = Self.anclaSemana }),
                    identificador: "perfil-acceso-asistencia"
                )
            )
        }
        // Viáticos solo si el menú de esta cuenta trae el módulo (`CoreNavigation.extraModules`): el mosaico no promete una
        // pantalla a la que el rol no entra.
        if personal, CoreNavigation.canOpenExtra(user, .viaticos) {
            lista.append(
                PerfilAccesoDato(
                    id: "viaticos",
                    titulo: "Mis viáticos",
                    subtitulo: "Pide y comprueba tus gastos",
                    simbolo: "creditcard.fill",
                    tinta: PerfilTintas.viaticos,
                    destino: .viaticos,
                    identificador: "perfil-acceso-viaticos"
                )
            )
        }
        if personal {
            lista.append(
                PerfilAccesoDato(
                    id: "recibos",
                    titulo: "Mis recibos de nómina",
                    subtitulo: subtituloDeRecibos,
                    simbolo: "doc.text.fill",
                    tinta: PerfilTintas.nomina,
                    insignia: recibosPorFirmar,
                    destino: .recibos,
                    identificador: "perfil-recibos-nomina"
                )
            )
            lista.append(
                PerfilAccesoDato(
                    id: "ausencias",
                    titulo: "Vacaciones y permisos",
                    subtitulo: "Pide días o salir antes",
                    simbolo: "calendar",
                    tinta: PerfilTintas.ausencias,
                    destino: .ausencias,
                    identificador: "perfil-acceso-ausencias"
                )
            )
            lista.append(
                PerfilAccesoDato(
                    id: "incidencias",
                    titulo: "Mis incidencias",
                    subtitulo: "Lo registrado a tu nombre y tu versión",
                    simbolo: "exclamationmark.bubble.fill",
                    tinta: PerfilTintas.datos,
                    destino: .incidencias,
                    identificador: "perfil-acceso-incidencias"
                )
            )
        }
        if personal, puedeDarDeAlta {
            lista.append(
                PerfilAccesoDato(
                    id: "mi-gente",
                    titulo: "Mi gente",
                    subtitulo: "Da de alta y corrige a quien te reporta",
                    simbolo: "person.2.fill",
                    tinta: PerfilTintas.datos,
                    destino: .miGente,
                    identificador: "perfil-acceso-mi-gente"
                )
            )
        }
        // Dirección y RH lo tienen en Usuarios.
        if personal, let user = session.currentUser, !CoreNavigation.extraModules(for: user).contains(.usuarios) {
            lista.append(
                PerfilAccesoDato(
                    id: "organigrama",
                    titulo: "Organigrama",
                    subtitulo: "Quién reporta a quién",
                    simbolo: "point.3.connected.trianglepath.dotted",
                    tinta: PerfilTintas.datos,
                    destino: .organigrama,
                    identificador: "perfil-acceso-organigrama"
                )
            )
        }
        return lista
    }

    private var subtituloDeLaSemana: String {
        if case .listo(let dias) = semana { return PerfilV2Rules.textoTotal(PerfilV2Rules.totalMinutos(dias)) }
        return "Tu semana, día por día"
    }

    private var subtituloDeRecibos: String {
        guard let n = recibosPorFirmar else { return "Tus pagos de nómina, firmados" }
        if n == 0 { return "Nada por firmar" }
        return n == 1 ? "1 recibo por firmar" : "\(n) recibos por firmar"
    }

    private func subtituloDeMisDatos(direccion: Bool) -> String {
        guard !direccion, profile != nil, !loading, error == nil else { return "Contacto, datos personales y trabajo" }
        // Lo que falta ya lo dice la tarjeta de arriba, con sus nombres.
        return Self.camposFaltantes(form).isEmpty ? "Todo al día" : "Contacto, datos personales y trabajo"
    }

    /// «Tus aprobaciones» y «Cuando no esté». Cada uno decide solo si se dibuja con el estado de su carga; las cuentas
    /// de portal (cliente y sucursal) no aprueban y no los ven.
    @ViewBuilder
    private func bloquesDeAprobacion(_ user: SessionUser, calla: Bool) -> some View {
        let direccion = CoreOrg.esDireccion(email: user.email, roleKey: user.roleKey)
        if TuFirmaRules.muestraBloque(esCliente: user.isClient, esSucursal: user.isBranchUser),
           TuFirmaRules.seDibuja(firma, esDireccion: direccion), !(calla && fallaFirma) {
            TuFirmaView(estado: firma, onReintentar: { reintentarFirma() })
        }
        if CuandoNoEsteRules.muestraBloque(esCliente: user.isClient, esSucursal: user.isBranchUser),
           CuandoNoEsteRules.seDibuja(delegaciones, esDireccion: direccion), !(calla && fallaDelegaciones) {
            CuandoNoEsteView(
                estado: delegaciones,
                onRecargar: { recargarDelegaciones() },
                onAviso: { aviso = $0 }
            )
        }
    }

    // MARK: Reglas

    /// Christian y su equivalente (Claudia), por correo como Android
    /// (`PlatformAccounts.isCeoEquivalentEmail`). No usa `CoreOrg.isCeo`, que en
    /// el modo demostración siempre dice que sí y escondería los datos personales.
    private static func esDireccion(_ email: String?) -> Bool {
        CoreOrg.ceoEquivalentEmails.contains(CoreOrg.normalized(email))
    }

    /// Dirección y cuentas de sistema no llevan expediente de RH ni checador:
    /// «Contacto» y poco más, sin «Perfil completo».
    private static func cuentaDireccion(_ user: SessionUser) -> Bool {
        esDireccion(user.email) || CoreOrg.isNonEmployee(user.email)
    }

    /// Quien checa: ni dirección ni las externas (Tere y Liz, web 71740c6). Sin checador no salen «Asistencia de
    /// hoy», el control de acceso ni sus horas de la semana.
    private static func checa(_ user: SessionUser) -> Bool {
        !cuentaDireccion(user) && !CoreOrg.esExterna(email: user.email, roleKey: user.roleKey)
    }

    /// El puesto como lo lee una persona: el del perfil (el nombre humano de su rol) y, si no
    /// llega, el de la sesión. «Super Administrador» y las claves técnicas («enc_soporte») no se
    /// enseñan: dirección dice «Dirección general» y el resto «Colaborador».
    static func rolLegible(
        esSuperAdmin: Bool,
        esCliente: Bool,
        esSucursal: Bool,
        puestoPerfil: String?,
        rolSesion: String?
    ) -> String {
        if esCliente { return "Portal de clientes" }
        if esSucursal { return "Portal de sucursal" }
        let candidatos = [puestoPerfil, rolSesion]
            .compactMap { $0?.recortado }
            .filter { !$0.isEmpty && !esRolTecnico($0) }
        // Minúscula salvo la primera letra («Directora de operaciones», no «Directora de Operaciones»).
        if let puesto = candidatos.first { return AprobacionesRules.oracion(puesto) }
        return esSuperAdmin ? "Dirección general" : "Colaborador"
    }

    private static func esRolTecnico(_ texto: String) -> Bool {
        if texto.contains("_") { return true }
        return ["super administrador", "super admin", "superadmin"].contains(texto.lowercased())
    }

    /// Qué dato de los siete que cuenta «Perfil completo» sigue vacío (mismo conteo que
    /// `MyProfileFields.completeness`), en palabras de campo.
    static func camposFaltantes(_ campos: MyProfileFields) -> [String] {
        let revisados: [(nombre: String, valor: String)] = [
            ("teléfono", campos.telefono),
            ("fecha de nacimiento", campos.fechaNacimiento),
            ("CURP", campos.curp),
            ("RFC", campos.rfc),
            ("número de seguro social", campos.nss),
            ("ciudad", campos.ciudad),
            ("estado", campos.estado),
        ]
        return revisados.filter { $0.valor.recortado.isEmpty }.map { $0.nombre }
    }

    /// «a», «a y b», «a, b y c».
    static func listaNatural(_ items: [String]) -> String {
        switch items.count {
        case 0: return ""
        case 1: return items[0]
        case 2: return "\(items[0]) y \(items[1])"
        default: return items.dropLast().joined(separator: ", ") + " y " + (items.last ?? "")
        }
    }

    /// Una sola línea de domicilio: «Av. Reforma 123, Centro, C.P. 72000, Puebla». El estado se
    /// omite si es igual a la ciudad y el país si es México.
    static func domicilio(_ campos: MyProfileFields) -> String {
        let ciudad = campos.ciudad.recortado
        let estado = campos.estado.recortado
        let pais = campos.pais.recortado
        let cp = campos.codigoPostal.recortado
        let partes: [String] = [
            campos.direccion.recortado,
            campos.colonia.recortado,
            cp.isEmpty ? "" : "C.P. \(cp)",
            ciudad,
            estado.lowercased() == ciudad.lowercased() ? "" : estado,
            pais.lowercased() == "méxico" ? "" : pais,
        ]
        return partes.filter { !$0.isEmpty }.joined(separator: ", ")
    }

    /// «Andrea Montes · 222 555 0199»; con uno solo de los dos datos, ese.
    static func emergencia(_ campos: MyProfileFields) -> String {
        [campos.contactoEmergenciaNombre.recortado, campos.contactoEmergenciaTelefono.recortado]
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    // MARK: Cabecera

    private func hero(_ user: SessionUser, direccion: Bool) -> some View {
        let nombre = user.nombre.trimmingCharacters(in: .whitespacesAndNewlines)
        let personal = !user.isClient && !user.isBranchUser
        // Mientras carga no se enseña el rol de la sesión: la «Encargada comercial» salía un momento como «Administrativo».
        let puesto = loading && profile == nil && personal ? "" : Self.rolLegible(
            esSuperAdmin: user.isSuperAdmin,
            esCliente: user.isClient,
            esSucursal: user.isBranchUser,
            puestoPerfil: profile?.roleName,
            rolSesion: user.role
        )
        // El anillo de «Perfil completo» solo existe para quien lleva expediente y ya cargó; sin dato no se inventa un cero.
        let completo: Int? = (!direccion && personal && profile != nil && !loading && error == nil) ? form.completeness : nil
        return PerfilPremiumCabecera(
            nombre: nombre,
            fotoUrl: user.avatarUrl,
            puesto: puesto,
            equipo: PerfilV2Rules.equipo(departamento: departamento(user), puesto: puesto),
            completo: completo,
            chipJornada: Self.checa(user) ? chipDeJornada : nil,
            chipNumero: direccion ? nil : PerfilPremiumRules.chipNumeroEmpleado(numeroDeEmpleado),
            puedeCambiarFoto: personal
        )
    }

    /// «En jornada · 08:52» / «Jornada cerrada · 18:01»; sin entrada de hoy no se dice nada.
    private var chipDeJornada: String? {
        guard let hybrid, !hybrid.erpCheckIn.isEmpty else { return nil }
        return PerfilPremiumRules.chipJornada(
            entrada: NxHoraMexico.hhmm(hybrid.erpCheckIn),
            salida: NxHoraMexico.hhmm(hybrid.erpCheckOut)
        )
    }

    // MARK: Cuerpo

    @ViewBuilder
    private func cuerpoDelPerfil(_ user: SessionUser, direccion: Bool) -> some View {
        if loading {
            PerfilEsqueleto()
        } else if let error {
            errorDelPerfil(error)
        } else {
            if !direccion { progreso }
            misDatos(user, direccion: direccion)
        }
    }

    /// El perfil no llegó: error con «Reintentar» o, si es por falta de señal, «Sin conexión». Es el único aviso de la
    /// pantalla: su «Reintentar» (y la vuelta de la señal) vuelve a pedir todo, no solo los datos.
    private func errorDelPerfil(_ mensaje: String) -> some View {
        Group {
            if NxEstadoDeRed.esSinConexion(mensaje) {
                NxErrorState(
                    title: "Sin conexión",
                    message: mensaje,
                    systemImage: "wifi.slash",
                    retry: { volverAPedir() }
                )
            } else {
                NxErrorState(message: mensaje, retry: { volverAPedir() })
            }
        }
    }

    // MARK: Perfil completo

    private var progreso: some View {
        let pct = form.completeness
        let faltan = Self.camposFaltantes(form)
        return NxAgrupada {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                // El título no repite la cifra: la dice la barra («86 %»).
                Text(faltan.isEmpty ? "Perfil completo" : "Completa tu perfil")
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                    .accessibilityAddTraits(.isHeader)
                NxProgressBar(valor: Double(pct) / 100)
                Text(faltan.isEmpty ? "No te falta ningún dato." : "Falta: \(Self.listaNatural(faltan)).")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if !editando {
                    if pct < 100 {
                        NxSecondaryButton("Completar perfil", systemImage: "square.and.pencil", fullWidth: true) {
                            saveMessage = nil
                            editando = true
                        }
                        .padding(.top, NxSpacing.xs)
                        .accessibilityIdentifier("profile-complete-button")
                    } else {
                        botonEditar
                            .padding(.top, NxSpacing.xs)
                    }
                }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// Entrada a la edición cuando no hay «Completar perfil» (perfil al 100 % o cuenta de dirección).
    private var botonEditar: some View {
        NxSecondaryButton("Editar mis datos", systemImage: "pencil", fullWidth: true) {
            saveMessage = nil
            editando = true
        }
        .accessibilityIdentifier("profile-edit-button")
    }

    // MARK: Mis datos

    /// El muro de campos queda plegado: entre la foto y los ajustes era la pantalla de escritorio apilada.
    @ViewBuilder
    private func misDatos(_ user: SessionUser, direccion: Bool) -> some View {
        let abiertos = datosAbiertos || editando
        NxAgrupada {
            NxFila(
                titulo: "Mis datos",
                subtitulo: subtituloDeMisDatos(direccion: direccion),
                onClick: { alternarDatos() },
                trailing: {
                    Image(systemName: abiertos ? "chevron.up" : "chevron.down")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            )
            .accessibilityValue(abiertos ? "Abierto" : "Cerrado")
        }
        .id(Self.anclaMisDatos)
        if abiertos {
            seccionContacto(user, editarAqui: direccion)
            if !direccion { seccionDatosPersonales }
            seccionTrabajo(user, direccion: direccion)
            if Self.checa(user) { seccionAsistencia }
        }
    }

    private func alternarDatos() {
        NxHaptics.tick()
        if reducirMovimiento {
            datosAbiertos.toggle()
        } else {
            withAnimation(.easeOut(duration: 0.2)) { datosAbiertos.toggle() }
        }
    }

    // MARK: Secciones

    private func seccionContacto(_ user: SessionUser, editarAqui: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            if editando {
                NxAgrupada(titulo: "Contacto") {
                    camposDeEdicion {
                        NxOutlinedCampo(label: "Teléfono", text: $form.telefono, keyboard: .phonePad, contentType: .telephoneNumber)
                        NxOutlinedCampo(label: "Contacto de emergencia", text: $form.contactoEmergenciaNombre, contentType: .name)
                        NxOutlinedCampo(label: "Teléfono de emergencia", text: $form.contactoEmergenciaTelefono, keyboard: .phonePad, contentType: .telephoneNumber)
                    }
                }
            } else {
                NxAgrupada(titulo: "Contacto") {
                    filasDeDatos([
                        ("Correo", user.email),
                        ("Teléfono", form.telefono),
                        ("Emergencia", Self.emergencia(form)),
                    ])
                }
                if editarAqui {
                    botonEditar
                        .padding(.top, NxSpacing.xs)
                }
            }
        }
        .id(Self.anclaDatos)
    }

    private var seccionDatosPersonales: some View {
        VStack(alignment: .leading, spacing: 8) {
            if editando {
                NxAgrupada(titulo: "Datos personales") {
                    camposDeEdicion {
                        NxFechaCampo(label: "Fecha de nacimiento", value: $form.fechaNacimiento, hasta: NxClock.now)
                        NxOutlinedCampo(label: "CURP", text: $form.curp, capitalization: .characters, autocorrect: false)
                        NxOutlinedCampo(label: "RFC", text: $form.rfc, capitalization: .characters, autocorrect: false)
                        NxOutlinedCampo(label: "Número de seguro social", text: $form.nss, keyboard: .numberPad, autocorrect: false)
                        NxOutlinedCampo(label: "Identificación oficial (número de INE)", text: $form.ineNumero, autocorrect: false)
                        NxOutlinedCampo(label: "Dirección", text: $form.direccion, contentType: .streetAddressLine1, multiline: true)
                        NxOutlinedCampo(label: "Colonia", text: $form.colonia)
                        HStack(alignment: .top, spacing: 12) {
                            NxOutlinedCampo(label: "Ciudad", text: $form.ciudad, contentType: .addressCity)
                            NxOutlinedCampo(label: "Estado", text: $form.estado, contentType: .addressState)
                        }
                        HStack(alignment: .top, spacing: 12) {
                            NxOutlinedCampo(label: "C.P.", text: $form.codigoPostal, keyboard: .numberPad, contentType: .postalCode)
                            NxOutlinedCampo(label: "País", text: $form.pais, contentType: .countryName)
                        }
                    }
                }
            } else {
                // Fecha como «12 abr 1988» (nunca ISO) y cada sigla con su nombre: nadie tiene que adivinar qué es NSS.
                NxAgrupada(titulo: "Datos personales") {
                    filasDeDatos([
                        (
                            "Fecha de nacimiento",
                            form.fechaNacimiento.recortado.isEmpty ? "" : NxFormat.fechaLegible(form.fechaNacimiento, now: NxClock.now)
                        ),
                        ("Domicilio", Self.domicilio(form)),
                        ("CURP", form.curp),
                        ("RFC", form.rfc),
                        ("Número de seguro social", form.nss),
                        ("Identificación oficial", form.ineNumero),
                    ])
                }
            }
        }
    }

    /// El puesto NO se repite aquí: ya está en la cabecera. «Registrado como» solo sale si el
    /// control de acceso te tiene con un nombre distinto al de tu cuenta (si es el mismo, repetiría el título).
    private func seccionTrabajo(_ user: SessionUser, direccion: Bool) -> some View {
        var filas: [(etiqueta: String, valor: String)] = [("Departamento", departamento(user))]
        var chips: [String: NxTone] = [:]
        if !direccion {
            filas.append(("Número de empleado", numeroDeEmpleado))
            // Sin respuesta del control de acceso no se dice nada: «Sin información» en ámbar parecía un pendiente tuyo.
            if Self.checa(user), identity != nil {
                filas.append(("Control de acceso", estadoIntegra))
                chips["Control de acceso"] = (identity?.status == "linked") ? NxTone.success : NxTone.warning
            }
            if let registrado = nombreVinculado, !Self.mismoNombre(registrado, user.nombre) {
                filas.append(("Registrado como", registrado))
            }
            if let estatus = profile?.estatus, !estatus.recortado.isEmpty {
                filas.append(("Estatus del perfil", estatus))
            }
        }
        return NxAgrupada(titulo: "Trabajo") {
            filasDeDatos(filas, chips: chips)
        }
    }

    /// ¿Es el mismo nombre, sin importar mayúsculas, acentos ni espacios de más?
    static func mismoNombre(_ a: String, _ b: String) -> Bool {
        func limpio(_ texto: String) -> String {
            texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
                .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
        }
        return limpio(a) == limpio(b)
    }

    private var seccionAsistencia: some View {
        var filas: [(etiqueta: String, valor: String)] = filasChecador
        filas.append(contentsOf: filasPuertas)
        var nota = "Para tu nómina cuenta lo que registras en la app: tu entrada y tu salida."
        if let identity, identity.status != "linked" {
            // El texto de la API es para administradores (Integra, employeeNo); aquí va el del empleado.
            nota += " Pide a RH que vincule tu número de empleado con el control de acceso."
        }
        return NxAgrupada(titulo: "Asistencia de hoy", pie: nota) {
            filasDeDatos(filas)
        }
    }

    /// El departamento del perfil y, si no llega, el de la sesión.
    private func departamento(_ user: SessionUser) -> String {
        let delPerfil = (profile?.departmentName ?? "").recortado
        if !delPerfil.isEmpty { return delPerfil }
        return (user.department ?? "").recortado
    }

    /// Misma cadena de respaldo que la web y Android. «Sin asignar» si no hay ninguno.
    private var numeroDeEmpleado: String {
        [identity?.employeeNumber, identity?.companyEmployeeNumber, profile?.employeeNumber]
            .compactMap { $0?.recortado }
            .first { !$0.isEmpty } ?? "Sin asignar"
    }

    private var estadoIntegra: String {
        switch identity?.status {
        case "linked": return "Vinculado"
        case "erp_only": return "Pendiente de vincular"
        case "unlinked": return "Sin número de empleado"
        default: return "Sin información"
        }
    }

    /// El nombre (o id) con el que el control de acceso te tiene registrado.
    /// Un nombre vacío sí cae al id, como el renglón anterior.
    private var nombreVinculado: String? {
        guard identity?.status == "linked" else { return nil }
        let name = identity?.personName ?? ""
        let shown = name.isEmpty ? (identity?.personId ?? "") : name
        return shown.isEmpty ? nil : shown
    }

    /// Entrada y salida en renglones distintos. Sin entrada: «Sin registrar hoy».
    private var filasChecador: [(etiqueta: String, valor: String)] {
        if let hybrid, !hybrid.erpCheckIn.isEmpty {
            var filas: [(etiqueta: String, valor: String)] = [("Entrada", NxHoraMexico.hhmm(hybrid.erpCheckIn) ?? "")]
            if let salida = NxHoraMexico.hhmm(hybrid.erpCheckOut) {
                filas.append(("Salida", salida))
            }
            return filas
        }
        return [("Entrada", "Sin registrar hoy")]
    }

    /// Accesos, puerta y hora en renglones distintos. Sin primer acceso: «Sin accesos hoy».
    private var filasPuertas: [(etiqueta: String, valor: String)] {
        if let hybrid, !hybrid.acsFirstAt.isEmpty {
            return [
                ("Accesos por puerta", hybrid.acsPasses == 1 ? "1 acceso" : "\(hybrid.acsPasses) accesos"),
                ("Primera puerta", hybrid.acsFirstDoor.isEmpty ? "Puerta" : hybrid.acsFirstDoor),
                ("Primer acceso", NxHoraMexico.hhmm(hybrid.acsFirstAt) ?? ""),
            ]
        }
        if identity?.status == "linked" {
            return [("Accesos por puerta", "Sin accesos hoy")]
        }
        return [("Accesos por puerta", "Sin vincular")]
    }

    // MARK: Edición

    /// Barra fija de abajo mientras editas: «Cancelar» y el ÚNICO primario, «Guardar cambios»
    /// (apagado y legible hasta que cambies algo).
    private var barraDeEdicion: some View {
        VStack(spacing: NxSpacing.s) {
            if let saveMessage, !saveMessage.isEmpty {
                Text(saveMessage)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.dangerText)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack(spacing: NxSpacing.s) {
                NxSecondaryButton("Cancelar", enabled: !saving) { cancelarEdicion() }
                NxPrimaryButton(saving ? "Guardando…" : "Guardar cambios", enabled: hayCambios && !saving) {
                    Task { await save() }
                }
                .accessibilityIdentifier("profile-save-button")
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.s)
        .frame(maxWidth: .infinity)
        .background { NxLosaInferior() }
    }

    private func cancelarEdicion() {
        if let guardado = profile?.fields { form = guardado }
        saveMessage = nil
        editando = false
    }

    // MARK: Cerrar sesión y eliminar cuenta

    private var accionesDeCuenta: some View {
        VStack(spacing: NxSpacing.s) {
            NxSecondaryButton(
                "Cerrar sesión",
                systemImage: "rectangle.portrait.and.arrow.right",
                fullWidth: true,
                tint: NxColors.dangerText
            ) { confirmLogout = true }
                .accessibilityIdentifier("perfil-cerrar-sesion")
            // Exigencia de Apple (guideline 5.1.1(v)): la baja se pide desde la app y se
            // gestiona en la web, porque las cuentas las crea la organización.
            Button { confirmDeleteAccount = true } label: {
                Text("Eliminar mi cuenta")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.dangerText)
                    .frame(maxWidth: .infinity)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: Piezas

    /// Renglones etiqueta/valor de un grupo, con el separador fino de las listas agrupadas.
    /// `chips`: filas (por su etiqueta) cuyo valor es un ESTADO y se dibuja como chip de estado.
    private func filasDeDatos(
        _ filas: [(etiqueta: String, valor: String)],
        chips: [String: NxTone] = [:]
    ) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(filas.enumerated()), id: \.offset) { indice, par in
                if indice > 0 { NxAgrupadaDivisor() }
                fila(par.etiqueta, par.valor, tono: chips[par.etiqueta])
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Los campos de edición de un grupo, con 12 entre campos.
    private func camposDeEdicion<Content: View>(@ViewBuilder _ contenido: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) { contenido() }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// Fila etiqueta (13 `fg-3`) arriba y valor (17) debajo: cabe con letra grande y con un domicilio largo. Un
    /// dato vacío se dice con palabras, no con una raya: «Sin capturar». Con `tono`, el valor es un estado y va
    /// en un chip (no en letra suelta).
    private func fila(_ etiqueta: String, _ valor: String, vacio: String = "Sin capturar", tono: NxTone? = nil) -> some View {
        let texto = valor.recortado
        return VStack(alignment: .leading, spacing: 2) {
            Text(etiqueta)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            if let tono, !texto.isEmpty {
                NxStatusChip(text: texto, tone: tono)
            } else {
                Text(texto.isEmpty ? vacio : texto)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(texto.isEmpty ? NxColors.muted : NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    // MARK: Datos

    /// Lo de siempre más lo de la v2, al jalar para actualizar. No pisa lo que estás editando.
    private func recargar() async {
        guard !editando else { return }
        await load(refresco: true)
        await cargarSemana()
        await cargarLoTuyo()
        await cargarFirma()
        await cargarDelegaciones()
        await cargarRecibos()
        recargaNumeros += 1
    }

    /// Cuántos recibos faltan por firmar. Sin señal o sin acceso el renglón se queda sin número (no se inventa un cero).
    private func cargarRecibos() async {
        guard let user = session.currentUser, !user.isClient, !user.isBranchUser else { return }
        if let r = try? await RecibosNominaRepository.shared.mios() {
            recibosPorFirmar = r.pendientes
        }
    }

    private func load(refresco: Bool = false) async {
        // Jalar para actualizar sin nada que conservar es una primera carga: esqueleto, no «Completa tu perfil» en 0 %.
        if !refresco || profile == nil { loading = true }
        error = nil
        saveMessage = nil
        let identityTask = Task { await MyProfileRepository.shared.identity() }
        let hybridTask = Task { await MyProfileRepository.shared.hybridToday() }
        do {
            let snapshot = try await MyProfileRepository.shared.load()
            profile = snapshot
            form = snapshot.fields
        } catch {
            let mensaje = error.toUserMessage(fallback: "No se pudo cargar el perfil")
            // Con datos ya en pantalla, un refresco fallido avisa y no los borra.
            if refresco && profile != nil {
                aviso = mensaje
            } else {
                self.error = mensaje
            }
        }
        loading = false
        // Integra y el contraste híbrido son opcionales y a veces tardan: tus datos salen sin esperarlos.
        hybrid = await hybridTask.value
        identity = await identityTask.value
    }

    /// Las horas de la semana en curso (`attendance/range`). Solo la piden quienes checan.
    private func cargarMiGente() async {
        guard let user = session.currentUser, !user.isClient, !user.isBranchUser,
              !CoreNavigation.extraModules(for: user).contains(.usuarios) else { return }
        puedeDarDeAlta = (try? await PersonalRepository.contexto())?.puede == true
    }

    private func cargarSemana() async {
        guard let user = session.currentUser,
              PerfilV2Rules.muestraSemana(
                  cuentaDireccion: !Self.checa(user),
                  esCliente: user.isClient,
                  esSucursal: user.isBranchUser
              )
        else { return }
        do {
            let dias = try await PerfilV2Repository.shared.semana()
            semana = .listo(PerfilV2Rules.semana(dias: dias, hoy: NxClock.now))
        } catch {
            // La pantalla se fue a medias: no es un error, se vuelve a pedir al volver.
            if Task.isCancelled { return }
            semana = .error(error.toUserMessage(fallback: "No se pudo cargar tu semana"))
        }
    }

    /// «Lo tuyo hoy» (6.6). Solo si la API dice que es de campo; portal, una API que aún no lo tiene (404) o sin
    /// permiso (403) lo dejan oculto.
    private func cargarLoTuyo() async {
        guard let user = session.currentUser, !user.isClient, !user.isBranchUser else {
            loTuyo = .noAplica
            return
        }
        do {
            let perfil = try await MyProfileRepository.shared.perfilUnico()
            loTuyo = perfil.campo == true ? .listo(PerfilUnicoRules.renglones(perfil)) : .noAplica
        } catch ApiError.http(let codigo, _) where codigo == 403 || codigo == 404 {
            loTuyo = .noAplica
        } catch {
            if Task.isCancelled { return }
            if case .listo = loTuyo { return }
            loTuyo = .error(error.toUserMessage(fallback: "No se pudo leer lo tuyo de hoy"))
        }
    }

    /// Lo que decidió esta persona (`GET workflow/mi-firma`). Cualquier sesión de personal lo puede pedir: quien no
    /// aprueba recibe ceros y el bloque no se pinta. Con 403 o 404 tampoco.
    private func cargarFirma() async {
        guard let user = session.currentUser,
              TuFirmaRules.muestraBloque(esCliente: user.isClient, esSucursal: user.isBranchUser)
        else { return }
        if let nuevo = await TuFirmaView.cargar() { firma = nuevo }
    }

    /// Lo que delegó y lo que le delegaron (`GET workflow/delegaciones/mias`). Un 403 (este rol no aprueba) deja la
    /// tarjeta oculta.
    private func cargarDelegaciones() async {
        guard let user = session.currentUser,
              CuandoNoEsteRules.muestraBloque(esCliente: user.isClient, esSucursal: user.isBranchUser)
        else { return }
        if let nuevo = await CuandoNoEsteView.cargar() { delegaciones = nuevo }
    }

    // MARK: Un solo aviso

    private var fallaLoTuyo: Bool {
        if case .error = loTuyo { return true }
        return false
    }

    private var fallaSemana: Bool {
        if case .error = semana { return true }
        return false
    }

    private var fallaFirma: Bool {
        if case .error = firma { return true }
        return false
    }

    private var fallaDelegaciones: Bool {
        if case .error = delegaciones { return true }
        return false
    }

    /// «Reintentar» del aviso del perfil: vuelve a pedir el perfil y lo que tampoco llegó, que regresa a su esqueleto.
    /// Lo que sí cargó se queda como está.
    private func volverAPedir() {
        if fallaSemana {
            semana = .cargando
            Task { await cargarSemana() }
        }
        if fallaLoTuyo {
            loTuyo = .cargando
            Task { await cargarLoTuyo() }
        }
        if fallaFirma {
            firma = .cargando
            Task { await cargarFirma() }
        }
        if fallaDelegaciones {
            delegaciones = .cargando
            Task { await cargarDelegaciones() }
        }
        // «Mis números» decide sola: con sus cifras en pantalla las conserva mientras llegan las nuevas.
        recargaNumeros += 1
        Task { await load() }
        // Lo que falla en silencio: el contador de recibos y «Mi gente».
        Task { await cargarRecibos() }
        Task { await cargarMiGente() }
    }

    /// «Reintentar» de «Tus aprobaciones»: vuelve al esqueleto y pide otra vez.
    private func reintentarFirma() {
        firma = .cargando
        Task { await cargarFirma() }
    }

    /// Tras delegar, cancelar o «Reintentar»: pide otra vez la lista (con la que ya hay en pantalla mientras llega).
    private func recargarDelegaciones() {
        if case .error = delegaciones { delegaciones = .cargando }
        Task { await cargarDelegaciones() }
    }

    private func save() async {
        // Manda todos los campos: con el perfil sin leer irían vacíos y el servidor borraría lo que ya había.
        guard PerfilPremiumRules.puedeGuardarDatos(
            leido: profile != nil,
            cargando: loading,
            guardando: saving,
            errorDeCarga: error
        ) else { return }
        saving = true
        saveMessage = nil
        error = nil
        defer { saving = false }
        // Como Android: lo que se manda va recortado (vacío = null en el API).
        var limpio = form
        limpio.telefono = limpio.telefono.recortado
        limpio.fechaNacimiento = limpio.fechaNacimiento.recortado
        limpio.direccion = limpio.direccion.recortado
        limpio.colonia = limpio.colonia.recortado
        limpio.ciudad = limpio.ciudad.recortado
        limpio.estado = limpio.estado.recortado
        limpio.codigoPostal = limpio.codigoPostal.recortado
        limpio.pais = limpio.pais.recortado
        limpio.curp = limpio.curp.recortado
        limpio.rfc = limpio.rfc.recortado
        limpio.ineNumero = limpio.ineNumero.recortado
        limpio.nss = limpio.nss.recortado
        limpio.contactoEmergenciaNombre = limpio.contactoEmergenciaNombre.recortado
        limpio.contactoEmergenciaTelefono = limpio.contactoEmergenciaTelefono.recortado
        do {
            let sent = try await MyProfileRepository.shared.save(limpio)
            // Lo guardado (o encolado) pasa a ser lo «actual»: ya no hay cambios y se vuelve a la lectura.
            profile?.fields = limpio
            form = limpio
            editando = false
            NxHaptics.exito()
            aviso = sent
                ? "Cambios guardados"
                : "Guardado sin conexión; se enviará al recuperar la red."
        } catch {
            NxHaptics.rechazo()
            saveMessage = error.toUserMessage(fallback: "No se pudo guardar")
        }
    }
}

private extension String {
    /// Sin espacios ni saltos de línea en las puntas.
    var recortado: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
