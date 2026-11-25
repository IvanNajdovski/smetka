import { redirect } from 'next/navigation';

// the old Catalog page: its tools live on Gold now (merge and similar
// products on a product's own page)
const CatalogPage = () => redirect('/admin/gold');

export default CatalogPage;
