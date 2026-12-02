import type { GetLocalVariablesResponse, LocalVariableCollection, PublishedStyle } from "@figma/rest-api-spec";

import type { FigmaCollectionExtras } from "./types.ts";

const FIGMA_API_BASE = "https://api.figma.com/v1";

export interface GetFileStylesResponse {
  meta: { styles: PublishedStyle[] };
}

export interface GetFileNodesResponse {
  nodes: Record<string, { document: Record<string, unknown> }>;
}

async function figmaFetch<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, { headers: { "X-Figma-Token": accessToken } });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Figma API error: ${response.status} ${response.statusText}\n${errorText}`
    );
  }

  return response.json() as Promise<T>;
}

type ExtCollection = LocalVariableCollection & FigmaCollectionExtras;
type ExtMode = ExtCollection["modes"][number] & { parentModeId?: string };

export function flattenExtensionOverrides(
  variableCollections: Record<string, LocalVariableCollection>
): void {
  const collections = variableCollections as Record<string, ExtCollection>;
  const visited = new Set<string>();

  const flatten = (collection: ExtCollection): void => {
    if (!collection.isExtension || visited.has(collection.id)) return;
    visited.add(collection.id);

    const parent = collection.parentVariableCollectionId
      ? collections[collection.parentVariableCollectionId]
      : undefined;
    if (!parent?.isExtension) return;
    flatten(parent);

    const overrides = (collection.variableOverrides ??= {});

    for (const mode of collection.modes as ExtMode[]) {
      const parentModeId = mode.parentModeId;
      if (!parentModeId) continue;

      for (const [ variableId, parentOverrides ] of Object.entries(parent.variableOverrides ?? {})) {
        const inherited = parentOverrides[parentModeId];
        if (inherited === undefined || inherited === null) continue;

        overrides[variableId] ??= {};
        overrides[variableId][mode.modeId] ??= inherited;
      }

      const parentMode = (parent.modes as ExtMode[]).find((m) => m.modeId === parentModeId);
      if (parentMode?.parentModeId) mode.parentModeId = parentMode.parentModeId;
    }
  };

  Object.values(collections).forEach(flatten);
}

export async function getLocalVariables(
  fileId: string,
  accessToken: string
): Promise<GetLocalVariablesResponse> {
  const response = await figmaFetch<GetLocalVariablesResponse>(
    `${FIGMA_API_BASE}/files/${fileId}/variables/local`,
    accessToken
  );
  flattenExtensionOverrides(response.meta.variableCollections);
  return response;
}

export function getFileStyles(
  fileId: string,
  accessToken: string
): Promise<GetFileStylesResponse> {
  return figmaFetch(`${FIGMA_API_BASE}/files/${fileId}/styles`, accessToken);
}

export function getFileNodes(
  fileId: string,
  nodeIds: string[],
  accessToken: string
): Promise<GetFileNodesResponse> {
  return figmaFetch(`${FIGMA_API_BASE}/files/${fileId}/nodes?ids=${nodeIds.join(",")}`, accessToken);
}
