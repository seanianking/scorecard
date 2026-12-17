import { requireAccountUser } from "@/lib/auth";
import { createPageant } from "@/app/actions/pageants";
import PageantForm from "@/components/manage/PageantForm";
import { PageHeader, Panel } from "@/components/ui";

export const metadata = { title: "New pageant" };

export default async function NewPageantPage() {
  await requireAccountUser("/manage/new");
  return (
    <div className="max-w-2xl">
      <PageHeader
        title="New pageant"
        subtitle="Pick a template and add the basics. You can change the divisions, categories, weights and comments it sets up next."
      />
      <Panel>
        <PageantForm action={createPageant} submitLabel="Create pageant" chooseTemplate />
      </Panel>
    </div>
  );
}
