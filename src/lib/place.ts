/**
 * Dónde estás (3.15, pedido de la persona): Casa Bolivia, Casa Perú o Trabajo de viaje (en Perú). Se elige en Hoy.
 *
 * BilleFlash vive en el mismo sitio (mismo origen) y cambia sola de moneda: bolivianos en Casa Bolivia y soles en
 * Perú. Para eso Val Q publica en este teléfono SOLO el lugar y la moneda (`val-quirurgico.lugar`), sin nada de tus
 * hábitos, igual que los porcentajes de la semana victoriosa. En modo prueba no se publica.
 */
import type { Place } from './types';

export const PLACE_KEY = 'val-quirurgico.lugar';

export interface PlaceShare {
  v: 1;
  lugar: Place;
  /** BOB en Casa Bolivia; PEN (soles) en Perú y en el viaje. */
  moneda: 'BOB' | 'PEN';
  at: string;
}

export const currencyOf = (place: Place): 'BOB' | 'PEN' => (place === 'bolivia' ? 'BOB' : 'PEN');

export function placeShare(place: Place, now = new Date()): PlaceShare {
  return { v: 1, lugar: place, moneda: currencyOf(place), at: now.toISOString() };
}

/** Publica el lugar para BilleFlash (solo si cambió, para no tocar la fecha de gusto). */
export function publishPlace(place: Place, test = false): void {
  if (test) return;
  try {
    const prev = JSON.parse(localStorage.getItem(PLACE_KEY) ?? 'null') as Partial<PlaceShare> | null;
    if (prev?.lugar === place) return;
    localStorage.setItem(PLACE_KEY, JSON.stringify(placeShare(place)));
  } catch {
    /* sin almacenamiento: BilleFlash se queda como estaba */
  }
}
