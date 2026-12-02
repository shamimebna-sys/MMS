import RecordDetailPage from "@/app/(workspace)/records/[resource]/[id]/page";

export const dynamic = "force-dynamic";

export default async function TeacherDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ stamp?: string; error?: string; edit?: string }>;
}) {
  const { id } = await params;
  return RecordDetailPage({
    params: Promise.resolve({ resource: "teachers", id }),
    searchParams,
  });
}
