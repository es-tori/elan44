import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import Paiements from '@/pages/Paiements';
import RapportsFinanciers from '@/pages/RapportsFinanciers';
import PaymentMethods from '@/pages/PaymentMethods';
import FraisValidation from '@/components/frais/FraisValidation';

export default function Finances() {
  return (
    <Tabs defaultValue="paiements" className="space-y-6">
      <TabsList>
        <TabsTrigger value="paiements">Paiements</TabsTrigger>
        <TabsTrigger value="rapports">Suivi financier</TabsTrigger>
        <TabsTrigger value="frais">Justificatifs</TabsTrigger>
        <TabsTrigger value="moyens">Moyens de paiement</TabsTrigger>
      </TabsList>
      <TabsContent value="paiements"><Paiements /></TabsContent>
      <TabsContent value="rapports"><RapportsFinanciers /></TabsContent>
      <TabsContent value="frais"><FraisValidation /></TabsContent>
      <TabsContent value="moyens"><PaymentMethods /></TabsContent>
    </Tabs>
  );
}