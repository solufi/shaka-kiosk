export const fridgeAccessTimeoutMs = 450_000;
const closeDoorInstruction = ['Prenez vos articles, puis refermez fermement la porte.', 'Take your items, then close the door firmly.'] as const;
export const doorSteps = {
  preparing: ['Prenez la poignée du haut. Tirez vers vous dès le déclic.', 'Hold the upper handle. Pull toward you when it clicks.'],
  unlocking: ['Tirez la poignée vers vous maintenant.', 'Pull the upper handle now.'],
  awaiting_open: ['Tirez la poignée pour ouvrir la porte du haut.', 'Pull the handle to open the upper door.'],
  awaiting_close: closeDoorInstruction,
  customer_pickup: closeDoorInstruction,
  customer_received: ['Merci d’avoir confirmé votre retrait.', 'Thank you for confirming your pickup.'],
  closed: ['Porte du frigo bien fermée.', 'Fridge door closed.'],
  unopened: ['Aucune ouverture détectée.', 'No door opening detected.'],
  unknown: ['État de la porte non confirmé. Vérifiez le frigo.', 'Door status unconfirmed. Please check the fridge.'],
} as const;
export type DoorStep=keyof typeof doorSteps;
export function pendingDoorStep(value:unknown):DoorStep {
  return value==='customer_pickup'||value==='awaiting_close'||value==='awaiting_open'||value==='unlocking'?value:'preparing';
}
