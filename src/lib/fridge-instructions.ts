export const fridgeAccessTimeoutMs = 450_000;
export const doorSteps = {
  preparing: ['Placez la main sur la poignée. Tirez dès le déclic.', 'Hold the handle. Pull when you hear the click.'],
  unlocking: ['Tirez maintenant sur la poignée du haut.', 'Pull the upper handle now.'],
  awaiting_open: ['Ouvrez la porte du frigo du haut.', 'Open the upper fridge door.'],
  awaiting_close: ['Prenez votre sélection, puis refermez la porte.', 'Take your selection, then close the door.'],
  closed: ['Porte du frigo bien fermée.', 'Fridge door closed.'],
  unopened: ['Aucune ouverture détectée.', 'No door opening detected.'],
  unknown: ['État de la porte non confirmé. Vérifiez le frigo.', 'Door status unconfirmed. Please check the fridge.'],
} as const;
export type DoorStep=keyof typeof doorSteps;
export function pendingDoorStep(value:unknown):DoorStep {
  return value==='awaiting_close'||value==='awaiting_open'||value==='unlocking'?value:'preparing';
}
