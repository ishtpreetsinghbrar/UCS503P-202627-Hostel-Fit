import { notFound } from 'next/navigation';
import { Portal, type Section } from '../../../src/portal';
export default async function Workspace({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (
    ![
      'overview',
      'hostels',
      'messes',
      'foods',
      'menus',
      'audit',
      'ai-lab',
    ].includes(section)
  )
    notFound();
  return <Portal section={section as Section} />;
}
