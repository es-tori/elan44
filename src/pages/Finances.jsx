import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import Paiements from '@/pages/Paiements';
import RapportsFinanciers from '@/pages/RapportsFinanciers';

export default function Finances() {
  return (
    <Tabs defaultValue="paiements" className="space-y-6">
      <TabsList>
        <TabsTrigger value="paiements">Paiements</TabsTrigger>
        <TabsTrigger value="rapports">Suivi financier</TabsTrigger>
      </TabsList>
      <TabsContent value="paiements"><Paiements /></TabsContent>
      <TabsContent value="rapports"><RapportsFinanciers /></TabsContent>
    </Tabs>
  );
}