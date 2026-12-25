import AVFoundation
import PhotosUI
import SwiftUI
import UIKit

// Altas, cambios, bajas y accesos de una cuenta (24-12-2026): `/erp/perfiles` y `/erp/users` en el iPhone. Android
// `CuentaPersonal.kt`.

/// Dar de alta a alguien, o editar a quien ya está (`persona`). El formulario completo (tipo, área, jefe y número) es de
/// dirección y RH; quien solo da de alta a su gente escribe lo básico y la persona queda a su cargo.
struct HojaPersona: View {
    let contexto: ContextoPersonal
    let persona: PersonaDeEquipo?
    let onGuardada: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @StateObject private var ia = PerfilIaModelo()
    @State private var nombre: String
    @State private var correo = ""
    @State private var telefono: String
    @State private var rol: String?
    @State private var area: Int?
    @State private var jefe: Int?
    @State private var puesto = ""
    @State private var ocultas: [String]
    @State private var numero: String
    @State private var contrasena = PersonalRules.generarContrasena()
    @State private var foto: UIImage?
    @State private var creada: PersonaCreada?
    @State private var copiado = false

    init(contexto: ContextoPersonal, persona: PersonaDeEquipo?, onGuardada: @escaping () -> Void) {
        self.contexto = contexto
        self.persona = persona
        self.onGuardada = onGuardada
        let tipos = contexto.tipos ?? []
        _nombre = State(initialValue: persona?.nombre ?? "")
        _telefono = State(initialValue: persona?.telefono ?? "")
        _rol = State(initialValue: persona?.roleKey ?? (tipos.count == 1 ? tipos[0].roleKey : nil))
        _area = State(initialValue: persona?.departmentId)
        _jefe = State(initialValue: persona?.managerId)
        _ocultas = State(initialValue: persona?.ocultas ?? [])
        _numero = State(initialValue: persona?.employeeNumber ?? "")
    }

    private var alta: Bool { persona == nil }
    private var tipos: [TipoPersona] { contexto.tipos ?? [] }

    private var falta: String? {
        PersonalRules.faltaPersona(
            nombre: nombre,
            correo: alta ? correo : nil,
            telefono: telefono,
            telefonoObligatorio: alta && contexto.telefonoObligatorio == true,
            rol: rol,
            contrasena: alta ? contrasena : nil
        )
    }

    var body: some View {
        if let creada {
            credenciales(creada)
        } else {
            formulario
        }
    }

