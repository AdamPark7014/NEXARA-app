import SwiftUI

/// «Lo que puedes hacer»: los permisos del rol en lenguaje llano, agrupados por
/// módulo. Un encabezado de sección (`NxSectionHeader`: título 17 y, debajo, «Según tu puesto…»)
/// y una tarjeta con una fila por módulo; lo heredado de otros paneles va plegado bajo un botón
/// de texto.
///
/// Por qué vive en el perfil y no en un ajuste escondido: cuando a alguien le sale
/// «Sin permisos para esta acción» estando en campo, la pregunta siguiente siempre
/// es «¿y qué sí puedo hacer?». Esto la contesta sin llamar a soporte.
///
/// Los permisos salen de la sesión que ya está en memoria (`GET me/permissions` los
/// refresca al volver a primer plano), así que esta tarjeta no carga nada por su
/// cuenta: no tiene ni estado vacío ni error propios.
struct MyProfilePermisosSection: View {
    /// Dirección y super admin tienen comodines de ruta, no una lista de módulos:
    /// enseñarles la lista corta sería mentirles a la baja.
    let accesoTotal: Bool

    private let core: [PermissionLabels.Grupo]
    private let otros: [PermissionLabels.Grupo]

    @State private var verOtros = false

    init(permisos: [String], accesoTotal: Bool) {
        self.accesoTotal = accesoTotal
        let grupos = PermissionLabels.agrupar(permisos)
        self.core = grupos.filter { $0.modulo.core }
        self.otros = grupos.filter { !$0.modulo.core }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(
                title: "Lo que puedes hacer",
                subtitle: accesoTotal
                    ? "Tienes acceso completo de dirección a NEXARA."
                    : "Según tu puesto en la empresa."
            )

            VStack(alignment: .leading, spacing: NxSpacing.s) {
                ForEach(core) { fila($0) }

                // Lo heredado de paneles que ya no están en la app va plegado: es ruido
                // para quien solo quiere saber qué puede hacer desde el teléfono.
                if !otros.isEmpty {
                    Button {
                        withAnimation { verOtros.toggle() }
                    } label: {
                        Text(textoDelPliegue)
                            .font(NxType.labelLarge)
                            .foregroundStyle(NxColors.brandText)
                            .padding(.horizontal, NxSpacing.xs)
                            .frame(minHeight: NxMetrics.minTap, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    if verOtros {
                        ForEach(otros) { fila($0) }
                    }
                }
            }
            .padding(NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface(elevation: 1)
        }
    }

    /// «Ver 3 módulos que solo están en la web» / «Ocultar los de la web» (con concordancia).
    private var textoDelPliegue: String {
        if verOtros { return "Ocultar los de la web" }
        return otros.count == 1
            ? "Ver 1 módulo que solo está en la web"
            : "Ver \(otros.count) módulos que solo están en la web"
    }

    /// Una fila por módulo: punto de 8 (de marca si el módulo vive en la app, gris si no), nombre
    /// 15 seminegrita y las acciones en 13 gris, sobre superficie hundida de radio 8.
    private func fila(_ grupo: PermissionLabels.Grupo) -> some View {
        HStack(alignment: .center, spacing: 10) {
            Circle()
                .fill(grupo.modulo.core ? NxColors.brand : NxColors.muted)
                .frame(width: 8, height: 8)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 0) {
                Text(grupo.modulo.nombre)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(PermissionLabels.unirAcciones(grupo.acciones))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}
