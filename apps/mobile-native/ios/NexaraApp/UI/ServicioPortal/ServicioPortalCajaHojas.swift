import SwiftUI

/// La caja fuerte se prepara y se llena desde el teléfono, sin mandar a la computadora (Adam, 25-12-2026).
/// Espejo de `PortalCajaHojas.kt` y de `Configurar` y `NuevoEquipo` en la web (`CajaFuerte.tsx`).
enum ServicioPortalCajaHoja: String, Identifiable {
    case configurar, equipo
    var id: String { rawValue }
}

struct ServicioPortalConfigurarCajaHoja: View {
    @ObservedObject var modelo: ServicioPortalModel
    let onCerrar: () -> Void

    @State private var entrada = ""
    @State private var nueva = ""
    @State private var repetir = ""
    @State private var correo = ""

    private var falta: String? {
        ServicioPortalRules.faltaParaConfigurar(entrada: entrada, nueva: nueva, repetir: repetir, correo: correo)
    }

    private var escrita: Bool { !(entrada + nueva + repetir + correo).isEmpty }

    var body: some View {
        NxSheet(
            title: "Contraseña de tu caja",
            actionLabel: "Guardar",
            actionEnabled: falta == nil,
            actionLoading: modelo.cajaOcupado,
            disabledReason: escrita ? falta : nil,
            swipeDisabled: escrita,
            onCancel: onCerrar,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Es distinta a la de entrar al portal y se pide cada vez que alguien quiera ver una contraseña. Si la olvidas, te mandamos un enlace a tu correo.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                ServicioPortalCampoHoja(titulo: "Tu contraseña de entrada", texto: $entrada, secreto: .password, marca: "caja-entrada")
                ServicioPortalCampoHoja(titulo: "Contraseña de la caja", texto: $nueva, secreto: .newPassword, marca: "caja-nueva")
                ServicioPortalCampoHoja(titulo: "Repítela", texto: $repetir, secreto: .newPassword, marca: "caja-repetir")
                ServicioPortalCampoHoja(titulo: "Correo para recuperarla", texto: $correo, correo: true, marca: "caja-correo")
                ServicioPortalErrorHoja(texto: modelo.errorCaja)
            }
        }
    }

    private func guardar() {
        Task {
            if await modelo.configurarCaja(entrada: entrada, nueva: nueva, correo: correo) { onCerrar() }
        }
    }
}

struct ServicioPortalEquipoCajaHoja: View {
    @ObservedObject var modelo: ServicioPortalModel
    let onCerrar: () -> Void

    @State private var etiqueta = ""
    @State private var usuario = ""
    @State private var contrasena = ""
    @State private var sucursalId: Int?

    private var sucursales: [ServicioSucursal] { modelo.esSucursal ? [] : (modelo.yo?.sucursales ?? []) }

    var body: some View {
        NxSheet(
            title: "Agregar un equipo",
            actionLabel: "Guardar",
            actionEnabled: !etiqueta.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty,
            actionLoading: modelo.cajaOcupado,
            disabledReason: "Escribe de qué equipo es.",
            swipeDisabled: !(etiqueta + usuario + contrasena).isEmpty,
            onCancel: onCerrar,
            onAction: guardar
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                ServicioPortalCampoHoja(titulo: "Equipo o sistema", texto: $etiqueta, ejemplo: "NVR planta baja, wifi, correo…", marca: "equipo-etiqueta")
                if !sucursales.isEmpty { campoSucursal }
                ServicioPortalCampoHoja(titulo: "Usuario (opcional)", texto: $usuario, marca: "equipo-usuario")
                ServicioPortalCampoHoja(titulo: "Contraseña", texto: $contrasena, secreto: .newPassword, marca: "equipo-contrasena")
                Text("Si la dejas vacía, Nexara genera una segura.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                ServicioPortalErrorHoja(texto: modelo.errorCaja)
            }
        }
    }

    private var campoSucursal: some View {
        let toda = PortalMenuOption(id: "", title: ServicioPortalRules.todaLaCuenta)
        let opciones = [toda] + sucursales.compactMap { s -> PortalMenuOption? in
            guard let id = s.id else { return nil }
            return PortalMenuOption(id: String(id), title: ServicioPortalRules.sucursalLarga(s))
        }
        let elegida = opciones.first { $0.id == sucursalId.map(String.init) ?? "" }?.title ?? ServicioPortalRules.todaLaCuenta
        return PortalDropdownField(label: "Dónde está", value: elegida, options: opciones, onSelect: { sucursalId = Int($0) })
    }

    private func guardar() {
        Task {
            if await modelo.guardarEquipo(sucursalId: sucursalId, etiqueta: etiqueta, usuario: usuario, contrasena: contrasena) { onCerrar() }
        }
    }
}

private struct ServicioPortalErrorHoja: View {
    let texto: String?

    var body: some View {
        if let texto {
            Text(texto)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

private struct ServicioPortalCampoHoja: View {
    let titulo: String
    @Binding var texto: String
    var ejemplo: String = ""
    /// Con valor, el campo se tapa.
    var secreto: UITextContentType?
    var correo: Bool = false
    let marca: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titulo)
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.fg2)
            Group {
                if let secreto {
                    SecureField("", text: $texto).textContentType(secreto)
                } else {
                    TextField(ejemplo, text: $texto)
                        .keyboardType(correo ? .emailAddress : .default)
                        .textContentType(correo ? .emailAddress : nil)
                }
            }
            .textInputAutocapitalization(secreto == nil && !correo ? .sentences : .never)
            .autocorrectionDisabled()
            .font(NxV2Type.cuerpo)
            .foregroundStyle(NxColors.fg)
            .padding(.horizontal, 12)
            .frame(minHeight: 48)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
            .accessibilityLabel(titulo)
            .accessibilityIdentifier(marca)
        }
    }
}
