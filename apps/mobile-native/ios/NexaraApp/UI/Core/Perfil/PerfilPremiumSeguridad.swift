import SwiftUI
import UIKit

// MARK: - Perfil premium: Seguridad, cambiar contraseña y dispositivos con sesión (20-12-2026)
//
//  · Bloqueo de app: el interruptor de siempre (`AppLock.isEnabled`). Pide Face ID, huella o código al volver tras 5 min fuera
//    (`AppLock.gracia` es fija en iOS: no hay «Bloquear después de» como en Android, y no se inventa uno).
//  · Cambiar contraseña (`POST me/contrasena`): hoja con errores por campo. «La contraseña actual no es correcta» sale JUNTO
//    al campo y NUNCA cierra la sesión (un 400 no es sesión vencida). 429 = cuenta bloqueada: el botón se apaga los minutos que
//    diga el servidor. Si `sesionesCerradas` viene `null` NO se dice «0»: se enseña el `avisoSesiones`.
//  · Dispositivos con sesión (`GET me/dispositivos`, `DELETE me/dispositivos/:id`): este equipo va marcado y sin botón de
//    cerrar; los demás piden confirmación y no aceptan doble toque.
//  Las cuentas de portal (cliente, sucursal) no tienen contraseña ni equipos aquí: solo ven el bloqueo de app.

// MARK: Pantalla de Seguridad

struct PerfilSeguridadView: View {
    var cuentaDePersonal: Bool = true

    @State private var bloqueoActivo = AppLock.isEnabled
    @State private var verContrasena = false
    @State private var dispositivos: [MiDispositivo]?

    // `LAContext` no se consulta al armar el destino del NavigationLink: valores iniciales fijos y la lectura en `.onAppear`.
    @State private var disponible = true
    @State private var metodo: MetodoBiometrico = .ninguno

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                cabecera
                NxAgrupada(titulo: "Bloqueo de app", pie: pieDelBloqueo) {
                    NxFila(
                        titulo: "Bloqueo de app",
                        subtitulo: subtituloDelBloqueo,
                        trailing: {
                            Toggle("Bloqueo de app", isOn: $bloqueoActivo)
                                .labelsHidden()
                                .tint(NxColors.brand)
                                .disabled(!disponible)
                                .accessibilityIdentifier("perfil-bloqueo-app")
                                .accessibilityHint(subtituloDelBloqueo)
                        }
                    )
                }
                if cuentaDePersonal {
                    NxAgrupada(titulo: "Tu cuenta") {
                        NxFila(
                            titulo: "Cambiar contraseña",
                            subtitulo: "Elige una nueva y cierra tu sesión en los demás equipos",
                            chevron: true,
                            onClick: { verContrasena = true },
                            leading: { PerfilIconoTinta(simbolo: "key.fill", tinta: PerfilTintas.seguridad, lado: 32) },
                            trailing: { EmptyView() }
                        )
                        .accessibilityElement(children: .combine)
                        .accessibilityIdentifier("perfil-cambiar-contrasena")
                        NxAgrupadaDivisor()
                        NavigationLink {
                            PerfilDispositivosView()
                                .nxBrandNavBar(title: "Dispositivos con sesión")
                        } label: {
                            NxFila(
                                titulo: "Dispositivos con sesión",
                                subtitulo: PerfilPremiumRules.resumenDispositivos(dispositivos),
                                chevron: true,
                                leading: { PerfilIconoTinta(simbolo: "iphone.gen3", tinta: PerfilTintas.datos, lado: 32) },
                                trailing: { EmptyView() }
                            )
                            .accessibilityElement(children: .combine)
                        }
                        .buttonStyle(NxPressableStyle())
                        .accessibilityIdentifier("perfil-dispositivos")
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxScreenBackground()
        .onChange(of: bloqueoActivo) { _, nuevo in
            AppLock.isEnabled = nuevo
            NxHaptics.tick()
        }
        .onAppear {
            disponible = AppLock.isAvailable
            metodo = AppLock.metodo
            bloqueoActivo = AppLock.isEnabled
            if cuentaDePersonal { Task { await cargarDispositivos() } }
        }
        .sheet(isPresented: $verContrasena) {
            PerfilContrasenaSheet(onCerrar: { verContrasena = false })
        }
    }

    private var cabecera: some View {
        VStack(spacing: NxSpacing.s) {
            NxGlifoBiometrico(simbolo: metodo.simbolo, tamano: 112)
                .accessibilityHidden(true)
            Text("Protege tu cuenta")
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(metodo.explicacion)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, NxSpacing.m)
        .accessibilityElement(children: .combine)
    }

    private var subtituloDelBloqueo: String {
        if !disponible { return "No disponible en este dispositivo" }
        return PerfilPremiumRules.resumenSeguridad(
            bloqueoActivo: bloqueoActivo,
            disponible: disponible,
            metodo: metodo.disponible ? metodo.nombre : "Código del iPhone",
            graciaMinutos: Int(AppLock.gracia / 60)
        )
    }

    private var pieDelBloqueo: String {
        if !disponible {
            return "Activa Face ID, Touch ID o un código en Ajustes del iPhone para poder usar el bloqueo de app."
        }
        return "Pide \(metodo.nombre) al volver a NEXARA después de \(Int(AppLock.gracia / 60)) minutos fuera de la app. "
            + "Tu \(PerfilSeguridadTextos.biometria(metodo)) nunca sale del iPhone: NEXARA solo recibe un sí o un no del sistema."
    }

    @MainActor
    private func cargarDispositivos() async {
        if let lista = try? await MiPerfilRepository.shared.dispositivos() {
            dispositivos = lista
        }
    }
}

enum PerfilSeguridadTextos {
    /// «rostro», «huella», «iris» o «código»: lo que el sistema guarda y NEXARA nunca ve.
    static func biometria(_ metodo: MetodoBiometrico) -> String {
        switch metodo {
        case .faceID: return "rostro"
        case .touchID: return "huella"
        case .opticID: return "iris"
        case .ninguno: return "código"
        }
    }
}

// MARK: - Cambiar contraseña

struct PerfilCampoSecreto: View {
    let titulo: String
    @Binding var texto: String
    var error: String?
    var contenido: UITextContentType = .password
    let campo: PerfilPremiumRules.CampoContrasena
    var foco: FocusState<PerfilPremiumRules.CampoContrasena?>.Binding
    var etiquetaDeEnvio: SubmitLabel = .next
    var alEnviar: () -> Void = {}
    var identificador: String = ""

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titulo)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.fg2)
            SecureField("", text: $texto)
                .textContentType(contenido)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled(true)
                .focused(foco, equals: campo)
                .submitLabel(etiquetaDeEnvio)
                .onSubmit(alEnviar)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg)
                .padding(.horizontal, 12)
                .frame(minHeight: 48)
                .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .strokeBorder(error == nil ? NxColors.border : NxColors.danger, lineWidth: 1)
                )
                .accessibilityLabel(titulo)
                .accessibilityIdentifier(identificador)
            if let error {
                Text(error).nxSeVe(error)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("\(identificador)-error")
            }
        }
    }
}

