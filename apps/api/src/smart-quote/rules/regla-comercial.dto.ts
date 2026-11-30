import { Transform, Type, type TransformFnParams } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/**
 * Cuerpo de `PUT /api/smart-quote/rules` (crear o cambiar una regla comercial de margen y descuento).
 *
 * Antes el cuerpo entraba como `any`: el `ValidationPipe` global (`whitelist` + `forbidNonWhitelisted`, `main.ts`) no
 * revisa un parámetro sin clase, así que cualquier campo de más o de tipo equivocado llegaba al servicio. Los campos son
 * los que el servicio ya leía (`CommercialRulesService.upsert`) y las columnas de `commercial_rules`; nada más pasa.
 * Ni la web ni las apps llaman hoy a esta ruta (la web solo usa `POST rules/check-margin`), así que el contrato es el
 * del servicio.
 *
 * Ojo, son dos cosas distintas. Con el cuerpo `any` de antes el pipe no tocaba nada: el texto «false» en `active` llegaba
 * al servicio como texto y Prisma lo rechazaba (400 genérico «Parámetros de la petición inválidos»). En cambio, en un DTO
 * con campos tipados el pipe global convierte tipos por su cuenta (`enableImplicitConversion`): un objeto en un campo de
 * texto sale como «[object Object]», el texto «false» en un campo de sí/no sale `true` y un objeto con `toString` que no
 * es función tumba la petición con un error 500 (`Cannot convert object to primitive value`). Por eso cada campo declara
 * su tipo con `@Type(() => Object)` (`SinConversion`): llega tal como se mandó y lo revisa el validador. Un número en
 * `name` o `"false"` en `active` son 400 con un motivo claro, no un valor inventado.
 *
 * Ojo con el orden: class-validator corre los decoradores de abajo hacia arriba y el pipe se detiene en el primer error.
 * Primero va la revisión del tipo y después la del rango.
 */

/** Los alcances que entiende `CommercialRulesService.checkMargin`. */
export const ALCANCES_DE_REGLA = ['GLOBAL', 'CATEGORY', 'BRAND'] as const;

/** La columna `name` es `VarChar(120)`. */
const LARGO_NOMBRE = 120;
/** La columna `scopeValue` es `VarChar(120)`. */
const LARGO_VALOR = 120;
/** Mayor valor de una columna `Int` de Postgres: un id más grande no puede existir. */
const ID_MAXIMO = 2_147_483_647;

/** El valor llega tal como se mandó: sin la conversión implícita de tipos del pipe global. */
const SinConversion = (): PropertyDecorator => Type(() => Object);

/** El id puede llegar como número o como texto de puros dígitos (un formulario). Lo demás se deja para que falle. */
const idComoNumero = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' && /^\d{1,9}$/.test(value) ? Number(value) : value;

/** Un porcentaje puede llegar como número o como texto numérico («25», «12.5»). Lo demás se deja para que falle. */
const porcentajeComoNumero = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim()) ? Number(value.trim()) : value;

export class ReglaComercialDto {
  /**
   * Sin `id` (ausente o nulo) se crea una regla nueva; con `id`, se cambia esa regla de la empresa de la sesión (otra
   * empresa responde 404 en el servicio). Un entero positivo que cabe en la columna.
   */
  @IsOptional()
  @Max(ID_MAXIMO, { message: 'La regla indicada no es válida' })
  @Min(1, { message: 'La regla indicada no es válida' })
  @IsInt({ message: 'La regla indicada no es válida' })
  @Transform(idComoNumero)
  @SinConversion()
  id?: number;

  @MaxLength(LARGO_NOMBRE, { message: `El nombre de la regla no puede pasar de ${LARGO_NOMBRE} caracteres` })
  @Matches(/\S/, { message: 'Escribe el nombre de la regla' })
  @IsString({ message: 'Escribe el nombre de la regla' })
  @SinConversion()
  name!: string;

  /** Sin alcance vale `GLOBAL` (lo decide el servicio). */
  @IsOptional()
  @IsIn([...ALCANCES_DE_REGLA], { message: 'El alcance de la regla debe ser GLOBAL, CATEGORY o BRAND' })
  @SinConversion()
  scope?: string;

  /** La categoría o la marca a la que aplica (cuando el alcance no es `GLOBAL`). Nulo la deja sin valor. */
  @IsOptional()
  @MaxLength(LARGO_VALOR, { message: `La categoría o la marca no puede pasar de ${LARGO_VALOR} caracteres` })
  @IsString({ message: 'La categoría o la marca debe ser texto' })
  @SinConversion()
  scopeValue?: string | null;

  /** Margen mínimo, de 0 a 100. Nulo lo quita. */
  @IsOptional()
  @Max(100, { message: 'El margen mínimo no puede pasar de 100' })
  @Min(0, { message: 'El margen mínimo no puede ser negativo' })
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'El margen mínimo debe ser un número' })
  @Transform(porcentajeComoNumero)
  @SinConversion()
  minMarginPercent?: number | null;

  /** Descuento máximo, de 0 a 100. Nulo lo quita. */
  @IsOptional()
  @Max(100, { message: 'El descuento máximo no puede pasar de 100' })
  @Min(0, { message: 'El descuento máximo no puede ser negativo' })
  @IsNumber({ allowNaN: false, allowInfinity: false }, { message: 'El descuento máximo debe ser un número' })
  @Transform(porcentajeComoNumero)
  @SinConversion()
  maxDiscountPercent?: number | null;

  /** Sin valor, el servicio la deja en «sí» (pide aprobación). */
  @IsOptional()
  @IsBoolean({ message: 'Indica con sí o no si la regla pide aprobación' })
  @SinConversion()
  requiresApproval?: boolean;

  /** Sin valor, el servicio la deja activa. */
  @IsOptional()
  @IsBoolean({ message: 'Indica con sí o no si la regla está activa' })
  @SinConversion()
  active?: boolean;
}
