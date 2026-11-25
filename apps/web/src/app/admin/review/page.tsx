import { redirect } from 'next/navigation';

// Quality review was folded into To review (2026-11-24)
const QualityReviewPage = () => redirect('/admin/to-review');

export default QualityReviewPage;