struct PerfilContrasenaSheet: View {
    let onCerrar: () -> Void

    @State private var actual = ""
    @State private var nueva = ""
    @State private var confirmar = ""
    @State private var errores: [PerfilPremiumRules.CampoContrasena: String] = [:]
    @State private var enviando = false
    @State private var bloqueoHasta: Date?
    @State private var resultado: PerfilPremiumRules.ResultadoContrasena?
    @FocusState private var foco: PerfilPremiumRules.CampoContrasena?

    private var bloqueada: Bool { bloqueoHasta != nil }

    private var puedeEnviar: Bool {
        !enviando && !bloqueada && !actual.isEmpty && !nueva.isEmpty && !confirmar.isEmpty
    }

    private var accionDeEnvio: (() -> Void)? {
        if resultado != nil { return nil }
        return { Task { await enviar() } }
    }

    var body: some View {
        NxSheet(
            title: resultado == nil ? "Cambiar contraseña" : "Contraseña cambiada",
            cancelLabel: resultado == nil ? "Cancelar" : "Listo",
            actionLabel: resultado == nil ? "Cambiar" : nil,
            actionEnabled: puedeEnviar,
            actionLoading: enviando,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: onCerrar,
            onAction: accionDeEnvio
        ) {
            Group {
                if let resultado {
                    exito(resultado)
                } else {
                    formulario
                }
            }
            .task(id: bloqueoHasta) { await esperarFinDelBloqueo() }
        }
    }

    // MARK: Formulario

