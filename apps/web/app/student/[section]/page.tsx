import { notFound } from 'next/navigation';
import { Workspace } from '../../../src/student/workspace';
const pages = [
  'overview',
  'meals',
  'workouts',
  'weights',
  'progress',
  'profile',
  'account',
] as const;
export function generateStaticParams() {
  return pages.map((section) => ({ section }));
}
export default async function StudentPage({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  const page = pages.find((p) => p === section);
  if (!page) notFound();
  return <Workspace section={page} />;
}
