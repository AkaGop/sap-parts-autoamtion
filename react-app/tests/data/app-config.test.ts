import { loadAppConfig } from "../../src/config/app-config";

describe("app config", () => {
  it("defaults to local mode with a stand-in user", () => {
    expect(loadAppConfig({})).toEqual({
      backend: "local",
      training: false,
      devUserName: "Local Admin",
      devUserEmail: "local.admin@example.invalid",
    });
  });
  it("reads the backend and refuses unknown ones", () => {
    expect(loadAppConfig({ APP_DATA_BACKEND: " SharePoint " }).backend).toBe("sharepoint");
    expect(() => loadAppConfig({ APP_DATA_BACKEND: "excel" })).toThrow(/local or sharepoint/);
  });
});