    private var formulario: some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            Text("Escribe la actual y la nueva. Al cambiarla cerramos tu sesión en los demás equipos.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            PerfilCampoSecreto(
                titulo: "Contraseña actual",
                texto: $actual,
                error: errores[.actual],
                contenido: .password,
                campo: .actual,
                foco: $foco,
                alEnviar: { foco = .nueva },
                identificador: "perfil-contrasena-actual"
            )
            VStack(alignment: .leading, spacing: 8) {
                PerfilCampoSecreto(
                    titulo: "Contraseña nueva",
                    texto: $nueva,
                    error: errores[.nueva],
                    contenido: .newPassword,
                    campo: .nueva,
                    foco: $foco,
                    alEnviar: { foco = .confirmar },
                    identificador: "perfil-contrasena-nueva"
                )
                if errores[.nueva] == nil {
                    medidorDeFuerza
                }
            }
            PerfilCampoSecreto(
                titulo: "Repite la contraseña nueva",
                texto: $confirmar,
                error: errores[.confirmar],
                contenido: .newPassword,
                campo: .confirmar,
                foco: $foco,
                etiquetaDeEnvio: .done,
                alEnviar: { if puedeEnviar { Task { await enviar() } } },
                identificador: "perfil-contrasena-confirmar"
            )
            if let general = errores[.general] {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: bloqueada ? "lock.fill" : "exclamationmark.triangle.fill")
                        .foregroundStyle(NxColors.dangerText)
                        .accessibilityHidden(true)
                    Text(general)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(NxColors.dangerSoft, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("perfil-contrasena-error")
            }
        }
    }

    private var medidorDeFuerza: some View {
        let nivel = PerfilPremiumRules.fuerza(nueva)
        let color: Color = nivel <= 1 ? NxColors.danger : (nivel == 2 ? NxColors.warning : NxColors.success)
        return VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) {
                ForEach(1...3, id: \.self) { paso in
                    Capsule()
                        .fill(paso <= nivel ? color : NxColors.borderStrong.opacity(0.35))
                        .frame(height: 4)
                }
            }
            .accessibilityHidden(true)
            Text(nivel == 0 ? PerfilPremiumRules.mensajePolitica : "\(PerfilPremiumRules.etiquetaFuerza(nivel)). \(PerfilPremiumRules.mensajePolitica)")
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func exito(_ r: PerfilPremiumRules.ResultadoContrasena) -> some View {
        VStack(spacing: NxSpacing.m) {
            Image(systemName: r.advertencia ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .font(.system(size: 52, weight: .semibold))
                .foregroundStyle(r.advertencia ? NxColors.warning : NxColors.success)
                .accessibilityHidden(true)
            Text(r.titulo)
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(r.detalle)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg2)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("perfil-contrasena-resultado")
        }
        .frame(maxWidth: .infinity)
        .padding(.top, NxSpacing.xl)
        .accessibilityElement(children: .combine)
    }

    // MARK: Envío

    @MainActor
    private func enviar() async {
        guard !enviando, !bloqueada else { return }
        let locales = PerfilPremiumRules.validarContrasena(actual: actual, nueva: nueva, confirmar: confirmar)
        if !locales.isEmpty {
            errores = locales
            NxHaptics.rechazo()
            if locales[.actual] != nil {
                foco = .actual
            } else if locales[.nueva] != nil {
                foco = .nueva
            } else {
                foco = .confirmar
            }
            return
        }
        errores = [:]
        foco = nil
        enviando = true
        defer { enviando = false }
        do {
            let respuesta = try await MiPerfilRepository.shared.cambiarContrasena(actual: actual, nueva: nueva)
            actual = ""
            nueva = ""
            confirmar = ""
            resultado = PerfilPremiumRules.resultadoContrasena(respuesta)
            NxHaptics.exito()
        } catch {
            // Un error de contraseña NUNCA cierra la sesión: se dice junto al campo y se puede volver a intentar.
            let fallo = PerfilPremiumRules.errorDeContrasena(error)
            errores = [fallo.campo: fallo.mensaje]
            if let minutos = fallo.bloqueoMinutos {
                bloqueoHasta = Date().addingTimeInterval(Double(minutos) * 60)
            } else if fallo.campo != .general {
                foco = fallo.campo
            }
            NxHaptics.rechazo()
        }
    }

    /// Con la cuenta bloqueada el botón sigue apagado hasta que pasen los minutos; después se quita el aviso.
    @MainActor
    private func esperarFinDelBloqueo() async {
        guard let hasta = bloqueoHasta else { return }
        let espera = hasta.timeIntervalSinceNow
        if espera > 0 {
            try? await Task.sleep(nanoseconds: UInt64(espera * 1_000_000_000))
        }
        if Task.isCancelled { return }
        bloqueoHasta = nil
        errores[.general] = nil
    }
}

// MARK: - Dispositivos con sesión

struct PerfilDispositivosView: View {
    private enum Estado {
        case cargando
        case listo([MiDispositivo])
        case error(String)
    }

