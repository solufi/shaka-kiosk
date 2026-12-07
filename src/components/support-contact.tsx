import {CustomerHelp} from './customer-help';
export function SupportContact({session,prominent,onOpenChange}:{session?:string;prominent?:boolean;onOpenChange?:(open:boolean)=>void}={}) {
  return (
    <span className="mt-2 block max-w-full leading-snug">
      <span lang="fr-CA">Besoin d’aide ? Écrivez-nous.</span>{' '}
      <span lang="en-CA">Need help? Email us.</span>
      <strong className="block [overflow-wrap:anywhere]">info@shakadistribution.ca</strong>
      <CustomerHelp inline prominent={prominent} onOpenChange={onOpenChange} session={session}/>
    </span>
  );
}
