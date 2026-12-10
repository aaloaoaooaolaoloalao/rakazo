import { sparkProductEnabled } from "@rakazo/core";
import { PRODUCT_UI } from "@rakazo/ui-tokens";

export { PRODUCT_UI };

/** Organization switching, creation and settings; SparkAI keeps every account to its own. */
export function showOrganizations(): boolean {
  return !(sparkProductEnabled() && PRODUCT_UI.hideOrganizations);
}
