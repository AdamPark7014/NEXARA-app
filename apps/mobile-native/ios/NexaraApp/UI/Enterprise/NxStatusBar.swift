import UIKit

/// Color de la hora y la batería.
///
/// Sobre una barra de color (la verde del portal) tienen que ir en BLANCO, como en
/// cualquier app de iOS con barra de color. Apple ya rechazó una versión (2.3.10) por una
/// franja sólida con la hora en negro encima: se lee como barra de estado de Android.
/// `.toolbarColorScheme(.dark)` de SwiftUI no alcanzaba: con el `TabView` del shell y las
/// cubiertas a pantalla completa la hora salía negra en casi todas las pantallas (capturas
/// de CI del 05-10).
///
/// Por eso el estilo es GLOBAL (`UIViewControllerBasedStatusBarAppearance = NO` en
/// Info.plist, oscuro por omisión) y lo decide quien sabe qué hay arriba: el shell de Core
/// (todo claro desde el 28-10: cabecera de «Mi día» y barra superior clara → negro) y la
/// raíz (login y bienvenida → negro; portal, barra verde → blanco).
enum NxStatusBar {
    @MainActor
    static func textoBlanco(_ blanco: Bool) {
        // `.default` sigue el tema: letras oscuras sobre el claro y claras sobre el oscuro (`.darkContent` fijo dejaba
        // la hora negra sobre un fondo oscuro).
        let estilo: UIStatusBarStyle = blanco ? .lightContent : .default
        guard UIApplication.shared.statusBarStyle != estilo else { return }
        UIApplication.shared.setStatusBarStyle(estilo, animated: false)
    }
}

/// El fondo de la ventana. Al abrir una hoja a pantalla casi completa, iOS encoge la pantalla de atrás y deja ver lo que
/// haya DEBAJO: la ventana. Sin fondo propio era negro puro (una franja de 63 pt arriba de «Asignar con IA» con la hora
/// negra encima, invisible); con el lienzo de la app queda del mismo gris que el resto y la hora se lee.
enum NxVentana {
    @MainActor
    static func pintarFondo() {
        for escena in UIApplication.shared.connectedScenes {
            guard let ventanas = (escena as? UIWindowScene)?.windows else { continue }
            for ventana in ventanas {
                if ventana.backgroundColor != NxColors.uiSurface { ventana.backgroundColor = NxColors.uiSurface }
                // Botones de las alertas del sistema («Permitir», «Cancelar»): verde de texto de marca, 6.4:1.
                if ventana.tintColor != NxColors.uiBrandText { ventana.tintColor = NxColors.uiBrandText }
            }
        }
    }
}
