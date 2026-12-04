import SwiftUI

/// Mi perfil — misma información que `MyProfileScreen` de Android (que a su vez sigue a
/// `/erp/my-profile`), ordenada para leerse en el teléfono:
///
/// 1. Cabecera: TU foto o tus iniciales (no el logo de NEXARA), tu nombre, tu correo y tu puesto
///    como chip (el nombre humano del puesto, nunca el rol técnico).
/// 2. «Perfil completo al 86 %»: barra, qué te falta («Falta: NSS.») y UN botón primario
///    «Completar perfil» que abre la edición.
/// 3. Secciones con UN encabezado cada una y filas etiqueta/valor: Contacto, Datos personales,
///    Trabajo y Asistencia de hoy. Las fechas salen «12 abr 1988», nunca «1988-04-12».
/// 4. Edición (`PATCH users/profile/me`, la misma de siempre): los mismos campos con contorno, y
///    abajo, fija, la barra «Cancelar» / «Guardar cambios» (el único primario de la pantalla
///    mientras editas; se enciende cuando hay cambios).
/// 5. Ajustes (bloqueo de app, cambios por enviar), «Lo que puedes hacer», Cerrar sesión con
///    confirmación y, al pie, la versión y el aviso de privacidad.
///
/// La barra con «Mi perfil» la pone quien abre la pantalla (hub «Más» o la cubierta del shell).
struct MyProfileView: View {
    @EnvironmentObject var session: SessionStore
    @Environment(\.openURL) private var openURL

    @State private var appLockEnabled = AppLock.isEnabled
    @State private var confirmLogout = false
    @State private var lecturaIaPermitida = false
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

    private let lockAvailable = AppLock.isAvailable

