import { AssetRegisterClient } from "@/components/assets/AssetRegisterClient";
import { listAssetsRegister } from "@/modules/assets/queries";

export const dynamic = "force-dynamic";

export default async function AssetRegisterPage(context: {
  searchParams: Promise<{
    search?: string;
    categoryId?: string;
    branchId?: string;
    departmentId?: string;
    status?: string;
    condition?: string;
    page?: string;
  }>;
}) {
  const sp = await context.searchParams;
  const page = Math.max(Number(sp.page ?? 1) || 1, 1);

  const data = await listAssetsRegister({
    search: sp.search ?? "",
    categoryId: sp.categoryId || undefined,
    branchId: sp.branchId || undefined,
    departmentId: sp.departmentId || undefined,
    status: sp.status || undefined,
    condition: sp.condition || undefined,
    page,
    pageSize: 20,
  });

  return (
    <AssetRegisterClient
      rows={data.rows}
      totalCount={data.totalCount}
      page={data.page}
      pageSize={data.pageSize}
      categories={data.categories}
      branches={data.branches}
      departments={data.departments}
      vendors={data.vendors}
      canCreate={data.canCreate}
      canEdit={data.canEdit}
      initialFilters={{
        search: sp.search ?? "",
        categoryId: sp.categoryId ?? "",
        branchId: sp.branchId ?? "",
        departmentId: sp.departmentId ?? "",
        status: sp.status ?? "",
        condition: sp.condition ?? "",
      }}
    />
  );
}
