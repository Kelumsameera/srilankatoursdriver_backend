import { Tour, Destination, Excursion, Vehicle, BlogPost, Page, FAQ, Review } from "../models/index.js";
export const CMS = {
  tours: { model: Tour, permission: "tours", title: "title", path: "tours" },
  destinations: { model: Destination, permission: "destinations", title: "name", path: "destinations" },
  excursions: { model: Excursion, permission: "excursions", title: "title", path: "excursions" },
  vehicles: { model: Vehicle, permission: "vehicles", title: "name", path: "vehicles" },
  blog: { model: BlogPost, permission: "blog", title: "title", path: "blog" },
  pages: { model: Page, permission: "pages", title: "title", path: "" },
  faqs: { model: FAQ, permission: "faqs", title: "question", path: "faqs" },
  reviews: { model: Review, permission: "reviews", title: "guestName", path: "reviews" },
} as const;
export type CmsModule = keyof typeof CMS;
export function cmsModule(modelName: string): CmsModule | undefined {
  return (Object.keys(CMS) as CmsModule[]).find(key => CMS[key].model.modelName === modelName);
}
export function editorHref(module: string, id: string, slug?: string) { return module === "pages" ? `/admin/pages/${slug ?? id}` : `/admin/content/${module}/${id}`; }
