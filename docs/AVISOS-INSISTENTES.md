# Avisos insistentes y motivos válidos

Pedido de Adam (03-12-2026): que el sistema presione con insistencia a quien está en horario laboral sin actividad
o sin haber entrado, con avisos repetidos, hasta que registre una justificación válida (día libre otorgado, turno
nocturno, etc.). «Ahorita lo agrego» o «se me olvidó» no cuentan. Avisos profesionales, no ofensivos.

## Lo que ya existía (no se duplicó)

| Pieza | Archivo | Qué hacía |
| --- | --- | --- |
| Recordatorio de entrada | `apps/api/src/attendance/recordatorio-entrada*.ts` | «Buenos días» a su hora y push «No has registrado tu entrada» cada 2 min desde la tolerancia hasta su salida. Paraba al checar, con falta justificada (solo Christian), permiso aprobado, descanso o festivo. |
| Recordatorios de jornada | `apps/api/src/activities/recordatorios-jornada*.ts` | Ya en jornada: «No tienes ninguna actividad en curso» a los 10, 20 y 40 min, tope de 6 al día; «se te vence» cada 30 min. |

El hueco: la persona no tenía forma de decir por qué (el aviso de entrada seguía cada 2 min aunque tuviera un día
libre dado de palabra), el de actividad se callaba solo tras el tercer aviso, y el jefe no se enteraba de nada.

## Lo que se agregó (en `main`, sin desplegar)

1. **Motivos con lista cerrada** (`attendance/motivos-aviso.ts`, tabla nueva `motivos_aviso`).
   - Sin entrada: día libre otorgado*, turno nocturno u otro horario, incapacidad, permiso autorizado*, trabajo fuera
     autorizado*, la app no me deja checar, otro (30 caracteres). *Pide quién lo autorizó (nunca uno mismo).
   - Sin actividad (pausa máxima): junta 2 h, traslado 1.5 h, capacitación 4 h, apoyo a otra área* 2 h, esperando
     material/acceso/cliente 1 h, la app no me deja 30 min, otro 30 min.
   - Detalle mínimo de 15 caracteres; se rechazan excusas («ahorita lo agrego», «al rato la subo», «se me olvidó»,
     «no me acordé», y en entrada «ya casi llego», «se me hizo tarde») y relleno. Tope de 3 motivos por aviso al día.
2. **Quién valida:** su jefe directo (`managerId`); dirección también puede. Nunca la misma persona. Pendiente o
   aceptado calla el aviso (entrada: el día; actividad: la pausa de su categoría). Objetado (con nota obligatoria):
   los avisos vuelven en el siguiente turno y a la persona le llega «Tu jefe no aceptó tu motivo». Es la misma regla
   que Adam aprobó el 30-11 para la justificación de zona. Un motivo aceptado NO es falta justificada para nómina.
3. **Más insistencia en «sin actividad»:** 5 y 10 min después de entrar (o de cerrar su última actividad) y luego cada
   10 min hasta iniciar una actividad o dejar motivo (tope de 60 al día). Adam, 03-12: «en cuanto entran… muele y muele». Desde el segundo aviso el texto agrega «Si no puedes, registra tu motivo.»
4. **El jefe se entera:** sin entrada ni motivo a los 30 min de su hora, una fila en la campana del jefe directo (una
   vez al día). Sin actividad, desde el cuarto aviso de la racha, una vez por racha (abre `/erp/pizarra/<persona>`).
5. **Rutas** (`attendance/motivos-aviso.controller.ts`): `GET /api/attendance/motivos-aviso/catalogo`,
   `GET …/mios`, `POST …` `{ aviso, categoria, detalle, autorizoId? }`, `GET …/por-decidir`,
   `POST …/:id/decidir` `{ decision: 'aceptar'|'objetar', nota? }`.

## Frecuencia y canales

| Aviso | A quién | Canal | Frecuencia |
| --- | --- | --- | --- |
| No has registrado tu entrada | Persona | Push (reemplaza la tarjeta) | Cada 2 min desde su tolerancia hasta su salida |
| Sin entrada ni motivo | Jefe directo | Campana + push | Una vez al día, a los 30 min |
| No tienes actividad en curso | Persona | Push recordatorio | 5 y 10 min y cada 10 (tope 60/día) |
| Sigue sin actividad | Jefe directo | Campana + push | Una vez por racha, desde el 4.º aviso |
| Motivo nuevo | Jefe directo (y quien autorizó) | Campana + push | Al registrarlo |
| Motivo objetado | Persona | Campana + push | Al objetarlo |

## Falta (espera el visto bueno visual de Adam)

Pantallas: botón «Hoy no entro: dejar motivo» en Asistencia y hoja de motivos (Android, iOS y web) y bandeja
«Motivos de tu equipo» para el jefe. Muestra: `C:/dev/datos/proyectos-claude/nexara/motivos-aviso/muestra.html`
(capturas `muestra.png` y `muestra-390.png`). Hasta que existan, la API funciona pero nadie puede registrar un
motivo desde la app: **no desplegar solo la API** (el texto del push ya menciona el motivo).