    /// Ancla de la primera sección editable, para llevarte ahí al tocar «Completar perfil».
    private static let anclaDatos = "perfil-datos"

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
                        banner(user)
                        cuerpoDelPerfil(user)
                        ajustes
                        if !user.permissions.isEmpty {
                            MyProfilePermisosSection(
                                permisos: user.permissions,
                                accesoTotal: user.isSuperAdmin || Self.esDireccion(user.email)
                            )
                        }
                        accionesDeCuenta
                        NxAppMetaFooter(mostrarSoporte: false)
                    } else {
                        Text("No hay sesión activa.")
                            .font(NxType.bodyLarge)
                            .foregroundStyle(NxColors.muted)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.top, NxSpacing.m)
                .padding(.bottom, NxSpacing.sectionGap)
            }
            .onChange(of: editando) { _, ahora in
                guard ahora else { return }
                withAnimation { proxy.scrollTo(Self.anclaDatos, anchor: .top) }
            }
        }
        .nxScreenBackground()
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if editando { barraDeEdicion }
        }
        .nxAvisoCorto($aviso)
        .task { await load() }
        .onAppear { lecturaIaPermitida = PermisoLecturaIa.concedido }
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

    private func banner(_ user: SessionUser) -> some View {
        let nombre = user.nombre.trimmingCharacters(in: .whitespaces)
        let puesto = Self.rolLegible(
            esSuperAdmin: user.isSuperAdmin,
            esCliente: user.isClient,
            esSucursal: user.isBranchUser,
            puestoPerfil: profile?.roleName,
            rolSesion: user.role
        )
        return VStack(spacing: NxSpacing.s) {
            NxAvatar(nombre: nombre, url: user.avatarUrl, size: 72, estilo: .marca)
            Text(nombre.isEmpty ? "Usuario" : nombre)
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            if !user.email.isEmpty {
                Text(user.email)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
            NxStatusChip(text: puesto, tone: .brand)
        }
        .padding(NxSpacing.l)
        .frame(maxWidth: .infinity)
        .nxCardSurface(elevation: 0)
        .accessibilityElement(children: .combine)
    }

    // MARK: Cuerpo

    @ViewBuilder
    private func cuerpoDelPerfil(_ user: SessionUser) -> some View {
        if loading {
            NxSkeletonList(itemCount: 2, itemHeight: 96)
        } else if let error {
            NxErrorState(message: error, retry: { Task { await load() } })
        } else {
            let direccion = Self.cuentaDireccion(user)
            if !direccion { progreso }
            seccionContacto(editarAqui: direccion)
            if !direccion { seccionDatosPersonales }
            seccionTrabajo(user, direccion: direccion)
            if !direccion { seccionAsistencia }
        }
    }

    // MARK: Perfil completo

    private var progreso: some View {
        let pct = form.completeness
        let faltan = Self.camposFaltantes(form)
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            // El título no repite la cifra: la dice la barra («86 %»).
            Text("Perfil completo")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            NxProgressBar(valor: Double(pct) / 100)
            Text(faltan.isEmpty ? "No te falta ningún dato." : "Falta: \(Self.listaNatural(faltan)).")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            if !editando {
                if pct < 100 {
                    NxPrimaryButton("Completar perfil", systemImage: "square.and.pencil") {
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
        .nxCardSurface(elevation: 0)
    }

    /// Entrada a la edición cuando no hay «Completar perfil» (perfil al 100 % o cuenta de dirección).
    private var botonEditar: some View {
        NxSecondaryButton("Editar mis datos", systemImage: "pencil", fullWidth: true) {
            saveMessage = nil
            editando = true
        }
        .accessibilityIdentifier("profile-edit-button")
    }

    // MARK: Secciones

    private func seccionContacto(editarAqui: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(title: "Contacto")
            if editando {
                tarjetaDeCampos {
                    NxOutlinedCampo(label: "Teléfono", text: $form.telefono, keyboard: .phonePad, contentType: .telephoneNumber)
                    NxOutlinedCampo(label: "Contacto de emergencia", text: $form.contactoEmergenciaNombre, contentType: .name)
                    NxOutlinedCampo(label: "Teléfono de emergencia", text: $form.contactoEmergenciaTelefono, keyboard: .phonePad, contentType: .telephoneNumber)
                }
            } else {
                tarjetaDeFilas([
                    ("Teléfono", form.telefono),
                    ("Emergencia", Self.emergencia(form)),
                ])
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
            NxSectionHeader(title: "Datos personales")
            if editando {
                tarjetaDeCampos {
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
            } else {
                // Fecha como «12 abr 1988» (nunca ISO) y cada sigla con su nombre: nadie tiene que adivinar qué es NSS.
                tarjetaDeFilas([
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

    /// El puesto NO se repite aquí: ya está en el chip de la cabecera. «Registrado como» solo sale si el
    /// control de acceso te tiene con un nombre distinto al de tu cuenta (si es el mismo, repetiría el título).
    private func seccionTrabajo(_ user: SessionUser, direccion: Bool) -> some View {
        var filas: [(etiqueta: String, valor: String)] = [("Departamento", departamento(user))]
        var chips: [String: NxTone] = [:]
        if !direccion {
            filas.append(("Número de empleado", numeroDeEmpleado))
            filas.append(("Control de acceso", estadoIntegra))
            chips["Control de acceso"] = (identity?.status == "linked") ? NxTone.success : NxTone.warning
            if let registrado = nombreVinculado, !Self.mismoNombre(registrado, user.nombre) {
                filas.append(("Registrado como", registrado))
            }
            if let estatus = profile?.estatus, !estatus.recortado.isEmpty {
                filas.append(("Estatus del perfil", estatus))
            }
        }
        return VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(title: "Trabajo")
            tarjetaDeFilas(filas, chips: chips)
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
        if identity?.status != "linked" {
            // El texto de la API es para administradores (Integra, employeeNo); aquí va el del empleado.
            nota += " Pide a RH que vincule tu número de empleado con el control de acceso."
        }
        return VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(title: "Asistencia de hoy")
            tarjetaDeFilas(filas, nota: nota)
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
                    .font(NxType.bodySmall)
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
        .background {
            NxColors.card
                .overlay(alignment: .top) {
                    Rectangle().fill(NxColors.border).frame(height: 1)
                }
                .ignoresSafeArea(edges: .bottom)
        }
    }

    private func cancelarEdicion() {
        if let guardado = profile?.fields { form = guardado }
        saveMessage = nil
        editando = false
    }

    // MARK: Ajustes

    private var ajustes: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(title: "Ajustes")
            VStack(spacing: 0) {
                filaBloqueo
                NxInsetDivider()
                filaCambiosPorEnviar
                if lecturaIaPermitida {
                    NxInsetDivider()
                    filaLecturaIa
                }
            }
            .nxCardSurface(elevation: 0)
        }
    }

    private var filaBloqueo: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Bloqueo de app")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(lockAvailable ? "Pide Face ID, huella o código al volver a la app" : "No disponible en este dispositivo")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Toggle("Bloqueo de app", isOn: $appLockEnabled)
                .labelsHidden()
                .tint(NxColors.brand)
                .disabled(!lockAvailable)
                .onChange(of: appLockEnabled) { _, newValue in
                    AppLock.isEnabled = newValue
                }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
    }

    private var filaCambiosPorEnviar: some View {
        NavigationLink {
            OfflineQueueView()
                .nxBrandNavBar(title: "Cambios por enviar")
        } label: {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Cambios por enviar")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                    Text("Lo que hiciste sin señal y aún no se manda")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
            .accessibilityElement(children: .combine)
        }
        .buttonStyle(NxPressableStyle())
    }

    /// Quien dio permiso de leer sus fotos con IA lo retira aquí (`PermisoLecturaIa`).
    private var filaLecturaIa: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text("Lectura de fotos con IA")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text("Está permitida en esta app")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button {
                PermisoLecturaIa.quitar()
                lecturaIaPermitida = false
            } label: {
                Text("Quitar permiso")
                    .font(NxType.labelLarge)
                    .foregroundStyle(NxColors.brandText)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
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
            // Exigencia de Apple (guideline 5.1.1(v)): la baja se pide desde la app y se
            // gestiona en la web, porque las cuentas las crea la organización.
            Button { confirmDeleteAccount = true } label: {
                Text("Eliminar mi cuenta")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.dangerText)
                    .frame(maxWidth: .infinity)
                    .nxTapTarget()
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: Piezas

    /// Tarjeta de filas etiqueta/valor, con un hilo entre filas y, opcional, una nota al pie.
    /// `chips`: filas (por su etiqueta) cuyo valor es un ESTADO y se dibuja como chip de estado.
    private func tarjetaDeFilas(
        _ filas: [(etiqueta: String, valor: String)],
        nota: String? = nil,
        chips: [String: NxTone] = [:]
    ) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(Array(filas.enumerated()), id: \.offset) { indice, par in
                if indice > 0 { NxInsetDivider() }
                fila(par.etiqueta, par.valor, tono: chips[par.etiqueta])
            }
            if let nota {
                NxInsetDivider()
                Text(nota)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 12)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface(elevation: 0)
    }

    /// Tarjeta con los campos de edición, con 12 entre campos.
    private func tarjetaDeCampos<Content: View>(@ViewBuilder _ contenido: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) { contenido() }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface(elevation: 0)
    }

    /// Fila etiqueta (13 `fg-3`) / valor (15 seminegrita). Un dato vacío se dice con palabras, no con
    /// una raya: «Sin capturar».
    /// Con `tono`, el valor es un estado y va en un chip (no en letra suelta).
    private func fila(_ etiqueta: String, _ valor: String, vacio: String = "Sin capturar", tono: NxTone? = nil) -> some View {
        let texto = valor.recortado
        return HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(etiqueta)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
                .frame(width: 128, alignment: .leading)
            if let tono, !texto.isEmpty {
                NxStatusChip(text: texto, tone: tono)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                Text(texto.isEmpty ? vacio : texto)
                    .font(.system(size: 15, weight: texto.isEmpty ? .regular : .semibold))
                    .foregroundStyle(texto.isEmpty ? NxColors.muted : NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .accessibilityElement(children: .combine)
    }

    // MARK: Datos

    private func load() async {
        loading = true
        error = nil
        saveMessage = nil
        async let identityTask = MyProfileRepository.shared.identity()
        async let hybridTask = MyProfileRepository.shared.hybridToday()
        do {
            let snapshot = try await MyProfileRepository.shared.load()
            profile = snapshot
            form = snapshot.fields
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar el perfil")
        }
        // Integra y el contraste híbrido son opcionales: si no contestan, el perfil sale igual.
        identity = await identityTask
        hybrid = await hybridTask
        loading = false
    }

    private func save() async {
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
            aviso = sent
                ? "Cambios guardados"
                : "Guardado sin conexión; se enviará al recuperar la red."
        } catch {
            saveMessage = error.toUserMessage(fallback: "No se pudo guardar")
        }
    }
}

private extension String {
    /// Sin espacios ni saltos de línea en las puntas.
    var recortado: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
