import type { UserInfo, AppClient, InfoHeaders, PushConfigResponse } from "./user";

export interface InitialData {
  user?: UserInfo; // User data as structured object from template
  links?: string[];
  apps?: AppClient[];
  headers?: InfoHeaders;
  push_config?: PushConfigResponse;
}

declare global {
  interface Window {
    __INITIAL_DATA__?: InitialData;
  }
}

export {};