    @State private var estado: Estado = .cargando
    @State private var porCerrar: MiDispositivo?
    @State private var cerrando: Set<Int> = []
    @State private var mensaje: PerfilPremiumRules.MensajeCierre?
    @State private var problema: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let problema {
                    NxStaleBanner(message: problema)
                }
                if let mensaje {
                    avisoDeCierre(mensaje)
                }
                switch estado {
                case .cargando:
                    NxSkeletonList(itemCount: 3, itemHeight: 72)
                case .error(let texto):
                    NxErrorState(
                        title: NxEstadoDeRed.esSinConexion(texto) ? "Sin conexión" : "No se pudieron cargar tus equipos",
                        message: texto,
                        systemImage: NxEstadoDeRed.esSinConexion(texto) ? "wifi.slash" : "icloud.slash",
                        retry: { Task { await cargar() } }
                    )
                case .listo(let lista):
                    if lista.isEmpty {
                        NxEmptyState(
                            title: "Sin sesiones abiertas",
                            subtitle: "No encontramos equipos con tu sesión abierta.",
                            systemImage: "iphone.slash"
                        )
                    } else {
                        NxAgrupada(
                            titulo: "Dónde tienes la sesión abierta",
                            pie: "Si no reconoces un equipo, ciérralo y cambia tu contraseña."
                        ) {
                            ForEach(Array(lista.enumerated()), id: \.element.id) { indice, equipo in
                                if indice > 0 { NxAgrupadaDivisor() }
                                fila(equipo)
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxRecargable { await cargar() }
        .nxScreenBackground()
        .task { await cargar() }
        .confirmationDialog(
            "¿Cerrar la sesión de este equipo?",
            isPresented: Binding(
                get: { porCerrar != nil },
                set: { if !$0 { porCerrar = nil } }
            ),
            titleVisibility: .visible,
            presenting: porCerrar
        ) { equipo in
            Button("Cerrar sesión de \(equipo.nombre)", role: .destructive) {
                Task { await cerrar(equipo) }
            }
            Button("Cancelar", role: .cancel) {}
        } message: { equipo in
            Text("\(equipo.nombre) tendrá que iniciar sesión de nuevo para entrar a NEXARA.")
        }
    }

    // MARK: Filas

    private func fila(_ equipo: MiDispositivo) -> some View {
        let tipo = PerfilPremiumRules.tipoDeEquipo(equipo)
        return NxFila(
            titulo: equipo.nombre.isEmpty ? "Equipo sin nombre" : equipo.nombre,
            subtitulo: PerfilPremiumRules.lineaDispositivo(equipo, ahora: NxClock.now),
            leading: { PerfilIconoTinta(simbolo: PerfilPremiumRules.simbolo(tipo), tinta: PerfilTintas.datos, lado: 36) },
            trailing: { acciones(equipo) }
        )
        // `.contain`, no `.combine`: el botón «Cerrar» sigue siendo un elemento propio (con su identificador y su etiqueta).
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("perfil-dispositivo-\(equipo.id)")
    }

    @ViewBuilder
    private func acciones(_ equipo: MiDispositivo) -> some View {
        if equipo.actual {
            NxStatusChip(text: "Este equipo", tone: .success)
        } else if cerrando.contains(equipo.id) {
            ProgressView()
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .accessibilityLabel("Cerrando la sesión")
        } else {
            Button {
                NxHaptics.tick()
                porCerrar = equipo
            } label: {
                Text("Cerrar")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.dangerText)
                    .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Cerrar la sesión de \(equipo.nombre)")
            .accessibilityIdentifier("perfil-dispositivo-cerrar-\(equipo.id)")
        }
    }

    private func avisoDeCierre(_ m: PerfilPremiumRules.MensajeCierre) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: m.advertencia ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                .foregroundStyle(m.advertencia ? NxColors.warning : NxColors.success)
                .accessibilityHidden(true)
            Text(m.texto)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("perfil-dispositivo-mensaje")
    }

    // MARK: Datos

    @MainActor
    private func cargar() async {
        do {
            let lista = try await MiPerfilRepository.shared.dispositivos()
            estado = .listo(lista)
            problema = nil
        } catch is CancellationError {
            return
        } catch {
            let texto = PerfilPremiumRules.errorDeLectura(error, quePedia: "tus equipos")
            if case .listo = estado { problema = texto } else { estado = .error(texto) }
        }
    }

    /// Un equipo a la vez: mientras se cierra no acepta otro toque. El servidor es idempotente (`yaCerrada`).
    @MainActor
    private func cerrar(_ equipo: MiDispositivo) async {
        guard PerfilPremiumRules.sePuedeCerrar(equipo), !cerrando.contains(equipo.id) else { return }
        cerrando.insert(equipo.id)
        problema = nil
        mensaje = nil
        do {
            let cierre = try await MiPerfilRepository.shared.cerrarDispositivo(id: equipo.id)
            mensaje = PerfilPremiumRules.mensajeCierre(nombre: equipo.nombre, cierre: cierre)
            if mensaje?.advertencia == true {
                NxHaptics.rechazo()
            } else {
                NxHaptics.exito()
            }
            // Se refresca la lista: el equipo ya no debe aparecer (o sigue si la sesión no se pudo cerrar).
            if let lista = try? await MiPerfilRepository.shared.dispositivos() {
                estado = .listo(lista)
            }
        } catch {
            problema = PerfilPremiumRules.errorDeGuardado(error, queHacia: "cerrar esa sesión")
            NxHaptics.rechazo()
        }
        cerrando.remove(equipo.id)
    }
}