    private var formulario: some View {
        NxSheet(
            title: alta ? "Dar de alta" : "Editar",
            actionLabel: alta ? "Crear cuenta" : "Guardar",
            actionEnabled: falta == nil && !ia.ocupada,
            actionLoading: envio.ocupado,
            disabledReason: ia.ocupada ? "Espera a que se llene el formulario" : falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                if alta, contexto.completo, !partes.isEmpty {
                    PerfilConIa(ia: ia, actual: actual, onPerfil: ponerPerfil)
                }
                FotoDePersona(nombre: nombre, url: persona?.avatarUrl, foto: $foto) { envio.error = $0 }
                CampoDelineado(etiqueta: "Nombre completo", texto: $nombre)
                if alta { CampoDelineado(etiqueta: "Correo", texto: $correo, teclado: .emailAddress) }
                CampoDelineado(etiqueta: "Teléfono", texto: $telefono, teclado: .phonePad)
                if contexto.completo || (alta && tipos.count > 1) {
                    ElegirEnMenu(etiqueta: "Tipo de usuario", valor: tipos.first { $0.roleKey == rol }?.etiqueta, vacio: alta ? "Elige el tipo" : "Sin cambio") {
                        ForEach(tipos, id: \.roleKey) { t in 
                            Button(t.etiqueta) {
                                rol = t.roleKey
                                ocultas = PersonalRules.soloDelTipo(tipos, t.roleKey, ocultas)
                            }
                        }
                    }
                }
                if contexto.completo {
                    if alta { CampoDelineado(etiqueta: "Puesto (opcional)", texto: $puesto, maxLargo: 120) }
                    QueVe(partes: partes, delTipo: PersonalRules.partesDe(tipos, rol), ocultas: $ocultas)
                    referencia("Área", contexto.departamentos, area, alta ? "La del tipo de usuario" : "Sin cambio") { area = $0 }
                    referencia("Jefe directo", contexto.jefes?.filter { $0.id != persona?.id }, jefe, alta ? "Tú" : "Sin cambio") { jefe = $0 }
                    CampoDelineado(etiqueta: "Número de empleado (opcional)", texto: $numero)
                }
                if alta {
                    CampoDelineado(etiqueta: "Contraseña", texto: $contrasena, teclado: .asciiCapable)
                    NxTextButton("Generar otra") { contrasena = PersonalRules.generarContrasena() }
                    if !contexto.completo {
                        Text("La persona queda a tu cargo.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private var partes: [ParteDelPerfil] { contexto.partes ?? [] }

    private var actual: PerfilActual? {
        rol.map {
            PerfilActual(
                roleKey: $0,
                puesto: puesto.trimmingCharacters(in: .whitespacesAndNewlines),
                departmentId: area,
                managerId: jefe,
                ocultas: PersonalRules.soloDelTipo(tipos, $0, ocultas)
            )
        }
    }

    /// Lo ya escrito a mano (nombre, correo, teléfono) solo cambia si la frase lo dice.
    private func ponerPerfil(_ p: PerfilPropuesto) {
        rol = p.roleKey
        puesto = p.puesto ?? ""
        ocultas = PersonalRules.soloDelTipo(tipos, p.roleKey, p.ocultas ?? [])
        area = p.departmentId
        jefe = p.managerId
        if let dicho = p.nombre { nombre = dicho }
        if let dicho = p.email { correo = dicho }
        if let dicho = p.telefono { telefono = dicho }
    }

    private func credenciales(_ lista: PersonaCreada) -> some View {
        NxSheet(
            title: "Cuenta creada",
            cancelLabel: "Listo",
            actionLabel: copiado ? "Copiado" : "Copiar correo y contraseña",
            swipeDisabled: true,
            onCancel: onGuardada,
            onAction: {
                // Caduca del portapapeles a los dos minutos y no pasa a otros equipos.
                UIPasteboard.general.setItems(
                    [["public.utf8-plain-text": "Usuario: \(lista.email ?? "")\nContraseña: \(contrasena)"]],
                    options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(120)]
                )
                copiado = true
            }
        ) {
            VStack(alignment: .leading, spacing: 12) {
                Text("\(lista.nombre ?? "La persona") ya puede entrar.").font(NxType.bodyLarge).foregroundStyle(NxColors.fg)
                VStack(alignment: .leading, spacing: 4) {
                    Text(lista.email ?? "").font(NxType.bodyLarge)
                    Text(contrasena).font(.system(.title2, design: .monospaced).weight(.semibold))
                }
                .foregroundStyle(NxColors.fg)
                .textSelection(.enabled)
                Text("Entrégasela en privado. Es la única vez que se muestra: no se puede volver a ver.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func referencia(_ etiqueta: String, _ opciones: [EmpleadoRef]?, _ elegida: Int?, _ vacio: String, _ onElegir: @escaping (Int) -> Void) -> some View {
        ElegirEnMenu(etiqueta: etiqueta, valor: opciones?.first { $0.id == elegida }?.nombre, vacio: vacio) {
            ForEach(opciones ?? []) { o in Button(o.nombre ?? "") { onElegir(o.id) } }
        }
    }

    private func guardar() {
        guard falta == nil, !ia.ocupada else { return }
        let completo = contexto.completo
        let cambiaronPartes = alta || Set(ocultas) != Set(persona?.ocultas ?? [])
        let datos: [String: String?] = [
            "nombre": nombre,
            "telefono": telefono,
            "email": alta ? correo : nil,
            "roleKey": alta || completo ? rol : nil,
            "departmentId": completo ? area.map { String($0) } : nil,
            "managerId": completo ? jefe.map { String($0) } : nil,
            "employeeNumber": completo ? numero : nil,
            "puesto": alta && completo ? puesto : nil,
            "ocultas": completo && !partes.isEmpty && cambiaronPartes
                ? PersonalRules.ocultasParaApi(PersonalRules.soloDelTipo(tipos, rol, ocultas)) : nil,
        ]
        envio.enviar(alta ? "No se pudo dar de alta" : "No se pudo guardar") {
            let jpeg = foto.flatMap { PerfilFotoPreparada.jpeg(de: $0) }
            if let persona {
                try await PersonalRepository.editar(persona.id, datos, foto: jpeg)
                onGuardada()
            } else {
                creada = try await PersonalRepository.alta(datos, contrasena: contrasena, foto: jpeg)
            }
        }
    }
}

/// La foto de la persona: tomarla o elegirla. Se manda junto con lo demás al guardar.
private struct FotoDePersona: View {
    let nombre: String
    let url: String?
    @Binding var foto: UIImage?
    let onError: (String) -> Void

    @State private var camara = false
    @State private var elegido: PhotosPickerItem?

    var body: some View {
        HStack(spacing: 12) {
            NxAvatar(nombre: nombre, url: url, size: 64, estilo: .persona, imagen: foto)
            VStack(alignment: .leading, spacing: 0) {
                NxTextButton("Tomar foto") { pedirCamara() }
                PhotosPicker(selection: $elegido, matching: .images) {
                    Text("Elegir foto").font(NxType.labelLarge).foregroundStyle(NxColors.brandText).padding(.horizontal, 12).frame(minHeight: 44)
                }
            }
        }
        .onChange(of: elegido) { _, item in
            guard let item else { return }
            elegido = nil
            Task {
                if let datos = try? await item.loadTransferable(type: Data.self), let imagen = UIImage(data: datos) {
                    foto = imagen
                } else {
                    onError("No se pudo leer esa foto.")
                }
            }
        }
        .fullScreenCover(isPresented: $camara) {
            CameraCaptureView { imagen in
                camara = false
                if let imagen { foto = imagen }
            }
            .ignoresSafeArea()
        }
    }

    private func pedirCamara() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            onError("Este dispositivo no tiene cámara. Elige una foto.")
            return
        }
        Task {
            if await AVCaptureDevice.requestAccess(for: .video) {
                camara = true
            } else {
                onError("Sin permiso de cámara. Actívalo en Ajustes o elige una foto.")
            }
        }
    }
}

/// RH pide la baja y dirección la aprueba en Aprobaciones; si ya la autorizó, se aplica al momento y queda por confirmar.
struct HojaBaja: View {
    let userId: Int
    let nombre: String
    let onHecho: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var envio = EnvioPersonal()
    @State private var motivo = "RENUNCIA"
    @State private var fecha = NxHoraMexico.hoy()
    @State private var comentario = ""
    @State private var autorizada = false
    @State private var justificacion = ""

    private var falta: String? { PersonalRules.faltaBaja(yaAutorizada: autorizada, justificacion: justificacion) }

    var body: some View {
        NxSheet(
            title: "Dar de baja",
            actionLabel: autorizada ? "Aplicar la baja" : "Enviar a dirección",
            actionEnabled: falta == nil,
            actionLoading: envio.ocupado,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: envio.ocupado,
            onCancel: { dismiss() },
            onAction: solicitar
        ) {
            VStack(alignment: .leading, spacing: 14) {
                ErrorEnHoja(texto: envio.error)
                Text(nombre).font(NxType.titleMedium).foregroundStyle(NxColors.fg)
                Text(autorizada ? "La cuenta se cierra al momento." : "La cuenta sigue activa hasta que dirección la apruebe.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                ElegirEnMenu(etiqueta: "Motivo", valor: PersonalRules.etiqueta(PersonalRules.bajas, motivo), vacio: "Elige") {
                    ForEach(PersonalRules.bajas, id: \.clave) { m in Button(m.nombre) { motivo = m.clave } }
                }
                NxFechaCampo(label: "Fecha de baja", value: $fecha, permitirLimpiar: false)
                CampoDelineado(etiqueta: "Comentario (opcional)", texto: $comentario, multilinea: true, minLineas: 2)
                Toggle("Dirección ya la autorizó", isOn: $autorizada).font(NxType.bodyLarge).tint(NxColors.brand)
                if autorizada {
                    CampoDelineado(etiqueta: "Quién la autorizó y cuándo", texto: $justificacion, multilinea: true, minLineas: 2)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }

    private func solicitar() {
        guard falta == nil else { return }
        let ya = autorizada
        let cuerpo = SolicitarBajaBody(
            userId: userId,
            motivo: motivo,
            fechaBaja: fecha,
            comentario: comentario.trimmingCharacters(in: .whitespacesAndNewlines).nilSiVacio,
            yaAutorizadoPorDireccion: ya ? true : nil,
            justificacion: ya ? justificacion.trimmingCharacters(in: .whitespacesAndNewlines) : nil
        )
        envio.enviar("No se pudo solicitar la baja") {
            try await PersonalRepository.solicitarBaja(cuerpo)
            onHecho(ya ? "Baja aplicada. Dirección la confirma." : "Baja enviada a dirección.")
        }
    }
}

/// Qué puede hacer quien mira la ficha de esta cuenta.
struct PermisosDeCuenta {
    var editar: PersonaDeEquipo?
    /// Activar o desactivar al momento: dirección.
    var activar = false
    /// Pedir la baja: RH.
    var baja = false
    var bajaPendiente = false
    /// Desbloquear, cerrar sesiones y quitar dos pasos: dirección.
    var seguridad = false
    /// Abrir el expediente laboral: RH y dirección.
    var expediente = false
}

/// Los botones de la ficha. Cada cambio delicado pregunta antes y dice qué pasa después.
struct AccionesDeCuenta: View {
    let usuario: UsuarioCuenta
    let contexto: ContextoPersonal?
    let permisos: PermisosDeCuenta
    let onCambio: (String) -> Void

    @StateObject private var envio = EnvioPersonal()
    @State private var editando = false
    @State private var baja = false
    @State private var expediente = false
    @State private var sesiones = false
    @State private var dosPasos = false
    @State private var desactivar = false
    @State private var pasar: Pendientes?

    /// Cotizaciones abiertas de quien se va: se elige a quién pasan antes de cerrar la cuenta.
    private struct Pendientes: Identifiable {
        let cuantas: Int
        var id: Int { cuantas }
    }

    private var nombre: String { usuario.nombre?.trimmingCharacters(in: .whitespaces).nilSiVacio ?? "esta persona" }
    private var activa: Bool { UsuariosRules.activa(usuario) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            ErrorEnHoja(texto: envio.error)
            if permisos.seguridad && UsuariosRules.bloqueada(usuario, ahora: Date()) {
                boton("Desbloquear la cuenta") {
                    envio.enviar("No se pudo desbloquear") {
                        try await PersonalRepository.desbloquear(usuario.id)
                        onCambio("Cuenta desbloqueada.")
                    }
                }
            }
            if permisos.expediente { boton("Expediente laboral") { expediente = true } }
            if permisos.editar != nil { boton("Editar") { editando = true } }
            if permisos.seguridad && (usuario.activeSessions ?? 0) > 0 { boton("Cerrar sus sesiones") { sesiones = true } }
            if permisos.seguridad && usuario.mfaEnabled == true { boton("Quitar la verificación en dos pasos") { dosPasos = true } }
            if permisos.bajaPendiente {
                Text("Baja pendiente de que dirección la apruebe.").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            } else if permisos.baja && activa {
                boton("Solicitar baja", rojo: true) { baja = true }
            }
            if permisos.activar && !activa {
                boton("Reactivar la cuenta") {
                    envio.enviar("No se pudo reactivar") {
                        try await PersonalRepository.activo(usuario.id, true)
                        onCambio("Cuenta reactivada.")
                    }
                }
            } else if permisos.activar {
                boton("Desactivar la cuenta", rojo: true) { revisarPendientes() }
            }
        }
        .confirmationDialog("¿Cerrar sus sesiones?", isPresented: $sesiones, titleVisibility: .visible) {
            Button("Cerrar sesiones", role: .destructive) {
                envio.enviar("No se pudieron cerrar") {
                    try await PersonalRepository.cerrarSesiones(usuario.id)
                    onCambio("Se cerraron sus sesiones.")
                }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("\(nombre) tendrá que volver a entrar en todos sus dispositivos.")
        }
        .confirmationDialog("¿Quitar los dos pasos?", isPresented: $dosPasos, titleVisibility: .visible) {
            Button("Quitar", role: .destructive) {
                envio.enviar("No se pudo quitar") {
                    try await PersonalRepository.quitarDosPasos(usuario.id)
                    onCambio("Se quitó la verificación en dos pasos.")
                }
            }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("\(nombre) entrará solo con su contraseña y se cierran sus sesiones. Úsalo si perdió o cambió su celular.")
        }
        .confirmationDialog("¿Desactivar a \(nombre)?", isPresented: $desactivar, titleVisibility: .visible) {
            Button("Desactivar", role: .destructive) { apagar(heredero: nil) }
            Button("Volver", role: .cancel) {}
        } message: {
            Text("Ya no podrá entrar ni recibir trabajo. Su historial se conserva y la puedes reactivar.")
        }
        .sheet(item: $pasar) { p in
            HojaPasarCotizaciones(
                nombre: nombre,
                cuantas: p.cuantas,
                personas: (contexto?.jefes ?? []).filter { $0.id != usuario.id }
            ) { id in
                pasar = nil
                apagar(heredero: id)
            }
        }
        .sheet(isPresented: $editando) {
            if let contexto, let persona = permisos.editar {
                HojaPersona(contexto: contexto, persona: persona) {
                    editando = false
                    onCambio("Cambios guardados.")
                }
            }
        }
        .sheet(isPresented: $expediente) { HojaExpediente(userId: usuario.id, nombre: nombre) }
        .sheet(isPresented: $baja) {
            HojaBaja(userId: usuario.id, nombre: nombre) {
                baja = false
                onCambio($0)
            }
        }
    }

    private func boton(_ texto: String, rojo: Bool = false, _ accion: @escaping () -> Void) -> some View {
        NxSecondaryButton(texto, enabled: !envio.ocupado, fullWidth: true, tint: rojo ? NxColors.dangerText : NxColors.brandText, action: accion)
    }

    private func revisarPendientes() {
        envio.enviar("No se pudo abrir") {
            let n = await PersonalRepository.cotizacionesAbiertas(usuario.id)
            if n > 0 { pasar = Pendientes(cuantas: n) } else { desactivar = true }
        }
    }

    private func apagar(heredero: Int?) {
        envio.enviar("No se pudo desactivar") {
            if let heredero { try await PersonalRepository.pasarCotizaciones(de: usuario.id, a: heredero) }
            try await PersonalRepository.activo(usuario.id, false)
            onCambio("Cuenta desactivada.")
        }
    }
}

private struct HojaPasarCotizaciones: View {
    let nombre: String
    let cuantas: Int
    let personas: [EmpleadoRef]
    let onElegida: (Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var heredero: Int?

    var body: some View {
        NxSheet(
            title: "Desactivar la cuenta",
            actionLabel: "Desactivar",
            actionEnabled: heredero != nil,
            disabledReason: heredero == nil ? "Elige a la persona" : nil,
            onCancel: { dismiss() },
            onAction: { if let heredero { onElegida(heredero) } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Text("\(nombre) ya no podrá entrar ni recibir trabajo. Su historial se conserva y la puedes reactivar.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                Text(cuantas == 1 ? "Tiene 1 cotización abierta. ¿A quién pasa?" : "Tiene \(cuantas) cotizaciones abiertas. ¿A quién pasan?")
                    .font(NxType.bodyLarge)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                ElegirEnMenu(etiqueta: "Persona", valor: personas.first { $0.id == heredero }?.nombre, vacio: "Elige a la persona") {
                    ForEach(personas) { p in Button(p.nombre ?? "") { heredero = p.id } }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
    }
}
