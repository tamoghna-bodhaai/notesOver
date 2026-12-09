import { CATALOGUE } from "@/lib/brand";

/** GET /api/brand-templates: layout templates, slot and masthead labels for the branding editor. */
export const GET = () => Response.json(CATALOGUE);
