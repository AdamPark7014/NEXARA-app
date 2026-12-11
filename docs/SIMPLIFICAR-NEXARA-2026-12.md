# Simplificar Nexara: plan por partes (11-12-2026)

Pedido de Adam (11-12-2026, dictado): la plataforma se siente compleja, con módulos de más, chats llenos de
mensajes que se escriben solos y la campanita llena de avisos sin sentido. Meta: menos módulos, todo a la mano,
avisos solo para quien le toca y que se quiten solos. La minuta de ARTA del 09-12 deja la misma lección: si el
sistema es complejo o satura de avisos, la gente vuelve a WhatsApp y a las hojas.

Nada de esto está hecho todavía. Cada parte se enseña, se prueba y se despliega por separado, con respaldo.

## Parte 0. Limpieza de datos en producción (pedida por Adam)

Conteos tomados de producción el 11-12-2026 a las 00:55 (México), solo lectura:

| Qué | Cuántos | Cómo se limpia |
|---|---|---|
| Notificaciones (campanita) | 45,372 (22,981 sin leer) | Se borran todas, con respaldo de la tabla antes. |
| Mensajes automáticos del chat | 1,422 de 1,476 mensajes | Son los avisos que la plataforma escribía a nombre de quien revisó, asignó o reportó (llevan la liga `[AN-…](/erp/…)`). Se ocultan con borrado lógico (`deletedAt`), se pueden regresar. Los 54 mensajes escritos por personas se quedan. |
| «Por facturar» (109 en pantalla) | 109 | No son registros propios: se calculan de actividades, cotizaciones aprobadas, pedidos y anticipos. Se marcan todos como «facturado fuera de la plataforma» en `por_facturar_descartes`; no se borra ninguna actividad ni cotización y se puede deshacer. |
| Cotizaciones con folio viejo sin nomenclatura | 1 (borrador `EJ-CCTV-4`, 03-11, nunca enviado) | Borrado lógico. En producción solo existe esa; las demás 108 ya tienen folio `NEX-…`. |

Antes de borrar: `pg_dump` completo de la base en `/root/respaldos-predeploy/`. Se hace solo con el sí literal de Adam.

## Parte 1. Avisos inteligentes (lo que más ruido hace)

1. **El chat deja de escribirse solo.** Se apaga `ChatService.avisoDirecto` en sus 7 usos (evidencias, revisión,
   asignación, incidencias, no cumplida, resumen diario, horario). Esos avisos van solo a la campanita. El chat queda
   para conversar.
2. **Cada aviso va solo a quien le toca:**
   - Cotización vencida sin enviar → solo a quien la hizo («Tu cotización NEX-… venció y no se ha enviado. Actualízala.»).
   - Incumplimientos y atrasos del personal → a Luis y al jefe directo del área (instaladores: David). Nadie más.
   - Persona sin actividad una hora después de entrar → a esa persona y a quien le asigna (no a todos).
3. **Se quitan solos (como Instagram).** Cada aviso guarda qué lo causó; cuando la causa se resuelve (la cotización se
   envía, la persona ya tiene actividad, ya checó entrada), el aviso se marca resuelto y desaparece de la campanita.
   La campanita solo muestra lo que falta hacer.
4. **Textos claros:** «Salvador Hernández **se autoasignó** Traslado a oficina» y «Luis **le asignó** X a Salvador».
   Quien no puede asignar a otros (como Salvador) solo ve «Autoasignarme».

## Parte 2. Menú nuevo y fusión de módulos

Menú propuesto (cada quien ve solo lo de su rol, como hoy):

| Grupo | Módulos |
|---|---|
| Inicio | Inicio (el chat pasa a la burbuja de la esquina) |
| Trabajo | Actividades · Asistencia · Desempeño |
| Clientes y obra | Clientes · Cotizaciones · Proyectos · Diseñador de cámaras |
| Recursos | Vehículos · Herramientas · Almacén · Reuniones |
| Dinero | Viáticos y gastos · Nómina y pagos · Facturar (a mano) |
| Personas | Usuarios (con plantilla y perfiles) · Incidencias y sanciones · Organigrama |
| Ajustes | Ajustes · Auditoría (solo dirección) |

Se fusionan:
- **Usuarios + Plantilla RH + Perfiles → «Usuarios»**: un solo lugar para alta, baja, desactivar, rol, puesto y expediente.
- **Bitácora de incidencias + Multas y sanciones → «Incidencias y sanciones»**.
- **Mesa contable → «Viáticos y gastos» y «Nómina y pagos»**; «Por facturar» deja de sugerir solo y queda «Facturar» a mano.

