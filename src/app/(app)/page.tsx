'use client';
import {RemoteFridgePrompt} from '@/components/remote-fridge-prompt';
import { VendingMachine } from '@/components/vending-machine';

export default function VendingPage() {
  return (
    <><VendingMachine /><RemoteFridgePrompt /></>
  );
}
