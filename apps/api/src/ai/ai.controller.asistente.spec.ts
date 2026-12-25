import { ForbiddenException } from '@nestjs/common';
import { AiController } from './ai.controller';

/**
 * Fila 3.17 (Adam, 13-12-2026): «hoy en día no pueden autoasignarse las actividades con IA». El controlador decide con
 * `alcance()` si quien pregunta reparte a su equipo, solo se autoasigna o no entra.
 */
describe('AiController: «Asignar con IA» para el equipo o solo para uno mismo', () => {
  const tecnico = { id: 61, email: 'antonio.hernandez@nexara.com.mx', roleKey: 'ing_campo' };

  function armar(alcance: 'EQUIPO' | 'PROPIO' | null, hayIa = true) {
    const asistente = {
      alcance: jest.fn().mockResolvedValue(alcance),
      estado: jest.fn().mockReturnValue(
        hayIa ? { disponible: true, modelo: 'claude-haiku-5-5' } : { disponible: false, modelo: 'claude-haiku-5-5', motivo: 'ia_no_disponible', mensaje: 'usa «＋ Asignar» en Mi equipo.' },
      ),
      calentar: jest.fn(),
      interpretar: jest.fn().mockResolvedValue({ propuestas: [] }),
    };
    const sinUso = {} as never;
    const controller = new AiController(sinUso, asistente as never, sinUso, sinUso, sinUso, sinUso, sinUso, sinUso, sinUso);
    return { controller, asistente };
  }

  describe('GET ai/asistente/estado', () => {
    it('el mando recibe lo de siempre', async () => {
      const { controller } = armar('EQUIPO');
      await expect(controller.estadoAsistente(tecnico, 1)).resolves.toEqual({ disponible: true, modelo: 'claude-haiku-5-5' });
    });

    it('quien solo se autoasigna recibe `paraMi`; `disponible` sigue en false para la web y las apps viejas', async () => {
      const { controller } = armar('PROPIO');
      await expect(controller.estadoAsistente(tecnico, 1)).resolves.toEqual({ disponible: false, paraMi: true, modelo: 'claude-haiku-5-5' });
    });

    it('sin IA, a quien solo se autoasigna no se le ofrece ni se le manda a «Mi equipo»', async () => {
      const { controller } = armar('PROPIO', false);
      await expect(controller.estadoAsistente(tecnico, 1)).resolves.toEqual({ disponible: false });
    });

    it('quien no entra recibe solo que no está disponible', async () => {
      const { controller, asistente } = armar(null);
      await expect(controller.estadoAsistente(tecnico, 1)).resolves.toEqual({ disponible: false });
      expect(asistente.estado).not.toHaveBeenCalled();
      expect(asistente.calentar).not.toHaveBeenCalled();
    });

    it('a quien puede usarlo se le prepara la primera lectura desde que ve el botón', async () => {
      const { controller, asistente } = armar('PROPIO');
      await controller.estadoAsistente(tecnico, 1);
      expect(asistente.calentar).toHaveBeenCalledWith(1);
    });
  });

  describe('POST ai/asistente/interpretar', () => {
    it('el mando interpreta para su equipo', async () => {
      const { controller, asistente } = armar('EQUIPO');
      await controller.interpretar({ texto: 'que Luis lleve el DVR' } as never, tecnico, 1);
      expect(asistente.interpretar).toHaveBeenCalledWith('que Luis lleve el DVR', tecnico, 1, { soloParaMi: false });
    });

    it('quien no tiene gente a cargo interpreta solo para sí', async () => {
      const { controller, asistente } = armar('PROPIO');
      await controller.interpretar({ texto: 'voy a llevar el DVR' } as never, tecnico, 1);
      expect(asistente.interpretar).toHaveBeenCalledWith('voy a llevar el DVR', tecnico, 1, { soloParaMi: true });
    });

    it('quien no entra recibe 403 y no se gasta IA', async () => {
      const { controller, asistente } = armar(null);
      await expect(controller.interpretar({ texto: 'x' } as never, tecnico, 1)).rejects.toBeInstanceOf(ForbiddenException);
      expect(asistente.interpretar).not.toHaveBeenCalled();
    });
  });
});
