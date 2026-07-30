import { PublicMenuExperience } from "@/components/public/menu-experience";
import { mockMenu } from "@/lib/menu/mock-data";
import { getPublicMenu } from "@/lib/menu/repository";

import "@/styles/public-menu.css";

export const revalidate = 60;

export default async function HomePage() {
  let menu = mockMenu;
  let loadError = false;

  try {
    menu = await getPublicMenu();
  } catch {
    loadError = true;
  }

  return <PublicMenuExperience initialMenu={menu} loadError={loadError} />;
}
