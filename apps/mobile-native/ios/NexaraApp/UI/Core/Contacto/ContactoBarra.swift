import SwiftUI

/// Una fila de botones para hablar con un cliente sin salir de la ficha: Llamar, WhatsApp, Correo y Cómo llegar
/// (tanda 1 de «funciones que faltan», 20-12-2026). Solo salen los que el dato permite (`ContactoRules`); sin ningún
/// dato no se dibuja nada, ni el título. Cada botón mide 56 de alto y se reparte el ancho por igual, así que con tres o
/// cuatro caben en un teléfono de 360 pt sin cortar el texto (icono arriba, palabra abajo).
struct ContactoBarra: View {
    let datos: ContactoDatos
    /// Encabezado opcional («Cliente», «Contactar»); sin él, la fila va sola.
    var titulo: String? = nil

    @Environment(\.openURL) private var openURL

    var body: some View {
        let acciones = ContactoRules.acciones(datos)
        if !acciones.isEmpty {
            VStack(alignment: .leading, spacing: 8) {
                if let titulo, !titulo.isEmpty {
                    NxSectionHeader(title: titulo)
                }
                HStack(spacing: 8) {
                    ForEach(acciones) { accion in
                        Button {
                            NxHaptics.tick()
                            if let url = ContactoRules.url(accion, datos) { openURL(url) }
                        } label: {
                            celda(accion, sola: acciones.count == 1)
                        }
                        .buttonStyle(NxPressableStyle())
                        .accessibilityLabel(accion.titulo)
                        .accessibilityIdentifier("contacto-\(accion.rawValue)")
                    }
                }
            }
        }
    }

    /// Una sola acción a todo el ancho se leía como el botón principal: va del tamaño de su palabra, con el icono al lado.
    private func celda(_ accion: ContactoAccion, sola: Bool) -> some View {
        let acomodo = sola ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(spacing: 4))
        return acomodo {
            Image(systemName: accion.systemImage)
                .font(.system(size: 19, weight: .semibold))
                .accessibilityHidden(true)
            Text(accion.titulo)
                .font(NxV2Type.notaFuerte)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .foregroundStyle(NxColors.brandText)
        .padding(.horizontal, sola ? 16 : 0)
        .frame(maxWidth: sola ? nil : .infinity, minHeight: sola ? 44 : 56)
        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
        .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
    }
}
