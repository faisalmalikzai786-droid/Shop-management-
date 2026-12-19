import { useParams } from 'react-router-dom';
import PurchaseFormPage from './PurchaseFormPage';

function PurchaseEditPage() {
  const { id } = useParams();
  return <PurchaseFormPage editId={id} />;
}

export default PurchaseEditPage;
