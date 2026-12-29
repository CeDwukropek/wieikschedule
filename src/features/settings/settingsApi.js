import { personalRequest } from "../my-plan/personalScheduleApi";

// {settings, updated_at}; settings is null when the account never saved any.
export async function fetchCloudSettings() {
  const { settings, updated_at } = await personalRequest("settings");
  return { settings: settings && typeof settings === "object" ? settings : null, updated_at: updated_at || null };
}

export async function saveCloudSettings(settings) {
  return personalRequest("settings", { settings });
}
