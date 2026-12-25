; Lo que ve la persona al instalar está en ../instalador; aquí solo se ajusta el paquete.
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Nexara"
  ${endIf}
!macroend
