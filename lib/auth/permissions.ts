import { prisma } from "@/lib/prisma";
import {
  DEFAULT_MEMBER_TABS,
  DEFAULT_PUBLIC_TABS,
  MANAGEABLE_TABS,
  PUBLIC_MANAGEABLE_TABS,
  TabGroup,
  TabItem,
  memberTabsCookieName,
  publicTabsCookieName
} from "./permissions-constants";

export type { TabGroup, TabItem };
export {
  DEFAULT_MEMBER_TABS,
  DEFAULT_PUBLIC_TABS,
  MANAGEABLE_TABS,
  PUBLIC_MANAGEABLE_TABS,
  memberTabsCookieName,
  publicTabsCookieName
};

export async function getMemberAllowedTabs(): Promise<string[]> {
  try {
    const setting = await prisma.appSetting.findUnique({
      where: { key: "MEMBER_ALLOWED_TABS" }
    });
    if (!setting?.value) return DEFAULT_MEMBER_TABS;
    const parsed = JSON.parse(setting.value);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
    return DEFAULT_MEMBER_TABS;
  } catch {
    return DEFAULT_MEMBER_TABS;
  }
}

export async function setMemberAllowedTabs(paths: string[]): Promise<string[]> {
  const validPathSet = new Set(MANAGEABLE_TABS.map((t) => t.path));
  const filtered = paths.filter((p) => validPathSet.has(p));
  const finalPaths = filtered.length > 0 ? filtered : DEFAULT_MEMBER_TABS;

  await prisma.appSetting.upsert({
    where: { key: "MEMBER_ALLOWED_TABS" },
    update: { value: JSON.stringify(finalPaths) },
    create: { key: "MEMBER_ALLOWED_TABS", value: JSON.stringify(finalPaths) }
  });

  return finalPaths;
}

export async function getPublicAllowedTabs(): Promise<string[]> {
  try {
    const setting = await prisma.appSetting.findUnique({
      where: { key: "PUBLIC_ALLOWED_TABS" }
    });
    if (!setting) return DEFAULT_PUBLIC_TABS;
    const parsed = JSON.parse(setting.value);
    if (Array.isArray(parsed)) {
      const validPathSet = new Set(PUBLIC_MANAGEABLE_TABS.map((t) => t.path));
      return parsed.filter((p): p is string => typeof p === "string" && validPathSet.has(p));
    }
    return DEFAULT_PUBLIC_TABS;
  } catch {
    return DEFAULT_PUBLIC_TABS;
  }
}

export async function setPublicAllowedTabs(paths: string[]): Promise<string[]> {
  const validPathSet = new Set(PUBLIC_MANAGEABLE_TABS.map((t) => t.path));
  const filtered = Array.from(new Set(paths.filter((p) => validPathSet.has(p))));

  await prisma.appSetting.upsert({
    where: { key: "PUBLIC_ALLOWED_TABS" },
    update: { value: JSON.stringify(filtered) },
    create: { key: "PUBLIC_ALLOWED_TABS", value: JSON.stringify(filtered) }
  });

  return filtered;
}