Se quitan del menú (las páginas viejas redirigen a su nuevo lugar, no se pierde ningún dato):
Supervisión · Aprobaciones (evidencias ya están en Actividades, horas extra en Nómina, descuentos fuera) · Centro de
control · Mis acuerdos y Mi agenda (Reuniones) · Recursos humanos (Prenómina, KPIs de personas) · Costos ·
Exportaciones contables · BI · grupo «Por estrenar».

Coordinación: el hilo «Limpiar módulos ocultos de la plataforma» quita del código lo que ya no sale en el menú. Este
plan solo toca el menú y las fusiones; lo que quede fuera del menú lo puede borrar ese hilo después.

## Parte 3. Pantallas más simples

1. **Inicio del dueño:** fuera «Por cerrar», «Ganadas», «Por cobrar» y «Por pagar». Queda: quién está trabajando y
   quién no checó, actividades atrasadas, lo que espera tu firma y cotizaciones enviadas esta semana. Cuatro bloques,
   sin jerga.
2. **Actividades:** una lista por día con tres estados (Por hacer, En curso, Por revisar), filtros a la vista y la
   revisión de evidencias ahí mismo.
3. **Ficha de cliente:** datos fiscales editables en el mismo lugar donde dice «sin capturar», sin abrir otra pantalla.
4. **Proyectos:** estados Planeado, En curso, Completado y Reabierto. Nada en rojo solo por estar en curso; rojo solo
   si pasó su fecha. Botones «Finalizar» y «Reabrir».
5. **Asistencia sin entrada:** nadie puede quedar «trabajando sin entrada». Si no checó, se le avisa a esa persona
   («No has registrado tu entrada; regístrala o no se contará el día») y a su jefe directo. Se corrige el caso de
   Genaro Aldair.
6. **Desempeño:** se revisan los parámetros para que la calificación tenga sentido; KPIs de personas se absorbe aquí.

7. **Chat en la web como burbuja** (Adam, 11-12): sale del menú y vive en la esquina como los chatbots; se abre en
   una ventana compacta con la lista de conversaciones y la conversación, sin ocupar la pantalla. En la app se queda
   como está, al estilo WhatsApp.

## Parte 4. Reuniones

1. La islita de grabación se puede arrastrar a cualquier esquina y se recuerda dónde la dejaste; la de arriba se quita.
2. Grabar con tres opciones: solo mi micrófono, solo la llamada (audio del Meet o del sistema) o los dos juntos.
   En Chrome se pide compartir la pestaña o la pantalla con audio y se mezcla con el micrófono.
3. **Invitados externos** (Adam, 11-12): agregar personas de fuera con nombre, empresa, puesto y correo (por ejemplo
   Arturo de ARTA Producciones o alguien del IPADE). Salen en la lista de asistentes, en el acta y en el PDF de la
   minuta; no reciben cuenta ni entran a la plataforma. Mandarles la minuta por correo sería aparte y con el OK de Adam.

## Parte 5. Planos de cámaras con IA (trabajo grande, va al final)

El diseñador de CCTV se rehace alrededor de un chat: subes el plano o la foto, dices qué necesitas y la IA propone la
ubicación de cámaras, el cableado y la lista de equipo sobre un plano limpio que puedes ajustar. Usa la puerta única de
Claude (`ia.zynoratek.com`), con Haiku de entrada y Sonnet solo si Haiku no pasa la prueba con planos reales. Los dos
proyectos de prueba actuales («iPad» y «CCTV Test Ánfora») sirven como casos de prueba.

## Apps

Cada parte se refleja en Android e iOS en el mismo bloque (menú, textos de avisos, asistencia sin entrada, proyectos).
Publicar en tiendas sigue pidiendo el OK de Adam.

## Orden y despliegue

0 → 1 → 2 → 3 → 4 → 5. Un despliegue por parte, con respaldo antes, el capataz en 10/10 y el sí de Adam.

## Supuestos (dime si alguno está mal)

- «Aprobaciones por decidir» = el módulo Aprobaciones completo. Permisos y vacaciones se mudan a Asistencia y los
  gastos a Viáticos.
- «Facturar» se queda para dirección y contabilidad, sin sugerencias automáticas por ahora.
- Los avisos de incumplimiento van a Luis y al jefe directo de cada área según el organigrama (instaladores: David).
