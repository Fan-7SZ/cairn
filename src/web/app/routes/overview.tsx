import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { listOverview } from "#core/services/overview.ts";
import { t } from "#core/utils/i18n.ts";
import { ActiveSection, AttentionSection } from "../components/overview-sections.tsx";
import { withProject } from "../load.server.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, listOverview);
}

export default function OverviewPage() {
  const { attention, active } = useLoaderData<typeof loader>();
  return (
    <Page>
      <title>{t("web.page.overview")}</title>
      <PageHeader>
        <PageHeaderTitle>{t("web.page.overview")}</PageHeaderTitle>
      </PageHeader>
      <AttentionSection rows={attention} />
      <ActiveSection rows={active} />
    </Page>
  );
}
