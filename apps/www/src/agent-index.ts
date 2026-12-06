import { getCollection } from "astro:content";
import { getMarkdownAlternate } from "./agent-content";
import { AGENT_INTEGRATION_MARKDOWN, agentIntegrationCatalogEntries } from "./agent-integration";
import { DOCS_PAGES, docsPath } from "./docs";
import type { AgentResourceGroup } from "./marketing-site";
import { marketing } from "./marketing-site";
import { SITE_URL, SUPPORT_EMAIL, SUPPORT_URL } from "./site";

const AGENT_INSTRUCTIONS_INTRO = `# SparkAI

> Open source AI teammates with sandboxed browser and shell access. Your keys, your model, your machine.

## Canonical resources

- [AI Catalog](${SITE_URL}/.well-known/ai-catalog.json): machine-readable index of the public agent resources.
- [Website](${SITE_URL}/): product overview, supported models, and common questions.
- [Website Markdown](${SITE_URL}/index.md): the English product overview as Markdown.
- [Docs](${SITE_URL}/docs/): getting started, using SparkAI, and self-hosting. Each page has a Markdown version.
- [Support](${SUPPORT_URL}) (${SUPPORT_EMAIL})
`;

function markdownPath(path: string): string {
  const markdown = getMarkdownAlternate(path);
  if (!markdown) throw new Error(`No Markdown twin for ${path}`);
  return markdown;
}

/** Every page with a Markdown twin that agents should be able to find, built from the page data. */
export async function agentResourceGroups(): Promise<AgentResourceGroup[]> {
  const docs = new Map(
    (await getCollection("docs")).map((entry) => [entry.id, entry.data.description]),
  );
  return [
    {
      id: "doc",
      heading: "Docs",
      resources: DOCS_PAGES.map((page) => ({
        id: page.slug,
        name: page.label,
        path: docsPath(page.slug),
        summary: docs.get(page.slug),
      })),
    },
    ...(await marketing.agentResourceGroups(getCollection)),
  ];
}

export function agentInstructions(groups: readonly AgentResourceGroup[]): string {
  return [
    marketing.agentInstructionsIntro ?? AGENT_INSTRUCTIONS_INTRO,
    AGENT_INTEGRATION_MARKDOWN,
    ...groups.flatMap((group) => [
      `### ${group.heading}`,
      "",
      ...group.resources.map(
        (resource) =>
          `- [${resource.name}](${SITE_URL}${resource.path}) ([Markdown](${SITE_URL}${markdownPath(resource.path)}))${resource.summary ? `: ${resource.summary}` : ""}`,
      ),
      "",
    ]),
  ].join("\n");
}

export function aiCatalog(groups: readonly AgentResourceGroup[]) {
  return {
    specVersion: "1.0",
    host: {
      displayName: "SparkAI",
      documentationUrl: `${SITE_URL}${marketing.agentDocumentationPath ?? "/docs/"}`,
    },
    entries: [
      {
        identifier: "urn:air:rakazo.com:docs:llms",
        displayName: "SparkAI agent guide",
        type: "text/plain",
        url: `${SITE_URL}/llms.txt`,
        description: "Product overview, agent-assisted setup guidance, and canonical resources.",
      },
      {
        identifier: "urn:air:rakazo.com:docs:overview",
        displayName: "SparkAI overview",
        type: "text/markdown",
        url: `${SITE_URL}/index.md`,
        description: "Features, model choices, self-hosting, and common questions.",
      },
      ...agentIntegrationCatalogEntries,
      ...marketing.agentCatalogEntries,
      ...groups.flatMap((group) =>
        group.resources.map((resource) => ({
          identifier: `urn:air:rakazo.com:${group.id}:${resource.id}`,
          displayName: resource.name,
          type: "text/markdown",
          url: `${SITE_URL}${markdownPath(resource.path)}`,
          ...(resource.summary ? { description: resource.summary } : {}),
        })),
      ),
    ],
  };
}
