import {CustomerHelp} from './customer-help';
export function SupportContact({session}:{session?:string}={}) {
  return (
    <span className="mt-2 block max-w-full leading-snug">
      <span lang="fr-CA">Besoin d’aide ? Écrivez-nous.</span>{' '}
      <span lang="en-CA">Need help? Email us.</span>
      <strong className="block [overflow-wrap:anywhere]">info@shakadistribution.ca</strong>
      <CustomerHelp inline session={session}/>
    </span>
  );
}
