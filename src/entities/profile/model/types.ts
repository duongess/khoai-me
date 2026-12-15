export type Language = "vi" | "en";
export type BilingualText = Record<Language, string>;

export interface SocialLink {
  label: string;
  url: string;
}

export interface Milestone {
  year: string;
  title: BilingualText;
  description: BilingualText;
}

export interface ProfileInfo {
  id: string;
  name: string;
  role: BilingualText;
  location: BilingualText;
  bio: BilingualText;
  initials: string;
  socialLinks: SocialLink[];
  milestones: Milestone[];
}

export interface ProjectItem {
  id: string;
  name: string;
  category: BilingualText;
  summary: BilingualText;
  description: BilingualText;
  year: string;
  status: "live" | "building" | "archive";
  tags: string[];
  links: SocialLink[];
}
