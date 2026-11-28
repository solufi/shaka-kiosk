export const fridgeAccessTimeoutMs = 450_000;
export const doorSteps = {
  preparing: ['Placez la main sur la poignée du frigo du haut. Tirez dès le déclic.', 'Hold the upper fridge handle. Pull when you hear the click.'],
  unlocking: ['Ouvrez la porte du frigo dès le déclic.', 'Open the fridge door when you hear the click.'],
  awaiting_open: ['Ouvrez la porte du frigo et prenez vos articles.', 'Open the fridge door and take your items.'],
  awaiting_close: ['Refermez la porte du frigo pour terminer.', 'Close the fridge door to finish.'],
  closed: ['Porte du frigo bien fermée.', 'Fridge door closed.'],
  unknown: ['Fermeture non confirmée. Vérifiez la porte du frigo.', 'Door closure not confirmed. Please check the fridge door.'],
} as const;
export type DoorStep=keyof typeof doorSteps;
export function pendingDoorStep(value:unknown):DoorStep {
  return value==='awaiting_close'||value==='awaiting_open'||value==='unlocking'?value:'preparing';
}
